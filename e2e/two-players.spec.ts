import { expect, test, type Page } from "@playwright/test";
import { START_POSITIONS, type ArenaSnapshot, type ServerMessage } from "../packages/shared/src/index";

const hostConfirmation = "You are player 1.";
const guestConfirmation = "You are player 2.";

const lobbyTest = test.extend<{ players: { host: Page; guest: Page } }>({
  players: async ({ page: host, browser }, use) => {
    const guestContext = await browser.newContext();
    try {
      const guest = await guestContext.newPage();
      await host.goto("/");
      await host.getByRole("button", { name: "Create a room" }).click();
      await expect(host.getByText(hostConfirmation)).toBeVisible();
      await expect(host.getByText("Czekasz na drugiego gracza.")).toBeVisible();
      const invitation = await host.getByLabel("Link do pokoju").inputValue();

      await guest.goto(invitation);
      await expect(guest.getByText(guestConfirmation)).toBeVisible();
      await expect(host.getByText("Player 2 joined the room.")).toBeVisible();
      await use({ host, guest });
    } finally {
      await guestContext.close();
    }
  },
});

lobbyTest("gość dołącza przez link, a obaj gracze widzą potwierdzenia", async ({ players: { host, guest } }) => {
  await expect(host.getByText("Players: 2/2")).toBeVisible();
  await expect(guest.getByText("Players: 2/2")).toBeVisible();

  const joinRequests: string[] = [];
  guest.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith("/join")) joinRequests.push(request.method());
  });
  await guest.reload();
  await expect(guest.getByText(guestConfirmation)).toBeVisible();
  await expect(host.getByText("Players: 2/2")).toBeVisible();
  await expect(guest.getByText("Players: 2/2")).toBeVisible();
  expect(joinRequests).toEqual([]);
});

lobbyTest("obaj gracze mogą anulować odliczanie przed pierwszą walką", async ({ players: { host, guest } }) => {
  await host.getByRole("button", { name: "Cinder" }).click();
  await guest.getByRole("button", { name: "Rime" }).click();
  await expect(host.getByText(/wybrał: Rime/)).toBeVisible();
  await expect(guest.getByText(/wybrał: Cinder/)).toBeVisible();

  await host.getByRole("button", { name: "Gotowy", exact: true }).click();
  await expect(guest.getByText("Drugi gracz jest gotowy.")).toBeVisible();
  await expect(host.getByText(/^Start za /)).toBeHidden();
  await guest.getByRole("button", { name: "Gotowy", exact: true }).click();
  await Promise.all([host, guest].map((player) => expect(player.getByText(/^Start za /)).toBeVisible()));
  await guest.getByRole("button", { name: "Cofnij gotowość" }).click();
  await expect(host.getByText("Drugi gracz nie jest gotowy.")).toBeVisible();
  await Promise.all([host, guest].map((player) => expect(player.getByText(/^Start za /)).toBeHidden()));

  await guest.getByRole("button", { name: "Gotowy", exact: true }).click();
  await Promise.all([host, guest].map((player) => expect(player.getByText("Walka trwa.")).toBeVisible()));
});

lobbyTest("gracz na miejscu 2 widzi potwierdzenie, gdy ktoś przejmuje zwolnione miejsce 1", async ({
  players: { host, guest }, browser,
}) => {
  const invitation = await host.getByLabel("Link do pokoju").inputValue();
  await host.getByRole("button", { name: "Leave room" }).click();
  await expect(guest.getByText("Czekasz na drugiego gracza.")).toBeVisible();

  const context = await browser.newContext();
  try {
    const replacement = await context.newPage();
    await replacement.goto(invitation);
    await expect(replacement.getByText(hostConfirmation)).toBeVisible();
    await expect(guest.getByText("Player 1 joined the room.")).toBeVisible();
    await expect(replacement.getByText("Player 2 joined the room.")).toBeHidden();
  } finally {
    await context.close();
  }
});

lobbyTest("serwer rozstrzyga anulowanie przy spóźnionej wiadomości o odliczaniu", async ({ players: { host, guest } }) => {
  let releaseCountdown: (() => void) | undefined;
  let releaseFight: (() => void) | undefined;
  await guest.routeWebSocket(/\/api\/rooms\//, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((data) => {
      const message = JSON.parse(String(data));
      if (message.phase?.kind === "countdown") releaseCountdown = () => socket.send(data);
      else if (message.phase?.kind === "fighting") releaseFight = () => socket.send(data);
      else socket.send(data);
    });
  });
  await guest.reload();
  await expect(guest.getByText(guestConfirmation)).toBeVisible();
  await host.getByRole("button", { name: "Cinder" }).click();
  await guest.getByRole("button", { name: "Rime" }).click();
  await expect(host.getByText(/wybrał: Rime/)).toBeVisible();
  await host.getByRole("button", { name: "Gotowy", exact: true }).click();
  await guest.getByRole("button", { name: "Gotowy", exact: true }).click();

  await expect(host.getByText("Walka trwa.")).toBeVisible();
  await expect.poll(() => Boolean(releaseCountdown && releaseFight)).toBe(true);
  releaseCountdown?.();
  await expect(guest.getByText("Rozpoczynanie pojedynku…")).toBeVisible();
  await expect(guest.getByRole("button", { name: "Cofnij gotowość" })).toBeEnabled();
  await guest.getByRole("button", { name: "Cofnij gotowość" }).click();
  releaseFight?.();
  await expect(guest.getByText("Walka trwa.")).toBeVisible();
});

