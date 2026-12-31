# DESIGN.md — system wizualny FIRE Simulator

Jedno źródło decyzji o wyglądzie i interakcjach. Tokeny żyją w
`static/css/tokens.css`, komponenty w `components.css`. Automatycznie
(`qa/visual/tokens.spec.js`) pilnujemy kolorów tylko z tokenów, minimalnego
rozmiaru fontu, kontrastu i braku emoji; resztę reguł sprawdza review. Nowy
widok buduj z tych klocków — nie dopisuj własnych kolorów, rozmiarów ani
promieni.

## 1. Zasady

1. **Jedna rodzina komponentów i tokenów.** Wszystkie widoki używają tych samych
   klas i tokenów; strona dokłada tylko układ.
2. **Kolor znaczy jedno.** Fiolet = interakcja, pomarańcz = akumulacja, turkus =
   realizacja, zielony/bursztyn/czerwony = stan. Liczby neutralne, chyba że kolor
   niesie znaczenie.
3. **Trzy tła, cień tylko nad treścią.** `--bg` → `--surface` → `--surface-2`;
   głębię robi obramowanie, cień mają tylko pasek akcji i dymek.
4. **Typografia i siatka.** 12/13/15/18/24 px, nic poniżej 12; odstępy z `--sp-*`
   (4 px), promienie `--r-md`/`--r-lg`, pigułki `--r-pill`.
5. **Jedna kontrolka liczbowa.** `.num-control` wszędzie; suwak to dodatek, nie
   zamiennik. Pole mieści najdłuższą wartość; konfiguracja edytuje w miejscu.
6. **Jeden język ikon.** Liniowe SVG 24×24, `currentColor`, `icons.js`; bez emoji.
7. **Jeden pasek akcji i jeden banner.** `.action-bar` ustawia
   `body.has-action-bar`; ostrzeżenia tylko przez `.banner` z wariantem stanu.
8. **Mobile to ten sam produkt.** Poniżej 640 px dolny tabbar i jedna kolumna,
   tabele mogą być kartami; 641–1024 px nawigacja tylko ikony. Breakpointy:
   640/900/1024/1200. Nic nie powoduje poziomego scrolla strony.
9. **Krótki tekst, szczegółowy tooltip.** Interfejs ma być zrozumiały bez
   akapitów objaśniających: widoczne zostają pytanie, etykieta, dane i stan.
   Mechanika („co się stanie, jeśli…”) idzie do `.tip`, a tekst, który pojawia się
   i znika, nie może przesuwać układu. Bez żargonu z kodu (wrapper, silnik,
   planner, vehicle) — piszemy „konto IKE/IKZE/OIPE”, „plan”, „Asystent”.
   Mechanika, przykłady i wyliczenia idą do `.tip` przy nagłówku sekcji lub
   etykiecie, której dotyczą. Tooltip wyjaśnia szczegółowo działanie sekcji,
   przycisku lub mechanizmu; nie powtarza listy opcji widocznych pod spodem.
10. **Kafel dla decyzji, segmented dla oczywistości.** Duże `.wz-path` dla wyboru
    wymagającego wyjaśnienia; mały `.segmented` dla oczywistego. Domyślnie
    zaznaczaj najbardziej prawdopodobną opcję; kolejność opcji od najczęstszej,
    chyba że naturalna kolejność jest inna (np. rosnące stawki).
11. **Jeden słowniczek.** Definicje z sekcji 7 są źródłem prawdy dla kafelków,
    tooltipów i wyników; nowy termin dopisujemy najpierw tutaj.

## 2. Tokeny

