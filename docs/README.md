# Plan rozwoju Mordokana

Celem najbliższych etapów jest grywalny pojedynek 1 na 1 przez link do prywatnego pokoju. Dwie osoby mogą wejść do lobby, wybrać postacie, rozegrać pojedynek i poprosić o rewanż.

## Domknięcie `feature/lobby-ready`

Gałąź `feature/lobby-ready` obejmuje wejście przez zaproszenie, sesje graczy, wybór postaci, gotowość, wspólne odliczanie i przepływ rewanżu. Arena na tym etapie pokazuje dwie statyczne postacie, a koniec walki wywołuje przycisk testowy.

- [ ] Uruchomić `pnpm test`, `pnpm test:e2e` i `pnpm build` dla wersji brancha przeznaczonej do wdrożenia.
- [ ] Na wdrożonej wersji sprawdzić w dwóch oddzielnych profilach utworzenie pokoju, automatyczne wejście z linku, wybór postaci, start i anulowanie odliczania, testowe zakończenie walki i rewanż.
- [ ] Sprawdzić odświeżenie, przejęcie sesji w nowej karcie, odzyskanie miejsca po rozłączeniu w trakcie odliczania oraz wejście kolejnego gracza po zwolnieniu miejsca.

## Mapa prac nad pojedynkiem

```mermaid
flowchart LR
    L["Lobby"] --> A["1. Ruch i synchronizacja"]
    A --> B["2. Atak, trafienia i zdrowie"]
    B --> C["3. Wynik i rewanż"]
```

| Etap i specyfikacja | Gałąź | Co daje graczom |
| --- | --- | --- |
| 1. [Ruch i synchronizacja areny](specs/01-ruch-i-synchronizacja.md) | `feature/arena-movement` | Każdy porusza swoją postacią, a obie przeglądarki pokazują tę samą walkę. |
| 2. [Atak, trafienia i zdrowie](specs/02-atak-trafienia-zdrowie.md) | `feature/arena-combat` | Gracze wyprowadzają ciosy i widzą ten sam stan zdrowia. |
| 3. [Wynik pojedynku i rewanż](specs/03-wynik-i-rewanz.md) | `feature/match-results` | Serwer rozstrzyga pojedynek, pokazuje wynik i pozwala zagrać ponownie. |

Reguły ciosów i wyniku można rozwijać w oddzielnych worktree. Integracja przebiega po kolei: najpierw ataki korzystają z kroków symulacji ruchu, potem wynik korzysta ze zdrowia rozstrzygniętego przez symulację walki. Wspólny odbiór obejmuje cały przepływ od zaproszenia przez rzeczywisty nokaut do rewanżu.

## Dopracowanie specyfikacji przed implementacją

Przechodzimy przez funkcje w kolejności z tabeli, używając skilla `grilling`. W każdej rundzie omawiamy decyzje, których warunki są już ustalone. Do każdego pytania podajemy rekomendację. Odpowiedzi wyznaczają kolejną rundę. Fakty o obecnym kodzie i zachowaniu gry sprawdzamy w repozytorium lub na wdrożeniu.

Po każdej rundzie aktualizujemy specyfikację o uzgodnione zachowanie, kolejność prac i kryteria akceptacji. Zapisujemy też, które parametry pozostają do pomiaru lub dostrojenia, wraz z metodą ich sprawdzenia. Implementację danej funkcji zaczynamy po potwierdzeniu uzgodnionej specyfikacji.

Pierwszą wersję uznamy za gotową, gdy dwie osoby na różnych komputerach rozegrają na wdrożeniu cały pojedynek i rewanż. Podczas tej próby sprawdzimy też płynność ruchu przez internet oraz zużycie zasobów względem celu projektu, czyli utrzymania gry na darmowym planie.
