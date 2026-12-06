# Atak, trafienia i zdrowie

**Status** — zaimplementowano na `feature/arena-combat`. **Zależność** — [ruch i synchronizacja areny](01-ruch-i-synchronizacja.md).

## Zachowanie gracza

- Gracz widzi zdrowie obu postaci. Każda zaczyna ze 100 punktami zdrowia i ma ten sam podstawowy cios pod klawiszem `J`.
- Jedno naciśnięcie wyprowadza jeden cios. Cios ma przygotowanie, aktywny moment trafienia i powrót do gotowości. Do końca tej sekwencji postać pozostaje w miejscu. Przytrzymanie klawisza nie powtarza ataku.
- Cios trafia przeciwnika w zasięgu przed postacią w chwili rozstrzygnięcia. Postać zaczyna zwrócona w stronę przeciwnika, odwraca się po wybraniu kierunku ruchu i zachowuje kierunek od rozpoczęcia ciosu do końca ataku.
- Serwer ocenia ataki z tego samego kroku na podstawie wspólnego stanu po ruchu i przed zadaniem obrażeń, więc oba mogą trafić.
- Obie strony widzą próbę ciosu oraz sygnał trafienia. Pierwszą wersję można pokazać prostą animacją lub zmianą koloru.

## Implementacja

- Klient przekazuje zamiar wykonania ciosu istniejącym połączeniem. Serwer sprawdza fazę walki, identyfikator walki, aktywną sesję oraz gotowość postaci do kolejnego ataku. Ruch i atak korzystają z tej samej osi czasu symulacji.
- Stan areny obejmuje kierunek, zdrowie i etap ataku obu postaci. Potwierdzenie trafienia pozwala klientom odtworzyć efekt raz dla każdego ciosu. Zdrowie ma dolną granicę 0.
- Pierwsza wersja zadaje 20 obrażeń za cios. Zasięg wynosi 80 jednostek włącznie, mierzony między środkami postaci w kierunku, w którym patrzy atakujący. Przy 30 krokach na sekundę przygotowanie trwa 5 kroków, trafienie rozstrzyga się w 1 kroku, a powrót do gotowości trwa 8 kroków.
- Gdy zdrowie jednej z postaci spadnie do zera, symulacja zatrzymuje ruch i ataki. Publikację oficjalnego wyniku i usunięcie testowego zakończenia opisuje [specyfikacja wyniku](03-wynik-i-rewanz.md). W przejściowej wersji przycisk testowy pozwala zamknąć walkę i uruchomić kolejną.

## Proponowany plan implementacji

1. Rozszerzyć symulację o kierunek, zdrowie i etapy jednego ciosu. Przetestować początek ataku, przejścia między etapami, blokadę ruchu i powrót do gotowości.
2. Rozstrzygać trafienia po ruchu w danym kroku. Sprawdzić zasięg i kierunek, zebrać trafienia przed naliczeniem obrażeń i zatrzymać sterowanie po spadku zdrowia do zera. Przetestować chybienie, oba trafienia w jednym kroku oraz granicę zdrowia.
3. Przesłać zamiar ataku i udostępnić klientom stan ataku, zdrowie oraz potwierdzenia trafień. Powiązać zdarzenia z bieżącą walką i sprawdzić, czy powtórzone wejścia nie naliczają obrażeń ponownie.
4. Podłączyć klawisz ataku, paski zdrowia i sygnały ciosu oraz trafienia w obu przeglądarkach.
5. Rozegrać kilka krótkich walk w dwóch przeglądarkach. Zapisać wartości zasięgu, czasu etapów i obrażeń na pierwszą wersję oraz regresje zaobserwowane podczas próby.

## Decyzje do omówienia

- **Zestaw ruchów.** Zacząć od jednego wspólnego ciosu. Po potwierdzeniu zakresu ustalić klawisz, zachowanie podczas ruchu, zasady ponawiania ataku i sygnały widoczne u obu graczy.
- **Rozstrzyganie trafień.** Sprawdzać kierunek i zasięg w aktywnym kroku na wspólnym stanie sprzed obrażeń. Po tej decyzji ustalić dokładny punkt pomiaru zasięgu, przypadki graniczne i interakcję z ruchem przeciwnika.
- **Balans pierwszej wersji.** Po przyjęciu zasad wybrać wartości startowe i warunki próby dla zdrowia, obrażeń, zasięgu i czasu etapów. Wartości końcowe zależą od tempa ruchu z poprzedniej specyfikacji.

## Kryteria akceptacji

- Trafienie z przodu w zasięgu obniża zdrowie dokładnie raz i obie strony widzą tę samą zmianę. Cios poza zasięgiem lub odwrócony od przeciwnika nie obniża zdrowia.
- Przytrzymanie klawisza oraz ponowienie tego samego wejścia nie mnożą ciosów. Kolejna próba w trakcie trwającego ataku nie rozpoczyna nowego.
- Dwa trafienia w tym samym kroku zmniejszają zdrowie obu postaci również wtedy, gdy jeden z ciosów jest nokautujący.
- Po osiągnięciu zera postacie przestają reagować na sterowanie. Następna walka przywraca pełne zdrowie i gotowość do ataku.
