# AGENTS.md — FIRE Simulator

Polski symulator niezależności finansowej. FastAPI + Jinja2 + vanilla JS
(bez bundlera i TypeScriptu), pytest. UI, komunikaty dla użytkownika i README
po polsku; kod (identyfikatory, pliki, klucze danych, komentarze, docstringi)
po angielsku — tam, gdzie ma to sens. Nazwy instrumentów prawnych zostają
(`ike`, `ikze`, `ppk`, `ppe`, `oki`, `oipe`, `zus`, Belka).

**Cel produktu:** pomóc osobie w Polsce zrozumieć, kiedy i za ile może przestać
pracować, przy prawdziwych polskich zasadach (ZUS, PIT, Belka, IKE/IKZE/PPK/OKI)
i z uczciwie pokazaną niepewnością. To narzędzie do myślenia „co, jeśli”, nie
prognoza ani porada. Każda zmiana powinna poprawiać jedno z dwóch: wierność
polskich reguł albo czytelność niepewności.

Ten plik zawiera **zasady pracy z projektem**. Gdzie szukać reszty — §8.

## 1. Współpraca

- Gdy intencja, zakres albo trade-off są niejasne, pytaj przed zmianą kodu.
- Jeśli pomysł użytkownika jest gorszy niż alternatywa, powiedz to wprost
  i zaproponuj lepsze rozwiązanie.
- Większe zmiany planuj przed implementacją; plan zatwierdza użytkownik.
- Nowy mechanizm modelu uzasadniaj proporcjonalnością (§5), nie samą
  poprawnością.
- Reguły prawne (stawki, limity, warunki wypłat) sprawdzaj w tekście ustawy
  albo obwieszczeniu, zanim je zakodujesz. W `docs/model.md` podaj źródło;
  wartości z projektów ustaw oznacz jako projekcję. Nie zgaduj przepisów
  z pamięci.

## 2. Workflow i testy

Pierwsze uruchomienie: `make setup` (Python + harness jsdom), a dla testów
wizualnych jednorazowo `make visual-setup` (Playwright + Chromium).

Trzy poziomy:

1. **Proste / kosmetyczne** — copy, tooltipy, domyślne wartości w UI, CSS bez
   zmiany logiki. Wystarczy `node --check` dla zmienionego JS,
   `git diff --check` i ręczne sprawdzenie, jeśli zmiana jest wizualna.
2. **Większe** — logika, model, podatki, API, refactor, współdzielone
   komponenty CSS. `make check-fast` (lint, mypy, jsdom, szybki pytest)
   + dotknięte specyfikacje Playwright.
3. **Przed push/deploy** — zawsze `make check` (pełny pytest + jsdom + visual).
   Przy świadomej zmianie wyglądu: `make visual-baseline`, przejrzyj diff
   baseline'ów, potem `make check`.

`make check` to gate przed pushem, nie pętla developerska. Budżety
orientacyjne: `check-fast` < 30 s, pełny pytest < 45 s, visual < 2 min.
Przekroczenie to sygnał do optymalizacji testów albo kodu.

Zasady testów:

- Zachowanie, które jest ważne, pokryj testem — nie opisuj go w dokumentacji.
- Testy planera wołają `plan(..., scenarios=False)`, chyba że testują same
  scenariusze. Integracje solvera/API oznaczaj `@pytest.mark.slow`.
- Testy wizualne: tylko gdy regresji nie złapie unit ani jsdom. Bez
  testowania dokładnego copy. Testy mobilne tylko w projekcie mobile.
- Jeśli test nie dotyczy przejścia przez kreator, używaj fixture/API zamiast
  klikania kroków. Fixture planu Asystenta odświeża `make visual-fixtures`.
- Plan startuje w bieżącym roku, a domyślny preset zależy od daty. Testy
  i serwer Playwrighta przypinają rok (`FIRE_CURRENT_YEAR`); test zależny od
  roku ustawia go sam (`monkeypatch.setenv`).

CI na pushu jest backstopem, nie zamiennikiem lokalnego gate'u.