function watchArena(page: Page) {
  let latest: ArenaSnapshot | undefined;
  page.on("websocket", (socket) => {
    if (!new URL(socket.url()).pathname.startsWith("/api/rooms/")) return;
    socket.on("framereceived", ({ payload }) => {
      const message: ServerMessage = JSON.parse(String(payload));
      if (message.type === "arena") latest = message;
    });
  });
  return () => latest;
}

lobbyTest("nokaut rozstrzyga pojedynek, a rewanż przywraca stan początkowy", async ({
  players: { host, guest },
}) => {
  // This scenario includes three countdowns, two reloads, and screenshots in both contexts.
  test.setTimeout(45_000);
  const hostState = watchArena(host);
  const guestState = watchArena(guest);
  await Promise.all([host.reload(), guest.reload()]);
  await host.getByRole("button", { name: "Cinder" }).click();
  await guest.getByRole("button", { name: "Rime" }).click();
  await host.getByRole("button", { name: "Gotowy", exact: true }).click();
  await guest.getByRole("button", { name: "Gotowy", exact: true }).click();

  async function expectGuestHealth(value: number) {
    await Promise.all([host, guest].map((page) =>
      expect(page.getByRole("progressbar", { name: "Zdrowie gracza 2" })).toHaveAttribute("value", String(value)),
    ));
  }

  await expectGuestHealth(100);
  const arena = host.getByRole("group", { name: "Sterowanie areną" });
  await arena.click();
  await host.keyboard.press("j");
  await expect.poll(() => guestState()?.fighters[0].attackPhase, { intervals: [25] }).toBe("windup");
  await expect.poll(() => guestState()?.fighters[0].attackPhase).toBe("ready");
  await expectGuestHealth(100);

  await host.keyboard.down("ArrowRight");
  await expect.poll(() => {
    const snapshot = guestState();
    return snapshot ? snapshot.positions[1] - snapshot.positions[0] : Infinity;
  }).toBeLessThanOrEqual(60);
  await host.keyboard.up("ArrowRight");

  await host.keyboard.down("j");
  await expectGuestHealth(80);
  expect(hostState()?.fighters[1].lastHitTick).toBe(guestState()?.fighters[1].lastHitTick);
  await expect.poll(() => guestState()?.fighters[0].attackPhase).toBe("ready");
  const tickBeforeRepeat = guestState()!.tick;
  await host.keyboard.down("j");
  await expect.poll(() => guestState()!.tick).toBeGreaterThan(tickBeforeRepeat + 6);
  await expectGuestHealth(80);
  await host.keyboard.up("j");

  for (const health of [60, 40, 20, 0]) {
    await host.keyboard.press("j");
    await expectGuestHealth(health);
    if (health > 0) await expect.poll(() => guestState()?.fighters[0].attackPhase).toBe("ready");
  }

  const final = guestState();
  if (!final) throw new Error("Missing final arena state");
  expect(final.fighters[1].lastHitTick).toBe(final.tick);
  const result = (page: Page) => page.getByRole("region", { name: "Wynik pojedynku" });
  await expect(result(host).getByRole("heading", { name: "Wygrana" })).toBeVisible();
  await expect(result(guest).getByRole("heading", { name: "Przegrana" })).toBeVisible();
  await Promise.all([host, guest].map((page) => expect(result(page).getByText("Nokaut", { exact: true })).toBeVisible()));
  const hostCanvas = host.getByRole("group", { name: "Sterowanie areną" }).locator("canvas");
  // The final contact and hit flash finish after the result arrives.
  await host.waitForTimeout(300);
  const finishedScene = await hostCanvas.screenshot();
  await guest.getByRole("button", { name: "Cinder" }).click();
  await expect(host.getByText("Drugi gracz wybrał: Cinder.")).toBeVisible();
  expect((await hostCanvas.screenshot()).equals(finishedScene)).toBe(true);

  let guestClockSynchronized = false;
  await guest.routeWebSocket(/\/api\/rooms\//, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((data) => {
      if (JSON.parse(String(data)).type === "sync-clock") {
        setTimeout(() => server.send(data), 1500);
      } else {
        server.send(data);
      }
    });
    server.onMessage((data) => {
      if (JSON.parse(String(data)).type === "clock") guestClockSynchronized = true;
      socket.send(data);
    });
  });
  await guest.reload();
  await expect(result(guest).getByRole("heading", { name: "Przegrana" })).toBeVisible();
  await expect.poll(() => guestClockSynchronized).toBe(true);
  await expectGuestHealth(0);
  await guest.getByRole("button", { name: "Poproś o rewanż" }).click();
  await expect(host.getByText("Drugi gracz chce rewanżu.")).toBeVisible();
  await expect(host.getByText(/^Rewanż za /)).toBeHidden();
  await host.getByRole("button", { name: "Poproś o rewanż" }).click();
  await Promise.all([host, guest].map((page) => expect(page.getByText(/^Rewanż za /)).toBeVisible()));
  await expect(guest.getByText("Rozpoczynanie pojedynku…")).toBeVisible();
  const cancelRematch = guest.getByRole("button", { name: "Anuluj rewanż" });
  expect(await cancelRematch.isEnabled()).toBe(true);
  await cancelRematch.click();
  await expect(host.getByText("Drugi gracz nie poprosił jeszcze o rewanż.")).toBeVisible();
  await Promise.all([host, guest].map((page) => expect(result(page)).toBeVisible()));
  await Promise.all([host, guest].map((page) => expect(page.getByText(/^Rewanż za /)).toBeHidden()));

  await guest.getByRole("button", { name: "Poproś o rewanż" }).click();
  await Promise.all([host, guest].map((page) => expect(result(page)).toBeHidden()));
  await expect.poll(() => guestState()?.matchId).not.toBe(final.matchId);
  await expectGuestHealth(100);
  for (const snapshot of [hostState(), guestState()]) {
    expect(snapshot?.positions).toEqual(START_POSITIONS);
    expect(snapshot?.fighters.map(({ health, attackPhase }) => ({ health, attackPhase }))).toEqual([
      { health: 100, attackPhase: "ready" }, { health: 100, attackPhase: "ready" },
    ]);
  }
});

