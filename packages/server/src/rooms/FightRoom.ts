import { DurableObject } from "cloudflare:workers";
import {
  ARENA_SNAPSHOT_STEPS,
  ARENA_STEP_MS,
  CHARACTERS,
  COUNTDOWN_MS,
  EMPTY_ROOM_MS,
  MATCH_DURATION_TICKS,
  MAX_PLAYERS,
  RESERVATION_MS,
  SESSION_ENDED,
  SESSION_REPLACED,
  type ArenaSnapshot,
  type CharacterId,
  type ClientMessage,
  type LobbyPhase,
  type LobbyState,
  type MatchResult,
} from "@mordokan/shared";
import { ArenaSimulation } from "./arena-simulation.js";
import { resolveMatchResult } from "./match-result.js";
import { newToken, readSession, tokenHash } from "./session-credentials.js";

const HOST_SEAT = 1;
const SOCKET_CHECK_MS = 60_000;
const CONNECTION_ID_PATTERN = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

type Seat = {
  seat: number;
  session_hash: string;
  reserved_until: number | null;
  connection_id: string | null;
  character_id: CharacterId | null;
  ready: number;
};
type JoinResult = { kind: "joined"; sessionToken: string } | { kind: "invalid" } | { kind: "full" };

export class FightRoom extends DurableObject<Env> {
  private arena: ArenaSimulation | undefined;
  private arenaTimer: ReturnType<typeof setInterval> | undefined;
  private fightInterrupted = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        invite_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER,
        countdown_ends_at INTEGER,
        started_at INTEGER,
        finished_at INTEGER,
        match_result TEXT,
        knockout_snapshot TEXT
      );

      CREATE TABLE IF NOT EXISTS seats (
        seat INTEGER PRIMARY KEY CHECK (seat IN (1, 2)),
        session_hash TEXT NOT NULL UNIQUE,
        reserved_until INTEGER,
        connection_id TEXT,
        character_id TEXT,
        ready INTEGER NOT NULL DEFAULT 0
      );
    `);

    this.addMissingColumns("seats", {
      connection_id: "TEXT",
      character_id: "TEXT",
      ready: "INTEGER NOT NULL DEFAULT 0",
    });
    this.addMissingColumns("room", {
      countdown_ends_at: "INTEGER",
      started_at: "INTEGER",
      finished_at: "INTEGER",
      match_result: "TEXT",
      knockout_snapshot: "TEXT",
    });
    const activeMatch = ctx.storage.sql.exec<{ knockout_snapshot: string | null }>(
      "SELECT knockout_snapshot FROM room WHERE started_at IS NOT NULL AND finished_at IS NULL",
    ).toArray()[0];
    if (activeMatch) {
      const savedKnockout = activeMatch.knockout_snapshot;
      const snapshot: ArenaSnapshot | null = savedKnockout ? JSON.parse(savedKnockout) : null;
      const outcome = snapshot && resolveMatchResult(
        { 1: snapshot.fighters[0].health, 2: snapshot.fighters[1].health },
        MATCH_DURATION_TICKS - snapshot.tick,
      );
      if (snapshot && outcome) this.saveMatchResult({ matchId: snapshot.matchId, ...outcome }, savedKnockout);
      else ctx.storage.transactionSync(() => this.interruptFight());
    }
    const disconnected = this.reserveDisconnectedSeats(Date.now());
    if (activeMatch) this.broadcastLobby();
    if (disconnected) {
      ctx.blockConcurrencyWhile(() => this.scheduleCleanup());
    }
  }

  private addMissingColumns(table: "room" | "seats", definitions: Record<string, string>) {
    const sql = this.ctx.storage.sql;
    const columns = sql.exec<{ name: string }>(`PRAGMA table_info(${table})`).toArray();
    for (const [name, definition] of Object.entries(definitions)) {
      if (!columns.some((column) => column.name === name)) {
        sql.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
      }
    }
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

  async sessionInfo(token: string): Promise<{ connectionId: string | null } | null> {
    const hash = await tokenHash(token);
    this.clearExpired(Date.now());
    const seat = this.activeSeat(hash);
    await this.scheduleCleanup();
    return seat ? { connectionId: seat.connection_id } : null;
  }

  async leaveRoom(token: string): Promise<void> {
    const hash = await tokenHash(token);
    const now = Date.now();
    this.clearExpired(now);

    const seat = this.activeSeat(hash);
    if (seat) {
      this.ctx.storage.transactionSync(() => {
        this.ctx.storage.sql.exec("DELETE FROM seats WHERE session_hash = ?", hash);
        if (this.arena) this.interruptFight();
        else this.resetMatchState();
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

    const params = new URL(request.url).searchParams;
    const connectionId = params.get("connection");
    const mode = params.get("mode");
    const previousConnection = params.get("previous");
    if (!connectionId || !CONNECTION_ID_PATTERN.test(connectionId) ||
        (mode !== "takeover" && mode !== "resume")) {
      return new Response("Invalid connection attempt", { status: 400 });
    }

    const sessionHash = await tokenHash(sessionToken);
    this.clearExpired(Date.now());
    const seat = this.activeSeat(sessionHash);
    if (!seat) {
      await this.scheduleCleanup();
      return new Response("Session expired or invalid", { status: 401 });
    }

    const replaced = seat.connection_id !== null && seat.connection_id !== connectionId;
    if ((mode === "resume" && replaced) ||
        (mode === "takeover" && previousConnection !== null && replaced &&
          previousConnection !== seat.connection_id)) {
      // Browsers cannot read the HTTP response status of a failed WebSocket upgrade.
      const { 0: client, 1: server } = new WebSocketPair();
      server.accept();
      server.close(SESSION_REPLACED, "Session opened in another tab");
      return new Response(null, { status: 101, webSocket: client });
    }

    const tag = `seat:${seat.seat}`;
    const previousSockets = this.openSockets(tag);
    if (this.arena && previousSockets.length === 0) {
      this.ctx.storage.transactionSync(() => this.interruptFight());
    } else {
      this.arena?.clearInput(seat.seat === HOST_SEAT ? 1 : 2);
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [tag]);
    server.serializeAttachment(sessionHash);
    this.ctx.storage.sql.exec(
      "UPDATE seats SET reserved_until = NULL, connection_id = ? WHERE session_hash = ?",
      connectionId,
      sessionHash,
    );

    for (const previous of previousSockets) {
      previous.serializeAttachment(null);
      previous.close(SESSION_REPLACED, "Session opened in another tab");
    }

    this.finishCountdown(Date.now());
    this.broadcastLobby(undefined, previousSockets.length === 0 ? seat.seat : undefined);
    if (!this.arena) {
      const result = this.ctx.storage.sql.exec<{ knockout_snapshot: string | null }>(
        "SELECT knockout_snapshot FROM room WHERE id = 1 AND finished_at IS NOT NULL",
      ).toArray()[0];
      if (result?.knockout_snapshot) server.send(result.knockout_snapshot);
    }
    await this.scheduleCleanup();
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== "string" || message.length > 256) return;

    let command: ClientMessage | null;
    try {
      command = JSON.parse(message);
    } catch {
      return;
    }
    const sessionHash = socket.deserializeAttachment();
    if (typeof sessionHash !== "string" || socket.readyState !== WebSocket.READY_STATE_OPEN) return;

    if (command?.type === "move" || command?.type === "attack") {
      const [tag] = this.ctx.getTags(socket);
      if (tag !== "seat:1" && tag !== "seat:2") return;
      const seat = tag === "seat:1" ? 1 : 2;
      if (command.type === "move") this.arena?.applyMovement(seat, command);
      else this.arena?.applyAttack(seat, command);
      return;
    }

    const seat = this.activeSeat(sessionHash);
    if (!seat) return;
    const now = Date.now();
    if (command?.type === "sync-clock") {
      socket.send(JSON.stringify({ type: "clock", serverTime: now }));
      return;
    }
    if (command?.type !== "select-character" && command?.type !== "set-ready") return;

    const countdownChanged = this.finishCountdown(now);
    const phase = this.lobbyPhase();
    if (countdownChanged) this.broadcastLobby();
    if (phase.kind === "fighting") return;

    const sql = this.ctx.storage.sql;
    if (command.type === "select-character") {
      const characterId = CHARACTERS.find((character) => character === command.characterId);
      if (!characterId || seat.character_id === characterId) return;

      this.ctx.storage.transactionSync(() => {
        sql.exec("UPDATE seats SET character_id = ?, ready = 0 WHERE session_hash = ?", characterId, sessionHash);
        this.cancelStart();
      });
    } else {
      if (typeof command.ready !== "boolean" || (command.ready && !seat.character_id) ||
          Boolean(seat.ready) === command.ready) return;

      this.ctx.storage.transactionSync(() => {
        sql.exec("UPDATE seats SET ready = ? WHERE session_hash = ?", Number(command.ready), sessionHash);
        if (!command.ready) {
          this.cancelStart();
        } else {
          if (this.bothPlayersReady()) {
            sql.exec("UPDATE room SET countdown_ends_at = ? WHERE id = 1 AND countdown_ends_at IS NULL", now + COUNTDOWN_MS);
            this.fightInterrupted = false;
          }
        }
      });
    }

    this.broadcastLobby();
    await this.scheduleCleanup();
  }

  private lobbyPhase(): LobbyPhase {
    if (this.arena) return { kind: "fighting", matchId: this.arena.matchId };

    const room = this.ctx.storage.sql.exec<{
      countdown_ends_at: number | null;
      finished_at: number | null;
      match_result: string | null;
    }>(
      "SELECT countdown_ends_at, finished_at, match_result FROM room WHERE id = 1",
    ).toArray()[0];
    const result: MatchResult | undefined = room?.match_result ? JSON.parse(room.match_result) : undefined;
    if (room?.countdown_ends_at != null) {
      return { kind: "countdown", startsAt: room.countdown_ends_at, rematch: room.finished_at !== null, result };
    }
    if (room?.finished_at != null) return { kind: "finished", result };
    return this.fightInterrupted ? { kind: "waiting", interrupted: true } : { kind: "waiting" };
  }

  private cancelStart() {
    this.ctx.storage.sql.exec(
      "UPDATE room SET countdown_ends_at = NULL WHERE id = 1 AND countdown_ends_at IS NOT NULL",
    );
  }

  private resetMatchState() {
    this.stopArena();
    this.ctx.storage.sql.exec(
      "UPDATE room SET countdown_ends_at = NULL, started_at = NULL, finished_at = NULL, match_result = NULL, knockout_snapshot = NULL WHERE id = 1",
    );
    this.ctx.storage.sql.exec("UPDATE seats SET ready = 0");
  }

  private interruptFight() {
    this.resetMatchState();
    this.fightInterrupted = true;
  }

  private onSeatDisconnected() {
    if (this.arena) this.interruptFight();
    else this.cancelStart();
  }

  private stopArena() {
    if (this.arenaTimer !== undefined) clearInterval(this.arenaTimer);
    this.arenaTimer = undefined;
    this.arena = undefined;
  }

  private saveMatchResult(result: MatchResult, knockoutSnapshot: string | null) {
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec(
        "UPDATE room SET finished_at = ?, match_result = ?, knockout_snapshot = ? WHERE id = 1",
        Date.now(), JSON.stringify(result), knockoutSnapshot,
      );
      this.ctx.storage.sql.exec("UPDATE seats SET ready = 0");
    });
  }

  private startArena() {
    const arena = new ArenaSimulation(crypto.randomUUID());
    this.arena = arena;
    this.arenaTimer = setInterval(() => {
      const tick = arena.step();
      const snapshot = arena.snapshot();
      const result = arena.result;
      if (!result && tick % ARENA_SNAPSHOT_STEPS !== 0 &&
          !snapshot.fighters.some(({ attackPhase }) => attackPhase === "active")) return;
      const message = JSON.stringify(snapshot);
      if (result) {
        this.saveMatchResult(result, message);
        this.stopArena();
      }
      for (const socket of this.openSockets()) socket.send(message);
      if (result) this.broadcastLobby();
    }, ARENA_STEP_MS);
  }

  private bothPlayersReady() {
    const players = this.connectedPlayers();
    return players.length === MAX_PLAYERS && players.every(({ seat }) => seat.ready && seat.character_id);
  }

  private finishCountdown(now: number): boolean {
    const phase = this.lobbyPhase();
    if (phase.kind !== "countdown" || phase.startsAt > now) return false;

    if (!this.bothPlayersReady()) {
      this.cancelStart();
    } else {
      this.ctx.storage.transactionSync(() => {
        this.ctx.storage.sql.exec(
          "UPDATE room SET started_at = countdown_ends_at, finished_at = NULL, countdown_ends_at = NULL, match_result = NULL, knockout_snapshot = NULL WHERE id = 1",
        );
        this.ctx.storage.sql.exec("UPDATE seats SET ready = 0");
      });
      this.startArena();
    }
    return true;
  }

  override async webSocketClose(socket: WebSocket) {
    const sessionHash = socket.deserializeAttachment();
    if (typeof sessionHash !== "string") return;

    const [tag] = this.ctx.getTags(socket);
    if (!this.openSockets(tag).some((other) => other !== socket)) {
      this.ctx.storage.transactionSync(() => {
        this.ctx.storage.sql.exec(
          "UPDATE seats SET reserved_until = ?, ready = 0 WHERE session_hash = ? AND reserved_until IS NULL",
          Date.now() + RESERVATION_MS,
          sessionHash,
        );
        this.onSeatDisconnected();
      });
    }
    this.broadcastLobby(socket);
    await this.scheduleCleanup();
  }

  override async webSocketError(socket: WebSocket) {
    socket.close(1011, "Connection error");
    await this.webSocketClose(socket);
  }

  override async alarm() {
    const now = Date.now();
    const disconnected = this.reserveDisconnectedSeats(now);
    this.clearExpired(now);
    if (this.finishCountdown(now) || disconnected) this.broadcastLobby();
    await this.scheduleCleanup();
  }

  private reserveDisconnectedSeats(now: number): boolean {
    const sql = this.ctx.storage.sql;
    const connected = sql.exec<Seat>("SELECT * FROM seats WHERE reserved_until IS NULL").toArray();
    const disconnected = connected.filter(({ seat }) => this.openSockets(`seat:${seat}`).length === 0);
    if (disconnected.length > 0) {
      this.ctx.storage.transactionSync(() => {
        for (const { seat } of disconnected) {
          sql.exec("UPDATE seats SET reserved_until = ?, ready = 0 WHERE seat = ?", now + RESERVATION_MS, seat);
        }
        this.onSeatDisconnected();
      });
    }
    return disconnected.length > 0;
  }

  private clearExpired(now: number) {
    const expiredSeat = this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      const latest = sql.exec<{ deadline: number | null }>(
        "SELECT MAX(reserved_until) AS deadline FROM seats WHERE reserved_until <= ?",
        now,
      ).one().deadline;
      if (latest !== null) {
        sql.exec("DELETE FROM seats WHERE reserved_until <= ?", now);
        this.resetMatchState();
        this.expireIfEmpty(latest);
      }
      sql.exec("DELETE FROM room WHERE expires_at <= ?", now);
      return latest !== null;
    });
    if (expiredSeat) this.broadcastLobby();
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
    const sql = this.ctx.storage.sql;
    const deadline = sql.exec<{ deadline: number | null }>(`
      SELECT MIN(deadline) AS deadline FROM (
        SELECT expires_at AS deadline FROM room
        UNION ALL
        SELECT reserved_until FROM seats
        UNION ALL
        SELECT countdown_ends_at FROM room
      )
    `).one().deadline;

    // Keep an alarm while sockets are connected so even an unattended room can recover after a reset.
    const connected = sql.exec("SELECT seat FROM seats WHERE reserved_until IS NULL LIMIT 1").toArray().length > 0;
    const now = Date.now();
    let next = deadline;
    if (connected) {
      const checkAt = scheduled !== null && scheduled > now
        ? Math.min(scheduled, now + SOCKET_CHECK_MS)
        : now + SOCKET_CHECK_MS;
      next = next === null ? checkAt : Math.min(next, checkAt);
    }

    if (next === scheduled) return;
    if (next === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(next);
  }

  private openSockets(tag?: string) {
    return this.ctx.getWebSockets(tag).filter((socket) => socket.readyState === WebSocket.READY_STATE_OPEN);
  }

  private connectedPlayers(exclude?: WebSocket) {
    const lobbySeats = this.ctx.storage.sql.exec<Seat>("SELECT * FROM seats ORDER BY seat").toArray();
    return this.openSockets().filter((socket) => socket !== exclude).flatMap((socket) => {
      const sessionHash = socket.deserializeAttachment();
      const seat = lobbySeats.find((candidate) => candidate.session_hash === sessionHash);
      return seat ? [{ socket, seat }] : [];
    });
  }

  private broadcastLobby(exclude?: WebSocket, joinedSeat?: number) {
    const connected = this.connectedPlayers(exclude);
    const players = connected.map(({ seat }) => ({
      seat: seat.seat,
      characterId: seat.character_id,
      ready: Boolean(seat.ready),
    }));
    const phase = this.lobbyPhase();
    const serverTime = Date.now();
    const snapshot = this.arena?.snapshot();
    const arenaMessage = snapshot && JSON.stringify(snapshot);

    for (const { socket, seat } of connected) {
      const state: LobbyState = { type: "lobby", playerCount: players.length, seat: seat.seat, players, phase, serverTime, joinedSeat };
      socket.send(JSON.stringify(state));
      if (arenaMessage) socket.send(arenaMessage);
    }
  }
}
