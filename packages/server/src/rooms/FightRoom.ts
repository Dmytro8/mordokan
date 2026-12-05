import { DurableObject } from "cloudflare:workers";
import { MAX_PLAYERS, RESERVATION_MS, SESSION_REPLACED, type LobbyState } from "@mordokan/shared";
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

    return { inviteToken, sessionToken };
  }

  async joinRoom(inviteToken: string, existingSession?: string): Promise<JoinResult> {
    const sessionToken = newToken();
    const [inviteHash, sessionHash, existingHash] = await Promise.all([
      tokenHash(inviteToken),
      tokenHash(sessionToken),
      existingSession && tokenHash(existingSession),
    ]);

    return this.ctx.storage.transactionSync(() => {
      const now = Date.now();
      const sql = this.ctx.storage.sql;
      const room = sql.exec(
        "SELECT id FROM room WHERE invite_hash = ? AND (expires_at IS NULL OR expires_at > ?)",
        inviteHash,
        now,
      ).toArray()[0];
      if (!room) return { kind: "invalid" };

      sql.exec("DELETE FROM seats WHERE reserved_until <= ?", now);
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

      return { kind: "joined", sessionToken };
    });
  }

  async hasSession(token: string): Promise<boolean> {
    return this.activeSeat(await tokenHash(token)) !== undefined;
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
    const seat = this.activeSeat(sessionHash);
    if (!seat) return new Response("Session expired or invalid", { status: 401 });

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
    return new Response(null, { status: 101, webSocket: client });
  }

  override webSocketClose(socket: WebSocket) {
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
  }

  override webSocketError(socket: WebSocket) {
    socket.close(1011, "Connection error");
    this.webSocketClose(socket);
  }

  private openSockets(tag?: string) {
    return this.ctx.getWebSockets(tag).filter((socket) => socket.readyState === WebSocket.READY_STATE_OPEN);
  }

  private broadcastLobby(exclude?: WebSocket) {
    const sockets = this.openSockets().filter((socket) => socket !== exclude);
    const state: LobbyState = { type: "lobby", playerCount: sockets.length };
    const message = JSON.stringify(state);

    for (const socket of sockets) socket.send(message);
  }
}