| Grupa | Token | Wartość | Użycie |
| --- | --- | --- | --- |
| Tło | `--bg` | `#08090b` | strona |
| | `--surface` | `#151823` | karta, pasek akcji, topbar |
| | `--surface-2` | `#1f2433` | kontrolki, insety, wiersze |
| | `--surface-hover` | `#2c3142` | hover kontrolek i wierszy |
| Krawędź | `--border` | `#3f4557` | obramowania |
| | `--border-strong` | `#5b6275` | hover, fokus bez koloru |
| Tekst | `--text` | `#f1f2f7` | treść |
| | `--text-2` | `#bbbeca` | tekst pomocniczy |
| | `--text-3` | `#a0a4b2` | etykiety, podpisy, ikony nieaktywne |
| Interakcja | `--primary` | `#7b6cf0` | zaznaczenie, fokus, akcenty |
| | `--primary-btn` | `#6f60e5` | tło akcji głównej (≥ 4,5:1 z `--on-primary`) |
| | `--primary-btn-hover` | `#6253d8` | hover akcji głównej |
| | `--primary-text` | `#9a8cf7` | tekst/linki marki (≥ 4,5:1) |
| | `--on-primary` | `#ffffff` | tekst na fioletowym tle |
| Etapy | `--stage-accum` | `#e8845c` | akumulacja |
| | `--stage-real` | `#27c4bb` | realizacja |
| | `--stage-event` | `#3fa7f5` | zdarzenie (karta, znacznik na wykresie) |
| Stan | `--success` | `#3ccf91` | sukces |
| | `--warning` | `#f0b64b` | ostrzeżenie |
| | `--danger` | `#f26d6d` | błąd |
| Marka | `--brand-flame-*`, `--brand-tile-*` | gradient płomienia i ramki | tylko logo |
| Odcienie | `--{barwa}-tint` / `-soft` / `-line` | 7% / 12–14% / 40% | tło sekcji / tło zaznaczenia i chipa / krawędź z kolorem |
| Gradient | `--grad-action` | `--primary-btn` → `--primary-btn-2` | przycisk główny, zaznaczony segment, znak zaznaczenia |
| | `--grad-brand` | fiolet → turkus | pasek postępu, pasek akcentu kart |
| | `--grad-selected` | miękki fiolet → turkus | tło zaznaczonego kafla i pigułki |
| | `--grad-hero` | jak wyżej, wygasa | odpowiedź planu, karta powrotu |

Serie kont na wykresach mają stałe tokeny `--acct-*`: kolor identyfikuje konto
w obu wykresach, a nie stan ani interakcję. Wypełnienia area używają gradientu
64% → 12% krycia z cienką krawędzią; próbki legendy są mocniejsze (82% → 32%).
Przezroczystości robimy przez `color-mix()`, nie `rgba()`. Odcień barwy bierzemy
z drabinki `-tint`/`-soft`/`-line`; nowych procentów domieszki nie dopisujemy.
Zaznaczenie wygląda wszędzie tak samo: kafel i pigułka mają krawędź `--primary`
i tło `--grad-selected`, segment i przycisk główny — `--grad-action`. Kontrast `--text`,
`--text-2`, `--text-3`, `--primary-text` ≥ 4,5:1 na `--surface-2`;
`--primary` służy do wypełnień, obramowań i fokusu, nie do tekstu.
Tekst na `--primary-btn` i `--primary-btn-hover` również ma ≥ 4,5:1.

## 3. Komponenty

- `.btn` (+ `-primary | -secondary | -ghost | -danger`, `.btn-sm`, `.btn-icon`);
  odstępy daje `.btn-row`.
- `.card`, `.card-head`, `.card-title`, `.card-sub`, `.card-inset`.
- `.item-lead` — mikro-etykieta nad zdaniem w punkcie listy (Pomoc, onboarding);
  zastępuje pogrubiony lead-in, pogrubiona zostaje sama teza.
- `.metric`, `.metric-grid`, `.is-positive | .is-negative`; `.banner` + wariant.
- `.icon-badge` (+ `.is-lg`) — ikona w zaokrąglonym kwadracie; kolor z
  `--accent` rodzica (domyślnie fiolet). Stoi przed tytułem kroku Asystenta,
  sekcji wyników i „Etapy” (`.title-with-badge`), w rogu kafla wyboru
  (`.wz-path[data-icon]`) i w nagłówku karty konta (kolor konta).