| Cel | Komenda |
| --- | --- |
| instalacja | `make setup`, `make visual-setup` |
| serwer dev | `make dev` |
| szybki gate | `make check-fast` |
| pełny gate | `make check` |
| testy | `make test`, `make test-fast`, `make harness-jsdom`, `make visual` |
| reprezentatywne scenariusze kreatora | `make scenarios` |
| baseline'y i fixture'y | `make visual-baseline`, `make visual-fixtures` |
| jakość | `make lint`, `make typecheck`, `make format` |

## 3. Architektura

```
app/simulation/   model
  engine/           silnik rok po roku; moduły w kolejności zależności:
    state.py          SimulationState, walidacja wejścia, init
    tax.py            podatki wypłat (PIT, Belka, IKZE), OKI, podatek na wyjściu
    pension.py        PPK/PPE, ulga i wcześniejszy zwrot IKZE
    accounts.py       lokaty (podatek co okres), wzrost poza etapami
    stages.py         rok aktywnych etapów: wpłaty, wypłaty, nieruchomości
    events.py         krachy i zdarzenia gotówkowe
    plan_warnings.py  ostrzeżenia planu
    run.py            simulate(): pętla lat i złożenie wyniku
  zus.py            kapitał ZUS, konwersja na emeryturę (tablica_sdtz.py)
  salary.py         pensja brutto/netto, etat i B2B
  cashflow.py       wspólny dochód netto i budżet na życie
  summary.py        metryki wyników (ResultSummary) — jedyne źródło definicji
  longevity.py      domyślny horyzont planu (tablica GUS + przeżycie)
  config.py         stawki, limity, ROI, presety, scenariusze, profile ryzyka
  schemas.py        walidacja wejścia symulacji (twarde granice)
  optimizer.py      warianty wieku ZUS nad planem Asystenta
  planner/          Asystent; moduły w kolejności zależności:
    models.py         odpowiedzi kreatora i DTO wyników
    allocation.py     config scenariusza, ROI kont, sugestia alokacji
    stages.py         build_stages: odpowiedzi → etapy
    projection.py     metryki faz, wykresy
    solvers.py        cel budżetu, maks. wypłata, oszczędności, wiek FIRE
    crash.py          test krachu gotowego planu (jedna symulacja)
    scenarios.py      plan(): trzy scenariusze rynkowe
app/core/         helpery: podatek, PMT, ROI, inflacja
app/web/          FastAPI: routes.py, limits.py (rate limiting),
                  field_metadata.py (opisy kont i pól Symulatora)
static/js, static/css, app/templates/   front (system wizualny: DESIGN.md)
qa/jsdom, qa/visual   harness JS i Playwright
```

Front:

- Asystent: `wizard-state.js` → `wizard-steps.js` → `wizard-answers.js` →
  `wizard-allocation.js` → `wizard-plan.js` → `wizard-assumptions.js` →
  `wizard.js` (zdarzenia i start, ładowany ostatni). Wspólny stan to globalne
  `let`/`const` z `wizard-state.js`. Harness jsdom ładuje skrypty w kolejności z
  `base.html` i `wizard.html`.
- Symulator: `simulator.js`, `sim-stages.js`, `sim-cards.js`,
  `sim-metadata.js`, `sim-events.js` (karty zdarzeń na liście etapów).
  Porównywarka: `compare.js`.
- Wyniki są wspólne dla Asystenta i Symulatora: `results-*.js` i
  `results.css`. Nie duplikuj ich renderowania w widokach.
- Wspólne helpery przez `window.*`: `helpers.js`, `icons.js`, `controls.js`,
  `sim-utils.js`, `hint-loader.js` (loader długich obliczeń z podpowiedziami).

Zasady:

- Aplikacja jest **bezstanowa**: brak bazy, logowania i sesji. Konfiguracja
  i presety żyją w `localStorage` (`fire.config`, `fire.presets`); plany to
  pliki `.sim.json` (schema `fire-simulation/v2`), konfiguracje `.config.json`
  (`fire-config/v2`). Stare gołe JSON-y są odrzucane.
- **Przed produkcją nie trzymamy zgodności wstecznej.** Zmiana formatu podbija
  wersję schematu, a stare zapisy są odrzucane. Nie dodawaj aliasów, migracji
  ani backfilli; istniejące usuwaj przy okazji.
