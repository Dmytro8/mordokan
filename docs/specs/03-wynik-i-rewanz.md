# Wynik pojedynku i rewanż

**Status** — propozycja. **Zależność** — [atak, trafienia i zdrowie](02-atak-trafienia-zdrowie.md).

## Zachowanie gracza

- Pojedynek ma jedną rundę. Zegar rusza przy wejściu w fazę walki. Proponowany limit to 60 sekund.
- Spadek zdrowia do zera kończy pojedynek nokautem. Dwa nokauty w jednym kroku kończą się remisem. Jeśli limit czasu minie bez nokautu, wygrywa gracz z większą liczbą punktów zdrowia. Równe zdrowie oznacza remis.
- Przy walce przerwanej rozłączeniem, wyjściem z pokoju lub utratą aktywnego stanu obowiązuje powrót do lobby opisany w [specyfikacji ruchu](01-ruch-i-synchronizacja.md). Taka walka nie daje wygranej żadnemu graczowi.
- Po zakończeniu każdy widzi wynik z własnej perspektywy oraz przyczynę rozstrzygnięcia. Przycisk rewanżu wykorzystuje gotowość obu graczy i wspólne odliczanie. Żądanie rewanżu można wycofać do startu walki.

## Implementacja

- Serwer wyznacza limit czasu na osi symulacji. W kroku, w którym upływa czas, rozstrzyga trafienia przed porównaniem zdrowia.
- Serwer ogłasza jeden wynik na identyfikator walki i zatrzymuje pętlę. Zapis wyniku wraz z przejściem do fazy `finished` pozwala obu klientom zobaczyć to samo rozstrzygnięcie, także po odświeżeniu lub przejęciu sesji przed startem rewanżu.
- Stan wyniku zawiera identyfikator walki, przyczynę rozstrzygnięcia, zwycięskie miejsce lub remis oraz końcowe zdrowie obu miejsc. Nowa walka otrzymuje nowy identyfikator i zaczyna z pełnym zdrowiem, nowym zegarem i pozycjami startowymi. Zwolnienie miejsca resetuje stan walki w pokoju.
- Usuwamy przycisk testowego zakończenia i komendę `end-match`. Poprzedni, zapisany stan `finished` bez wyniku nadal umożliwia rewanż.

## Proponowany plan implementacji

1. Dodać limit czasu i reguły wyniku do symulacji. Przetestować nokaut, podwójny nokaut, porównanie zdrowia po czasie i trafienie w ostatnim kroku.
2. Zapisywać wynik razem z przejściem do fazy `finished` i zatrzymywać pętlę. Udostępnić wynik obu sesjom, również po odświeżeniu i przy odczycie starszego pokoju. Sprawdzić w testach pokoju, kiedy wynik znika i jak działa zwolnienie miejsca.
3. Wyświetlić zegar, wynik z perspektywy gracza oraz przyczynę zakończenia. Podłączyć zapisany wynik do istniejącego przepływu rewanżu i sprawdzić anulowanie odliczania.
4. Usunąć testowe zakończenie oraz zaktualizować testy korzystające z tej ścieżki. Doprowadzić test E2E przez zaproszenie, nokaut i pełny restart stanu w rewanżu.
5. Przejść cały przepływ na wdrożeniu w dwóch przeglądarkach. Sprawdzić wynik obu stron, zgodność zegara, odświeżenie na ekranie wyniku i ponowny start.

## Decyzje do omówienia

- **Format pojedynku.** Zacząć od jednej rundy z limitem 60 sekund. Po ustaleniu formatu doprecyzować pierwszeństwo nokautu przy końcu czasu, remisy i sposób wyświetlania zegara.
- **Dostępność wyniku.** Zachować ostatni wynik w pokoju do startu rewanżu lub zwolnienia miejsca. Po tej decyzji ustalić, co wyświetlać w czasie odliczania, po jego anulowaniu oraz w starszym pokoju bez zapisanego wyniku.
- **Rewanż.** Wykorzystać gotowość obu graczy i wspólne odliczanie. Po potwierdzeniu ustalić, kiedy można zmienić postać i kiedy takie działanie resetuje gotowość.

## Kryteria akceptacji

- Testy symulacji obejmują pojedynczy i podwójny nokaut, zwycięstwo na czas, remis na czas i trafienie w ostatnim kroku.
- Test integracyjny potwierdza, że obie sesje dostają ten sam wynik, ponowione wejście go nie zmienia, a odświeżony klient odzyskuje go przed następną walką.
- Test E2E przechodzi od zaproszenia przez rzeczywisty nokaut do rewanżu. Oczekujący gracz może anulować gotowość podczas odliczania. Po ponownym starcie obie postacie mają stan początkowy.
