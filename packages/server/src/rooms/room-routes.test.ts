import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, expect, it } from "vitest";
import { ROOMS_PATH, SESSION_REPLACED, START_POSITIONS, type ArenaSnapshot, type ClientMessage, type CreateRoomResponse, type LobbyState, type ServerMessage } from "@mordokan/shared";

const origin = "https://mordokan.test";
const sockets = new Set<WebSocket>();

function request(path: string, init?: RequestInit): Promise<Response> {
  return exports.default.fetch(new Request(new URL(path, origin), init));
}

function sessionCookie(response: Response) {
  const cookie = response.headers.get("Set-Cookie");
  if (!cookie) throw new Error("Missing session cookie");
  return cookie.split(";")[0];
}

async function createRoom() {
  const response = await request(ROOMS_PATH, { method: "POST" });
  expect(response.status).toBe(201);
  const { roomId, invitePath } = await response.json<CreateRoomResponse>();
  const invite = new URL(invitePath, origin);
  expect(invite.searchParams.get("room")).toBe(roomId);
  const inviteToken = new URLSearchParams(invite.hash.slice(1)).get("invite");
  if (!inviteToken) throw new Error("Missing invite token");
  expect(inviteToken).toMatch(/^[a-f0-9]{64}$/);
  expect(response.headers.get("Set-Cookie")).toContain(`Path=${ROOMS_PATH}/${roomId}; HttpOnly`);
  return { roomId, path: `${ROOMS_PATH}/${roomId}`, inviteToken, hostCookie: sessionCookie(response) };
}

function joinRoom(path: string, inviteToken: string, cookie?: string) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (cookie) headers.set("Cookie", cookie);
  return request(path + "/join", { method: "POST", headers, body: JSON.stringify({ inviteToken }) });
}

async function connect(path: string, cookie: string, connection = crypto.randomUUID(), mode = "takeover", previous?: string) {
  const params = new URLSearchParams({ connection, mode });
  if (previous !== undefined) params.set("previous", previous);
  const reply = await request(`${path}?${params}`, { headers: { Cookie: cookie, Upgrade: "websocket" } });
  expect(reply.status).toBe(101);
  const socket = reply.webSocket;
  if (!socket) throw new Error("Missing WebSocket");
  sockets.add(socket);

  let latest: LobbyState | undefined;
  let latestArena: ArenaSnapshot | undefined;
  let arenaFrameCount = 0;
  socket.addEventListener("message", (event) => {
    const message: ServerMessage = JSON.parse(String(event.data));
    if (message.type === "lobby") latest = message;
    if (message.type === "arena") {
      latestArena = message;
      arenaFrameCount++;
    }
  });
  socket.accept();

  return {
    socket,
    connection,
    get arenaFrameCount() { return arenaFrameCount; },
    get arena() { return latestArena; },
    send(command: ClientMessage) {
      socket.send(JSON.stringify(command));
    },
    async waitFor(predicate: (state: LobbyState) => boolean, timeout = 2000) {
      await expect.poll(() => latest, { interval: 10, timeout }).toSatisfy(
        (state: LobbyState | undefined) => state !== undefined && predicate(state),
      );
      if (!latest) throw new Error("Missing lobby state");
      return latest;
    },
  };
}

afterEach(() => {
  for (const socket of sockets) {
    if (socket.readyState === WebSocket.READY_STATE_OPEN) socket.close(1000);
  }
  sockets.clear();
});