lobbyTest("ruch obu graczy jest wspólny, a przejęcie i rozłączenie zachowują reguły pokoju", async ({
  players: { host, guest },
}) => {
  const hostState = watchArena(host);
  const guestState = watchArena(guest);
  await Promise.all([host.reload(), guest.reload()]);
  await host.getByRole("button", { name: "Cinder" }).click();
  await guest.getByRole("button", { name: "Cinder" }).click();

  async function readyBoth() {
    for (const player of [host, guest]) {
      await player.getByRole("button", { name: "Gotowy", exact: true }).click();
    }
    await expect(guest.getByText("Walka trwa.")).toBeVisible();
  }

  await readyBoth();
  await expect.poll(() => guestState()?.positions).toEqual([250, 710]);
  const matchId = guestState()?.matchId;

  const hostArena = host.getByRole("group", { name: "Sterowanie areną" });
  await hostArena.click();
  await expect(hostArena).toBeFocused();
  const initialScene = await hostArena.locator("canvas").screenshot();
  await host.keyboard.down("ArrowRight");
  await expect.poll(() => guestState()?.positions[0] ?? 0).toBeGreaterThan(350);
  await host.getByRole("button", { name: "Leave room" }).focus();
  const tickAtBlur = guestState()?.tick ?? 0;
  await expect.poll(() => guestState()?.tick ?? 0).toBeGreaterThan(tickAtBlur + 2);
  const stopped = guestState()?.positions[0];
  await host.keyboard.up("ArrowRight");

  const guestArena = guest.getByRole("group", { name: "Sterowanie areną" });
  await guestArena.focus();
  await guest.keyboard.down("ArrowRight");
  await expect.poll(() => hostState()?.positions[1] ?? 0).toBeGreaterThan(760);
  await guest.keyboard.up("ArrowRight");
  const tickAtRelease = hostState()?.tick ?? 0;
  await expect.poll(() => hostState()?.tick ?? 0).toBeGreaterThan(tickAtRelease + 2);
  const settled = hostState();
  if (!settled) throw new Error("Missing authoritative fighter positions");
  expect(settled.positions[0]).toBe(stopped);
  await expect.poll(() => guestState()?.positions).toEqual(settled.positions);
  expect((await hostArena.locator("canvas").screenshot()).equals(initialScene)).toBe(false);

  const takeover = await host.context().newPage();
  const takeoverState = watchArena(takeover);
  await takeover.goto(host.url());
  await expect(host.getByText("This room is open in another tab.")).toBeVisible();
  await expect.poll(() => takeoverState()?.positions[0]).toBe(stopped);
  expect(takeoverState()?.matchId).toBe(matchId);
  await expect(guest.getByText("Walka trwa.")).toBeVisible();
  await takeover.close();

  await expect(guest.getByText(/^Walka została przerwana/)).toBeVisible();
  await host.getByRole("button", { name: "Take over connection" }).click();
  await readyBoth();
  await expect.poll(() => guestState()?.matchId).not.toBe(matchId);
  expect(guestState()?.positions).toEqual([250, 710]);
});
