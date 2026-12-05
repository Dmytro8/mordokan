import { DurableObject } from "cloudflare:workers";
import { EMPTY_ROOM_MS, MAX_PLAYERS, RESERVATION_MS, SESSION_ENDED, SESSION_REPLACED, type LobbyState } from "@mordokan/shared";
import { newToken, readSession, tokenHash } from "./session-credentials.js";

const HOST_SEAT = 1;

type Seat = { seat: number; session_hash: string; reserved_until: number | null };
type JoinResult = { kind: "joined"; sessionToken: string } | { kind: "invalid" } | { kind: "full" };

export class FightRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        invite_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS seats (
        seat INTEGER PRIMARY KEY CHECK (seat IN (1, 2)),
        session_hash TEXT NOT NULL UNIQUE,
        reserved_until INTEGER
      );
    `);
  }

  async createRoom() {
    const inviteToken = newToken();
    const sessionToken = newToken();
    const [inviteHash, sessionHash] = await Promise.all([
      tokenHash(inviteToken),
      tokenHash(sessionToken),
    ]);
    const now = Date.now();

    this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      sql.exec("INSERT INTO room (id, invite_hash, created_at) VALUES (1, ?, ?)", inviteHash, now);
      sql.exec(
        "INSERT INTO seats (seat, session_hash, reserved_until) VALUES (?, ?, ?)",
        HOST_SEAT,
        sessionHash,
        now + RESERVATION_MS,
      );
    });

    await this.scheduleCleanup();
    return { inviteToken, sessionToken };
  }

  async joinRoom(inviteToken: string, existingSession?: string): Promise<JoinResult> {
    const sessionToken = newToken();
    const [inviteHash, sessionHash, existingHash] = await Promise.all([
      tokenHash(inviteToken),
      tokenHash(sessionToken),
      existingSession && tokenHash(existingSession),
    ]);

    const now = Date.now();
    this.clearExpired(now);
    const result = this.ctx.storage.transactionSync<JoinResult>(() => {
      const sql = this.ctx.storage.sql;
      const room = sql.exec("SELECT id FROM room WHERE invite_hash = ?", inviteHash).toArray()[0];
      if (!room) return { kind: "invalid" };

      const seats = sql.exec<Seat>("SELECT * FROM seats").toArray();
      if (existingSession && seats.some((seat) => seat.session_hash === existingHash)) {
        return { kind: "joined", sessionToken: existingSession };
      }

      const openSeat = [MAX_PLAYERS, HOST_SEAT].find((number) => !seats.some((seat) => seat.seat === number));
      if (openSeat === undefined) return { kind: "full" };

      sql.exec(
        "INSERT INTO seats (seat, session_hash, reserved_until) VALUES (?, ?, ?)",
        openSeat,
        sessionHash,
        now + RESERVATION_MS,
      );

      sql.exec("UPDATE room SET expires_at = NULL WHERE id = 1 AND expires_at IS NOT NULL");
      return { kind: "joined", sessionToken };
    });
    await this.scheduleCleanup();
    return result;
  }

  async hasSession(token: string): Promise<boolean> {
    const hash = await tokenHash(token);
    this.clearExpired(Date.now());
    const valid = this.activeSeat(hash) !== undefined;
    await this.scheduleCleanup();
    return valid;
  }

  async leaveRoom(token: string): Promise<void> {
    const hash = await tokenHash(token);
    const now = Date.now();
    this.clearExpired(now);

    const seat = this.activeSeat(hash);
    if (seat) {
      this.ctx.storage.transactionSync(() => {
        this.ctx.storage.sql.exec("DELETE FROM seats WHERE session_hash = ?", hash);
        this.expireIfEmpty(now);
      });

      for (const socket of this.openSockets(`seat:${seat.seat}`)) {
        socket.serializeAttachment(null);
        socket.close(SESSION_ENDED, "Session ended");
      }
      this.broadcastLobby();
    }

    await this.scheduleCleanup();
  }

  private activeSeat(sessionHash: string): Seat | undefined {
    return this.ctx.storage.sql.exec<Seat>(
      "SELECT * FROM seats WHERE session_hash = ? AND (reserved_until IS NULL OR reserved_until > ?)",
      sessionHash,
      Date.now(),
    ).toArray()[0];
  }

  override async fetch(request: Request): Promise<Response> {
    const sessionToken = readSession(request);
    if (!sessionToken) return new Response("Session required", { status: 401 });

    const sessionHash = await tokenHash(sessionToken);
    this.clearExpired(Date.now());
    const seat = this.activeSeat(sessionHash);
    if (!seat) {
      await this.scheduleCleanup();
      return new Response("Session expired or invalid", { status: 401 });
    }

    const tag = `seat:${seat.seat}`;
    const previousSockets = this.openSockets(tag);
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [tag]);
    server.serializeAttachment(sessionHash);
    this.ctx.storage.sql.exec("UPDATE seats SET reserved_until = NULL WHERE session_hash = ?", sessionHash);

    for (const previous of previousSockets) {
      previous.serializeAttachment(null);
      previous.close(SESSION_REPLACED, "Session opened in another tab");
    }

    this.broadcastLobby();
    await this.scheduleCleanup();
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketClose(socket: WebSocket) {
    const sessionHash = socket.deserializeAttachment();
    if (typeof sessionHash !== "string") return;

    const [tag] = this.ctx.getTags(socket);
    if (!this.openSockets(tag).some((other) => other !== socket)) {
      this.ctx.storage.sql.exec(
        "UPDATE seats SET reserved_until = ? WHERE session_hash = ? AND reserved_until IS NULL",
        Date.now() + RESERVATION_MS,
        sessionHash,
      );
    }
    this.broadcastLobby(socket);
    await this.scheduleCleanup();
  }

  override async webSocketError(socket: WebSocket) {
    socket.close(1011, "Connection error");
    await this.webSocketClose(socket);
  }

  override async alarm() {
    this.clearExpired(Date.now());
    await this.scheduleCleanup();
  }

  private clearExpired(now: number) {
    this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      const latest = sql.exec<{ deadline: number | null }>(
        "SELECT MAX(reserved_until) AS deadline FROM seats WHERE reserved_until <= ?",
        now,
      ).one().deadline;
      if (latest !== null) {
        sql.exec("DELETE FROM seats WHERE reserved_until <= ?", now);
        this.expireIfEmpty(latest);
      }
      sql.exec("DELETE FROM room WHERE expires_at <= ?", now);
    });
  }

  private expireIfEmpty(emptySince: number) {
    this.ctx.storage.sql.exec(
      `UPDATE room SET expires_at = ?
       WHERE id = 1 AND expires_at IS NULL AND NOT EXISTS (SELECT 1 FROM seats)`,
      emptySince + EMPTY_ROOM_MS,
    );
  }

  private async scheduleCleanup() {
    const scheduled = await this.ctx.storage.getAlarm();
    const next = this.ctx.storage.sql.exec<{ deadline: number | null }>(`
      SELECT MIN(deadline) AS deadline FROM (
        SELECT expires_at AS deadline FROM room
        UNION ALL
        SELECT reserved_until FROM seats
      )
    `).one().deadline;

    if (next === scheduled) return;
    if (next === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(next);
  }

  private openSockets(tag?: string) {
    return this.ctx.getWebSockets(tag).filter((socket) => socket.readyState === WebSocket.READY_STATE_OPEN);
  }

  private broadcastLobby(exclude?: WebSocket) {
    const sockets = this.openSockets().filter((socket) => socket !== exclude);
    for (const socket of sockets) {
      const [tag] = this.ctx.getTags(socket);
      const seat = Number(tag.slice("seat:".length));
      const state: LobbyState = { type: "lobby", playerCount: sockets.length, seat };
      socket.send(JSON.stringify(state));
    }
  }
}