it("restores a knockout saved by the combat branch as an official result", async () => {
  const { roomId, path, inviteToken, hostCookie } = await createRoom();
  const host = await connect(path, hostCookie);
  const guestCookie = sessionCookie(await joinRoom(path, inviteToken));
  const guest = await connect(path, guestCookie);
  await host.waitFor((state) => state.playerCount === 2);
  host.send({ type: "select-character", characterId: "fighter-a" });
  guest.send({ type: "select-character", characterId: "fighter-b" });
  await host.waitFor((state) => state.players.every(({ characterId }) => characterId !== null));
  host.send({ type: "set-ready", ready: true });
  guest.send({ type: "set-ready", ready: true });
  const { phase } = await host.waitFor((state) => state.phase.kind === "fighting", 5000);
  if (phase.kind !== "fighting") throw new Error("Missing match ID");
  const { matchId } = phase;

  let sequence = 0;
  const moveRight = () => host.send({ type: "move", matchId, direction: 1, sequence: ++sequence });
  moveRight();
  const refresh = setInterval(moveRight, 100);
  try {
    await expect.poll(() => guest.arena?.positions[0] ?? 0, { timeout: 4000 }).toBeGreaterThanOrEqual(650);
  } finally {
    clearInterval(refresh);
  }
  host.send({ type: "move", matchId, direction: 0, sequence: ++sequence });
  for (const health of [80, 60, 40, 20, 0]) {
    host.send({ type: "attack", matchId, sequence: ++sequence });
    await expect.poll(() => guest.arena?.fighters[1].health, { interval: 20 }).toBe(health);
    if (health > 0) await expect.poll(() => guest.arena?.fighters[0].attackPhase).toBe("ready");
  }

  const knockout = guest.arena;
  await guest.waitFor((state) => state.phase.kind === "finished");
  const room = env.ROOMS.get(env.ROOMS.idFromString(roomId));
  await runInDurableObject(room, (_instance, { storage }) => {
    storage.sql.exec("UPDATE room SET finished_at = NULL WHERE id = 1");
    storage.sql.exec("ALTER TABLE room DROP COLUMN match_result");
  });
  await evictDurableObject(room);
  const replacement = await connect(path, guestCookie);
  expect((await replacement.waitFor((state) => state.phase.kind === "finished")).phase).toEqual({
    kind: "finished",
    result: { matchId, reason: "knockout", winnerSeat: 1, health: { 1: 100, 2: 0 } },
  });
  await expect.poll(() => replacement.arena).toEqual(knockout);
}, 15000);

it("retries an unacknowledged takeover without displacing a newer tab", async () => {
  const { path, hostCookie } = await createRoom();
  const original = await connect(path, hostCookie);
  await original.waitFor((state) => state.playerCount === 1);
  const session = await request(path + "/session", { headers: { Cookie: hostCookie } });
  const previous = session.headers.get("X-Room-Connection");
  expect(previous).toBe(original.connection);
  if (!previous) throw new Error("Missing session owner");

  const attempt = crypto.randomUUID();
  const recovered = await connect(path, hostCookie, attempt, "takeover", previous);
  await recovered.waitFor((state) => state.playerCount === 1);
  const retry = await connect(path, hostCookie, attempt, "takeover", previous);
  await retry.waitFor((state) => state.playerCount === 1);
  const newer = await connect(path, hostCookie);
  await newer.waitFor((state) => state.playerCount === 1);
  const stale = await connect(path, hostCookie, attempt, "takeover", previous);
  await expect.poll(() => stale.socket.readyState).toBe(WebSocket.READY_STATE_CLOSED);
  expect(newer.socket.readyState).toBe(WebSocket.READY_STATE_OPEN);
});

it("validates the invitation, preserves an existing session and rejects a third player", async () => {
  const { path, inviteToken, hostCookie } = await createRoom();
  expect((await request(path + "/session")).status).toBe(401);
  expect((await request(path + "/session", { headers: { Cookie: hostCookie } })).status).toBe(204);
  expect((await joinRoom(path, "z".repeat(64))).status).toBe(404);
  const wrongToken = (inviteToken[0] === "a" ? "b" : "a") + inviteToken.slice(1);
  expect((await joinRoom(path, wrongToken)).status).toBe(404);

  const guest = await joinRoom(path, inviteToken);
  expect(guest.status).toBe(204);
  const guestCookie = sessionCookie(guest);
  expect(guestCookie).not.toBe(hostCookie);

  expect((await joinRoom(path, inviteToken)).status).toBe(409);
  const renewed = await joinRoom(path, inviteToken, guestCookie);
  expect(renewed.status).toBe(204);
  expect(sessionCookie(renewed)).toBe(guestCookie);
});

it("resumes a disconnected session and prevents an old tab from taking it back", async () => {
  const { path, inviteToken, hostCookie } = await createRoom();
  const host = await connect(path, hostCookie);
  const cookie = sessionCookie(await joinRoom(path, inviteToken));
  const guest = await connect(path, cookie);
  await host.waitFor((state) => state.playerCount === 2);
  guest.send({ type: "select-character", characterId: "fighter-b" });
  const guestHasCharacter = (state: LobbyState) =>
    state.players.some(({ seat, characterId }) => seat === 2 && characterId === "fighter-b");
  await guest.waitFor(guestHasCharacter);

  guest.socket.close(1000);
  await host.waitFor((state) => state.playerCount === 1);
  const resumed = await connect(path, cookie, guest.connection, "resume");
  await resumed.waitFor(guestHasCharacter);

  const closed = new Promise<number>((resolve) => {
    resumed.socket.addEventListener("close", (event) => resolve(event.code), { once: true });
  });
  const newTab = await connect(path, cookie);
  await newTab.waitFor(guestHasCharacter);
  expect(await closed).toBe(SESSION_REPLACED);

  const oldTab = await connect(path, cookie, resumed.connection, "resume");
  await expect.poll(() => oldTab.socket.readyState).toBe(WebSocket.READY_STATE_CLOSED);
  expect(newTab.socket.readyState).toBe(WebSocket.READY_STATE_OPEN);
});