- `.accent-card` — karta z paskiem gradientu u góry i delikatną poświatą
  w kolorze `--accent`: kroki Asystenta i sekcje wyników (akcent znaczenia:
  plan w czasie = akumulacja, wykresy = realizacja, rok po roku = zdarzenie).
  Karty etapów i zdarzeń mają tę samą poświatę i podbarwiony uchwyt.
- `.segmented`, `.seg-option`, `.segmented-stack`; `.wz-paths`, `.wz-path`,
  `.wz-choice-cards`.
- `.pill-toggle`, `.pill-grid`, `.chip` (+ `-accum | -real | -warn | -primary`).
- `.segmented.is-yesno` — odpowiedź tak/nie z krótkimi etykietami („Nie”, „Tak”);
  treść niesie pytanie panelu, nie etykieta opcji.
- `.wz-cap-pill` — kafel konta w kroku kapitału: „+” dodaje, ptaszek znaczy
  „dodane”, licznik ×N przy kontach wielokrotnych.
- `.wz-hero-answer` — odpowiedź planu z akcentem `--grad-hero` i paskiem
  `--grad-brand`; `.banner` jest tylko dla stanu. Wariant `.is-big`: duża
  liczba w `--grad-brand`, odznaka z ikoną pytania i mini-statystyki
  `.wz-hero-stats` (przedział bessa–hossa, FIRE, ZUS, horyzont); plan do
  korekty zostaje zdaniem.
- Akcje kroku (wstecz, powrót do zapisu, kosz, eksport) to ikony w `.action-bar`,
  nie banery nad treścią.
- `.num-control`, `.range`, `.field`, `.field-label`, `.field-hint`.
- `.action-bar` (+ `-left | -center | -right`).
- `.table-wrap` + `table`; `.tip` + `.tooltip`; `.stage-dot`, `.stage-label`,
  `.progress`.
- Wspólne klocki wyników: `ResultsMetrics` (infografika `infographicHtml`, `.ig-*`), `ResultsBanners`
  (`.banner`), `ResultsSection` (`.res-section-head`), `ResultsPlanTime`
  (timeline + Etapy + Gantt), `ResultsTable` (rok po roku). Ekrany komponują
  je w swoich układach. Pasek scenariusza i testu krachu (`.wz-picks`) daje
  `ResultsView.picksHtml` — jeden kod dla Asystenta i Symulatora.

## 4. Layout i responsywność

- Porównywalne pola mają równe kolumny. `.wz-grid-choice` stosuj tylko dla
  celowego zestawu „wybór + powiązana kontrolka”.
- Długie etykiety wyboru nie mogą być wciskane w wąską kolumnę: użyj
  `.wz-grid-single` albo stackowania segmentu. Kontrolki nie mogą nachodzić
  na siebie ani wychodzić poza kartę.
- Pojedyncze pole wypełnia wiersz. Karty kont w kroku kapitału mają maksymalnie
  3 kolumny (tablet 2, mobile 1).
- Szerokie tabele i Gantt przewijają się w poziomie we własnym wrapperze
  (`.table-wrap`, `.wz-flows-gantt-scroll`), nigdy cała strona. Część tabel
  na mobile może zamienić się w karty wierszy.
- Nawigacja: topbar z pięcioma sekcjami (Porównywarka, Asystent, Symulator,
  Konfiguracja, Pomoc); 641–1024 px tylko ikony (nazwa w `title` i
  `aria-label`). Poniżej 640 px dolny `.tabbar` ma trzy główne skróty
  (Porównaj, Asystent, Symulator), a pełną listę sekcji otwiera przycisk
  **Menu** w topbarze. W krokach Asystenta 1–8 tabbar znika (focus mode),
  a pasek akcji zajmuje dolny brzeg; na ekranie wyniku tabbar wraca. Nad
  wynikiem nie powtarzamy linku do Porównywarki — jest już w navbarze. Menu
  jest natywnym `<dialog>` z `aria-expanded`, pułapką fokusu, Escape,
  zamykaniem tłem i powrotem fokusu na przycisk. Na hubach pasek akcji
  i tabbar są rozdzielone szczeliną.
- Pasek akcji jest jeden; widok bez niego nie dodaje własnego pływającego paska.

## 5. Wzorce interakcji

