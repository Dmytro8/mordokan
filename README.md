# Mordokan

Przeglądarkowa bijatyka 2D dla dwóch osób w prywatnym pokoju. Szkielet prototypu zawiera podgląd areny i lobby z zaproszeniem przez link.

## Uruchomienie lokalne

Wymagany jest Node.js 22.12 lub nowszy oraz pnpm 12.26.0. Zainstaluj pnpm zgodnie z [oficjalną instrukcją](https://pnpm.io/installation).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Otwórz http://localhost:5173, utwórz pokój i otwórz jego link w drugiej karcie. Pokój mieści dwie osoby. Serwer Colyseusa działa domyślnie na porcie 2567. Jeśli klient ma łączyć się z innym adresem, skopiuj `packages/client/.env.example` do `packages/client/.env.local` i ustaw `VITE_GAME_SERVER_URL`.

## Pakiety

- `packages/client` — React i Vite dla lobby, Phaser dla areny.
- `packages/server` — Node.js i Colyseus, tworzenie pokoi i synchronizacja liczby graczy.
- `packages/shared` — stałe i typy używane przez klienta i serwer.

`pnpm build` buduje wszystkie pakiety, a `pnpm start` uruchamia zbudowany serwer. Pliki klienta do hostowania statycznego są w `packages/client/dist`.

## Następny etap

Dodać reguły walki w czystym TypeScripcie. Serwer będzie wykonywał symulację ze stałym krokiem i rozstrzygał trafienia, bloki i wynik rundy. Klient użyje tej samej logiki do przewidywania ruchu własnej postaci.
