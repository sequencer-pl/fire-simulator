# Zadania po przerwie (stan: grudzień 2026)

Lista na powrót do projektu, od najważniejszego. Przed startem przeczytaj
`AGENTS.md` i sprawdź `docs/model.md` §21: dane mogły się zestarzeć.

## 1. Wydajność na produkcji

Pomiar z grudnia 2026:

- plan ścieżki 1 to 225–308 pełnych symulacji (trzy scenariusze),
- trwa ok. 2,3 s lokalnie i 15–16 s na demo (Render free, jeden worker),
- test krachu, dociągany w tle po każdym planie, to drugie takie zapytanie,
- jedna symulacja to ok. 9,6 ms (66 lat, czysty Python).

Opcje od najtańszej:

1. **Płatna instancja Rendera.** Decyzja właściciela, bo kosztuje. Usuwa też
   usypianie instancji po bezczynności.
2. **Test krachu na żądanie zamiast w tle.** Połowa obciążenia na plan,
   kosztem czekania po kliknięciu przełącznika. Decyzja produktowa.
3. **Rozgrzany start solvera celów etapów** (`_solve_stage_targets`): w
   bisekcji wypłaty startować od celów brutto z poprzednich kroków. Próba
   z grudnia 2026 obcięła 25–40% symulacji, ale pokazała, że wewnętrzny
   solver przy granicy wykonalności zależy od punktu startu. Z rozgrzanym
   startem bisekcja znalazła 2857 zł zamiast 2822 zł, a końcowa ewaluacja
   „na zimno” tego nie odtworzyła (budżet spadł do ok. 2100 zł). Wdrożenie
   wymaga, żeby `_bake_realization_targets` i końcowa ewaluacja korzystały
   z celów z bisekcji, oraz przeglądu testów wartości.
4. Mikrooptymalizacje silnika (cache `base_account_key`,
   `YearResult.model_construct`) zmierzone: bez zysku. Nie wracać.

## 2. Plan dla pary

Szczegóły i plan wdrożenia: `docs/adr/0002-household-plan.md`.

## 3. Zgodność zapisów

Demo jest publiczne. Pliki `.sim.json` (`fire-simulation/v2`) zapisane
w czasie przerwy przestaną się otwierać po pierwszej zmianie formatu
(AGENTS §3). Przed pierwszą zmianą schematu po przerwie trzeba zdecydować:
dalej łamiemy zgodność czy dodajemy jedną migrację v2 → v3.

## 4. Kolejność Broker przed OKI inwestycyjnym

Otwarte pytanie z ADR 0001: wymaga przeglądu założeń ROI i opodatkowania.

## 5. Metryka `affordable_monthly` (do przemyślenia)

Kafel „W tym wieku stać Cię na…” usunięty z wyników (grudzień 2026), bo nie
wyjaśniał, skąd wynika różnica względem budżetu planu. Backend nadal liczy
`affordable_monthly` (ścieżka 3, tylko wariant główny bez krachu): to najwyższy
stały budżet, jaki ten sam plan udźwignąłby przy rozwiązanym wieku FIRE.

Pomysł na przyszłość: zamiast osobnego kafla pokazać to jako jedno zdanie przy
odpowiedzi FIRE („Przy tym samym wieku FIRE plan udźwignąłby cel do X zł/mies.”),
liczone spójnie dla scenariuszy (i z krachem) albo pominięte.
