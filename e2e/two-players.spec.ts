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

  await guest.reload();
  await expect(guest.getByText(guestConfirmation)).toBeVisible();
  await expect(host.getByText("Gracze: 2/2")).toBeVisible();
  await expect(guest.getByText("Gracze: 2/2")).toBeVisible();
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
  await Promise.all([host, guest].map((player) => expect(player.getByText("Prototypowa walka trwa.")).toBeVisible()));
});