- **Tooltipy.** `.tip` stoi bezpośrednio po tekście, który wyjaśnia: po tytule
  sekcji, etykiecie pola, nazwie metryki albo nagłówku kolumny — nigdy jako
  osobny znacznik na prawym brzegu wiersza. Etykieta z `.tip` zajmuje własną
  linię, a kontrolka jest pod nią (wyjątek: świadome układy inline, np.
  checkbox z etykietą). Treść wyjaśnia mechanikę, przykłady, limity
  i wyliczenia. Nie dziedziczy `text-transform` ani `letter-spacing`
  z nagłówków. Działa na hover i focus; na mobile tap. Dymek jest
  `position: fixed` (pozycję liczy `sim-utils.js`), więc nie przycina go
  `overflow` przodka; nie obchodź tego lokalnie `overflow: visible` ani
  `z-index`, a nowy `.tip` w przewijanym kontenerze (tabela, panel) sprawdź
  na hover. Nie powtarza listy opcji
  widocznych pod spodem. Definicje kolumn, opisy wierszy, zakres danych i
  uzasadnienia liczb to wyjaśnienia — zawsze lądują w `.tip` przy nagłówku
  kolumny/tytule sekcji, nigdy jako widoczny komentarz pod tabelą/wykresem
  ani jako akapit na stronie głównej. Widoczny zostaje krótki tytuł i same
  dane. Wyjątek:
  landing opowiada drogę od pytania do planu — przykładowa odpowiedź, trzy
  pytania przewodnie (linki `/wizard?cel=1|2|3`), kroki, zasady i tryby jako
  krótkie kafle bez akapitów, zawsze zgodne ze słowniczkiem §7.
- **Treść dymka.** Krótkie akapity w kolejności: co to jest (jedno zdanie) →
  jak działa → przykład albo gdzie to zmienić. Lista tylko dla wyliczeń
  (kolejność, stawki, warianty), pogrubienie tylko dla kluczowego pojęcia lub
  kwoty. Celujemy w ok. 400 znaków. Tekst z JS i `metadata.py` pisze
  mini-składnią `tipRich` (`sim-utils.js`): pusta linia = akapit, „- ” = lista,
  `**x**` = pogrubienie. Szablony używają tych samych klas (`.tt-p`,
  `.tt-list`, `.tt-li`, `<strong>`), nie `<p>`/`<ul>`, bo dymek bywa w akapicie
  lub etykiecie. Stawki, limity i wieki z configu wstawiamy tokenem
  `{cfg:ścieżka|pct|zl}` albo `<span data-cfg="ścieżka" data-fmt="pct">` —
  nigdy liczbą wpisaną w tekst. Zakazane słowa pilnuje `tests/test_copy.py`.
- **Pytania Asystenta.** Panel kroku zaczyna się pytaniem pisanym zdaniem
  (`.wz-panel-title`, bez wersalików); etykiety pól pod nim są podrzędne. Każdy
  krok ma krótki podtytuł mówiący, po co o to pytamy. Opis kafla to jedno–dwa
  krótkie zdania w pierwszej osobie użytkownika; liczby i mechanika idą do `.tip`.
- **Kluczowe liczby.** Asystent i Symulator pokazują tę samą infografikę
  (`ResultsMetrics.infographicHtml`, `.ig-grid`): kafle budżetu (słupki
  wypłat rok po roku), wpłat i wypłat (mnożnik portfela), źródeł wypłat,
  majątku (krzywa ze szczytem), podatków, wcześniejszego zwrotu IKZE
  (przepływ z IKZE na konta docelowe z kwotą netto i podatkiem, pełna
  szerokość) i zobowiązań (kwota szczytowa i paski na osi całego planu, pełna
  szerokość). Odpowiedzi na pytanie ścieżki nie powtarzamy — jest w nagłówku
  wyniku. Każdy kafel ma akcent `--ig-accent` zgodny ze znaczeniem koloru,
  a wykres w nim to `role="img"` z opisem.
  Rysujemy tylko gotowe wartości z API; kafel bez danych znika.
  Asystent pokazuje nad kaflami chip wybranego wariantu. Gdy brak źródła
  wypłat lub podatków, pozostałe stałe kafle dopełniają wiersz.