- Twarde granice wejścia waliduje `schemas.py` (albo modele w
  `planner/models.py`), nie route'y.
- Ciężkie endpointy przechodzą przez `check_limit` z `app/web/limits.py`.
- Nowe pliki JS/CSS dołączaj z `?v={{ version }}`.
- Front nie liczy metryk wyników ani reguł modelu — czyta gotowe wartości
  z API. Dane modelu (tablice, stawki) trzymamy tylko w backendzie.
- `max_age` to górny limit symulacji. Etapy mogą wystawać dalej (np. ZUS do
  100 r.ż.), ale symulacja nie wychodzi poza ostatni etap ani `max_age`.

## 4. Niezmienniki modelu

Nie zmieniaj ich bez uzgodnienia. Szczegóły i uzasadnienia: `docs/model.md`.

- **ROI jest realne, brutto, przed podatkiem, wszędzie.** Podatek nalicza
  silnik według `AccountRules`. Gotówka ma ROI = `-inflacja`.
- **Inflacja wchodzi tylko w miejsca modelu**: Belka od nominalnego zysku,
  lokata, erozja gotówki, waloryzacja ZUS, realna wartość progów PIT. Nie
  dodawaj jej do wzrostu kont ani PMT.
- **Scenariusze to delty rynkowe** (inflacja, ROI, waloryzacja ZUS) względem
  globalnego configu. Nie wkładaj do nich założeń o polityce fiskalnej
  (np. indeksacji progów).
- **Dwa typy etapów:** `accumulation` i `withdrawal`. Edytor używa PMT,
  Asystent — stałego celu budżetu na życie; nie mieszaj trybów. ZUS liczy
  silnik, a etap ZUS zawiera tylko konto `zus`.
- **Klucze kont są stałe** (`broker`, `cash`, `ike`, ...); dla instancji
  (`deposit:2`) używaj `base_account_key`.
- **Wartości liczbowe** (stawki, limity, ROI) pobieraj z
  `TaxConfig`/`Limits`/`AccountRules`. Nie powtarzaj ich w logice, copy UI
  ani dokumentacji — tooltip z liczbą generuj z configu.

## 5. Proporcjonalność modelu

Złożoność musi zarobić na swoje utrzymanie. Przy zmianie modelu pytaj nie tylko
„czy to jest poprawne?”, ale też **„czy to zmienia odpowiedź bardziej niż szum
założeń?”**. Model jest deterministyczny i stoi na zgadywanych parametrach (ROI,
inflacja, horyzont, długowieczność), więc precyzja poniżej ich rozrzutu jest
pozorna.

- **Punkt odniesienia:** ROI ±0,5 pp przesuwa wynik o kilka procent w 20–30
  lat. Mechanizm o mniejszym wpływie zwykle nie jest wart własnej gałęzi.
  Decyduje wpływ razem z kosztem.
- **Koszt to nie tylko linie:** stany, warianty, pełne przeliczenia na żądanie
  i powierzchnia testów. Wariant strategii mnoży się przez scenariusze.
- **Kiedy mimo wszystko modelować:** gdy mechanizm (1) zmienia wynik powyżej
  szumu, (2) jest decyzją użytkownika, którą musi móc wyrazić, albo (3) jest
  tanim realizmem prawnym, dla którego ten produkt istnieje. Błąd prawny
  poprawiamy zawsze, nawet gdy jego wpływ jest mały.
- **Marginalne modeluj generycznie albo pomiń** i opisz pominięcie w
  `docs/model.md`. Nie dodawaj przełącznika „dla dokładności”.
- **Najpierw zmierz ablację** na 2–3 profilach: suma wypłat, majątek końcowy,
  wiek FIRE, z wrażliwością na ROI ±0,5 pp, inflację ±0,5 pp, horyzont ±2 lata.
  W opisie zmiany podaj rząd wielkości.
- **Usuwaj wariant, nie dodawaj flagę.** Martwe gałęzie i nieużywane pola
  usuwaj przy okazji.

Sygnały złego kierunku: drugi solver nad symulatorem, N wariantów
przeliczających cały plan, stan per instancja konta rozsiany po plikach, ta sama
reguła w dwóch ścieżkach, wartości z `config.py` powtórzone w copy UI.