it("shares and restores the knockout result until the rematch starts or a seat is released", async () => {
  const { roomId, path, inviteToken, hostCookie } = await createRoom();
  const host = await connect(path, hostCookie);
  await host.waitFor((state) => state.seat === 1 && state.playerCount === 1);
  const cookie = sessionCookie(await joinRoom(path, inviteToken));
  const guest = await connect(path, cookie);
  await host.waitFor((state) => state.seat === 1 && state.players.some(({ seat }) => seat === 2));
  await guest.waitFor((state) => state.seat === 2 && state.playerCount === 2);

  host.send({ type: "select-character", characterId: "fighter-a" });
  guest.send({ type: "select-character", characterId: "fighter-b" });
  await host.waitFor((state) => state.players.every((player) => player.characterId !== null));

  host.send({ type: "set-ready", ready: true });
  await guest.waitFor((state) => state.phase.kind === "waiting" && state.players.some(({ seat, ready }) => seat === 1 && ready));
  guest.send({ type: "set-ready", ready: true });
  const countdown = await host.waitFor((state) => state.phase.kind === "countdown");
  const guestCountdown = await guest.waitFor((state) => state.phase.kind === "countdown");
  expect(countdown.phase).toMatchObject({ kind: "countdown", rematch: false });
  expect(guestCountdown.phase).toEqual(countdown.phase);

  guest.send({ type: "set-ready", ready: false });
  await host.waitFor((state) => state.phase.kind === "waiting" && state.players.some(({ seat, ready }) => seat === 2 && !ready));
  guest.send({ type: "set-ready", ready: true });
  const [firstFight] = await Promise.all([
    host.waitFor((state) => state.phase.kind === "fighting", 5000),
    guest.waitFor((state) => state.phase.kind === "fighting", 5000),
  ]);

  if (firstFight.phase.kind !== "fighting") throw new Error("Missing match ID");
  const { matchId } = firstFight.phase;
  let sequence = 0;
  const move = setInterval(() => host.send({ type: "move", matchId, direction: 1, sequence: ++sequence }), 80);
  try {
    await expect.poll(() => host.arena ? host.arena.positions[1] - host.arena.positions[0] : Infinity, {
      timeout: 5000,
    }).toBeLessThanOrEqual(60);
  } finally {
    clearInterval(move);
  }
  host.send({ type: "move", matchId, direction: 0, sequence: ++sequence });
  let lastAttack: ClientMessage | undefined;
  for (const health of [80, 60, 40, 20, 0]) {
    lastAttack = { type: "attack", matchId, sequence: ++sequence };
    host.send(lastAttack);
    await expect.poll(() => host.arena?.fighters[1].health).toBe(health);
    if (health > 0) await expect.poll(() => host.arena?.fighters[0].attackPhase).toBe("ready");
  }
  const result = { matchId, reason: "knockout", winnerSeat: 1, health: { 1: 100, 2: 0 } };
  const finishedPhase = { kind: "finished", result };
  for (const player of [host, guest]) {
    const finished = await player.waitFor((state) => state.phase.kind === "finished");
    expect(finished.phase).toEqual(finishedPhase);
    expect(finished.players.every(({ ready }) => !ready)).toBe(true);
  }

  const finishedFrameCount = host.arenaFrameCount;
  if (!lastAttack) throw new Error("Missing attack");
  host.send(lastAttack);
  host.send({ type: "move", matchId, direction: 1, sequence: ++sequence });
  host.send({ type: "set-ready", ready: true });
  const afterReplay = await host.waitFor((state) =>
    state.phase.kind === "finished" && state.players.some(({ seat, ready }) => seat === 1 && ready));
  expect(afterReplay.phase).toEqual(finishedPhase);
  expect(host.arenaFrameCount).toBe(finishedFrameCount);

  const finalFrame = host.arena;
  await evictDurableObject(env.ROOMS.get(env.ROOMS.idFromString(roomId)));
  const newTab = await connect(path, cookie);
  expect((await newTab.waitFor((state) => state.phase.kind === "finished")).phase).toEqual(finishedPhase);
  await expect.poll(() => newTab.arena).toEqual(finalFrame);
  newTab.send({ type: "set-ready", ready: true });
  const rematch = await host.waitFor((state) => state.phase.kind === "countdown");
  expect(rematch.phase).toMatchObject({ kind: "countdown", rematch: true, result });
  expect((await newTab.waitFor((state) => state.phase.kind === "countdown")).phase).toEqual(rematch.phase);
  newTab.send({ type: "set-ready", ready: false });
  expect((await host.waitFor((state) => state.phase.kind === "finished")).phase).toEqual(finishedPhase);

  const guestSession = await request(path + "/leave", { method: "POST", headers: { Cookie: cookie } });
  expect(guestSession.status).toBe(204);
  const reset = await host.waitFor((state) => state.phase.kind === "waiting" && state.playerCount === 1);
  expect(reset.phase).toEqual({ kind: "waiting" });
  expect(reset.players).toEqual([{ seat: 1, characterId: "fighter-a", ready: false }]);
  const replacement = await connect(path, sessionCookie(await joinRoom(path, inviteToken)));
  await replacement.waitFor((state) => state.seat === 2 && state.phase.kind === "waiting");
}, 20000);