- **Założenia na wyniku Asystenta.** Mini hero pod odpowiedzią w tej samej
  karcie co hero: ta sama rama, wcięcie i typografia; tytuł, krótki opis,
  chipy założeń i wyraźny przycisk `Zmień założenia` obok chipów. Na mobile
  chipy układają się obok siebie, gdy się mieszczą, inaczej pod spodem. Panel
  z suwakami i `Przelicz plan` rozwija się w miejscu; zmiana przelicza cały
  plan, a wybrany scenariusz i krach zostają. Pól panelu nie zapisujemy
  w stanie kreatora — wynikają z odpowiedzi.
- **Pierwszy krok Asystenta.** Jednorazowy inline `.banner-info` „Jak
  korzystać z Asystenta” (trzy krótkie punkty i przycisk „Rozumiem”) stoi
  między podtytułem a wyborem celu, dopóki użytkownik go nie zamknie. Nie ma
  auto-hide ani modala; ten sam blok jest pierwszą sekcją pomocy
  (`/help#jak-korzystac-z-asystenta`). Jeśli istnieje zapisany plan, panel
  się nie pokazuje, a krok 1 pokazuje zamiast tego czytelny panel powrotu.
- **Powrót i nowy plan z danymi.** Panel powrotu ma akcje: wróć do zapisu,
  nowy plan z poprzednimi danymi początkowymi i zacznij od zera (z
  potwierdzeniem). Nowy plan przenosi wyłącznie fakty (płeć, wiek, pracę,
  pensję, oszczędności, konta, ZUS/OFE, PPK/PPE, nieruchomość), a cel, wiek
  emerytalny, horyzont, spadek, styl FIRE, ryzyko, alokację, ROI i zobowiązania
  zostawia domyślne. Po skopiowaniu krok 1 pokazuje datę źródła, a wiek ma
  dopisek o pochodzeniu do pierwszej edycji; dane nie są nigdy wypełniane
  automatycznie przy wejściu. Globalne czyszczenie danych jest w sekcji
  pomocy `#dane-w-przegladarce` i w panelu powrotu, z potwierdzeniem zakresu.
- **Domyślne wartości.** Najbardziej prawdopodobna opcja jest zaznaczona; opcje
  szeregujemy od najczęstszej, chyba że naturalna kolejność jest inna.
- **Suwaki.** Suwak = typowy zakres; pole liczbowe = wyższy limit manualny.
  Pole ma zapas na najdłuższą wartość; na mobile liczba jest nad suwakiem.
  Wartość wpisana ręcznie nie jest przycinana do maksimum suwaka.
- **Konfiguracja w miejscu.** Bez przycisku „Zmień”; kropka
  `.config-override-indicator`, aktywny `.config-restore-btn` i badge
  `.config-section-modified` pokazują odstępstwo od presetu.
- **Loading, błędy, empty states.** Pasek postępu + krótki kontekst; bez
  spinnera, jeśli pasek już jest. Błędy i ostrzeżenia przez banery, empty state
  mówi, co zrobić dalej. Komunikaty nie sugerują prognozy ani rekomendacji.
- **Lista etapów i zdarzeń.** Etap i zdarzenie to ta sama karta (uchwyt,
  strzałki, usuń, przeciąganie), różni je akcent: `--stage-accum`,
  `--stage-real`, `--stage-event`. Lista jest osią czasu: miejsce zdarzenia
  wynika z wieku, a przesunięcie karty ustawia wiek z nowego miejsca. Karta
  przestawia się dopiero po wyjściu z niej, nigdy w trakcie edycji.
- **Loader długich obliczeń.** `hint-loader.js`: pasek postępu i rotowana
  podpowiedź „Warto wiedzieć”. Pokazujemy go zamiast wyniku, który jeszcze
  się liczy; dane dociągane w tle nie przesuwają układu.
