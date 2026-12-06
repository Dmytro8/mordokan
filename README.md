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

## Pakiety

- `packages/client` — React i Vite dla lobby, Phaser dla areny.
- `packages/server` — Cloudflare Worker tworzy identyfikatory pokoi, a każdy pokój działa jako osobny Durable Object i obsługuje maksymalnie dwa WebSockety. Worker zapisuje pokój i pierwsze miejsce w jednej transakcji SQLite. Link zawiera identyfikator pokoju i token zaproszenia we fragmencie URL. Poświadczenie każdego gracza trafia do ciasteczka `HttpOnly` przypisanego do pokoju. W SQLite przechowujemy skróty obu tokenów.
- `packages/shared` — stałe i kontrakty komunikatów używane przez klienta i Workera.

## Wdrożenie i plan Free

`pnpm build` sprawdza typy Workera i przygotowuje frontend. `pnpm deploy` buduje i publikuje Worker wraz z plikami statycznymi. Do pierwszego wdrożenia zaloguj się przez `pnpm --filter @mordokan/server exec wrangler login` i skonfiguruj darmową subdomenę `workers.dev` na swoim koncie.

Projekt używa Durable Objects z backendem SQLite, dostępnym na planie Free. Lobby używa WebSocket Hibernation API, więc otwarty pokój może przejść w stan uśpienia. Przy aktywnej walce pętla symulacji utrzymuje pokój w pamięci. Pętla zatrzymuje się po zakończeniu walki lub rozłączeniu gracza. Cel to 0 zł miesięcznie w granicach limitów planu Free. [Limity i rozliczenia Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/).

## Następny etap

Plan dalszych prac i osobne specyfikacje funkcji znajdują się w [docs/](docs/README.md).
