# Ruch i synchronizacja areny

**Status** — zaimplementowano na `feature/arena-movement`. Próba na wdrożeniu jest przed nami. **Zależność** — lobby z `feature/lobby-ready`.

## Zachowanie gracza

- Po wspólnym odliczaniu gracze pojawiają się po przeciwnych stronach areny. Każdy widzi, którą postacią steruje, także gdy obaj wybrali tę samą postać.
- Strzałki w lewo i w prawo poruszają własną postacią po ziemi. Wciśnięcie obu kierunków daje brak ruchu. Krawędzie areny i druga postać zatrzymują ruch.
- Sterowanie działa podczas fazy `fighting`, gdy arena ma fokus. Puszczenie klawisza albo utrata fokusu zeruje kierunek. Instrukcja sterowania jest widoczna przy arenie.
- Po rozłączeniu lub wyjściu jednego z graczy serwer przerywa walkę, a drugi gracz dostaje komunikat i wraca do lobby. Powracający gracz zachowuje miejsce zgodnie z regułami sesji. Nowa walka wymaga ponownej gotowości obu graczy. Przejęcie sesji przez inną kartę z zachowanym połączeniem czyści sterowanie starej karty i przekazuje nowej bieżący stan.

## Implementacja

- Durable Object pokoju inicjalizuje stan areny przy starcie walki i od tego momentu odpowiada za pozycje obu postaci. Symulacja wykonuje 30 kroków na sekundę i publikuje stan co drugi krok. Postać przesuwa się o 8 jednostek na krok. Tempo sprawdzimy na wdrożeniu.
- Po istniejącym WebSockecie klient przesyła kierunek, identyfikator walki i numer wejścia. Serwer wiąże polecenie z miejscem aktywnej sesji i stosuje wyłącznie poprawne, aktualne wejścia. Klient ponawia kierunek co 100 ms podczas przytrzymania. Bez ponowienia kierunek wygasa po 9 krokach symulacji.
- Komunikat ze stanem areny zawiera identyfikator walki, numer kroku oraz pozycje obu postaci przypisane do miejsc. Po przejęciu połączenia serwer wysyła pełny stan. Zmiana walki czyści bufor poprzedniego stanu po stronie klienta.
- Phaser płynnie wyświetla pozycje na podstawie kolejnych stanów serwera. Na tym etapie wystarczy interpolacja. Potrzebę lokalnego przewidywania ruchu ocenimy po próbie przez internet.
- Kontrakty komunikatów trafiają do `packages/shared`. Stan klatki pozostaje w pamięci, a pętla działa tylko podczas walki. Jeśli instancja pokoju utraci stan aktywnej areny, następne obsłużone zdarzenie przerywa tę walkę i przywraca lobby.

## Plan implementacji

1. Zaimplementować krok ruchu na serwerze. Ustalić miejsca startu, prędkość, granice i rozstrzyganie zderzeń obu postaci. Sprawdzić reguły testami symulacji.
2. Podpiąć symulację do `FightRoom`. Tworzyć nowy stan po odliczaniu, zatrzymywać pętlę na końcu walki oraz obsłużyć wyjście, rozłączenie i utratę stanu instancji. Sprawdzić przejścia faz w testach pokoju.
3. Dodać wspólne kontrakty wejścia i stanu areny oraz przesyłanie ich przez istniejący WebSocket. Sprawdzić wygaśnięcie kierunku, odrzucanie starych wejść i przekazanie bieżącego stanu przy przejęciu sesji.
4. Podłączyć klawiaturę i renderowanie w Phaserze. Pokazać przypisanie postaci do gracza, obsłużyć fokus i wyświetlać pozycje obu postaci na podstawie stanów serwera.
5. Przejść test E2E w dwóch kontekstach oraz próbę na wdrożeniu. Sprawdzić reakcję na klawisz, płynność oraz zachowanie po przerwie w dostarczaniu stanów i na tej podstawie dostroić częstotliwości.

## Decyzje i próba na wdrożeniu

- **Zakres ruchu.** Sterowanie odbywa się strzałkami przy fokusie areny. Postacie poruszają się poziomo i blokują się nawzajem.
- **Odpowiedzialność serwera.** Serwer rozstrzyga ruch, a klient stosuje interpolację. Na wdrożeniu porównamy reakcję na klawisz i płynność, żeby ocenić potrzebę lokalnego przewidywania ruchu.
- **Przerwanie walki.** Rzeczywiste rozłączenie przywraca lobby. Przejęcie działającej sesji w drugiej karcie zachowuje walkę i przekazuje bieżący stan, zerując kierunek oraz numer wejścia przejętego miejsca.

## Kryteria akceptacji

- Dwa niezależne konteksty przeglądarki widzą, jak każde miejsce steruje swoją postacią, a po zatrzymaniu obie strony pokazują pozycje zgodne z ostatnim stanem serwera.
- Test symulacji obejmuje granice areny, zderzenie, brak ruchu przy przeciwstawnych kierunkach i wygaśnięcie wejścia. Test pokoju obejmuje odrzucenie wejścia spoza aktywnej walki.
- Utrata fokusu zatrzymuje postać. Po rozłączeniu w trakcie walki gracz, który pozostał w pokoju, wraca do lobby. Nowa karta podczas przejęcia sesji otrzymuje aktualne pozycje.
- Kolejna walka startuje z pozycjami początkowymi i wyzerowanym sterowaniem. Przy opóźnionym dostarczaniu stanów klient nie cofa się do starszego kroku i nie miesza dwóch walk.