- **Dodawanie w Symulatorze.** Szeroki pasek akcji ma trzy przyciski z
  etykietą (etap akumulacji, etap realizacji, zdarzenie). Do 640 px zastępuje
  je jeden „Dodaj” z menu `.add-menu`: każda pozycja ma akcent typu karty
  i krótki opis. Same kolorowe plusy bez tekstu nie są czytelne.
- **Plan z Asystenta w Symulatorze.** Bez banera nad etapami: chip
  `#simSourceChip` „Z Asystenta” przy nagłówku „Etapy” z dymkiem, a pozycja
  „Asystent” w menu (`.has-return`, strzałka) wraca do wyniku.
- **Porównywarka.** Zestawia do czterech planów (Symulator, Asystent, plik).
  Każdy plan ma stały kolor `--series-*` we wszystkich sekcjach. Pierwszy plan
  jest **planem odniesienia** (zmienialnym), a różnice pokazujemy neutralnie
  względem niego — bez rankingu, „lidera” ani „najkorzystniejszego planu”.
  Kolejność sekcji: karty planów (budżet na życie, wypłaty/ZUS/horyzont) →
  „Co się różni” (tylko założenia, które się różnią) → kluczowe liczby jako
  słupki → wykres w czasie z odczytem wartości w wybranym wieku → etapy na
  wspólnej osi wieku → rok po roku. Różne horyzonty zawsze sygnalizuje baner:
  sumy z całego planu nie są wtedy porównywalne.
- **Tabele i Gantt.** Sticky etykiety, własny scroll poziomy, czytelne nagłówki;
  na mobile tabela może zamienić się w karty wierszy. Wiersz „Tylko ZUS (po
  horyzoncie)” w „Rok po roku” jest zwykłym ostatnim wierszem — bez
  przypięcia na dole tabeli, z delikatnym akcentem `--acct-zus`.

## 6. Dostępność

- Kontrast tekstu ≥ 4,5:1 na `--surface-2`.
- Widoczny focus (`:focus-visible`); nie usuwaj outline bez zamiennika.
- Każda kontrolka ma `aria-label` lub powiązany label; ikony dekoracyjne są
  ukryte przed czytnikiem.
- Nie komunikuj stanu wyłącznie kolorem; dodaj tekst, ikonę lub `aria`.
- Emoji nie są ikonami ani nośnikiem znaczenia.
- Respektuj `prefers-reduced-motion`.

## 7. Słowniczek pojęć

Ten sam termin ma wszędzie to samo znaczenie — w kafelkach, tooltipach,
wynikach i eksporcie. Definicje są krótkie i pisane językiem użytkownika.

- **FIRE** — niezależność finansowa i możliwość wcześniejszego zakończenia pracy.
- **Full FIRE / Pełne FIRE** — całkowite zakończenie pracy zarobkowej w wybranym wieku.
- **Brydż do emerytury** — okres między zakończeniem pracy a emeryturą ZUS,
  finansowany z portfela.
- **Częściowe FIRE** — wspólna nazwa etapów Coast i Barista, w których praca
  na część etatu współfinansuje życie przed pełnym FIRE. Na osiach i Gancie
  używamy tej etykiety zbiorczej; szczegóły wyjaśnia tooltip etapu.
- **Coast FIRE** — do wybranego wieku pracujesz jak dotąd, potem pracujesz
  lżej, żyjesz z pensji i nie odkładasz już na FIRE — portfel rośnie do
  pełnego FIRE. Od pełnego FIRE żyjesz tylko z portfela i ZUS.
- **Barista FIRE** — do wybranego wieku pracujesz jak dotąd, potem pracujesz
  lżej, ale pensja nie wystarcza na wszystkie wydatki — różnicę dopłacasz
  z portfela. Od pełnego FIRE żyjesz tylko z portfela i ZUS.
- **Horyzont planu** — wiek, do którego liczymy wypłaty, metryki i kapitał końcowy.
  Domyślnie wiek, którego dożywa co czwarta osoba w danym wieku i płci.
  Wykresy dorysowują ZUS do 100 r.ż., ale metryki kończą się na horyzoncie.
