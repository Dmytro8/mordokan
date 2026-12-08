import { expect, test, type Page } from "@playwright/test";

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

lobbyTest("obaj gracze mogą anulować start i rozegrać rewanż", async ({ players: { host, guest } }) => {
  await host.getByRole("button", { name: "Postać A" }).click();
  await guest.getByRole("button", { name: "Postać B" }).click();
  await expect(host.getByText(/wybrał: Postać B/)).toBeVisible();
  await expect(guest.getByText(/wybrał: Postać A/)).toBeVisible();

  await host.getByRole("button", { name: "Gotowy", exact: true }).click();
  await expect(guest.getByText("Drugi gracz jest gotowy.")).toBeVisible();
  await expect(host.getByText(/^Start za /)).toBeHidden();
  await guest.getByRole("button", { name: "Gotowy", exact: true }).click();
  await Promise.all([host, guest].map((player) => expect(player.getByText(/^Start za /)).toBeVisible()));
  await guest.getByRole("button", { name: "Cofnij gotowość" }).click();
  await expect(host.getByText("Drugi gracz nie jest gotowy.")).toBeVisible();
  await Promise.all([host, guest].map((player) => expect(player.getByText(/^Start za /)).toBeHidden()));

  await guest.getByRole("button", { name: "Gotowy", exact: true }).click();
  await Promise.all([host, guest].map((player) => expect(player.getByText("Prototypowa walka trwa.")).toBeVisible()));
  await host.getByRole("button", { name: "Zakończ testową walkę" }).click();

  await guest.getByRole("button", { name: "Poproś o rewanż" }).click();
  await expect(host.getByText("Drugi gracz chce rewanżu.")).toBeVisible();
  await expect(host.getByText(/^Rewanż za /)).toBeHidden();
  await host.getByRole("button", { name: "Poproś o rewanż" }).click();
  await Promise.all([host, guest].map((player) => expect(player.getByText(/^Rewanż za /)).toBeVisible()));
  await host.getByRole("button", { name: "Anuluj rewanż" }).click();
  await expect(guest.getByText("Drugi gracz nie poprosił jeszcze o rewanż.")).toBeVisible();
  await Promise.all([host, guest].map((player) => expect(player.getByText(/^Rewanż za /)).toBeHidden()));
  await host.getByRole("button", { name: "Poproś o rewanż" }).click();
  await Promise.all([host, guest].map((player) => expect(player.getByText("Prototypowa walka trwa.")).toBeVisible()));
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
  await host.getByRole("button", { name: "Postać A" }).click();
  await guest.getByRole("button", { name: "Postać B" }).click();
  await expect(host.getByText(/wybrał: Postać B/)).toBeVisible();
  await host.getByRole("button", { name: "Gotowy", exact: true }).click();
  await guest.getByRole("button", { name: "Gotowy", exact: true }).click();

  await expect(host.getByText("Prototypowa walka trwa.")).toBeVisible();
  await expect.poll(() => Boolean(releaseCountdown && releaseFight)).toBe(true);
  releaseCountdown?.();
  await expect(guest.getByText("Rozpoczynanie pojedynku…")).toBeVisible();
  await expect(guest.getByRole("button", { name: "Cofnij gotowość" })).toBeEnabled();
  await guest.getByRole("button", { name: "Cofnij gotowość" }).click();
  releaseFight?.();
  await expect(guest.getByText("Prototypowa walka trwa.")).toBeVisible();
});