it("migrates a finished room without the result column and starts a rematch", async () => {
  const { roomId, path, inviteToken, hostCookie } = await createRoom();
  const room = env.ROOMS.get(env.ROOMS.idFromString(roomId));
  await runInDurableObject(room, (_instance, { storage }) => {
    storage.sql.exec("UPDATE room SET started_at = ?, finished_at = ?", Date.now() - 1000, Date.now());
    storage.sql.exec("ALTER TABLE room DROP COLUMN match_result");
    storage.sql.exec("ALTER TABLE room DROP COLUMN knockout_snapshot");
  });
  await evictDurableObject(room);

  const host = await connect(path, hostCookie);
  const guest = await connect(path, sessionCookie(await joinRoom(path, inviteToken)));
  expect((await host.waitFor((state) => state.playerCount === 2)).phase).toEqual({ kind: "finished" });
  host.send({ type: "select-character", characterId: "fighter-a" });
  guest.send({ type: "select-character", characterId: "fighter-b" });
  await host.waitFor((state) => state.players.every(({ characterId }) => characterId !== null));
  host.send({ type: "set-ready", ready: true });
  guest.send({ type: "set-ready", ready: true });
  expect((await guest.waitFor((state) => state.phase.kind === "countdown")).phase)
    .toMatchObject({ kind: "countdown", rematch: true });
  const [hostFight, guestFight] = await Promise.all(
    [host, guest].map((player) => player.waitFor((state) => state.phase.kind === "fighting", 5000)),
  );
  expect(hostFight.phase).toEqual(guestFight.phase);
  for (const player of [host, guest]) {
    await expect.poll(() => player.arena?.positions).toEqual(START_POSITIONS);
    expect(player.arena?.fighters.map(({ health }) => health)).toEqual([100, 100]);
  }
}, 10000);

it("publishes the lobby reset if a session check expires a reserved seat before the alarm", async () => {
  const { roomId, path, inviteToken, hostCookie } = await createRoom();
  const host = await connect(path, hostCookie);
  const guestCookie = sessionCookie(await joinRoom(path, inviteToken));
  const guest = await connect(path, guestCookie);
  await host.waitFor((state) => state.playerCount === 2);
  host.send({ type: "select-character", characterId: "fighter-a" });
  await host.waitFor((state) => state.players.some(({ seat, characterId }) => seat === 1 && characterId === "fighter-a"));
  host.send({ type: "set-ready", ready: true });
  await host.waitFor((state) => state.players.some(({ seat, ready }) => seat === 1 && ready));
  guest.socket.close(1000);
  await host.waitFor((state) => state.playerCount === 1);

  const room = env.ROOMS.get(env.ROOMS.idFromString(roomId));
  await runInDurableObject(room, (_instance, { storage }) => {
    storage.sql.exec("UPDATE room SET started_at = ?", Date.now());
    storage.sql.exec("UPDATE seats SET reserved_until = ? WHERE seat = 2", Date.now() - 1);
  });
  const session = await request(path + "/session", { headers: { Cookie: guestCookie } });
  expect(session.status).toBe(401);
  await host.waitFor((state) => state.phase.kind === "waiting" && state.playerCount === 1 &&
    state.players.every(({ ready }) => !ready));
});