- **ŚDTŻ** — średnie dalsze trwanie życia z tablicy GUS; ZUS dzieli przez nie
  kapitał, wyliczając emeryturę. Nie wyznacza horyzontu planu. Skrót tylko
  w słowniczku pomocy (`/help#slownik`); w aplikacji piszemy „średnia długość
  dalszego życia z tablic GUS”.
- **Profil ryzyka** — limity koncentracji **nowych wpłat** (krypto, rynkowe,
  bezpieczne); działa na całą pulę, także w IKE/IKZE/OIPE, nie zmienia istniejącego portfela.
- **Scenariusz rynkowy** — bessa, realne lub hossa: ten sam plan przy innej
  inflacji, zwrotach i waloryzacji ZUS. Realne to założenia z Konfiguracji
  (w Symulatorze — ROI kont z etapów). Wybór jest w wynikach Asystenta
  i Symulatora.
  Nie jest prognozą. Pliku planu nie nazywamy scenariuszem — to „plan”.
- **Test krachu** — przełącznik w wynikach Asystenta i Symulatora: ten sam plan
  przeliczony z krachem w pierwszym roku FIRE i odrobieniem straty w
  kolejnych latach. Nie jest scenariuszem ani prognozą.
- **Zdarzenie** — wpis w Symulatorze w jednym z trzech rodzajów: *zmiana
  rynku* (krach, hossa; w %), *wydatek lub wpływ* (jednorazowa kwota) albo
  *koszt miesięczny przez okres* (zobowiązanie). O rynku mówimy „zmiana cen”
  i „krach”, nie „spadek” — spadek to kwota na koniec planu.
- **Pula wpłat** — miesięczna kwota dzielona między konta i gotówkę.
- **Udział konta** — część puli przypisana do konta; suma ≤ 100%.
- **IKE / IKZE / OIPE** — opakowania podatkowe z limitem wpłat; nie są klasą
  ryzyka — ryzyko wynika z rodzaju inwestycji w środku.
- **Rodzaj inwestycji** — Maklerskie (akcje/ETF), Funduszowe
  (fundusze/portfel zarządzany) albo Oszczędnościowe (lokaty, obligacje,
  fundusze obligacji) wewnątrz IKE/IKZE/OIPE; ustala ROI i klasę ryzyka. Jedno
  konto ma jeden dominujący rodzaj; mieszany rachunek modelujemy własnym ROI.
  Dostępne rodzaje ustawia Konfiguracja (OIPE domyślnie tylko Funduszowe).
- **ZUS / wiek ZUS** — publiczna emerytura i wiek, od którego ją pobierasz.
- **ROI** — średnioroczny zwrot przyjęty w symulacji: ponad inflację, po
  opłatach produktu, przed podatkiem. Założenie scenariuszowe, nie prognoza.
- **Siła nabywcza** — wartość pieniądza w dzisiejszych cenach. Kwoty w planie
  są realne, bez przyszłej inflacji.
- **Netto / „na rękę”** — kwota po podatkach i składkach. W UI mówimy „na rękę”,
  w metrykach „netto”; nie używamy „na czysto”.
- **Majątek końcowy netto** — majątek na koniec planu po podatku, gdyby wtedy
  wypłacić wszystko. Nie piszemy „podatek wyjścia” ani „likwidacja kont”.
- **Spadek** — minimalny majątek końcowy netto w Asystencie
  (0 = wydać wszystko).
- **Etap** — odcinek wieku, w którym odkładasz (akumulacja) albo wypłacasz
  (realizacja). Słowa „akumulacja” i „realizacja” należą do Symulatora;
  w pytaniach i dymkach Asystenta piszemy „zanim przestaniesz odkładać”,
  „po FIRE”.
- **Bufor** — w Symulatorze kwota, która zostaje na koniec etapu realizacji
  (wypłata jest liczona tak, by dokładnie ją zostawić). Plany zapisane z Asystenta mogą mieć stały cel wypłaty (pole „Cel wypłaty” w Symulatorze): przy wartości większej od 0 wypłaty idą do stałego celu, a bufor nie jest używany. Cel 0 przywraca wypłatę do bufora.