## 6. Konwencje kodu

- Python: pełne adnotacje typów (`mypy --strict` dla całego `app/`), pydantic
  dla DTO, bez zbędnych komentarzy. Pakiety eksportują tylko publiczne API
  (`__all__`); testy importują funkcje wewnętrzne z podmodułów.
  Plik modułu powyżej ~1000 linii to sygnał do podziału według
  odpowiedzialności.
- JS: bez frameworków, nazwane funkcje, prefiks modułu (`wz*` w Asystencie).
  Zmienione pliki sprawdzaj `node --check`.
- CSS: `tokens.css` → `base.css` → `components.css` → arkusz strony. Szczegóły
  w `DESIGN.md`.
- Nowe pola liczbowe: `numControlsHtml` + `initNumControls`.
- Daty bez sekund (`fmtDateTime`), kwoty przez `fmtMoney`; normalizuj `-0`.

## 7. UI

Zasady wyglądu, komponenty, wzorce interakcji, dostępność i słowniczek są
w `DESIGN.md` — czytaj go przed każdą zmianą UI. Pięć reguł, które łamie
się najczęściej:

- widoczny tekst jest krótki; mechanika i wyliczenia idą do `.tip`,
- tylko istniejące komponenty i tokeny, bez nowych kolorów i rozmiarów,
- copy zgodne ze słowniczkiem (DESIGN §7), bez synonimów,
- **precyzja zdania.** Każde zdanie ma mieć jasny podmiot i orzeczenie. Nie
  skracaj do konstrukcji, w których trzeba się domyślać, co istnieje, kto co
  robi albo gdzie. Krótki tekst to nie urwane zdanie: jeśli notatka nie mówi
  wprost, co jest i gdzie, przepisz ją na pełne zdanie.
- **sprawczość.** Czynność wykonuje człowiek albo instytucja, która naprawdę
  może ją wykonać — nie przedmiot, pieniądze ani parametr. Zamiast „pensja
  wyznacza składki” pisz „od pensji liczymy składki”; zamiast „portfel
  wypłaca” — „wypłacasz z portfela”. Plan i Asystent mogą liczyć i doliczać,
  ZUS wypłaca, pracodawca i państwo dopłacają. Relacje opisuj przez „zależy
  od” albo „na podstawie X liczymy Y”.

## 8. Źródła prawdy

| Co | Gdzie |
| --- | --- |
| zasady pracy, architektura, proporcjonalność | `AGENTS.md` |
| system wizualny, komponenty, słowniczek | `DESIGN.md` |
| założenia, reguły prawne, ograniczenia modelu | `docs/model.md` |
| wartości (stawki, limity, ROI, scenariusze) | `app/simulation/config.py` |
| konkretne zachowanie | testy |
| opis projektu dla czytelnika GitHuba | `README.md` |
| otwarte zadania | `docs/tasks/` |
| decyzje architektoniczne | `docs/adr/` |

Nie duplikuj wartości między tymi plikami. Zmiana globalnej reguły →
`AGENTS.md`/`DESIGN.md`; zmiana zachowania → kod, testy, `docs/model.md`.

## 9. Git i deploy

- Praca na branchach; merge do `main` fast-forward.
- Commit po każdej zamkniętej zmianie z przechodzącym gate'em. Przed commitem
  `git status`, `git diff`, `git diff --check`.
- Conventional commits po polsku: `feat(scope):`, `fix(scope):`,
  `refactor(scope):`, `perf(scope):`, `docs(scope):`, `test(scope):`.
- Push i deploy tylko na wyraźną prośbę. Push `main` = CI, a po zielonym CI auto-deploy
  (hook Rendera z `deploy.yml`). „Bez deployu” = commit lokalnie bez pusha.
- Nie commituj sekretów.

**Produkcja:** gunicorn + uvicorn, jeden worker (`render.yaml`, `make prod`).
`FIRE_ENV=production` wyłącza `/docs` i `/openapi.json`; `GET /healthz` zwraca
`{"status": "ok"}`. CI: `ci.yml` przy pushu/PR, `deploy.yml` po zielonym CI na `main`.
