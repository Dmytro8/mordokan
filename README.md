# Mordokan

Przeglądarkowa bijatyka 2D dla dwóch osób w prywatnym pokoju. Prototyp zawiera lobby z zaproszeniem przez link i wspólną arenę do testowania ruchu.

## Uruchomienie lokalne

Wymagany jest Node.js 22.12 lub nowszy oraz pnpm 12.26.0. Zainstaluj pnpm zgodnie z [oficjalną instrukcją](https://pnpm.io/installation).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Otwórz http://localhost:5173 i wybierz „Utwórz pokój”. Gospodarz otrzyma miejsce i link do skopiowania. Otwórz zaproszenie w osobnym profilu lub oknie prywatnym. Gość automatycznie dołączy do pokoju, a obie strony zobaczą potwierdzenie. Jeśli przeglądarka ma zapisaną ważną sesję w tym pokoju, odświeżenie ją wznawia, a otwarcie linku w drugiej karcie przenosi połączenie do tej karty. Po dołączeniu gracze mogą wybrać jedną z dwóch postaci zastępczych i oznaczyć się jako gotowi. Gdy obaj są gotowi, serwer uruchamia wspólne odliczanie. Każdy może cofnąć gotowość, by je przerwać; zmianę postaci i rozłączenie serwer również traktuje jako anulowanie. Po zakończeniu prototypowej walki obaj gracze mogą poprosić o rewanż. Gdy obaj to zrobią, rusza nowe wspólne odliczanie, które każdy z nich może anulować. Po starcie kliknij arenę lub przejdź do niej Tabem i poruszaj swoją postacią strzałkami. Biała obwódka oznacza Twoją postać. Krawędzie areny i druga postać zatrzymują ruch. Rozłączenie w trakcie walki przywraca lobby i wymaga ponownej gotowości. Do testowania rewanżu użyj przycisku „Zakończ testową walkę”. Wybór postaci synchronizuje się w lobby i pozostaje zapisany przy zarezerwowanym miejscu. Po rozłączeniu miejsce czeka 60 sekund. „Opuść pokój” zwalnia je od razu. Automatyczne wznowienie nie przejmuje sesji aktywnej w nowszej karcie. Aktywny pokój ma zaplanowaną kontrolę połączeń raz na minutę. Po nagłym restarcie kontrola uruchamia rezerwację miejsc, które straciły połączenie. Pokój wygasa 15 minut po zwolnieniu ostatniego miejsca. Vite przekazuje żądania HTTP i połączenia WebSocket pod `/api` do lokalnego Workera na porcie 8787. Lokalne uruchomienie nie wymaga konta Cloudflare. Do grania z innego komputera potrzebny będzie dostęp do wdrożonej gry.

## Testy

`pnpm test` uruchamia testy klienta i serwera. Testy E2E działają w Chromium na lokalnym Workerze, którego Playwright uruchamia na porcie 8797.

```sh
pnpm exec playwright install chromium
pnpm test:e2e
```

## Code quality and CI

Run `pnpm lint` for JavaScript, TypeScript, and React Hooks checks. The [coding standards](CODING_STANDARDS.md) describe the client, server, and shared package conventions. GitHub Actions runs lint, the build and TypeScript checks, Vitest, and Playwright on pull requests and pushes to `main`.

## Cloudflare pull request previews

The [preview workflow](.github/workflows/cloudflare-preview.yml) creates a Cloudflare Worker Preview named `pr-<number>` for each pull request from this repository. New pushes update the same URL. Open the **Deploy PR Preview** job summary for the link and use it in two separate browser profiles to test an invitation. Each preview has its own `ROOMS` Durable Object storage. [Cloudflare Worker Preview isolation](https://developers.cloudflare.com/workers/previews/resources/).

Create a GitHub environment named `cloudflare-preview` under **Settings → Environments**. Add `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` as environment secrets. Scope the token to the target account using Cloudflare’s **Edit Cloudflare Workers** template, and set up that account’s `workers.dev` subdomain. Fork pull requests still run the CI checks. [Cloudflare GitHub Actions setup](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/).

## Pakiety

- `packages/client` — React i Vite dla lobby, Phaser dla areny.
- `packages/server` — Cloudflare Worker tworzy identyfikatory pokoi, a każdy pokój działa jako osobny Durable Object i obsługuje maksymalnie dwa WebSockety. Worker zapisuje pokój i pierwsze miejsce w jednej transakcji SQLite. Link zawiera identyfikator pokoju i token zaproszenia we fragmencie URL. Poświadczenie każdego gracza trafia do ciasteczka `HttpOnly` przypisanego do pokoju. W SQLite przechowujemy skróty obu tokenów.
- `packages/shared` — stałe i kontrakty komunikatów używane przez klienta i Workera.

## Wdrożenie i plan Free

`pnpm build` sprawdza typy Workera i przygotowuje frontend. `pnpm deploy` buduje i publikuje Worker wraz z plikami statycznymi. Do pierwszego wdrożenia zaloguj się przez `pnpm --filter @mordokan/server exec wrangler login` i skonfiguruj darmową subdomenę `workers.dev` na swoim koncie.

Projekt używa Durable Objects z backendem SQLite, dostępnym na planie Free. Lobby używa WebSocket Hibernation API, więc otwarty pokój może przejść w stan uśpienia. Przy aktywnej walce pętla symulacji utrzymuje pokój w pamięci. Pętla zatrzymuje się po zakończeniu walki lub rozłączeniu gracza. Cel to 0 zł miesięcznie w granicach limitów planu Free. [Limity i rozliczenia Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/).

## Następny etap

Plan dalszych prac i osobne specyfikacje funkcji znajdują się w [docs/](docs/README.md).
