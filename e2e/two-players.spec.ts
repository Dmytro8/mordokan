import { expect, test, type Locator, type Page } from "@playwright/test";
import { ARENA_WIDTH, START_POSITIONS, type ArenaSnapshot, type ServerMessage } from "../packages/shared/src/index";

const hostConfirmation = "Jesteś w pokoju jako gracz 1.";
const guestConfirmation = "Jesteś w pokoju jako gracz 2.";

const lobbyTest = test.extend<{ players: { host: Page; guest: Page } }>({
  players: async ({ page: host, browser }, use) => {
    const guestContext = await browser.newContext();
    try {
      const guest = await guestContext.newPage();
      await host.goto("/");
      await host.getByRole("button", { name: "Utwórz pokój" }).click();
      await expect(host.getByText(hostConfirmation)).toBeVisible();
      await expect(host.getByText("Czekasz na drugiego gracza.")).toBeVisible();
      const invitation = await host.getByLabel("Link do pokoju").inputValue();

      await guest.goto(invitation);
      await expect(guest.getByText(guestConfirmation)).toBeVisible();
      await expect(host.getByText("Gracz 2 dołączył do pokoju.")).toBeVisible();
      await use({ host, guest });
    } finally {
      await guestContext.close();
    }
  },
});

lobbyTest("gość dołącza przez link, a obaj gracze widzą potwierdzenia", async ({ players: { host, guest } }) => {
  await expect(host.getByText("Gracze: 2/2")).toBeVisible();
  await expect(guest.getByText("Gracze: 2/2")).toBeVisible();

  const joinRequests: string[] = [];
  guest.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith("/join")) joinRequests.push(request.method());
  });
  await guest.reload();
  await expect(guest.getByText(guestConfirmation)).toBeVisible();
  await expect(host.getByText("Gracze: 2/2")).toBeVisible();
  await expect(guest.getByText("Gracze: 2/2")).toBeVisible();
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
  await host.getByRole("button", { name: "Opuść pokój" }).click();
  await expect(guest.getByText("Czekasz na drugiego gracza.")).toBeVisible();

  const context = await browser.newContext();
  try {
    const replacement = await context.newPage();
    await replacement.goto(invitation);
    await expect(replacement.getByText(hostConfirmation)).toBeVisible();
    await expect(guest.getByText("Gracz 1 dołączył do pokoju.")).toBeVisible();
    await expect(replacement.getByText("Gracz 2 dołączył do pokoju.")).toBeHidden();
  } finally {
    await context.close();
  }
});

lobbyTest("spóźniona wiadomość o odliczaniu nie włącza ponownie anulowania", async ({ players: { host, guest } }) => {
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
  await expect(guest.getByRole("button", { name: "Cofnij gotowość" })).toBeDisabled();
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
  const timer = (page: Page) => page.getByRole("timer", { name: "Czas rundy" });
  await Promise.all([host, guest].map((page) => expect(timer(page)).toHaveText("59 s")));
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
  await expect(timer(host)).toBeHidden();
  await Promise.all([host, guest].map(async (page) => {
    const canvas = page.getByRole("group", { name: "Sterowanie areną" }).locator("canvas");
    const knockoutColors = [[0xf1, 0x68, 0x61], [0x68, 0x71, 0x80]];
    await expect.poll(async () => {
      const positions = await renderedPositions(canvas, knockoutColors);
      return positions.map((x, index) => x !== null && Math.abs(x - final.positions[index]) < 3);
    }).toEqual([true, true]);
  }));

  const hostCanvas = host.getByRole("group", { name: "Sterowanie areną" }).locator("canvas");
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
  await Promise.all([host, guest].map((page) => expect(timer(page)).toHaveText("60 s")));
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

async function renderedPositions(canvas: Locator, colors = [[0xf1, 0x68, 0x61], [0x69, 0xc6, 0xd6]]) {
  const screenshot = await canvas.screenshot({ scale: "css" });
  return canvas.page().evaluate(async ({ png, width, colors }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();

    const imageCanvas = document.createElement("canvas");
    imageCanvas.width = image.naturalWidth;
    imageCanvas.height = image.naturalHeight;
    const context = imageCanvas.getContext("2d");
    if (!context) throw new Error("Could not read arena screenshot");
    context.drawImage(image, 0, 0);

    // The local outline leaves a narrow band of solid color at fractional canvas scales.
    const top = Math.floor(imageCanvas.height * 367 / 520);
    const bottom = Math.ceil(imageCanvas.height * 371 / 520);
    const pixels = context.getImageData(0, top, imageCanvas.width, bottom - top).data;
    return colors.map(([red, green, blue]) => {
      let longestStart = 0;
      let longestLength = 0;
      for (let row = 0; row < bottom - top; row++) {
        let runStart = 0;
        for (let x = 0; x < imageCanvas.width; x++) {
          const index = (row * imageCanvas.width + x) * 4;
          if (pixels[index] !== red || pixels[index + 1] !== green || pixels[index + 2] !== blue) {
            runStart = x + 1;
            continue;
          }
          const length = x - runStart + 1;
          if (length > longestLength) {
            longestStart = runStart;
            longestLength = length;
          }
        }
      }
      return longestLength >= 8 ? (longestStart + longestLength / 2) * width / imageCanvas.width : null;
    });
  }, { png: screenshot.toString("base64"), width: ARENA_WIDTH, colors });
}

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
  await host.keyboard.down("ArrowRight");
  await expect.poll(() => guestState()?.positions[0] ?? 0).toBeGreaterThan(350);
  await host.getByRole("button", { name: "Opuść pokój" }).focus();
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

  for (const [player, arena] of [["host", hostArena], ["guest", guestArena]] as const) {
    await expect.poll(async () => {
      const positions = await renderedPositions(arena.locator("canvas"));
      return positions.map((x, index) => x !== null && Math.abs(x - settled.positions[index]) < 3);
    }, { message: `${player} sees both fighters at the server positions` }).toEqual([true, true]);
  }

  const takeover = await host.context().newPage();
  const takeoverState = watchArena(takeover);
  await takeover.goto(host.url());
  await expect(host.getByText("Pokój jest otwarty w innej karcie.")).toBeVisible();
  await expect.poll(() => takeoverState()?.positions[0]).toBe(stopped);
  expect(takeoverState()?.matchId).toBe(matchId);
  await expect(guest.getByText("Walka trwa.")).toBeVisible();
  await takeover.close();

  await expect(guest.getByText(/^Walka została przerwana/)).toBeVisible();
  await host.getByRole("button", { name: "Przejmij połączenie" }).click();
  await readyBoth();
  await expect.poll(() => guestState()?.matchId).not.toBe(matchId);
  expect(guestState()?.positions).toEqual([250, 710]);
});
