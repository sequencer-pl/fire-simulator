# Redakcja tekstów interfejsu FIRE Simulator

Ten plik jest samowystarczalnym briefem dla redaktora (człowieka albo modelu językowego), który ma przejrzeć i przeredagować teksty widoczne w interfejsie FIRE Simulator.

**Zakres:** wszystkie teksty, które użytkownik widzi na ekranie — nagłówki, etykiety, przyciski, opisy, podpowiedzi, tooltipy, banery, komunikaty błędów, puste stany, etykiety wykresów i tabel — oraz warstwa dostępności (`aria-label`, `title`, `placeholder`, `alt`). Nie zmieniamy logiki, liczb, nazw pól, kluczy ani wartości z konfiguracji.

**Źródło prawdy dla obecnych tekstów:** bieżący stan repozytorium (razem z niezacommitowanymi zmianami). Każdy wpis ma identyfikator, dokładny obecny tekst i wskazanie miejsca w kodzie.

---

## 1. Kontekst aplikacji

**Co to jest.** FIRE Simulator to polskie narzędzie open source do planowania niezależności finansowej (FIRE). Pomaga odpowiedzieć na pytania: „kiedy mogę przestać pracować”, „ile miesięcznie będę mieć po przejściu na FIRE”, „ile muszę odkładać” i „jaki budżet na życie utrzymam”. Aplikacja jest bezstanowa: nie ma konta, logowania ani bazy danych. Dane zapisują się tylko w przeglądarce użytkownika (`localStorage`), a plany i konfigurację można wyeksportować do plików `.sim.json` i `.config.json`.

**Dla kogo.** Dla osoby w Polsce, która planuje swoją finansową niezależność i chce zobaczyć konsekwencje swoich założeń na prawdziwych polskich zasadach: ZUS, PIT, podatek Belki, IKE/IKZE/OIPE, PPK/PPE, OKI, najem nieruchomości.

**Główne widoki (sekcje w topbarze):**

- **Asystent** (`/wizard`) — prowadzi krok po kroku przez pytania (cel, profil, praca, ZUS/OFE, oszczędności, kapitał, styl FIRE, podział wpłat). Na końcu daje plan i wynik w trzech scenariuszach rynkowych, z opcjonalnym testem krachu. Trzy ścieżki celu: (1) jaki budżet na życie, (2) ile odkładać miesięcznie, (3) w jakim wieku przejść na FIRE.
- **Symulator** (`/sim`) — ręczny edytor planu: etapy akumulacji i realizacji, konta, salda, wpłaty, ROI, zdarzenia (zmiana rynku, wydatek/wpływ, zobowiązanie miesięczne). Pokazuje te same wyniki co Asystent. W trybie `?view=config` otwiera **Konfigurację** założeń podatkowych i emerytalnych.
- **Porównywarka** (`/compare`) — zestawia do czterech planów (z Symulatora, Asystenta lub plików `.sim.json`) i pokazuje różnice założeń, kluczowe liczby, etapy na wspólnej osi wieku i tabelę rok po roku.
- **Pomoc** (`/help`) — instrukcje, gdzie znaleźć dane (eZUS, MojePPK, OFE, IKE/IKZE/OIPE), oraz słowniczek pojęć.
- **Konfiguracja** (`/sim?view=config`) — stawki, limity, ROI, profile ryzyka, parametry ZUS/PPK/PPE, test krachu i reguły kont. Edycja w miejscu, presety, import/eksport `.config.json`.

**Założenia modelu, które trzeba znać przy redakcji:**

- Wyniki są w **dzisiejszej sile nabywczej** (realne). ROI jest realne, brutto, przed podatkiem (po opłatach produktu), wszędzie takie samo założenie.
- **Scenariusze rynkowe** (Bessa, Realne, Hossa) to delty założeń: inflacja, ROI, waloryzacja ZUS. Nie są prognozą. **Test krachu** to osobny przełącznik: ten sam plan z krachem w pierwszym roku FIRE i odrabianiem straty w kolejnych latach.
- Model jest deterministyczny i opiera się na założeniach, nie na prognozie. Aplikacja ma uczciwie pokazywać niepewność i nie udziela porad inwestycyjnych.
- Reguły prawne są sprawdzane z ustawami/obwieszczeniami i mają datę przeglądu (`LEGAL_REVIEW_LABEL` w `app/simulation/config.py`; w UI pokazywana jako „stan na …”). Nie wymyślamy nowych stawek, limitów ani zasad.
- Wartości liczbowe (stawki, limity, wieki, ROI) pochodzą z `TaxConfig` w `app/simulation/config.py`. W tekstach nie wpisujemy ich na sztywno — używamy tokenów `{cfg:...}` albo pól `data-cfg` (szczegóły w §3).

**Ton i odpowiedzialność.** Prostym językiem, bez żargonu z kodu (nie: silnik, planner, wrapper, taxable, reżim). Widoczny tekst ma być krótki; mechanika, przykłady i wyliczenia idą do tooltipów. Piszemy o ludziach i instytucjach, które naprawdę wykonują czynność (Ty, ZUS, pracodawca, państwo, Asystent/plan oblicza). Nie obiecujemy wyników, nie rankingujemy planów i nie mówimy „najlepszy plan”. Nie używamy emoji.

**Źródła kontekstu w repozytorium:**

- `DESIGN.md` — system wizualny, zasady UI, słowniczek (zwłaszcza §1, §5, §7).
- `docs/model.md` — założenia, reguły prawne, ograniczenia modelu.
- `AGENTS.md` — zasady pracy z projektem, proporcjonalność modelu, konwencje.
- `app/simulation/config.py` — bieżące wartości stawek, limitów, ROI i presetów.
- `README.md` — opis projektu dla czytelnika.

---

## 2. Słowniczek pojęć

To jest kanoniczny słowniczek proiektu. Redagując tekst, nie zmieniaj znaczenia pojęć ani nie wprowadzaj synonimów. Jeśli termin występuje w §4, używaj dokładnie tej nazwy.

| Termin | Definicja i zasady użycia |
| --- | --- |
| **FIRE** | Niezależność finansowa i możliwość wcześniejszego zakończenia pracy. |
| **Full FIRE / Pełne FIRE** | Całkowite zakończenie pracy w wybranym wieku. W UI częściej „pełne FIRE”. |
| **Brydż do emerytury** | Okres między zakończeniem pracy a emeryturą ZUS, finansowany z portfela. |
| **Częściowe FIRE** | Wspólna nazwa etapów Coast i Barista — praca na część etatu współfinansuje życie przed pełnym FIRE. Na osiach i Gancie używamy tej etykiety zbiorczej; szczegóły wyjaśnia tooltip etapu. |
| **Coast FIRE** | Pracujesz na część etatu; z pensji opłacasz bieżące życie, a wcześniej zebrany portfel rośnie bez nowych wpłat. |
| **Barista FIRE** | Pracujesz na część etatu, ale pensja nie wystarcza na wszystkie wydatki; różnicę dopłacasz z portfela. |
| **Horyzont planu** | Wiek, do którego liczymy wypłaty, metryki i kapitał końcowy. Domyślnie wiek, którego dożywa co czwarta osoba w danym wieku i płci (tablice GUS z wydłużaniem życia). Wykresy dorysowują ZUS do 100 r.ż., ale metryki kończą się na horyzoncie. |
| **ŚDTŻ** | Średnie dalsze trwanie życia z tablicy GUS; ZUS dzieli przez nie kapitał, wyliczając emeryturę. Nie wyznacza horyzontu planu. Skrót tylko w słowniczku pomocy (`/help#slownik`); w aplikacji piszemy „średnia długość dalszego życia z tablic GUS”. |
| **Profil ryzyka** | Limity koncentracji **nowych wpłat** (krypto, rynkowe, bezpieczne); działa na całą pulę, także w IKE/IKZE/OIPE, nie zmienia istniejącego portfela. |
| **Scenariusz rynkowy** | Bessa, Realne lub Hossa: ten sam plan przy innej inflacji, zwrotach i waloryzacji ZUS. Realne to założenia z Konfiguracji (w Symulatorze — ROI kont z etapów). Wybór jest w wynikach Asystenta i Symulatora. Nie jest prognozą. Pliku planu nie nazywamy scenariuszem — to „plan”. |
| **Test krachu** | Przełącznik w wynikach Asystenta i Symulatora: ten sam plan przeliczony z krachem w pierwszym roku FIRE i odrabianiem straty w kolejnych latach. Nie jest scenariuszem ani prognozą. |
| **Zdarzenie** | Wpis w Symulatorze w jednym z trzech rodzajów: *zmiana rynku* (krach, hossa; w %), *wydatek lub wpływ* (jednorazowa kwota) albo *koszt miesięczny przez okres* (zobowiązanie). O rynku mówimy „zmiana cen” i „krach”, nie „spadek” — spadek to kwota na koniec planu. |
| **Pula wpłat** | Miesięczna kwota dzielona między konta i gotówkę. |
| **Udział konta** | Część puli przypisana do konta; suma ≤ 100%. |
| **IKE / IKZE / OIPE** | Opakowania podatkowe z limitem wpłat; nie są klasą ryzyka — ryzyko wynika z rodzaju inwestycji w środku. |
| **OKI** | Ogólnoeuropejskie/indywidualne konta oszczędnościowe i inwestycyjne (od 2027): od wartości aktywów ponad wspólny limit płacisz podatek, wypłaty bez podatku Belki. Rodzaje: OKI inwestycyjne, OKI oszczędnościowe. |
| **PPK / PPE** | Pracownicze programy emerytalne. W PPK wpłacasz Ty, pracodawca i państwo; w PPE zwykle Ty i pracodawca. |
| **Rodzaj inwestycji** | Maklerskie (akcje/ETF), Funduszowe (fundusze/portfel zarządzany) albo Oszczędnościowe (lokaty, obligacje, fundusze obligacji) wewnątrz IKE/IKZE/OIPE; ustala ROI i klasę ryzyka. Jedno konto ma jeden dominujący rodzaj; mieszany rachunek modelujemy własnym ROI. Dostępne rodzaje ustawia Konfiguracja (OIPE domyślnie tylko Funduszowe). |
| **ZUS / wiek ZUS** | Publiczna emerytura i wiek, od którego ją pobierasz. |
| **ROI** | Średnioroczny zwrot przyjęty w symulacji: ponad inflację, po opłatach produktu, przed podatkiem. Założenie scenariuszowe, nie prognoza. |
| **Siła nabywcza** | Wartość pieniądza w dzisiejszych cenach. Kwoty w planie są realne, bez przyszłej inflacji. |
| **Netto / „na rękę”** | Kwota po podatkach i składkach. W UI mówimy „na rękę”, w metrykach „netto”; nie używamy „na czysto”. |
| **Majątek końcowy netto** | Majątek na koniec planu po podatku, gdyby wtedy wypłacić wszystko. Nie piszemy „podatek wyjścia” ani „likwidacja kont”. |
| **Spadek** | Minimalny majątek końcowy netto w Asystencie (0 = wydać wszystko). |
| **Etap** | Odcinek wieku, w którym odkładasz (akumulacja) albo wypłacasz (realizacja). Słowa „akumulacja” i „realizacja” należą do Symulatora; w pytaniach i dymkach Asystenta piszemy „zanim przestaniesz odkładać”, „po FIRE”. |
| **Bufor** | W Symulatorze kwota, która zostaje na koniec etapu realizacji (wypłata jest liczona tak, by dokładnie ją zostawić). Plany zapisane z Asystenta mogą mieć stały cel wypłaty (pole „Cel wypłaty” w Symulatorze): przy wartości większej od 0 wypłaty idą do stałego celu, a bufor nie jest używany. Cel 0 przywraca wypłatę do bufora. |
| **Budżet na życie** | Kwota, którą możesz wydać co miesiąc po opłaceniu zobowiązań — z portfela, ZUS i ewentualnej pracy. |

**Tak nie piszemy (zakazane słowa z testu `tests/test_copy.py`):** silnik, planner, wrapper, taxable, min safe, reżim, kafel, błąd konfiguracji, korekta kredytu, podatek wyjścia, PMT, FIFO, ŚDTŻ (poza słowniczkiem pomocy). Zamiast nich używamy słów z interfejsu: konto, plan, Asystent, Symulator, limit, podatek, minimalny budżet, raty itd.

**Kogo o czym:** nie pozwalamy pieniądzom, parametrom ani przedmiotom wykonywać czynności człowieka. Zamiast „pensja wyznacza składki” — „od pensji liczymy składki”; zamiast „portfel wypłaca” — „wypłacasz z portfela”; zamiast „profil decyduje” — „od profilu zależy”. Plan i Asystent mogą liczyć i doliczać, ZUS wypłaca, pracodawca i państwo dopłacają. Relacje opisujemy przez „zależy od” albo „na podstawie X liczymy Y”.

---

## 3. Zasady redakcji i format zwrotki

### 3.1. Co wolno zmieniać, a czego nie

**Wolno:** upraszczać składnię, skracać widoczne etykiety, usuwać powtórzenia, poprawiać gramatykę i interpunkcję, ujednolicać terminologię, dopisywać brakujące „na rękę”/„netto” zgodnie ze słowniczkiem, przekształcać zdania w tryb czynny i wskazywać właściwego wykonawcę, porządkować tooltipy w kolejności: co to jest → jak działa → przykład/gdzie zmienić.

**Trzeba zachować:**

- **Znaczenie prawne i liczbowe.** Nie zmieniasz warunków, stawek, progów, wieku, zasad podatkowych ani kierunku (np. „przed 60. rokiem życia” nie może stać się „po 60. roku życia”).
- **Placeholdery i składnię.** Nie ruszasz: `{cfg:ścieżka|fmt}`, `${...}`, `**...**`, list `- `, pustych linii (akapity w tooltipie), znaczników `<strong>`, `<span data-cfg="..." data-fmt="...">`, ani `%` / `zł` przy podstawieniach. Nie dodajesz nowych placeholderów ani nie zmieniasz ich nazw. W tekstach backendu zachowujesz `{zmienne}` w `f-stringach` i nazwy pól.
- **Liczby stałe wynikające z prawa lub wiedzy**, np. „3–12 miesięcy”, „5 lat”, „18.12.2026” — chyba że źródło w kodzie wyraźnie generuje je z konfiguracji; wtedy zostaw token.
- **Identyfikatory i strukturę** — ID wpisu służy tylko do zwrotki, nie pojawia się w UI.
- **Długość i przeznaczenie.** Widoczne etykiety/przyciski: krótko, bez zdań podrzędnych. Tooltip: celuj w ok. 400 znaków, nie powtarzaj listy opcji widocznej pod spodem, nie zamieniaj go w akapit na stronie. Etykiety `aria-label`/`title`/`placeholder`: krótkie, jednoznaczne, bez skrótów myślowych.
- **Brak emoji** (ikony są SVG, nie znakami). Brak żargonu z kodu i słów zakazanych z §2. Brak obietnic, rekomendacji inwestycyjnych i rankingu planów. Nie piszemy „najlepszy”, „gwarantowany zysk”, „pewny”, „na czysto”.
- **Spójność ze słowniczkiem.** Terminy z §2 mają pierwszeństwo przed synonimami. „Na rękę” w UI, „netto” w metrykach. „Akwizycja/akumulacja” tylko w Symulatorze; w Asystencie: „zanim przestaniesz odkładać”.

### 3.2. Mini-składnia tooltipów

Tooltipy w JS i `field_metadata.py` używają `tipRich` (`static/js/sim-utils.js`): pusty wiersz = nowy akapit, linia zaczynająca się od `- ` = lista, `**tekst**` = pogrubienie. W szablonach HTML te same role pełnią `.tt-p`, `.tt-list`, `.tt-li` i `<strong>`. Nie zamieniaj tej składni na HTML w miejscach, gdzie jest tekst źródłowy JS/Python — redagujesz sam tekst, zachowując znaczniki.

### 3.3. Format odpowiedzi

Zwróć **jeden blok JSON** w następującym formacie:

```json
{
  "items": [
    { "id": "NAV-01", "text": "nowy tekst", "note": "opcjonalne krótkie uzasadnienie" }
  ]
}
```

- Uwzględnij **wszystkie ID z sekcji 4**, w kolejności z pliku; jeśli tekst zostaje bez zmian, powtórz go w `text`.
- `text` to wyłącznie nowy tekst (bez ID, bez komentarza). Wewnątrz JSON nowe linie zapisuj jako `\n`, cudzysłowy jako `\"`. Zachowaj wszystkie placeholdery i znaczniki dokładnie.
- `note` jest opcjonalne; wpisuj tylko, gdy zmiana wymaga wyjaśnienia (np. świadome skrócenie, wątpliwość).
- Nie dodawaj innych pól ani komentarza poza blokiem JSON.

---

## 4. Inwentarz tekstów

Legenda kolumn i oznaczeń:

- **ID** — identyfikator do zwrotki.
- **Tekst** — dokładna obecna treść (w ` „…” ` lub bloku `text`). `\n` oznacza nową linię/akapit w źródłowym stringu; w HTML akapity wynikają z osobnych elementów.
- **Gdzie / kontekst** — plik i linia, miejsce w UI oraz rola (nagłówek, etykieta, przycisk, tooltip, hint, baner, błąd, `aria-label`, `title`, `placeholder`). Skrót `[A]` oznacza warstwę dostępności (niewidoczną na ekranie).
- **Uwagi** — ograniczenia redakcyjne specyficzne dla wpisu, warianty dynamiczne.

Wspólne oznaczenia powtarzające się w wielu miejscach:

- `?` przy etykiecie to przycisk tooltipa; jego `aria-label` to zwykle „Wyjaśnienie” (patrz `A11Y-01`).
- `{cfg:...}` w tekście jest zastępowane wartością z Konfiguracji; w źródłach HTML może być `<span data-cfg="...">…</span>`.
- `${...}` w tekstach JS to wyrażenie wstawiane w runtime; nie zmieniasz kodu wewnątrz `${...}`.
- W tabelach pion `|` wewnątrz kodu bywa zapisany jako `\|` — to wyłącznie escape Markdown; w źródłowym tekście jest zwykły `|` (np. `{cfg:...|pct}`).

### 4.1. Powłoka, nawigacja i wspólne elementy (`base.html`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| NAV-01 | `FIRE Simulator` | `base.html:7` i `:36` — tytuł strony (domyślny) i nazwa marki w topbarze; `FIRE` i `Simulator` jako osobne span-y. |
| NAV-02 | `FIRE Simulator — Start` | `landing.html:2` — `<title>` strony głównej. |
| NAV-03 | `FIRE Simulator — Asystent` | `wizard.html:2` — `<title>` Asystenta. |
| NAV-04 | `FIRE Simulator — Pomoc` | `help.html:2` — `<title>` pomocy. |
| NAV-05 | `FIRE Simulator — Porównywarka` | `compare.html:2` — `<title>` Porównywarki. |
| NAV-06 | `FIRE Simulator` | `simulator.html:2` — `<title>` Symulatora (Konfiguracja używa tego samego szablonu). |
| NAV-07 | `Strona główna` | `base.html:18` — `title` linku z logo. |
| NAV-08 | `FIRE Simulator — strona główna` | `base.html:18` — `aria-label` linku z logo. |
| NAV-09 | `Płomień FIRE` | `base.html:19` — `aria-label` grafiki SVG logo. |
| NAV-10 | `Sekcje główne` | `base.html:40` — `aria-label` nawigacji w topbarze. |
| NAV-11 | `Porównywarka` | `base.html:41,43` — pozycja nawigacji (tekst + `title`/`aria-label`). |
| NAV-12 | `Asystent` | `base.html:45,47` — pozycja nawigacji. |
| NAV-13 | `Symulator` | `base.html:49,51` — pozycja nawigacji. |
| NAV-14 | `Konfiguracja` | `base.html:53,55` — pozycja nawigacji. |
| NAV-15 | `Pomoc` | `base.html:57,59` — pozycja nawigacji. |
| NAV-16 | `Otwórz menu główne` | `base.html:62` — `aria-label` przycisku „Menu”; `aria-haspopup="dialog"`. |
| NAV-17 | `Menu` | `base.html:64,76` — przycisk w topbarze i tytuł dialogu. |
| NAV-18 | `Sekcje główne (mobile)` | `base.html:69` — `aria-label` dolnego tabbaru. |
| NAV-19 | `Porównaj` | `base.html:70` — skrót tabbaru (mobile). |
| NAV-20 | `Asystent` | `base.html:71` — skrót tabbaru (mobile). |
| NAV-21 | `Symulator` | `base.html:72` — skrót tabbaru (mobile). |
| NAV-22 | `Zamknij` | `base.html:79` — przycisk zamykania menu (dialog). |
| NAV-23 | `Nawigacja główna` | `base.html:82` — `aria-label` listy linków w menu. |
| NAV-24 | `Porównywarka` | `base.html:83` — link w menu mobilnym. |
| NAV-25 | `Asystent` | `base.html:84` — link w menu mobilnym. |
| NAV-26 | `Symulator` | `base.html:85` — link w menu mobilnym. |
| NAV-27 | `Konfiguracja` | `base.html:86` — link w menu mobilnym. |
| NAV-28 | `Pomoc` | `base.html:87` — link w menu mobilnym. |
| NAV-29 | `Strona główna` | `base.html:88` — link w menu mobilnym. |
| NAV-30 | `Symulator niezależności finansowej` | `landing.html:3`, `wizard.html:3`? — podtytuł w topbarze: landing ma „Symulator niezależności finansowej”, Asystent „Asystent niezależności finansowej”, Symulator „Symulator niezależności finansowej”, Porównywarka „Porównywarka planów FIRE”, Pomoc „Dane i pojęcia do planu”. Zobacz też LP-01, WZ-001, SIM-001, CMP-001, HELP-001. |

### 4.2. Strona główna (`landing.html`, `landing.js`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| LP-01 | `Symulator niezależności finansowej` | `landing.html:3` — podtytuł w topbarze (`block subtitle`). |
| LP-02 | `Planer FIRE na polskich zasadach` | `landing.html:11` — kicker w hero, z kropką. |
| LP-03 | `Kiedy możesz przestać pracować — i za ile.` | `landing.html:12` — główny nagłówek H2; „i za ile” jest w gradiencie (`ln-grad-text`). Zachowaj podział na dwie części. |
| LP-04 | `ZUS, PIT, Belka, IKE, IKZE, PPK i OKI w jednym planie. Kwoty w dzisiejszych złotówkach, sprawdzone w trzech scenariuszach rynku.` | `landing.html:13` — lead pod nagłówkiem. |
| LP-05 | `Zbuduj swój plan` | `landing.html:15,215` — przycisk CTA (hero i sekcja końcowa), ze strzałką. |
| LP-06 | `Otwórz Symulator` | `landing.html:16` — drugi przycisk w hero. |
| LP-07 | `Nie wiesz, skąd wziąć dane do planu?` | `landing.html:18` — link do pomocy w hero. |
| LP-08 | `Prywatność` | `landing.html:19` — `aria-label` listy cech (bez konta, dane w przeglądarce, open source). |
| LP-09 | `Bez konta` | `landing.html:20` — element listy zaufania. |
| LP-10 | `Dane w Twojej przeglądarce` | `landing.html:21` — element listy zaufania. |
| LP-11 | `Open source` | `landing.html:22` — element listy zaufania. |
| LP-12 | `Przykładowy plan` | `landing.html:26` — `aria-label` karty przykładowego planu. |
| LP-13 | `Przykładowy plan ·` | `landing.html:28` — kicker karty przykładu; obok dynamiczna nazwa scenariusza (`Realne`). |
| LP-14 | `Realne` | `landing.html:28` — domyślna nazwa scenariusza w przykładzie; także przyciski scenariuszy w `landing.html:42-44` i `landing.js` (patrz RES-01). |
| LP-15 | `Założenia przykładu` | `landing.html:29` — `aria-label` znaku zapytania przy przykładzie. |
| LP-16 | `Przykład poglądowy dla osoby w wieku 40 lat:` | `landing.html:29` — pierwszy akapit tooltipa przykładu. |
| LP-17 | `16 000 zł brutto pensji i 8 000 zł wpłat miesięcznie,` | `landing.html:29` — lista założeń przykładu. |
| LP-18 | `500 000 zł oszczędności na start,` | `landing.html:29` — lista założeń przykładu. |
| LP-19 | `od 45 lat Barista FIRE z pensją 3 000 zł na rękę,` | `landing.html:29` — lista założeń przykładu. |
| LP-20 | `od 55 lat pełne FIRE, od 65 lat ZUS,` | `landing.html:29` — lista założeń przykładu. |
| LP-21 | `plan do 85. roku życia.` | `landing.html:29` — lista założeń przykładu. |
| LP-22 | `Budżet to najniższa miesięczna kwota na rękę w całym planie. Kwoty są zaokrąglone — Twój plan policzy Asystent.` | `landing.html:29` — drugi akapit tooltipa; `Budżet` jest pogrubione. |
| LP-23 | `Budżet na życie:` | `landing.html:31` — etykieta wyniku przykładu; obok `5 000 zł/mies.` (dynamiczne). |
| LP-24 | `5 000 zł` | `landing.html:31` — przykładowa kwota budżetu (dynamiczna według scenariusza w `landing.js`: 3 000 zł / 5 000 zł / 7 600 zł). |
| LP-25 | `/mies.` | `landing.html:31` — jednostka przy kwocie. |
| LP-26 | `Od 55. roku życia do końca planu — z portfela, ZUS i pracy na część etatu.` | `landing.html:32` — opis przykładowego planu pod kwotą. |
| LP-27 | `Etapy przykładowego planu` | `landing.html:34` — `aria-label` osi etapów w przykładzie. |
| LP-28 | `Akumulacja` | `landing.html:35` — etap na wstędze przykładu. |
| LP-29 | `Barista FIRE` | `landing.html:36` — etap na wstędze przykładu. |
| LP-30 | `Pełne FIRE` | `landing.html:37` — etap na wstędze przykładu. |
| LP-31 | `ZUS + portfel` | `landing.html:38` — etap na wstędze przykładu. |
| LP-32 | `Scenariusz rynkowy przykładu` | `landing.html:41` — `aria-label` grupy przycisków scenariuszy. |
| LP-33 | `Bessa` | `landing.html:42` — przycisk scenariusza przykładu (wynik 3 000 zł); także RES-01. |
| LP-34 | `Hossa` | `landing.html:44` — przycisk scenariusza przykładu (wynik 7 600 zł); także RES-01. |
| LP-35 | `Zacznij od pytania` | `landing.html:52` — eyebrow sekcji pytań. |
| LP-36 | `Które z nich zadajesz sobie dziś?` | `landing.html:53` — nagłówek sekcji pytań. |
| LP-37 | `Ile będę mieć miesięcznie, gdy przestanę pracować?` | `landing.html:58` — tytuł karty pytania 1. |
| LP-38 | `Znasz oszczędności i wiek FIRE — policzymy budżet na życie.` | `landing.html:59` — opis karty pytania 1. |
| LP-39 | `Policz budżet` | `landing.html:60` — link/akcja karty pytania 1. |
| LP-40 | `Ile muszę dziś odkładać co miesiąc?` | `landing.html:64` — tytuł karty pytania 2. |
| LP-41 | `Znasz budżet i wiek FIRE — policzymy potrzebną wpłatę.` | `landing.html:65` — opis karty pytania 2. |
| LP-42 | `Policz wpłatę` | `landing.html:66` — akcja karty pytania 2. |
| LP-43 | `W jakim wieku mogę przestać pracować?` | `landing.html:70` — tytuł karty pytania 3. |
| LP-44 | `Znasz oszczędności i budżet — policzymy najwcześniejszy wiek.` | `landing.html:71` — opis karty pytania 3. |
| LP-45 | `Policz wiek` | `landing.html:72` — akcja karty pytania 3. |
| LP-46 | `Jak to działa` | `landing.html:80` — eyebrow sekcji kroków. |
| LP-47 | `Od pytania do planu w kilka minut` | `landing.html:81` — nagłówek sekcji kroków. |
| LP-48 | `Odpowiadasz na pytania` | `landing.html:86` — tytuł kroku 1. |
| LP-49 | `Wiek, praca, oszczędności i to, jak chcesz zwolnić. Znaki ? przy pytaniach podpowiadają, co wpisać i skąd wziąć dane.` | `landing.html:87` — opis kroku 1; `?` jest w `<strong>`. |
| LP-50 | `Dostajesz plan rok po roku` | `landing.html:91` — tytuł kroku 2. |
| LP-51 | `Etapy, wypłaty z kont, podatki i emerytura ZUS.` | `landing.html:92` — opis kroku 2. |
| LP-52 | `Sprawdzasz go w gorszych czasach` | `landing.html:96` — tytuł kroku 3. |
| LP-53 | `Bessa, hossa i krach tuż przed FIRE.` | `landing.html:97` — opis kroku 3. |
| LP-54 | `Dopracowujesz i porównujesz` | `landing.html:101` — tytuł kroku 4. |
| LP-55 | `W Symulatorze zmienisz każdy etap i konto.` | `landing.html:102` — opis kroku 4. |
| LP-56 | `Polskie zasady` | `landing.html:110` — eyebrow sekcji zasad. |
| LP-57 | `Przepisy liczymy za Ciebie` | `landing.html:111` — nagłówek sekcji zasad. |
| LP-58 | `Emerytura ZUS` | `landing.html:116` — tytuł reguły. |
| LP-59 | `Kapitał, waloryzacja i tablice GUS.` | `landing.html:117` — opis reguły. |
| LP-60 | `IKE, IKZE, OIPE` | `landing.html:121` — tytuł reguły. |
| LP-61 | `Limity wpłat, ulga i podatek przy wypłacie.` | `landing.html:122` — opis reguły. |
| LP-62 | `PPK i PPE` | `landing.html:126` — tytuł reguły. |
| LP-63 | `Wpłaty pracodawcy i dopłaty państwa.` | `landing.html:127` — opis reguły. |
| LP-64 | `PIT i składki` | `landing.html:131` — tytuł reguły. |
| LP-65 | `Etat, B2B, ryczałt, skala i liniowy.` | `landing.html:132` — opis reguły. |
| LP-66 | `Podatek Belki` | `landing.html:136` — tytuł reguły. |
| LP-67 | `Od zysku, przy każdej wypłacie z rachunku.` | `landing.html:137` — opis reguły. |
| LP-68 | `OKI i obligacje` | `landing.html:141` — tytuł reguły. |
| LP-69 | `Bezpieczna część portfela, też po FIRE.` | `landing.html:142` — opis reguły. |
| LP-70 | `Uczciwie o niepewności` | `landing.html:150` — eyebrow sekcji. |
| LP-71 | `Model, nie wróżba` | `landing.html:151` — nagłówek sekcji. |
| LP-72 | `Każda kwota w dzisiejszej sile nabywczej.` | `landing.html:153` — lista cech modelu. |
| LP-73 | `Trzy scenariusze rynku zamiast jednej liczby.` | `landing.html:154` — lista cech modelu. |
| LP-74 | `Test krachu tuż przed przejściem na FIRE.` | `landing.html:155` — lista cech modelu. |
| LP-75 | `Każde założenie zmienisz w Konfiguracji.` | `landing.html:156` — lista cech modelu. |
| LP-76 | `To narzędzie do myślenia „co, jeśli”, nie prognoza ani porada inwestycyjna.` | `landing.html:158` — nota pod listą. |
| LP-77 | `Hossa`, `Realne`, `Bessa` | `landing.html:162-164` — etykiety pasm na grafice niepewności (kolejno Hossa, Realne, Bessa). |
| LP-78 | `Krach` | `landing.html:178` — znacznik krachu na grafice. |
| LP-79 | `Trzy tryby` | `landing.html:186` — eyebrow sekcji trybów. |
| LP-80 | `Wybierz, jak chcesz pracować` | `landing.html:187` — nagłówek sekcji trybów. |
| LP-81 | `Asystent` | `landing.html:192` — tytuł karty trybu. |
| LP-82 | `Kilka pytań i gotowy plan w trzech scenariuszach.` | `landing.html:193` — opis trybu Asystent. |
| LP-83 | `Najszybszy start` | `landing.html:194` — chip na karcie Asystenta. |
| LP-84 | `Symulator` | `landing.html:198` — tytuł karty trybu. |
| LP-85 | `Etapy, konta i zdarzenia ustawiasz sam, rok po roku.` | `landing.html:199` — opis trybu Symulator. |
| LP-86 | `Pełna kontrola` | `landing.html:200` — chip na karcie Symulatora. |
| LP-87 | `Porównywarka` | `landing.html:204` — tytuł karty trybu. |
| LP-88 | `Do czterech zapisanych planów obok siebie.` | `landing.html:205` — opis trybu Porównywarka. |
| LP-89 | `Masz już plany` | `landing.html:206` — chip na karcie Porównywarki. |
| LP-90 | `Twój plan w kilka minut` | `landing.html:213` — nagłówek sekcji końcowej. |
| LP-91 | `Bez konta i logowania. Plan zapiszesz jako plik na swoim dysku.` | `landing.html:214` — lead sekcji końcowej. |
| LP-92 | `Przepisy: stan na {legal_review}. Projekt open source na licencji MIT.` | `landing.html:218` — stopka; `{legal_review}` to data z backendu. |
| LP-93 | `Kod i dokumentacja na GitHubie` | `landing.html:218` — link w stopce. |

### 4.3. Pomoc (`help.html`, `help.js`, `app/web/routes.py`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| HELP-01 | `Dane i pojęcia do planu` | `help.html:3` — podtytuł w topbarze. |
| HELP-02 | `Dane i pojęcia do planu` | `help.html:9` — nagłówek strony. |
| HELP-03 | `Co chcesz sprawdzić?` | `help.html:17` — tytuł spisu treści. |
| HELP-04 | `Asystent` | `help.html:20,59` — grupa w spisie i etykieta sekcji. |
| HELP-05 | `Jak korzystać` | `help.html:21` — link spisu (szczegóły). |
| HELP-06 | `skrót na start` | `help.html:21` — opis linku spisu. |
| HELP-07 | `Praca i budżet` | `help.html:24,74` — grupa w spisie i etykieta sekcji. |
| HELP-08 | `Etat` | `help.html:25` — link spisu. |
| HELP-09 | `wynagrodzenie` | `help.html:25` — opis linku spisu. |
| HELP-10 | `B2B` | `help.html:26` — link spisu. |
| HELP-11 | `przychód i koszty` | `help.html:26` — opis linku spisu. |
| HELP-12 | `Budżet` | `help.html:27` — link spisu. |
| HELP-13 | `wydatki na życie` | `help.html:27` — opis linku spisu. |
| HELP-14 | `Oszczędności` | `help.html:28` — link spisu. |
| HELP-15 | `miesięczna wpłata` | `help.html:28` — opis linku spisu. |
| HELP-16 | `Emerytura` | `help.html:31,146` — grupa w spisie i etykieta sekcji. |
| HELP-17 | `ZUS` | `help.html:32` — link spisu. |
| HELP-18 | `kapitał na emeryturę` | `help.html:32` — opis linku spisu. |
| HELP-19 | `OFE` | `help.html:33` — link spisu. |
| HELP-20 | `fundusz emerytalny` | `help.html:33` — opis linku spisu. |
| HELP-21 | `W pracy` | `help.html:36,218` — grupa w spisie i etykieta sekcji. |
| HELP-22 | `PPK` | `help.html:37` — link spisu. |
| HELP-23 | `saldo programu` | `help.html:37` — opis linku spisu. |
| HELP-24 | `PPE` | `help.html:38` — link spisu. |
| HELP-25 | `saldo programu` | `help.html:38` — opis linku spisu. |
| HELP-26 | `Własne konta` | `help.html:41,271` — grupa w spisie i etykieta sekcji. |
| HELP-27 | `IKE` | `help.html:42` — link spisu. |
| HELP-28 | `saldo konta` | `help.html:42` — opis linku spisu. |
| HELP-29 | `IKZE` | `help.html:43` — link spisu. |
| HELP-30 | `saldo konta` | `help.html:43` — opis linku spisu. |
| HELP-31 | `OIPE` | `help.html:44` — link spisu. |
| HELP-32 | `saldo konta` | `help.html:44` — opis linku spisu. |
| HELP-33 | `Słownik` | `help.html:47,346` — grupa w spisie i etykieta sekcji. |
| HELP-34 | `Pojęcia` | `help.html:48` — link spisu. |
| HELP-35 | `słownik planu` | `help.html:48` — opis linku spisu. |
| HELP-36 | `Dane` | `help.html:51` — grupa w spisie. |
| HELP-37 | `Prywatność` | `help.html:52` — link spisu. |
| HELP-38 | `dane w przeglądarce` | `help.html:52` — opis linku spisu. |
| HELP-39 | `Jak korzystać z Asystenta` | `help.html:63` — tytuł karty. |
| HELP-40 | `Nie wiesz, co wpisać?` | `help.html:66` — punkt listy. |
| HELP-41 | `Wybierz znak ? przy pytaniu — zobaczysz wyjaśnienie i przykład. Wpisz przybliżoną kwotę; to wystarczy.` | `help.html:66` — punkt listy; `?` jest pogrubione. |
| HELP-42 | `Nie znasz pojęcia albo skąd wziąć liczbę?` | `help.html:67` — punkt listy. |
| HELP-43 | `Otwórz link w podpowiedzi — wrócisz do tego samego kroku z odpowiedziami i wynikiem.` | `help.html:67` — punkt listy. |
| HELP-44 | `Chcesz zrobić przerwę?` | `help.html:68` — punkt listy. |
| HELP-45 | `Asystent zapisuje odpowiedzi w pamięci przeglądarki — wrócisz do nich na tym samym urządzeniu.` | `help.html:68` — punkt listy. |
| HELP-46 | `Etat — wynagrodzenie` | `help.html:79` — tytuł karty. |
| HELP-47 | `Najprościej` | `help.html:84` — etykieta odpowiedzi w kartach (powtarza się w każdej karcie). |
| HELP-48 | `Aktualne miesięczne brutto z umowy o pracę albo najnowszej listy płac.` | `help.html:85` — odpowiedź „Najprościej” w karcie etatu. |
| HELP-49 | `Przy zmiennym wynagrodzeniu policz średnią z typowych miesięcy.` | `help.html:85` — dopełnienie odpowiedzi w karcie etatu. |
| HELP-50 | `Przy stałej pensji wpisz kwotę z umowy o pracę albo najnowszej listy płac. Przy zmiennym dochodzie podaj średnią z kilku typowych miesięcy albo sumę typowych 12 miesięcy i wybierz tryb roczny. Od kwoty brutto nie odejmuj składek ZUS ani podatku — plan liczy je sam.` | `help.html:88` — akapit w karcie etatu. |
| HELP-51 | `Regularną premię albo 13. pensję możesz wliczyć w typową kwotę. Jednorazowego, nietypowego dodatku nie utrwalaj na cały plan, bo zawyży każdy symulowany rok.` | `help.html:89` — akapit w karcie etatu. |
| HELP-52 | `Jeśli znasz tylko wypłatę na rękę, wybierz tryb netto. Plan przeliczy ją na brutto według zasad z Konfiguracji, a wynik oznaczy jako szacunek.` | `help.html:90` — akapit w karcie etatu. |
| HELP-53 | `B2B — przychód i koszty` | `help.html:96` — tytuł karty. |
| HELP-54 | `Średni miesięczny przychód z 3–12 typowych miesięcy (bez VAT) i osobne średnie koszty firmowe.` | `help.html:102` — odpowiedź „Najprościej” w karcie B2B. |
| HELP-55 | `Przy zmiennym przychodzie weź średnią z 3–12 typowych miesięcy, zależnie od tego, jak bardzo kwoty się wahają. Przy stałych fakturach wystarczy jeden typowy miesiąc. Koszty podaj jako osobną średnią miesięczną.` | `help.html:105` — akapit w karcie B2B. |
| HELP-56 | `Przychód wpisz bez VAT, jeśli wystawiasz faktury z VAT. Jeśli nie jesteś płatnikiem VAT, wpisz kwotę z faktury. Składki ZUS i podatek plan liczy osobno — nie odejmuj ich od przychodu.` | `help.html:106` — akapit w karcie B2B. |
| HELP-57 | `Jeśli znasz tylko kwotę na rękę po ZUS i podatku, wybierz tryb „Na rękę”. Plan przeliczy ją na przychód.` | `help.html:107` — akapit w karcie B2B. |
| HELP-58 | `Budżet na życie` | `help.html:113` — tytuł karty. |
| HELP-59 | `Typowe miesięczne wydatki z kilku miesięcy i 1/12 większych wydatków rocznych.` | `help.html:119` — odpowiedź „Najprościej” w karcie budżetu. |
| HELP-60 | `Dodaj zwykłe wydatki z kilku typowych miesięcy i 1/12 przewidywanych większych wydatków w roku, np. ubezpieczeń, wyjazdów albo podatków od nieruchomości.` | `help.html:122` — akapit w karcie budżetu. |
| HELP-61 | `Z budżetu wyłącz wpłaty na inwestycje i gotówkę oraz zobowiązania, które wpiszesz osobno w kroku o oszczędnościach. Plan dolicza zobowiązania do wypłat w latach, w których trwają.` | `help.html:123` — akapit w karcie budżetu. |
| HELP-62 | `Miesięczne oszczędności` | `help.html:129` — tytuł karty. |
| HELP-63 | `Rzeczywista, możliwa do utrzymania średnia wpłata na inwestycje i gotówkę.` | `help.html:135` — odpowiedź „Najprościej” w karcie oszczędności. |
| HELP-64 | `Podaj średnią kwotę, którą co miesiąc wpłacasz na inwestycje i gotówkę. Wpisz realną kwotę, możliwą do utrzymania przez cały plan, a nie ambitny cel. Nie wliczaj składek ZUS i PPK potrącanych z pensji.` | `help.html:138` — akapit w karcie oszczędności. |
| HELP-65 | `Prosta kontrola: od dochodu na rękę odejmij budżet na życie i zobowiązania wpisane osobno. To, co zostaje, to orientacyjna przestrzeń na oszczędności.` | `help.html:139` — akapit w karcie oszczędności. |
| HELP-66 | `ZUS — Twoja emerytura` | `help.html:151` — tytuł karty. |
| HELP-67 | `Czego szukać` | `help.html:156` — etykieta odpowiedzi w kartach emerytalnych (powtarza się). |
| HELP-68 | `„Suma kwot na koncie i subkoncie” — jedna gotowa liczba z najnowszej informacji ZUS.` | `help.html:157` — odpowiedź w karcie ZUS; cytat jest pogrubiony. |
| HELP-69 | `ZUS zapisuje Twoje pieniądze na koncie i subkoncie. Informację odświeża raz w roku — do planu wystarczy najnowsza.` | `help.html:160` — akapit w karcie ZUS. |
| HELP-70 | `Gdzie wejść` | `help.html:161` (i inne karty) — etykieta sekcji instrukcji. |
| HELP-71 | `Na komputerze` | `help.html:164` — tytuł ścieżki w karcie ZUS. |
| HELP-72 | `Zaloguj się do eZUS → Panel ubezpieczonego.` | `help.html:166` — krok 1 na komputerze; link „eZUS” i pogrubienie. |
| HELP-73 | `Wybierz Informacje o stanie konta → najnowszą informację.` | `help.html:167` — krok 2; „Informacje o stanie konta” pogrubione. |
| HELP-74 | `Znajdź pozycję „Suma kwot na koncie i subkoncie”.` | `help.html:168` — krok 3. |
| HELP-75 | `W telefonie` | `help.html:172` — tytuł ścieżki w karcie ZUS. |
| HELP-76 | `Otwórz aplikację mZUS.` | `help.html:174` — krok 1 w telefonie; „mZUS” link. |
| HELP-77 | `Wybierz Ubezpieczenia i składki → Twoja informacja o stanie konta w ZUS.` | `help.html:175` — krok 2; części pogrubione. |
| HELP-78 | `Dotknij Pokaż PDF i znajdź tę samą pozycję.` | `help.html:176` — krok 3; „Pokaż PDF” pogrubione. |
| HELP-79 | `Gdy nie wiesz albo nie masz` | `help.html:181` (i inne karty) — tytuł sekcji alternatywnej. |
| HELP-80 | `Nie masz konta w eZUS?` | `help.html:183` — pytanie w liście alternatywnej. |
| HELP-81 | `Załóż je online przez login.gov.pl (np. Profilem Zaufanym lub mObywatelem). eZUS to dawna PUE ZUS — to samo konto.` | `help.html:183` — odpowiedź; „Załóż je online” link. |
| HELP-82 | `Nie znasz kwoty?` | `help.html:184` — pytanie w liście alternatywnej. |
| HELP-83 | `Nie musisz jej teraz szukać.` | `help.html:184` — odpowiedź. |
| HELP-84 | `OFE — fundusz emerytalny` | `help.html:192` — tytuł karty. |
| HELP-85 | `Saldo rachunku w Twoim OFE — z serwisu funduszu albo z ostatniego wyciągu. Suma składek przekazanych do OFE widoczna w eZUS to nie saldo.` | `help.html:198` — odpowiedź w karcie OFE; pierwsza część pogrubiona. |
| HELP-86 | `OFE to fundusz, do którego część Twoich składek emerytalnych mogła trafiać. Nie każdy ma OFE.` | `help.html:201` — akapit w karcie OFE. |
| HELP-87 | `Sprawdź, czy należysz: w eZUS wybierz Panel ubezpieczonego → OFE → Członkostwo w OFE. Zobaczysz nazwę funduszu albo brak członkostwa.` | `help.html:204` — krok 1 w karcie OFE; „eZUS” link, ścieżka pogrubiona. |
| HELP-88 | `Saldo sprawdzisz na stronie swojego OFE albo na ostatnim wyciągu.` | `help.html:205` — krok 2. |
| HELP-89 | `Nie należysz do OFE?` | `help.html:210` — pytanie w liście alternatywnej. |
| HELP-90 | `Nie musisz nic sprawdzać.` | `help.html:210` — odpowiedź. |
| HELP-91 | `Nie wiesz, gdzie się zalogować?` | `help.html:211` — pytanie w liście alternatywnej. |
| HELP-92 | `Pomoże lista OFE i ich stron (KNF).` | `help.html:211` — odpowiedź z linkiem „lista OFE i ich stron (KNF)”. |
| HELP-93 | `PPK — program w pracy` | `help.html:223` — tytuł karty. |
| HELP-94 | `Łączne saldo PPK z MojePPK — ze wszystkich rachunków, także z byłych prac.` | `help.html:229` — odpowiedź w karcie PPK. |
| HELP-95 | `Do Twoich wpłat dokładają pracodawca i państwo. Konto zostaje Twoje po zmianie pracy.` | `help.html:232` — akapit w karcie PPK. |
| HELP-96 | `Zaloguj się do MojePPK Profilem Zaufanym albo kontem w serwisie.` | `help.html:235` — krok 1; „MojePPK” link. |
| HELP-97 | `Zobaczysz łączną kwotę wszystkich swoich rachunków PPK i historię wpłat.` | `help.html:236` — krok 2. |
| HELP-98 | `Nie wiesz, czy masz PPK?` | `help.html:240` — pytanie. |
| HELP-99 | `Sprawdź listę płac albo zapytaj kadry.` | `help.html:240` — odpowiedź. |
| HELP-100 | `Nie masz?` | `help.html:240` — pytanie. |
| HELP-101 | `Nie musisz nic szukać.` | `help.html:240` — odpowiedź. |
| HELP-102 | `PPE — program pracodawcy` | `help.html:247` — tytuł karty. |
| HELP-103 | `Saldo PPE — z działu kadr albo od instytucji prowadzącej program.` | `help.html:253` — odpowiedź w karcie PPE. |
| HELP-104 | `Program prowadzi pracodawca — zwykle to on wpłaca, a Ty możesz dopłacać. Nie ma tu jednego serwisu jak MojePPK.` | `help.html:256` — akapit w karcie PPE. |
| HELP-105 | `Zapytaj dział kadr albo instytucję, która prowadzi program (bank, fundusz, ubezpieczyciel).` | `help.html:259` — krok 1. |
| HELP-106 | `Jeśli nie wiesz kto to — sprawdź w rejestrze PPE (KNF).` | `help.html:260` — krok 2 z linkiem „rejestrze PPE (KNF)”. |
| HELP-107 | `Nie masz PPE?` | `help.html:264` — pytanie. |
| HELP-108 | `Nie musisz nic szukać.` | `help.html:264` — odpowiedź. |
| HELP-109 | `IKE, IKZE i OIPE to trzy różne konta. Każde sprawdzasz osobno — nie ma jednego serwisu ze wszystkimi saldami.` | `help.html:272` — nota pod nagłówkiem sekcji „Własne konta”. |
| HELP-110 | `IKE — Twoje konto emerytalne` | `help.html:277` — tytuł karty. |
| HELP-111 | `Aktualne saldo IKE — z serwisu instytucji albo z ostatniego wyciągu.` | `help.html:283` — odpowiedź w karcie IKE. |
| HELP-112 | `Zakładasz je sam w banku, biurze maklerskim, funduszu inwestycyjnym lub firmie ubezpieczeniowej.` | `help.html:286` — akapit w karcie IKE. |
| HELP-113 | `Zaloguj się do serwisu instytucji, która prowadzi Twoje konto, albo sięgnij po ostatni wyciąg.` | `help.html:289` — krok w karcie IKE. |
| HELP-114 | `Nie masz IKE?` | `help.html:293` — pytanie. |
| HELP-115 | `Nie musisz nic szukać.` | `help.html:293` — odpowiedź. |
| HELP-116 | `IKZE — konto z ulgą podatkową` | `help.html:300` — tytuł karty. |
| HELP-117 | `Aktualne saldo IKZE — z serwisu instytucji albo z ostatniego wyciągu.` | `help.html:306` — odpowiedź w karcie IKZE. |
| HELP-118 | `Zakładasz je sam w banku, biurze maklerskim, funduszu inwestycyjnym lub firmie ubezpieczeniowej. Wpłaty obniżają Twój podatek.` | `help.html:309` — akapit w karcie IKZE. |
| HELP-119 | `Zaloguj się do serwisu instytucji, która prowadzi Twoje konto, albo sięgnij po ostatni wyciąg.` | `help.html:312` — krok w karcie IKZE. |
| HELP-120 | `Nie masz IKZE?` | `help.html:316` — pytanie. |
| HELP-121 | `Nie musisz nic szukać.` | `help.html:316` — odpowiedź. |
| HELP-122 | `OIPE — europejskie konto emerytalne` | `help.html:323` — tytuł karty. |
| HELP-123 | `Aktualne saldo OIPE — z serwisu instytucji albo z ostatniego wyciągu.` | `help.html:329` — odpowiedź w karcie OIPE. |
| HELP-124 | `Zakładasz je sam — masz je tylko wtedy, jeśli je otworzyłeś.` | `help.html:332` — akapit w karcie OIPE. |
| HELP-125 | `Zaloguj się do serwisu instytucji, która prowadzi Twoje konto, albo sięgnij po ostatni wyciąg.` | `help.html:335` — krok w karcie OIPE. |
| HELP-126 | `Nie otworzyłeś OIPE?` | `help.html:339` — pytanie. |
| HELP-127 | `Nie musisz nic szukać.` | `help.html:339` — odpowiedź. |
| HELP-128 | `Słownik pojęć` | `help.html:350` — tytuł karty słownika. |
| HELP-129 | `FIRE` / `Niezależność finansowa i możliwość wcześniejszego zakończenia pracy.` | `help.html:354-355` — para termin/definicja w słowniczku. |
| HELP-130 | `Pełne FIRE` / `Całkowite zakończenie pracy w wybranym wieku.` | `help.html:358-359` — para słownika. |
| HELP-131 | `Coast FIRE` / `Pracujesz na część etatu; z pensji opłacasz bieżące życie, a wcześniej zebrany portfel rośnie bez nowych wpłat.` | `help.html:362-363` — para słownika. |
| HELP-132 | `Barista FIRE` / `Pracujesz na część etatu, ale pensja nie wystarcza na wszystkie wydatki — różnicę dopłacasz z portfela.` | `help.html:366-367` — para słownika. |
| HELP-133 | `IKE / IKZE / OIPE` / `Opakowania podatkowe z limitem wpłat. Nie są klasą ryzyka — ryzyko wynika z rodzaju inwestycji w środku.` | `help.html:370-371` — para słownika. |
| HELP-134 | `OKI` / `Oszczędnościowe lub inwestycyjne: od aktywów ponad wspólny limit płacisz podatek, a wypłaty są bez podatku Belki.` | `help.html:374-375` — para słownika. |
| HELP-135 | `PPK / PPE` / `Pracownicze programy emerytalne. W PPK wpłacasz Ty, pracodawca i państwo; w PPE zwykle Ty i pracodawca.` | `help.html:378-379` — para słownika. |
| HELP-136 | `ROI` / `Średnioroczny zwrot przyjęty w symulacji: ponad inflację, po opłatach produktu, przed podatkiem. Założenie scenariuszowe, nie prognoza.` | `help.html:382-383` — para słownika. |
| HELP-137 | `ŚDTŻ` / `Średnie dalsze trwanie życia z tablicy GUS. ZUS dzieli przez nie kapitał, wyliczając emeryturę. Horyzontu planu nie wyznacza.` | `help.html:386-387` — para słownika; jedyne dozwolone miejsce skrótu „ŚDTŻ” (por. §2). |
| HELP-138 | `Budżet na życie` / `Kwota, którą możesz wydać co miesiąc po opłaceniu zobowiązań — z portfela, ZUS i ewentualnej pracy.` | `help.html:390-391` — para słownika. |
| HELP-139 | `Horyzont planu` / `Wiek, do którego liczymy wypłaty, metryki i kapitał końcowy. Wykresy dorysowują ZUS do 100 r.ż., ale metryki kończą się na horyzoncie.` | `help.html:394-395` — para słownika. |
| HELP-140 | `Bessa / Realne / Hossa` / `Scenariusze rynkowe: ten sam plan przy innej inflacji, zwrotach i waloryzacji ZUS. Nie są prognozą.` | `help.html:398-399` — para słownika. |
| HELP-141 | `Dane w przeglądarce` | `help.html:406,410` — etykieta sekcji i tytuł karty. |
| HELP-142 | `Odpowiedzi Asystenta, plany, konfigurację i porównania zapisujemy tylko w tej przeglądarce. Na wspólnym urządzeniu inne osoby mogą je zobaczyć. Zapis w przeglądarce nie jest kopią zapasową — wyczyszczenie danych witryny usunie go.` | `help.html:412` — akapit w karcie prywatności. |
| HELP-143 | `Wyczyść dane zapisane w tej przeglądarce` | `help.html:414` — przycisk otwierający potwierdzenie. |
| HELP-144 | `Usuniemy wszystkie dane FIRE Simulator zapisane w tej przeglądarce: odpowiedzi i plany Asystenta, konfigurację, presety, dane Symulatora i Porównywarki. Tej operacji nie można cofnąć.` | `help.html:418` — tekst potwierdzenia usunięcia danych. |
| HELP-145 | `Wyczyść wszystkie dane` | `help.html:420` — przycisk potwierdzenia. |
| HELP-146 | `Anuluj` | `help.html:421` — przycisk anulowania. |
| HELP-147 | `Sprawdzone 18.12.2026 na stronach ZUS, PFR Portal PPK i KNF.` | `help.html:432` — stopka pomocy. |
| HELP-148 | `Usunięto dane zapisane w tej przeglądarce.` | `static/js/help.js:59` — status po udanym czyszczeniu. |
| HELP-149 | `Nie udało się usunąć danych z tej przeglądarki.` | `static/js/help.js:60` — status błędu. |
| HELP-150 | `Wróć do Asystenta` | `app/web/routes.py:115` — domyślna etykieta przycisku powrotu (gdy wejście bez `?from=`). |
| HELP-151 | `Wróć do Symulatora` | `app/web/routes.py:116` — etykieta powrotu przy `?from=sim`. |
| HELP-152 | `Wróć do Porównywarki` | `app/web/routes.py:117` — etykieta powrotu przy `?from=compare`. |
| HELP-153 | `Wróć do Asystenta` | `app/web/routes.py:125` — fallback etykiety. |

### 4.4. Asystent (`wizard.html` + `wizard-*.js`)

#### 4.4.1. Powłoka, postęp, panele potwierdzeń i nawigacja

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| WZ-001 | `Asystent niezależności finansowej` | `wizard.html:3` — podtytuł w topbarze. |
| WZ-002 | `Postęp asystenta` | `wizard.html:12` — `aria-label` paska postępu. |
| WZ-003 | `Usunąć zapisane odpowiedzi i wynik Asystenta z tej przeglądarki? Ustawienia ogólne, presety i dane Symulatora zostaną bez zmian.` | `wizard.html:19` — baner potwierdzenia resetu Asystenta. |
| WZ-004 | `Usuń i zacznij od zera` | `wizard.html:21` — przycisk potwierdzenia. |
| WZ-005 | `Anuluj` | `wizard.html:22,31,41` — anulowanie. |
| WZ-006 | `Przenieś dane i zacznij` | `wizard.html:30` — potwierdzenie przeniesienia danych początkowych. |
| WZ-007 | `Pobierz poprzedni plan (.sim.json)` | `wizard.html:32` — opcjonalny przycisk pobrania poprzedniego planu. |
| WZ-008 | `Wyczyścimy wszystkie dane FIRE Simulator zapisane w tej przeglądarce: odpowiedzi i plany Asystenta, konfigurację, presety, dane Symulatora i Porównywarki. Tej operacji nie można cofnąć.` | `wizard.html:38` — baner potwierdzenia wyczyszczenia wszystkich danych. |
| WZ-009 | `Wyczyść wszystkie dane` | `wizard.html:40` — przycisk potwierdzenia. |
| WZ-010 | `Jakiego planu dziś szukasz?` | `wizard.html:50` — pytanie kroku 1 (panel celu). |
| WZ-011 | `Każde pytanie prowadzi do innej odpowiedzi: budżetu na życie, potrzebnej wpłaty albo wieku FIRE.` | `wizard.html:51` — tooltip kroku 1, akapit 1. |
| WZ-012 | `Dalej zapytamy tylko o to, czego potrzebujemy do wyliczenia.` | `wizard.html:51` — tooltip kroku 1, akapit 2. |
| WZ-013 | `Kilka minut i kilka kroków. Możesz wrócić w każdej chwili.` | `wizard.html:54` — podtytuł kroku 1. |
| WZ-014 | `Wróć do zapisanego planu` | `wizard.html:60` — link w panelu powrotu. |
| WZ-015 | `Nowy plan z poprzednimi danymi początkowymi` | `wizard.html:61` — przycisk w panelu powrotu. |
| WZ-016 | `Zacznij od zera` | `wizard.html:62` — przycisk w panelu powrotu. |
| WZ-017 | `Usuwa wszystkie dane FIRE Simulator zapisane w tej przeglądarce` | `wizard.html:65` — `title` przycisku czyszczenia danych. |
| WZ-018 | `Wyczyść dane z tej przeglądarki` | `wizard.html:65` — etykieta przycisku czyszczenia danych. |
| WZ-019 | `Jak korzystać z Asystenta` | `wizard.html:73` — tytuł inline onboardingu. |
| WZ-020 | `Nie wiesz, co wpisać?` | `wizard.html:75` — punkt onboardingu. |
| WZ-021 | `Wybierz znak ? przy pytaniu — zobaczysz wyjaśnienie i przykład. Wpisz przybliżoną kwotę; to wystarczy.` | `wizard.html:75` — punkt onboardingu; `?` pogrubione. |
| WZ-022 | `Nie znasz pojęcia albo skąd wziąć liczbę?` | `wizard.html:76` — punkt onboardingu. |
| WZ-023 | `Otwórz link w podpowiedzi — wrócisz do tego samego kroku z odpowiedziami i wynikiem.` | `wizard.html:76` — punkt onboardingu. |
| WZ-024 | `Chcesz zrobić przerwę?` | `wizard.html:77` — punkt onboardingu. |
| WZ-025 | `Asystent zapisuje odpowiedzi w pamięci przeglądarki — wrócisz do nich na tym samym urządzeniu.` | `wizard.html:77` — punkt onboardingu. |
| WZ-026 | `Rozumiem` | `wizard.html:80` — przycisk zamknięcia onboardingu. |
| WZ-028 | `Ile będę mieć miesięcznie, gdy przestanę pracować?` | `wizard.html:91` — karta ścieżki 1. |
| WZ-029 | `Znam swoje oszczędności i wiek FIRE. Policz budżet na życie.` | `wizard.html:92` — opis ścieżki 1. |
| WZ-030 | `Ile muszę dziś odkładać co miesiąc?` | `wizard.html:97` — karta ścieżki 2. |
| WZ-031 | `Znam budżet na życie i wiek FIRE. Policz miesięczną wpłatę.` | `wizard.html:98` — opis ścieżki 2. |
| WZ-032 | `W jakim wieku mogę przestać pracować?` | `wizard.html:103` — karta ścieżki 3. |
| WZ-033 | `Znam oszczędności i budżet na życie. Policz najwcześniejszy wiek FIRE.` | `wizard.html:104` — opis ścieżki 3. |
| WZ-034 | `Dalej` | `wizard.html:1027` — przycisk przejścia dalej (dynamiczny; na wyniku „Pokaż wynik” itd. — patrz `wizard-steps.js`). |
| WZ-035 | `Wstecz` | `wizard.html:1018` — `aria-label` i `title` przycisku wstecz. |
| WZ-036 | `Pomoc` | `wizard.html:1019` — `aria-label` przycisku pomocy. |
| WZ-037 | `Pomoc — dane i pojęcia do planu` | `wizard.html:1019` — `title` przycisku pomocy. |
| WZ-038 | `Zacznij od nowa` | `wizard.html:1021` — `aria-label` przycisku resetu. |
| WZ-039 | `Usuwa zapisany postęp i wraca do kroku 1` | `wizard.html:1021` — `title` przycisku resetu. |
| WZ-040 | `Zapisz plan (.sim.json)` | `wizard.html:1022` — `aria-label` eksportu planu. |
| WZ-041 | `Zapisz plan jako plik .sim.json — wczytasz go w Symulatorze i Porównywarce; plik zostaje na Twoim dysku.` | `wizard.html:1022` — `title` eksportu. |
| WZ-042 | `Krok 1 / 9` | `wizard.html:1025` — licznik kroków (dynamiczny; wzorzec). |
| WZ-043 | `Krok {n} / 9` | `static/js/wizard-steps.js` — generowany licznik; zachowaj wzorzec. |

#### 4.4.2. Krok „Kilka słów o Tobie” (profil i zatrudnienie)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| WZ-044 | `Kilka słów o Tobie` | `wizard.html:111` — nagłówek kroku profilu. |
| WZ-045 | `Od wieku i płci zależą horyzont planu i wiek emerytalny ZUS. Od pracy zależą kolejne pytania.` | `wizard.html:112` — podtytuł kroku. |
| WZ-046 | `Płeć` | `wizard.html:119` — etykieta pola. |
| WZ-047 | `Ustawowy wiek emerytalny zależy od płci: {wiek kobiet} lat dla kobiet i {wiek mężczyzn} lat dla mężczyzn. Od tego wieku plan dolicza dożywotnią emeryturę ZUS.` | `wizard.html:120` — tooltip; wieki z `data-cfg="zus.retirement_age_f/m"`. |
| WZ-048 | `Od płci zależy też domyślny horyzont planu.` | `wizard.html:120` — drugi akapit tooltipa. |
| WZ-049 | `Kobieta` | `wizard.html:124` — opcja płci. |
| WZ-050 | `Mężczyzna` | `wizard.html:125` — opcja płci (domyślna). |
| WZ-051 | `Ile masz obecnie lat?` | `wizard.html:131` — pytanie/etykieta wieku. |
| WZ-052 | `Od tego wieku zaczyna się Twój plan, liczony rok po roku.` | `wizard.html:132` — tooltip wieku. |
| WZ-053 | `Zmniejsz wiek` | `wizard.html:137` — `aria-label` steppera. |
| WZ-054 | `Zwiększ wiek` | `wizard.html:139` — `aria-label` steppera. |
| WZ-055 | `Wiek` | `wizard.html:141` — `aria-label` suwaka wieku. |
| WZ-056 | `Jak dziś zarabiasz?` | `wizard.html:151` — nagłówek podsekcji formy pracy. |
| WZ-057 | `Od formy pracy zależą podatek, składki ZUS i przyszła emerytura.` | `wizard.html:152` — tooltip formy pracy, akapit 1. |
| WZ-058 | `W następnym kroku zapytamy tylko o to, co jej dotyczy.` | `wizard.html:152` — tooltip formy pracy, akapit 2. |
| WZ-059 | `Pracuję na etacie` | `wizard.html:159` — karta zatrudnienia. |
| WZ-060 | `Umowa o pracę. Zapytamy o pensję oraz PPK i PPE.` | `wizard.html:160` — opis karty. |
| WZ-061 | `Prowadzę działalność (B2B)` | `wizard.html:165` — karta zatrudnienia. |
| WZ-062 | `Zapytamy o formę opodatkowania, składkę ZUS i przychód.` | `wizard.html:166` — opis karty. |
| WZ-063 | `Nie pracuję zarobkowo` | `wizard.html:171` — karta zatrudnienia. |
| WZ-064 | `Mam inne źródło utrzymania: rentę, najem albo wsparcie partnera. Odkładam z niego, a nie z pensji.` | `wizard.html:172` — opis karty. |

#### 4.4.3. Krok „Twoja praca na etacie”

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| WZ-065 | `Twoja praca na etacie` | `wizard.html:180` — nagłówek kroku. |
| WZ-066 | `Od pensji liczymy składki ZUS, a w PPK i PPE dokłada pracodawca (w PPK także państwo).` | `wizard.html:181` — podtytuł kroku. |
| WZ-067 | `Wynagrodzenie` | `wizard.html:186` — etykieta panelu wynagrodzenia. |
| WZ-068 | `Podaj kwotę w wybranym trybie: brutto albo netto, miesięcznie albo rocznie.` | `wizard.html:187` — tooltip wynagrodzenia, akapit 1. |
| WZ-069 | `Przy stałej pensji wpisz aktualne miesięczne brutto z umowy o pracę albo najnowszej listy płac. Przy zmiennym dochodzie podaj średnią z typowych miesięcy albo sumę typowych 12 miesięcy w trybie rocznym.` | `wizard.html:187` — akapit 2. |
| WZ-070 | `Regularną premię albo 13. pensję możesz wliczyć w typową kwotę. Jednorazowego, nietypowego dodatku nie utrwalaj na cały plan. Tryb netto przelicza wypłatę na brutto — to szacunek według zasad z Konfiguracji.` | `wizard.html:187` — akapit 3. |
| WZ-071 | `Szczegóły: Jak podać wynagrodzenie.` | `wizard.html:187` — akapit 4 z linkiem do `/help?from=wizard#etat`; „Jak podać wynagrodzenie” jest linkiem. |
| WZ-072 | `Jaką kwotę wolisz podać?` | `wizard.html:192` — etykieta przełącznika trybu. |
| WZ-073 | `Brutto` | `wizard.html:195` — opcja trybu. |
| WZ-074 | `Netto (na rękę)` | `wizard.html:196` — opcja trybu. |
| WZ-075 | `Miesięcznie` | `wizard.html:199` — opcja okresu. |
| WZ-076 | `Rocznie` | `wizard.html:200` — opcja okresu. |
| WZ-077 | `Twoja pensja brutto (zł/mies.)` | `wizard.html:206` — etykieta pola (wariant dynamiczny z `wzUpdateSalaryLabels`; inne warianty: „Twoja pensja netto (zł/…)”, „Twoja pensja brutto (zł/rok)” — patrz `wizard-steps.js:583-584`). |
| WZ-078 | `Twoja pensja netto (zł/{period})` | `wizard-steps.js:583` — dynamiczna etykieta, `{period}` to „mies.” albo „rok”. |
| WZ-079 | `Twoja pensja brutto (zł/{period})` | `wizard-steps.js:584` — dynamiczna etykieta. |
| WZ-080 | `Zmniejsz pensję` | `wizard.html:210` — `aria-label` steppera. |
| WZ-081 | `Zwiększ pensję` | `wizard.html:212` — `aria-label` steppera. |
| WZ-082 | `Pensja na etacie` | `wizard.html:214` — `aria-label` suwaka. |
| WZ-083 | `Czy obecnie wpłacasz do PPK lub PPE?` | `wizard.html:224` — pytanie panelu. |
| WZ-084 | `PPK i PPE to dwa osobne programy w pracy. Konto z byłej pracy zostaje i dalej rośnie, choć nowe wpłaty zwykle się kończą.` | `wizard.html:225` — tooltip, akapit 1. |
| WZ-085 | `Domyślne stawki (zmienisz je ołówkiem): PPK: Ty {pct}, pracodawca {pct} pensji, państwo {zl} na start i {zl} co roku, PPE: pracodawca {pct} pensji.` | `wizard.html:225` — akapit 2; wartości z `data-cfg`. |
| WZ-086 | `Salda wpiszesz w kroku „Zgromadzony kapitał”.` | `wizard.html:225` — akapit 3. |
| WZ-087 | `Nie wiesz, czy masz PPK lub PPE? Sprawdź w pomocy: PPK · PPE.` | `wizard.html:225` — akapit 4 z linkami do pomocy. |
| WZ-088 | `PPK` | `wizard.html:230` — etykieta grupy PPK. |
| WZ-089 | `Nie mam` | `wizard.html:232,251` — opcja statusu programu. |
| WZ-090 | `Mam konto, nie wpłacam` | `wizard.html:233,252` — opcja statusu. |
| WZ-091 | `Wpłacam` | `wizard.html:234,253` — opcja statusu. |
| WZ-092 | `2,0% pracownika · 1,5% pracodawcy` | `wizard.html:238` — podsumowanie stawek PPK (dynamiczne z Konfiguracji). |
| WZ-093 | `Pracownik (%)` | `wizard.html:242` — etykieta pola stawki PPK. |
| WZ-094 | `Pracodawca (%)` | `wizard.html:243,261` — etykieta pola stawki PPK/PPE. |
| WZ-095 | `PPE` | `wizard.html:249` — etykieta grupy PPE. |
| WZ-096 | `3,5% pracodawcy` | `wizard.html:257` — podsumowanie stawki PPE. |
| WZ-097 | `Składka pracownika PPK (%)` | `wizard-steps.js:598` — etykieta/aria dynamiczna. |
| WZ-098 | `Składka pracodawcy PPK (%)` | `wizard-steps.js:599` — etykieta/aria dynamiczna. |
| WZ-099 | `Składka pracodawcy PPE (%)` | `wizard-steps.js:600` — etykieta/aria dynamiczna. |

#### 4.4.4. Krok „Twoja działalność B2B”

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| WZ-101 | `Twoja działalność B2B` | `wizard.html:271` — nagłówek kroku. |
| WZ-102 | `Od formy opodatkowania i składki ZUS zależą kwota na rękę i przyszła emerytura.` | `wizard.html:272` — podtytuł. |
| WZ-103 | `Kwoty składki zdrowotnej są szacunkiem. GUS ogłosi oficjalną podstawę składki zdrowotnej w styczniu.` | `wizard.html:273` — nota pod nagłówkiem (ukrywalna). |
| WZ-104 | `Jak rozliczasz podatek dochodowy?` | `wizard.html:278` — pytanie/etykieta formy opodatkowania. |
| WZ-105 | `Forma opodatkowania zmienia kwotę na rękę i zwrot podatku z wpłat na IKZE.` | `wizard.html:279` — tooltip, akapit 1. |
| WZ-106 | `Zwrot to wpłata razy Twoja stawka: liniowa, ryczałtu albo stawka progu na skali.` | `wizard.html:279` — akapit 2. |
| WZ-107 | `Limit IKZE na B2B: {wartość z Konfiguracji}.` | `wizard.html:279` — akapit 3; wartość z `#wzB2bIkzeLimit`. |
| WZ-108 | `Ryczałt ewidencjonowany` | `wizard.html:283` — opcja formy. |
| WZ-109 | `Skala podatkowa` | `wizard.html:284` — opcja formy. |
| WZ-110 | `Podatek liniowy (19%)` | `wizard.html:285` — opcja formy; 19% jest stałą stawką liniową (nie z configu). |
| WZ-111 | `Stawka ryczałtu` | `wizard.html:291` — etykieta pola. |
| WZ-112 | `Najczęstsze stawki: - 5,5% — wytwórczość, budowlanka, - 8,5% — usługi, analiza, - 12% — IT, programowanie, - 14% — architekci, inżynierowie, medycy, - 15% — doradztwo, zarządzanie.` | `wizard.html:292` — tooltip listy stawek ryczałtu; zachowaj listę i wartości. |
| WZ-113 | `5,5%` / `8,5%` / `12%` / `14%` / `15%` | `wizard.html:296-300` — opcje stawek ryczałtu; wartości tekstowe przy select. |
| WZ-114 | `Jaką składkę ZUS obecnie płacisz?` | `wizard.html:308` — pytanie/etykieta. |
| WZ-115 | `Składki liczy się od zadeklarowanej podstawy, nie od przychodu. Mały ZUS Plus wpisz jako „Własną podstawę”.` | `wizard.html:309` — tooltip, akapity 1–2. |
| WZ-116 | `Ulga na start: 6 miesięcy bez składek społecznych, potem 24 miesiące preferencyjnego ZUS.` | `wizard.html:309` — akapit 3. |
| WZ-117 | `Przy dużym ZUS podstawa to {wartość z Konfiguracji}. Na emeryturę trafia z tego ok. {wartość z Konfiguracji} miesięcznie, a wszystkie składki społeczne to ok. {wartość z Konfiguracji} (bez chorobowego).` | `wizard.html:309` — akapit 4; trzy wartości z `data-cfg`. |
| WZ-118 | `Duży ZUS` | `wizard.html:313` — opcja. |
| WZ-119 | `Preferencyjny ZUS (podstawa {wartość z Konfiguracji})` | `wizard.html:314` — opcja z dynamiczną podstawą. |
| WZ-120 | `Ulga na start (0 zł społecznych)` | `wizard.html:315` — opcja. |
| WZ-121 | `Własna podstawa` | `wizard.html:316` — opcja. |
| WZ-122 | `Twoja miesięczna podstawa wymiaru składek ZUS (zł)` | `wizard.html:321` — etykieta pola własnej podstawy. |
| WZ-123 | `Podstawa ZUS B2B` | `wizard.html:328` — `aria-label` suwaka. |
| WZ-124 | `Ile miesięcy zostało do końca ulgi lub preferencyjnego ZUS?` | `wizard.html:337` — pytanie/etykieta. |
| WZ-125 | `Ile miesięcy ulgi albo preferencyjnego ZUS Ci zostało. 0 oznacza duży ZUS od razu.` | `wizard.html:338` — tooltip, akapit 1. |
| WZ-126 | `Pozostałe miesiące ulgi plan uśrednia z dużym ZUS na cały okres pracy.` | `wizard.html:338` — akapit 2. |
| WZ-127 | `Czy płacisz dobrowolne chorobowe?` | `wizard.html:352` — pytanie/etykieta. |
| WZ-128 | `Składka chorobowa zmniejsza kwotę na rękę, ale nie zwiększa emerytury ZUS.` | `wizard.html:353` — tooltip. |
| WZ-129 | `Nie` / `Tak` | `wizard.html:357-358` (i inne pola yes/no) — opcje. |
| WZ-130 | `Ile zarabiasz miesięcznie na B2B?` | `wizard.html:366` — pytanie/etykieta. |
| WZ-131 | `Podaj średni miesięczny przychód z 3–12 typowych miesięcy i osobno średnie koszty firmowe. Przy stałych fakturach wystarczy jeden typowy miesiąc.` | `wizard.html:367` — tooltip, akapit 1. |
| WZ-132 | `Przychód wpisz bez VAT, jeśli wystawiasz faktury z VAT. Jeśli nie jesteś płatnikiem VAT, wpisz kwotę z faktury. Składki ZUS i podatek plan liczy osobno, więc ich nie odejmuj.` | `wizard.html:367` — akapit 2. |
| WZ-133 | `Wolisz prościej? Wybierz „Na rękę” — plan przeliczy kwotę po ZUS i podatku na przychód.` | `wizard.html:367` — akapit 3. |
| WZ-134 | `Szczegóły: Jak podać przychód z B2B.` | `wizard.html:367` — akapit 4 z linkiem do pomocy. |
| WZ-135 | `Sposób podania kwoty` | `wizard.html:372` — etykieta pola trybu. |
| WZ-136 | `Przychód z faktur (bez VAT)` | `wizard.html:374` — opcja. |
| WZ-137 | `Na rękę (po ZUS i podatku)` | `wizard.html:375` — opcja. |
| WZ-138 | `Przychód miesięczny z faktur (bez VAT, zł)` | `wizard.html:380` — etykieta pola. |
| WZ-139 | `Przychód B2B` | `wizard.html:388` — `aria-label` suwaka. |
| WZ-140 | `Koszty miesięczne (zł)` | `wizard.html:395` — etykieta pola. |
| WZ-141 | `Na ryczałcie koszty nie zmniejszają podatku ani składki zdrowotnej, tylko kwotę na rękę.` | `wizard.html:396` — tooltip (wariant dla ryczałtu; drugi wariant w `wizard-steps.js:280`: „Koszty zmniejszają dochód, a razem z nim podatek i składkę zdrowotną.”). |
| WZ-142 | `Koszty zmniejszają dochód, a razem z nim podatek i składkę zdrowotną.` | `wizard-steps.js:280` — tooltip dla skali/liniowego. |
| WZ-143 | `Koszty B2B` | `wizard.html:405` — `aria-label` suwaka. |
| WZ-144 | `Kwota na rękę po ZUS i podatku (zł/mies.)` | `wizard-steps.js:589` — dynamiczna etykieta trybu „Na rękę”. |
| WZ-145 | `Przychód z faktur (bez VAT, zł/mies.)` | `wizard-steps.js:590` — dynamiczna etykieta trybu przychodu. |

#### 4.4.5. Krok „Emerytura z ZUS i OFE”

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| WZ-146 | `Emerytura z ZUS i OFE` | `wizard.html:414` — nagłówek kroku. |
| WZ-147 | `Składki od dziś policzymy sami. Wcześniejszy kapitał ZUS wpisz, jeśli go znasz.` | `wizard.html:415` — podtytuł. |
| WZ-148 | `Czy znasz kapitał ZUS sprzed dziś?` | `wizard.html:420` — pytanie/etykieta. |
| WZ-149 | `Stan konta i subkonta sprawdzisz w eZUS („Informacja o stanie konta”) albo w aplikacji mZUS.` | `wizard.html:421` — tooltip, akapit 1. |
| WZ-150 | `Nie znasz kwoty? Wybierz „Nie znam — pomiń kapitał” — plan policzy składki tylko od dziś.` | `wizard.html:421` — akapit 2. |
| WZ-151 | `W wieku emerytalnym ZUS dzieli zebrany kapitał przez średnią długość dalszego życia z tablic GUS. Tak powstaje emerytura.` | `wizard.html:421` — akapit 3. |
| WZ-152 | `Skąd wziąć kwotę z ZUS? Zobacz w pomocy.` | `wizard.html:421` — akapit 4 z linkiem do pomocy. |
| WZ-153 | `Nie znam — pomiń kapitał` | `wizard.html:425` — opcja. |
| WZ-154 | `Znam — wpisuję kwotę` | `wizard.html:426` — opcja. |
| WZ-155 | `Jeśli pominiesz kapitał ZUS zgromadzony do tej pory, plan policzy emeryturę tylko ze składek od dziś. Wynik może być mocno zaniżony.` | `wizard.html:431` — ostrzeżenie pod wyborem. |
| WZ-156 | `Sprawdź kwotę w pomocy.` | `wizard.html:431` — link/informacja w ostrzeżeniu. |
| WZ-157 | `Kapitał w ZUS (konto + subkonto, zł)` | `wizard.html:437` — etykieta pola. |
| WZ-158 | `Kapitał w ZUS` | `wizard.html:444` — `aria-label` suwaka. |
| WZ-159 | `Czy należysz do OFE?` | `wizard.html:454` — pytanie/etykieta. |
| WZ-160 | `W OFE część składki emerytalnej, {pct} podstawy, trafia do funduszu. Reszta zostaje w ZUS.` | `wizard.html:455` — tooltip, akapit 1. |
| WZ-161 | `Saldo znajdziesz w serwisie swojego OFE.` | `wizard.html:455` — akapit 2. |
| WZ-162 | `Nie wiesz, czy należysz do OFE? Sprawdź w eZUS w zakładce „Członkostwo w OFE” — zobacz w pomocy.` | `wizard.html:455` — akapit 3 z linkiem do pomocy. |
| WZ-163 | `Kapitał w OFE (zł)` | `wizard.html:465` — etykieta pola. |
| WZ-164 | `Kapitał w OFE` | `wizard.html:472` — `aria-label` suwaka. |
| WZ-165 | `Od kiedy chcesz pobierać emeryturę ZUS?` | `wizard.html:482` — pytanie/etykieta. |
| WZ-166 | `Domyślnie ustawowy wiek emerytalny: {wiek} lat dla kobiet i {wiek} dla mężczyzn.` | `wizard.html:483` — tooltip, akapit 1; wieki z `data-cfg`. |
| WZ-167 | `Później znaczy wyższa emerytura: kapitał dłużej rośnie i dzieli się na krótsze dalsze życie. Do tego czasu żyjesz z portfela.` | `wizard.html:483` — akapit 2. |
| WZ-168 | `Zmniejsz wiek emerytury ZUS` | `wizard.html:488` — `aria-label` steppera. |
| WZ-169 | `Wiek emerytury ZUS` | `wizard.html:489` — `aria-label` pola. |
| WZ-170 | `Zwiększ wiek emerytury ZUS` | `wizard.html:490` — `aria-label` steppera. |
| WZ-171 | `Wiek emerytury ZUS, suwak` | `wizard.html:492` — `aria-label` suwaka. |
| WZ-172 | `Czy po FIRE będziesz w NFZ jako członek rodziny?` | `wizard.html:499` — pytanie/etykieta. |
| WZ-173 | `Bez etatu i firmy NFZ Cię nie ubezpiecza. Do emerytury ZUS płacisz wtedy dobrowolną składkę: {kwota} miesięcznie ({pct} przeciętnego wynagrodzenia). Plan dolicza ją do wypłat z portfela.` | `wizard.html:500` — tooltip, akapit 1; wartości dynamiczne. |
| WZ-174 | `Wybierz „Tak”, jeśli małżonek z etatem lub firmą zgłosi Cię jako członka rodziny albo masz inne ubezpieczenie. Wtedy składki nie ma.` | `wizard.html:500` — akapit 2. |
| WZ-175 | `Praca na część etatu w Coast i Barista FIRE też ubezpiecza, więc składka liczy się od pełnego FIRE.` | `wizard.html:500` — akapit 3. |

#### 4.4.6. Krok „Oszczędności i zobowiązania”

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| WZ-178 | `Oszczędności i zobowiązania` | `wizard.html:512` — nagłówek kroku. |
| WZ-179 | `Ile odkładasz dziś i co jeszcze spłacasz. Spłacone zobowiązanie uwalnia budżet.` | `wizard.html:513` — podtytuł. |
| WZ-180 | `Ile obecnie odkładasz miesięcznie?` | `wizard.html:518` — pytanie/etykieta. |
| WZ-181 | `Podaj średnią kwotę, którą co miesiąc wpłacasz na inwestycje i gotówkę. To realna, możliwa do utrzymania wpłata, a nie ambitny cel.` | `wizard.html:519` — tooltip, akapit 1. |
| WZ-182 | `Nie wliczaj składek ZUS i PPK potrącanych z pensji.` | `wizard.html:519` — akapit 2. |
| WZ-183 | `Szczegóły: Jak podać miesięczne oszczędności.` | `wizard.html:519` — akapit 3 z linkiem do pomocy. |
| WZ-184 | `Kwota miesięcznych oszczędności (zł/mies.)` | `wizard.html:525` — etykieta pola. |
| WZ-185 | `Oszczędności miesięczne` | `wizard.html:534` — `aria-label` suwaka. |
| WZ-186 | `Czy spłacasz coś przez określony czas?` | `wizard.html:544` — pytanie/etykieta. |
| WZ-187 | `Kredyt, alimenty, czynsz, czesne — koszt ponad budżet na życie.` | `wizard.html:545` — tooltip, akapit 1. |
| WZ-188 | `przed FIRE płacisz je z pensji: wpłata się nie zmienia, mniej zostaje na bieżące wydatki,` | `wizard.html:545` — akapit 2 (w zdaniu uzupełnionym o „po FIRE…”). |
| WZ-189 | `po FIRE wypłacasz z portfela budżet plus zobowiązanie, a po jego końcu już sam budżet.` | `wizard.html:545` — akapit 3. |
| WZ-190 | `Jeśli zobowiązanie skończy się przed FIRE, uwolnioną kwotę możesz dołożyć do oszczędzania.` | `wizard.html:545` — akapit 4. |
| WZ-191 | `Dodaj zobowiązanie` | `wizard.html:554` — przycisk dodania. |
| WZ-192 | `Rodzaj zobowiązania` | `wizard.html:555` — `aria-label` grupy typów. |
| WZ-193 | `Kredyt` | `wizard.html:556` — typ zobowiązania. |
| WZ-194 | `Alimenty` | `wizard.html:557` — typ zobowiązania. |
| WZ-195 | `Czynsz` | `wizard.html:558` — typ zobowiązania. |
| WZ-196 | `Czesne` | `wizard.html:559` — typ zobowiązania. |
| WZ-197 | `Inne` | `wizard.html:560` — typ zobowiązania. |
| WZ-198 | `Zobowiązanie` | `wizard-steps.js:407,432`, `wizard-state.js:30` — domyślna nazwa zobowiązania; także `wizard-answers.js`/`wizard-allocation.js`. |
| WZ-199 | `Nazwa` | `wizard.html` (dynamiczny wiersz zobowiązania w `wizard-steps.js:332`) — etykieta pola nazwy. |
| WZ-200 | `Kwota mies. (zł)` | `wizard-steps.js:340` — etykieta kwoty zobowiązania. |
| WZ-201 | `Od wieku` | `wizard-steps.js:351` — etykieta początku. |
| WZ-202 | `Do wieku` | `wizard-steps.js:362` — etykieta końca. |
| WZ-203 | `Po zakończeniu zobowiązania` | `wizard-steps.js:319` — etykieta przełącznika przekierowania. |
| WZ-204 | `Po przekierowaniu uwolniona kwota zwiększa wpłaty w etapie akumulacji po końcu zobowiązania. Bez przekierowania zostaje w budżecie na życie.` | `wizard-steps.js:321,337` — tooltip przełącznika. |
| WZ-205 | `Przekierować na oszczędności` | `wizard-steps.js:331` — opcja. |
| WZ-206 | `Zostawić w budżecie` | `wizard-steps.js:336` — opcja. |
| WZ-207 | `Przekierowanie zadziała tylko wtedy, gdy zobowiązanie skończy się, zanim przestaniesz odkładać. Bez przekierowania uwolniona kwota zostaje w budżecie na życie.` | `wizard-steps.js:314` — podpowiedź przy polu. |
| WZ-208 | `Po przekierowaniu uwolniona kwota zwiększa wpłaty w etapie akumulacji po końcu zobowiązania. Bez przekierowania zostaje w budżecie na życie.` | `wizard-steps.js:315` — podpowiedź przy polu. |
| WZ-209 | `To zobowiązanie trwa także po FIRE — w latach realizacji wypłacisz z portfela budżet na życie plus tę kwotę.` | `wizard-steps.js:342` — nota pod przełącznikiem. |
| WZ-210 | `Usuń zobowiązanie` | `wizard-steps.js:330` — `title`/`aria-label` przycisku kosza. |
| WZ-211 | `Nazwa zobowiązania` | `wizard-steps.js:328` — `aria-label` pola nazwy. |
| WZ-212 | `kwota zobowiązania` | `wizard-steps.js:345` — `aria-label` pola kwoty. |
| WZ-213 | `wiek start zobowiązania` | `wizard-steps.js:355` — `aria-label` pola początku. |
| WZ-214 | `wiek końca zobowiązania` | `wizard-steps.js:366` — `aria-label` pola końca. |
| WZ-215 | `Po zakończeniu zobowiązania` | `wizard-steps.js:325` — `aria-label` przełącznika. |

#### 4.4.7. Krok „Zgromadzony kapitał i aktywa”

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| WZ-216 | `Zgromadzony kapitał i aktywa` | `wizard.html:570` — nagłówek kroku. |
| WZ-217 | `Dodaj konta, na których już coś masz. Puste pomiń — plan zacznie od zera.` | `wizard.html:571` — podtytuł. |
| WZ-218 | `Konta emerytalne z ulgą podatkową` | `wizard.html:577` — tytuł grupy. |
| WZ-219 | `Każde z tych kont możesz mieć tylko jedno.` | `wizard.html:578` — tooltip, akapit 1. |
| WZ-220 | `IKE i OIPE: bez podatku Belki po {wiek}. roku życia,` | `wizard.html:578` — tooltip, akapit 2; wiek z `data-cfg` (IKE/OIPE). |
| WZ-221 | `IKZE: wpłaty obniżają podatek już dziś, a po {wiek}. roku życia płacisz {pct} ryczałtu od wypłaty.` | `wizard.html:578` — akapit 3; wartości z configu. |
| WZ-222 | `Średni roczny zwrot (ROI) zależy od rodzaju inwestycji wybranego przy podziale wpłat. Tutaj zmienisz go dla całego salda.` | `wizard.html:578` — akapit 4. |
| WZ-223 | `Skąd wziąć saldo? IKE · IKZE · OIPE.` | `wizard.html:578` — akapit 5 z linkami do pomocy. |
| WZ-224 | `Bezpieczne oszczędności` | `wizard.html:589` — tytuł grupy. |
| WZ-225 | `Masz kilka lokat albo serii obligacji (np. EDO i TOS)? Dodaj każdą osobno, z własną nazwą i średnim rocznym zwrotem (ROI).` | `wizard.html:590` — tooltip, akapit 1. |
| WZ-226 | `ROI podpowiadamy z Konfiguracji; zmiana tutaj dotyczy tylko tego planu.` | `wizard.html:590` — akapit 2. |
| WZ-227 | `Dodaj kolejną lokatę` | `wizard.html:594` — `aria-label` przycisku. |
| WZ-228 | `Lokata` | `wizard.html:594` — etykieta przycisku. |
| WZ-229 | `Dodaj kolejne obligacje` | `wizard.html:595` — `aria-label`. |
| WZ-230 | `Obligacje` | `wizard.html:595` — etykieta. |
| WZ-231 | `Dodaj kolejne konto gotówkowe` | `wizard.html:596` — `aria-label`. |
| WZ-232 | `Gotówka` | `wizard.html:596` — etykieta. |
| WZ-233 | `Inwestycje rynkowe` | `wizard.html:605` — tytuł grupy. |
| WZ-234 | `Konto maklerskie to zwykły rachunek: od zysku przy wypłacie płacisz {pct} podatku Belki.` | `wizard.html:606` — tooltip, akapit 1; stawka z configu. |
| WZ-235 | `Różne rachunki dodaj osobno, np. „ETF świat” z ROI 5% i „Akcje spółek” z ROI 7%. ROI podpowiadamy z Konfiguracji; zmiana dotyczy tylko tego planu.` | `wizard.html:606` — akapit 2; przykładowe ROI są ilustracją. |
| WZ-236 | `Dodaj kolejnego brokera (ETF / akcje)` | `wizard.html:610` — `aria-label`. |
| WZ-237 | `Broker (ETF / akcje)` | `wizard.html:610` — etykieta. |
| WZ-238 | `Dodaj kolejne konto krypto` | `wizard.html:611` — `aria-label`. |
| WZ-239 | `Krypto` | `wizard.html:611` — etykieta. |
| WZ-240 | `Dodaj OKI inwestycyjne` | `wizard.html:612` — `aria-label`. |
| WZ-241 | `OKI inwestycyjne` | `wizard.html:612` — etykieta. |
| WZ-242 | `Dodaj OKI oszczędnościowe` | `wizard.html:613` — `aria-label`. |
| WZ-243 | `OKI oszczędnościowe` | `wizard.html:613` — etykieta. |
| WZ-244 | `Czy masz nieruchomość inwestycyjną?` | `wizard.html:622` — pytanie/etykieta. |
| WZ-245 | `Wpisz tylko nieruchomość inwestycyjną. Mieszkanie, w którym mieszkasz, obniża koszty życia, ale nie daje gotówki.` | `wizard.html:623` — tooltip, akapit 1. |
| WZ-246 | `Najem daje czynsz opodatkowany ryczałtem. Nieruchomość możesz też sprzedać w wybranym wieku, bez podatku dochodowego.` | `wizard.html:623` — akapit 2. |
| WZ-247 | `Wartość rynkowa nieruchomości (zł)` | `wizard.html:636` — etykieta pola. |
| WZ-248 | `Szacunkowa dzisiejsza wartość nieruchomości inwestycyjnej.` | `wizard.html:637` — tooltip. |
| WZ-249 | `Wartość nieruchomości` | `wizard.html:646` — `aria-label` suwaka. |
| WZ-250 | `Przychód z wynajmu miesięcznie (zł/mies.)` | `wizard.html:652` — etykieta pola. |
| WZ-251 | `Czynsz po opłatach (spółdzielnia, media), przed ryczałtem — podatek doliczy plan.` | `wizard.html:653` — tooltip, akapit 1. |
| WZ-252 | `Przed FIRE czynsz zasila inwestycje, a po FIRE działa jak druga emerytura i zmniejsza wypłaty z portfela.` | `wizard.html:653` — akapit 2. |
| WZ-253 | `Przychód z najmu` | `wizard.html:662` — `aria-label` suwaka. |
| WZ-254 | `Wiek ewentualnej sprzedaży nieruchomości (0 = nie sprzedawaj)` | `wizard.html:668` — etykieta pola. |
| WZ-255 | `0 — nieruchomość do końca planu daje czynsz i zachowuje wartość,` | `wizard.html:669` — tooltip, wariant 0. |
| WZ-256 | `wiek, np. 65 — w tym wieku ją sprzedajesz, a pieniądze trafiają do portfela.` | `wizard.html:669` — tooltip, wariant sprzedaży. |
| WZ-257 | `Wiek sprzedaży nieruchomości` | `wizard.html:678` — `aria-label` suwaka. |
| WZ-258 | `PPK / PPE` | `wizard.html:689` — tytuł grupy. |
| WZ-259 | `Wpisz salda z obecnej i byłej pracy. Konto z byłej pracy rośnie dalej, nawet bez nowych wpłat. Bieżące wpłaty ustawiasz w kroku o pracy.` | `wizard.html:690` — tooltip, akapit 1. |
| WZ-260 | `Skąd wziąć saldo? PPK · PPE.` | `wizard.html:690` — akapit 2 z linkami. |
| WZ-261 | `Saldo PPK (z obecnej lub byłej pracy, zł)` | `wizard.html:695` — etykieta pola. |
| WZ-262 | `Zmniejsz saldo PPK` | `wizard.html:698` — `aria-label` steppera. |
| WZ-263 | `Zwiększ saldo PPK` | `wizard.html:700` — `aria-label` steppera. |
| WZ-264 | `Zgromadzone PPK` | `wizard.html:702` — `aria-label` suwaka. |
| WZ-265 | `Saldo PPE (z obecnej lub byłej pracy, zł)` | `wizard.html:706` — etykieta pola. |
| WZ-266 | `Zmniejsz saldo PPE` | `wizard.html:709` — `aria-label` steppera. |
| WZ-267 | `Zwiększ saldo PPE` | `wizard.html:711` — `aria-label` steppera. |
| WZ-268 | `Zgromadzone PPE` | `wizard.html:713` — `aria-label` suwaka. |
| WZ-269 | `Saldo (zł)` | `wizard-answers.js:58` — etykieta pola salda w dynamicznym wierszu kapitału. |
| WZ-270 | `Realne ROI (%/rok)` | `wizard-answers.js:72` — etykieta pola ROI w wierszu kapitału. |
| WZ-271 | `ROI to średnioroczny zwrot w dzisiejszej sile nabywczej, przed podatkiem: 5% = średnio +5% rocznie. Zmiana dotyczy tylko tego planu.` | `wizard-answers.js:73` — tooltip ROI. |
| WZ-272 | `Przywróć domyślne ROI z Konfiguracji` | `wizard-answers.js:75` — `title` przycisku resetu ROI. |
| WZ-273 | `Przywróć domyślne ROI dla {konto}` | `wizard-answers.js:76` — `aria-label` przycisku resetu ROI. |
| WZ-274 | `Nazwa własna {konto}` | `wizard-answers.js:94` — `aria-label` pola nazwy. |
| WZ-275 | `Zapisz nazwę` | `wizard-answers.js:94` — `aria-label` przycisku zapisu nazwy. |
| WZ-276 | `Zmień nazwę {konto}` | `wizard-answers.js:96` — `aria-label` przycisku edycji nazwy. |
| WZ-277 | `Zmień nazwę` | `wizard-answers.js:96` — widoczny napis przycisku. |
| WZ-278 | `Wartość własna` | `wizard-state.js:375` — dopisek „ (własne)” lub oznaczenie własnej wartości (kontekst: pole/etykieta własnej konfiguracji; sprawdź brzmienie w UI). |

#### 4.4.8. Krok „Jak chcesz przejść na FIRE?”

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| WZ-279 | `Jak chcesz przejść na FIRE?` | `wizard.html:722` — nagłówek kroku. |
| WZ-280 | `Nie musisz kończyć pracy z dnia na dzień.` | `wizard.html:723` — podtytuł. |
| WZ-281 | `Docelowy budżet na życie po zobowiązaniach (zł/mies.)` | `wizard.html:729` — etykieta pola (ścieżka 1). |
| WZ-282 | `Tyle chcesz mieć co miesiąc na życie — z portfela, ZUS i ewentualnej pracy — po opłaceniu zobowiązań.` | `wizard.html:730` — tooltip, akapit 1. |
| WZ-283 | `Do budżetu nie wliczaj wpłat na inwestycje i gotówkę ani zobowiązań wpisanych osobno. W latach z zobowiązaniem wypłacisz z portfela więcej: budżet plus zobowiązanie.` | `wizard.html:730` — akapit 2. |
| WZ-284 | `Szczegóły: Jak policzyć budżet na życie.` | `wizard.html:730` — akapit 3 z linkiem do pomocy. |
| WZ-285 | `Docelowy budżet na życie miesięcznie` | `wizard.html:739` — `aria-label` suwaka. |
| WZ-286 | `Pełne FIRE od razu` | `wizard.html:749` — opcja stylu. |
| WZ-287 | `Pracuję jak dziś do wieku FIRE, potem żyję z portfela i ZUS.` | `wizard.html:750` — opis opcji. |
| WZ-288 | `Coast FIRE — spokojniejszy bieg` | `wizard.html:755` — opcja stylu. |
| WZ-289 | `Pracuję mniej i żyję z pensji, a portfel sam rośnie do pełnego FIRE.` | `wizard.html:756` — opis opcji. |
| WZ-290 | `Barista FIRE — praca i dopłata` | `wizard.html:761` — opcja stylu. |
| WZ-291 | `Pracuję lżej, a brakującą część budżetu co miesiąc dopłaca portfel.` | `wizard.html:762` — opis opcji. |
| WZ-292 | `W jakim wieku chcesz przejść na część etatu / lżejszą pracę?` | `wizard.html:771` — pytanie/etykieta. |
| WZ-293 | `Od tego wieku pracujesz na część etatu (Coast albo Barista FIRE). Wiek musi wypaść po dzisiejszym i przed pełnym FIRE.` | `wizard.html:772` — tooltip, akapit 1. |
| WZ-294 | `W tym czasie nie liczymy nowych wpłat PPK i PPE, ale zebrane salda dalej rosną. Składki ZUS z części etatu liczymy.` | `wizard.html:772` — akapit 2. |
| WZ-295 | `Wiek częściowego FIRE` | `wizard.html:781` — `aria-label` suwaka. |
| WZ-296 | `Ile będziesz wtedy zarabiać na rękę (netto, zł/mies.)?` | `wizard.html:787` — etykieta pola. |
| WZ-297 | `W Barista FIRE pensja z części etatu zmniejsza wypłaty z portfela.` | `wizard.html:788` — tooltip, akapit 1. |
| WZ-298 | `Przykład: potrzebujesz 6 000 zł, zarabiasz 4 500 zł → z portfela bierzesz 1 500 zł/mies.` | `wizard.html:788` — akapit 2. |
| WZ-299 | `Z tej pracy nadal płyną składki do ZUS.` | `wizard.html:788` — akapit 3. |
| WZ-300 | `Zarobki netto na części etatu` | `wizard.html:797` — `aria-label` suwaka. |
| WZ-301 | `Ile będziesz odkładać miesięcznie w okresie Coast FIRE? (0 zł = konsumujesz całą pensję)` | `wizard.html:803` — etykieta pola. |
| WZ-302 | `W klasycznym Coast FIRE wpisujesz 0 zł: pensję wydajesz na bieżąco, a zebrany portfel rośnie sam.` | `wizard.html:804` — tooltip, akapit 1. |
| WZ-303 | `Możesz też dalej odkładać mniejszą kwotę, np. 500 zł/mies.` | `wizard.html:804` — akapit 2. |
| WZ-304 | `Oszczędności podczas Coast FIRE` | `wizard.html:813` — `aria-label` suwaka. |
| WZ-305 | `W jakim wieku chcesz całkowicie zakończyć pracę zarobkową (pełne FIRE)?` | `wizard.html:825` — etykieta pola. |
| WZ-306 | `Od tego wieku nie pracujesz zarobkowo. Żyjesz z portfela i najmu, a od wieku emerytalnego także z ZUS.` | `wizard.html:826` — tooltip. |
| WZ-307 | `Wiek pełnego FIRE` | `wizard.html:835` — `aria-label` suwaka. |
| WZ-308 | `Do jakiego wieku plan ma gwarantować budżet?` | `wizard.html:841` — etykieta pola horyzontu. |
| WZ-309 | `Domyślnie to wiek, którego dożywa {odsetek} osób w Twoim wieku i płci (tablice GUS z wydłużaniem życia).` | `wizard.html:842` — tooltip, akapit 1; odsetek z `data-cfg`? (dynamiczny). |
| WZ-310 | `Plan do średniej długości życia zostawiłby bez pieniędzy co drugą osobę. Odsetek zmienisz w Konfiguracji.` | `wizard.html:842` — akapit 2. |
| WZ-311 | `Po tym wieku ZUS dalej wypłaca dożywotnią emeryturę.` | `wizard.html:842` — akapit 3. |
| WZ-312 | `Horyzont planu` | `wizard.html:851` — `aria-label` suwaka. |
| WZ-313 | `Ile chcesz zostawić na koniec planu? (netto; 0 = bez spadku)` | `wizard.html:857` — etykieta pola spadku. |
| WZ-314 | `Minimalny majątek netto, który plan gwarantuje na koniec horyzontu — po podatku od wypłaty wszystkiego, co zostało.` | `wizard.html:858` — tooltip, akapit 1. |
| WZ-315 | `Na ścieżce „Jaki budżet na życie?” Asystent szuka najwyższego stałego budżetu, który to zostawi. Na ścieżkach „Ile muszę odkładać?” i „Kiedy mogę przejść na FIRE?” kwota jest progiem: odpowiedź Asystenta musi go spełnić.` | `wizard.html:858` — akapit 2. |
| WZ-316 | `Kwota 0 zł nie wymaga zostawienia niczego, ale nie oznacza, że musisz wydać cały portfel. Na ścieżce budżetu Asystent dobiera wtedy wypłaty tak, by starczyły do końca horyzontu. Na pozostałych ścieżkach wypłacasz swój budżet, a niewydane pieniądze zostają na kontach i rosną — majątek końcowy pokazujemy w wynikach.` | `wizard.html:858` — akapit 3. |
| WZ-317 | `Zmniejsz spadek` | `wizard.html:863` — `aria-label` steppera. |
| WZ-318 | `Zwiększ spadek` | `wizard.html:865` — `aria-label` steppera. |
| WZ-319 | `Majątek na koniec horyzontu` | `wizard.html:867` — `aria-label` suwaka. |

#### 4.4.9. Krok „Jak zaplanować wpłaty?” (profil, alokacja)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| WZ-320 | `Jak zaplanować wpłaty?` | `wizard.html:876` — nagłówek kroku. |
| WZ-321 | `Oddaj dobór Asystentowi albo ustaw podział sam.` | `wizard.html:877` — podtytuł. |
| WZ-322 | `Kto ustala podział wpłat?` | `wizard.html:880` — etykieta przełącznika. |
| WZ-323 | `Asystent dobierze` | `wizard.html:885` — opcja. |
| WZ-324 | `Podział wpłat według Twojego profilu ryzyka.` | `wizard.html:886` — opis opcji; skrócony wariant `wizard-steps.js:255`: „Podział wpłat według Twojego profilu ryzyka.” |
| WZ-325 | `Podział ręczny` | `wizard.html:891` — opcja. |
| WZ-326 | `Sam decydujesz, ile trafia na każde konto.` | `wizard.html:892` — opis opcji. |
| WZ-327 | `Podział wpłat według profilu ryzyka i najlepszy wiek startu ZUS.` | `wizard-steps.js:254` — opis trybu automatycznego. |
| WZ-328 | `Jak inwestować nowe wpłaty?` | `wizard.html:901` — etykieta profilu ryzyka. |
| WZ-329 | `Od profilu zależy, jaka część nowych wpłat trafia do bezpiecznych, rynkowych i krypto — także wewnątrz IKE, IKZE i OIPE. Obecny portfel zostaje bez zmian.` | `wizard.html:902` — tooltip, akapit 1. |
| WZ-330 | `Rodzaj inwestycji w IKE, IKZE i OIPE dobieramy do profilu. Powyżej limitów IKE, IKZE i OIPE reszta trafia na pozostałe konta według profilu ryzyka.` | `wizard.html:902` — akapit 2. |
| WZ-331 | `Spokojny` | `wizard.html:909,962` — nazwa profilu. |
| WZ-332 | `Obligacje, lokaty i bezpieczne konta. Bez giełdy i krypto.` | `wizard.html:910,963` — opis profilu. |
| WZ-333 | `Rynkowy` | `wizard.html:915,966` — nazwa profilu. |
| WZ-334 | `Akcje i ETF-y, także w IKE, IKZE i OIPE. Bez krypto.` | `wizard.html:916,967` — opis profilu. |
| WZ-335 | `Dynamiczny` | `wizard.html:921,970` — nazwa profilu. |
| WZ-336 | `Giełda z domieszką krypto. Największy rozrzut wyników.` | `wizard.html:922,971` — opis profilu. |
| WZ-337 | `Co jest dla Ciebie ważniejsze?` | `wizard.html:930` — pytanie/etykieta priorytetu. |
| WZ-338 | `Oba cele liczą ten sam plan, ale Asystent wybiera inny wariant wieku rozpoczęcia ZUS.` | `wizard.html:931` — tooltip, akapit 1. |
| WZ-339 | `Stały budżet patrzy na najgorszy miesiąc planu. Wyższa suma — na wszystkie wypłaty razem, więc budżet w niektórych latach bywa niższy.` | `wizard.html:931` — akapit 2. |
| WZ-340 | `Priorytet optymalizacji` | `wizard.html:934` — `aria-label` grupy priorytetu. |
| WZ-341 | `Stały budżet` | `wizard.html:938` — opcja. |
| WZ-342 | `Najwyższa kwota, która starcza na cały plan. Część kapitału może zostać.` | `wizard.html:939` — opis. |
| WZ-343 | `Wyższa suma` | `wizard.html:944` — opcja. |
| WZ-344 | `Wariant z największą sumą wypłat w całym planie.` | `wizard.html:945` — opis. |
| WZ-345 | `Możesz zacząć od propozycji` | `wizard.html:955` — nagłówek panelu propozycji. |
| WZ-346 | `Profil wypełni podział startowymi udziałami. To tylko punkt wyjścia — każdy udział zmienisz.` | `wizard.html:956` — tooltip. |
| WZ-347 | `Twój podział wpłat` | `wizard.html:979` — nagłówek panelu ręcznego podziału. |
| WZ-348 | `Limity roczne IKE, IKZE i OIPE nadal obowiązują. Kwota, której nie przypiszesz, trafia do gotówki.` | `wizard.html:980` — tooltip, akapit 1. |
| WZ-349 | `Rodzaj inwestycji ustala domyślny ROI konta: maklerskie (akcje, ETF), funduszowe (fundusze, portfel zarządzany), oszczędnościowe (lokaty, obligacje). Mieszasz kilka? Wpisz własny ROI w kroku „Kapitał”. OIPE jest dziś tylko funduszowe.` | `wizard.html:980` — akapit 2; „Rodzaj inwestycji” pogrubione w źródle. |
| WZ-350 | `Przeliczam podział…` | `wizard-steps.js:166` — stan przycisku/ładowania. |
| WZ-351 | `Wylicz plan` | `wizard-steps.js:166,169` — etykieta przycisku głównego. |
| WZ-352 | `Dostosuj w symulatorze` | `wizard-steps.js:172` — przycisk po wyniku (długa wersja). |
| WZ-353 | `Symulator` | `wizard-steps.js:172` — skrót przycisku na mobile. |
| WZ-354 | `Przeliczam propozycję podziału…` | `wizard-allocation.js:55` — wskaźnik ładowania propozycji. |
| WZ-355 | `Nie udało się wypełnić podziału propozycją.` | `wizard-allocation.js:76,95` — błąd propozycji. |
| WZ-356 | `Przeliczam pulę oszczędności dla ręcznego podziału…` | `wizard-allocation.js:141` — ładowanie puli. |
| WZ-357 | `Błąd sugestii podziału.` | `wizard-allocation.js:147` — błąd sugestii. |
| WZ-358 | `Wyliczam propozycję podziału oszczędności…` | `wizard-allocation.js:182` — ładowanie. |
| WZ-359 | `Nie udało się wyliczyć podziału.` | `wizard-allocation.js:196` — fallback błędu. |
| WZ-360 | `Możesz spróbować ponownie — bez propozycji podziału nie wyliczymy planu.` | `wizard-allocation.js:205` — podpowiedź po błędzie. |
| WZ-361 | `Spróbuj ponownie` | `wizard-allocation.js:200,224` — przycisk ponowienia. |
| WZ-362 | `Możesz spróbować ponownie — albo ustawić udziały ręcznie.` | `wizard-allocation.js:229` — podpowiedź. |
| WZ-363 | `Ręczny podział miesięcznych wpłat` | `wizard-allocation.js:244` — tytuł/etykieta. |
| WZ-364 | `Proponowany podział oszczędności` | `wizard-allocation.js:245` — tytuł/etykieta. |
| WZ-365 | `Rodzaj inwestycji w {konto}` | `wizard-allocation.js:399` — `aria-label` selecta. |
| WZ-366 | `Produkt` / `Miesięcznie` / `Udział` / `Rocznie` | `wizard-allocation.js:464,468` — nagłówki tabeli ręcznego podziału (dwa warianty kolejności kolumn). |
| WZ-367 | `Miesięcznie (zł)` | `wizard-allocation.js:423` — etykieta pola kwoty. |
| WZ-368 | `Udział (%)` | `wizard-allocation.js:442` — etykieta pola udziału. |
| WZ-369 | `Rocznie` | `wizard-allocation.js:401,477` — etykieta kolumny. |
| WZ-370 | `Miesięcznie` | `wizard-allocation.js:455,477` — etykieta kolumny. |
| WZ-371 | `Udział` | `wizard-allocation.js:473` — etykieta kolumny. |
| WZ-372 | `Ręczny podział oszczędności` | `wizard-allocation.js:477` — `aria-label` tabeli. |
| WZ-373 | `Nieprzydzielone — do gotówki` | `wizard-allocation.js:480` — wiersz gotówki (wariant z PLN). |
| WZ-374 | `Reszta do gotówki` | `wizard-allocation.js:480` — wiersz gotówki (wariant procentowy). |
| WZ-375 | `Dodaj nieprzydzielone {kwota} do {konto}` | `wizard-allocation.js:544` — etykieta/akcja. |
| WZ-376 | `Do przydzielenia: {kwota} z {pula}/mies.` | `wizard-allocation.js:561` — chip stanu. |
| WZ-377 | `Przydzielono całe {pula}/mies.` | `wizard-allocation.js:562` — chip sukcesu. |
| WZ-378 | `Limit roczny: {kwota}` | `wizard-allocation.js:638` — podpowiedź limitu. |
| WZ-379 | ` — nadwyżka w gotówce` | `wizard-allocation.js:640` — dopisek do podsumowania. |
| WZ-380 | ` · nadwyżka z limitów w gotówce` | `wizard-allocation.js:653` — dopisek. |
| WZ-381 | ` · nadwyżka w gotówce` | `wizard-allocation.js:653` — dopisek. |
| WZ-382 | `Suma udziałów: {pct}%` | `wizard-allocation.js:661` — chip sumy. |
| WZ-383 | `Przeliczam wymaganą pulę dla ręcznego podziału…` | `wizard-allocation.js:787` — ładowanie. |
| WZ-384 | `Przeliczam pulę oszczędności dla tego podziału…` | `wizard-allocation.js:813` — ładowanie. |
| WZ-385 | `Zwrot podatku z IKZE wraca co roku i jest inwestowany.` | `wizard-allocation.js:842` — info o zwrocie. |
| WZ-386 | `Zwrot podatku z wpłat na IKZE to dodatkowy kapitał, ponad miesięczną pulę.` | `wizard-allocation.js:842` — tooltip, akapit 1. |
| WZ-387 | `Bez takiego konta w planie zwrot tylko obniża podatek.` | `wizard-allocation.js:844` — tooltip, akapit 3. |
| WZ-388 | `Brak nowych wpłat do podziału — plan obejmie tylko posiadany kapitał.` | `wizard-allocation.js:880` — pusty stan. |
| WZ-389 | `Możesz zwiększyć miesięczne oszczędności, aby zobaczyć propozycję podziału.` | `wizard-allocation.js:885` — podpowiedź. |
| WZ-390 | `Wyliczam Twój plan niezależności finansowej…` | `wizard.html:997` — tekst ładowania planu. |
| WZ-391 | `Trwa obliczanie planu` | `wizard.html:999` — `aria-label`/status ładowania. |
| WZ-392 | `Porównaj plany` | `wizard.html:1008` — link/akcja na wyniku. |
| WZ-393 | `Nawigacja asystenta` | `wizard.html:1016` — `aria-label` paska akcji. |

#### 4.4.10. Walidacja i komunikaty Asystenta (`wizard-answers.js`, `wizard-steps.js`, `wizard.js`, `wizard-plan.js`, `wizard-state.js`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| WZ-394 | `Podaj wiek z zakresu 16–90 lat.` | `wizard-answers.js:424` — walidacja wieku. |
| WZ-395 | `Podaj kwotę pensji większą od zera.` | `wizard-answers.js:429` — walidacja pensji etatu. |
| WZ-396 | `Podaj miesięczny przychód z działalności większy od zera.` | `wizard-answers.js:434` — walidacja przychodu B2B. |
| WZ-397 | `Kwota oszczędności nie może być ujemna.` | `wizard-answers.js:441` — walidacja oszczędności. |
| WZ-398 | `Dodaj przynajmniej jedno zobowiązanie albo zaznacz „Nie”.` | `wizard-answers.js:449` — walidacja zobowiązań. |
| WZ-399 | `Uzupełnij zobowiązania: wiek zakończenia musi być późniejszy niż wiek rozpoczęcia i obecny wiek.` | `wizard-answers.js:465` — walidacja zakresów. |
| WZ-400 | `Podaj wartość rynkową nieruchomości inwestycyjnej.` | `wizard-answers.js:475` — walidacja nieruchomości. |
| WZ-401 | `Wiek sprzedaży nieruchomości musi być późniejszy niż obecny wiek (albo 0 = nie sprzedawaj).` | `wizard-answers.js:482` — walidacja. |
| WZ-402 | `Cel budżetu musi wynosić co najmniej {kwota} zł/mies.` | `wizard-answers.js:491` — walidacja minimalnego celu (kwota z configu). |
| WZ-403 | `Horyzont planu musi być późniejszy niż wiek rozpoczęcia emerytury ZUS.` | `wizard-answers.js:500` — walidacja horyzontu. |
| WZ-404 | `Wiek FIRE musi być większy niż obecny wiek ({age}).` | `wizard-answers.js:509` — walidacja wieku FIRE. |
| WZ-405 | `Wiek emerytury ZUS nie może być wcześniejszy niż wiek pełnego FIRE. Zwiększ wiek emerytury albo obniż wiek FIRE.` | `wizard-answers.js:515` — walidacja. |
| WZ-406 | `Horyzont planu musi być późniejszy niż wiek FIRE.` | `wizard-answers.js:521` — walidacja. |
| WZ-407 | `Wiek przejścia na część etatu musi być późniejszy niż obecny wiek.` | `wizard-answers.js:532` — walidacja. |
| WZ-408 | `Wiek przejścia na część etatu musi być wcześniejszy niż wiek emerytury ZUS.` | `wizard-answers.js:540` — walidacja. |
| WZ-409 | `Wiek przejścia na część etatu musi być wcześniejszy niż wiek pełnego FIRE.` | `wizard-answers.js:541` — walidacja. |
| WZ-410 | `Podaj miesięczne zarobki netto na części etatu.` | `wizard-answers.js:547` — walidacja. |
| WZ-411 | `Poczekaj na wyliczenie propozycji podziału oszczędności, a potem przejdź dalej.` | `wizard-answers.js:558` — walidacja. |
| WZ-412 | `Suma udziałów nie może przekraczać 100%. Zmniejsz wybrane wartości.` | `wizard-answers.js:565` — walidacja. |
| WZ-413 | `Rozdziel wpłaty: nie przydzieliłeś ich do żadnego konta. Kliknij kartę propozycji profilu nad panelem podziału albo wpisz kwoty w wierszach podziału poniżej — bez przydziału plan nie zostanie wyliczony.` | `wizard-answers.js:570` — walidacja podziału. |
| WZ-414 | `Błąd podglądu pensji.` | `wizard-steps.js:790` — błąd podglądu. |
| WZ-415 | `Nie pracujesz — upewnij się, że masz inne źródło finansowania tych wpłat.` | `wizard-steps.js:943` — ostrzeżenie. |
| WZ-416 | `Odkładasz więcej, niż wynosi miesięczny przychód ({kwota} zł/mc).` | `wizard-steps.js:945` — ostrzeżenie. |
| WZ-417 | `Oszczędności przewyższają pensję netto — sprawdź kwoty lub źródło oszczędności.` | `wizard-steps.js:947` — ostrzeżenie. |
| WZ-418 | `Ten plan zaczyna się od poprzednich danych początkowych (zapisano {data}). Każdą wartość możesz zmienić.` | `wizard.js:503` — nota o danych skopiowanych z poprzedniego planu (z datą). |
| WZ-419 | `Ten plan zaczyna się od poprzednich danych początkowych. Każdą wartość możesz zmienić.` | `wizard.js:504` — wariant bez daty. |
| WZ-420 | `Wiek z zapisanych odpowiedzi (zapisano {data}). Sprawdź, czy jest aktualny.` | `wizard.js:514` — nota przy wieku (z datą). |
| WZ-421 | `Wiek z zapisanych odpowiedzi. Sprawdź, czy jest aktualny.` | `wizard.js:515` — wariant bez daty. |
| WZ-422 | `Skopiujemy fakty z poprzednich odpowiedzi (zapisano {data}). Cel, wiek emerytalny, horyzont i pozostałe decyzje wrócą do domyślnych. Zastąpi to dotychczasowy zapis Asystenta i usunie zapisany wynik.` | `wizard.js:615` — potwierdzenie „Nowy plan z poprzednimi danymi”. Wariant bez daty i bez zapisanego wyniku składa się z tego samego szkieletu. |
| WZ-423 | `Masz zapisany plan (zapisano {data}). Wróć do zapisanego wyniku.` | `wizard.js:707` — panel powrotu, wariant z datą. |
| WZ-424 | `Masz zapisany plan. Wróć do zapisanego wyniku.` | `wizard.js:707` — wariant bez daty. |
| WZ-425 | `Masz zapisany plan (zapisano {data}). Wróć do kroku: {krok}.` | `wizard.js:711` — panel powrotu do kroku. |
| WZ-426 | `Masz zapisany plan. Wróć do zapisanych odpowiedzi.` | `wizard.js:712` — panel powrotu do odpowiedzi. |
| WZ-427 | `Za chwilę zobaczysz trzy scenariusze. Żaden nie jest przepowiednią.` | `wizard-state.js:90`, `wizard-plan.js:21` — podpowiedź loadera („Warto wiedzieć”). |
| WZ-428 | `Symulacja trwa sekundy. Oszczędzanie — lata.` | `wizard-state.js:88`, `wizard-plan.js:22` — podpowiedź loadera. |
| WZ-429 | `Ten symulator działa znacznie szybciej niż procent składany.` | `wizard-state.js:91`, `wizard-plan.js:23` — podpowiedź loadera. |
| WZ-430 | `Procent składany wynagradza cierpliwość. Ten pasek postępu sprawdza ją tylko przez chwilę.` | `wizard-state.js:83` — podpowiedź loadera. |
| WZ-431 | `Plan FIRE to maraton, nie sprint. Szkoda tylko, że maraton nie ma opcji pominięcia pierwszych 30 kilometrów.` | `wizard-state.js:84` — podpowiedź loadera. |
| WZ-432 | `Czas w rynku bije timing rynku. Przynajmniej w teorii, którą wyjątkowo łatwo zrozumieć na wykresie historycznym.` | `wizard-state.js:85` — podpowiedź loadera. |
| WZ-433 | `Spokojnie. Twoja wolność finansowa nie przyjdzie szybciej tylko dlatego, że patrzysz na pasek postępu.` | `wizard-state.js:86` — podpowiedź loadera. |
| WZ-434 | `Każdy chce efektów procentu składanego. Mało kto ma cierpliwość, żeby doczekać chwili, w której je widać.` | `wizard-state.js:87` — podpowiedź loadera. |
| WZ-435 | `Za chwilę zobaczysz wynik symulacji. Przyszłości niestety nie.` | `wizard-state.js:89` — podpowiedź loadera. |
| WZ-436 | `Wynik — za chwilę. Konsekwencje — za dwadzieścia lat.` | `wizard-state.js:92` — podpowiedź loadera. |
| WZ-437 | `Ten pasek postępu nie ma nic wspólnego z postępem Twojego portfela.` | `wizard-state.js:93` — podpowiedź loadera. |
| WZ-438 | `Możesz mieć wszystko, czego chcesz. Problem w tym, że wtedy nie będziesz mieć pieniędzy.` | `wizard-state.js:97` — podpowiedź loadera. |
| WZ-439 | `Bogactwo jest przereklamowane. Wystarczy przestać udawać, że lubi się poniedziałki.` | `wizard-state.js:98` — podpowiedź loadera. |
| WZ-440 | `Prawdziwy luksus to nie samochód. To możliwość powiedzenia szefowi, co się naprawdę myśli.` | `wizard-state.js:99` — podpowiedź loadera. |
| WZ-441 | `Nie oszczędzasz po to, żeby umrzeć z największym portfelem. To byłaby dość kiepska strategia.` | `wizard-state.js:100` — podpowiedź loadera. |
| WZ-442 | `Rynek potrafi zepsuć plan FIRE. Nowy samochód co trzy lata też.` | `wizard-state.js:101` — podpowiedź loadera. |
| WZ-443 | `Inwestowanie długoterminowe jest trudne głównie dlatego, że jest długoterminowe.` | `wizard-state.js:105` — podpowiedź loadera. |
| WZ-444 | `Każdy potrafi czytać wykres w lewo.` | `wizard-state.js:106` — podpowiedź loadera. |
| WZ-445 | `Długi horyzont nie naprawi złej strategii. Da Ci tylko więcej czasu na obserwowanie jej porażki.` | `wizard-state.js:107` — podpowiedź loadera. |
| WZ-446 | `Nikt nie wie, kiedy rynek spadnie. Ci, którzy twierdzą inaczej, zwykle sprzedają szkolenia.` | `wizard-state.js:108` — podpowiedź loadera. |
| WZ-447 | `Rynek nie wie, że istniejesz. I całe szczęście, bo nie musisz mu niczego udowadniać.` | `wizard-state.js:109` — podpowiedź loadera. |
| WZ-448 | `Kupowanie tanio i sprzedawanie drogo brzmi banalnie. Dlatego większość ludzi robi dokładnie odwrotnie.` | `wizard-state.js:110` — podpowiedź loadera. |
| WZ-449 | `Giełda jest jedynym miejscem, w którym ludzie uciekają ze sklepu, gdy przeceny są największe.` | `wizard-state.js:111` — podpowiedź loadera. |
| WZ-450 | `Trudno jest prognozować, szczególnie jeśli prognozy te dotyczą przyszłości.` | `wizard-state.js:112` — podpowiedź loadera. |
| WZ-451 | `Tym razem jest inaczej. Najdroższe zdanie w historii inwestowania.` | `wizard-state.js:113` — podpowiedź loadera. |
| WZ-452 | `Historyczna stopa zwrotu mówi, co się wydarzyło. Reklamy funduszy mówią, że to się powtórzy.` | `wizard-state.js:114` — podpowiedź loadera. |
| WZ-453 | `Reguła 4% powstała na danych z USA. Polska giełda nic o tym nie wie.` | `wizard-state.js:115` — podpowiedź loadera. |
| WZ-454 | `Średni zwrot 7% nie oznacza, że jakikolwiek rok przyniósł 7%.` | `wizard-state.js:116` — podpowiedź loadera. |
| WZ-455 | `Spadek cen o 30% na wykresie to kreska. Na koncie to kilka lat oszczędności.` | `wizard-state.js:117` — podpowiedź loadera. |
| WZ-456 | `Rynek może pozostać nieracjonalny dłużej, niż starczy Ci pieniędzy.` | `wizard-state.js:118` — podpowiedź loadera. |
| WZ-457 | `Każdy plan opiera się na założeniach. Przyszłość ma jednak irytujący zwyczaj, żeby ich nie przestrzegać.` | `wizard-state.js:122` — podpowiedź loadera. |
| WZ-458 | `ROI z symulacji nie jest obietnicą. Jest hipotezą, dopóki rynek nie powie: sprawdzam.` | `wizard-state.js:123` — podpowiedź loadera. |
| WZ-459 | `Spadek cen o 50% wymaga wzrostu o 100%, żeby wrócić do punktu wyjścia.` | `wizard-state.js:124` — podpowiedź loadera. |
| WZ-460 | `Jeśli Twój plan zakłada ROI 15% rocznie, to może zamiast symulować FIRE, zasymuluj jednorożca.` | `wizard-state.js:125` — podpowiedź loadera. |
| WZ-461 | `Jeśli plan działa wyłącznie przy optymistycznych założeniach, to nie jest plan. To życzenie z Excela.` | `wizard-state.js:126` — podpowiedź loadera. |
| WZ-462 | `Excel przyjmie każdą stopę zwrotu. Rynek — niekoniecznie.` | `wizard-state.js:127` — podpowiedź loadera. |
| WZ-463 | `Ryzyko rynkowe możesz ograniczyć, trzymając gotówkę. Wtedy zaczynasz martwić się inflacją. Ryzyko nie lubi bezrobocia.` | `wizard-state.js:128` — podpowiedź loadera. |
| WZ-464 | `IKE i IKZE nie zarabiają więcej. Po prostu mniej oddają.` | `wizard-state.js:132` — podpowiedź loadera. |
| WZ-465 | `Podatek Belki ma jedną zaletę: płacisz go tylko od zysku. To w zasadzie cała lista zalet.` | `wizard-state.js:133` — podpowiedź loadera. |
| WZ-466 | `Lokata na 6% przy inflacji 6% to bardzo bezpieczny sposób na stanie w miejscu. Po Belce — nawet nie w miejscu.` | `wizard-state.js:134` — podpowiedź loadera. |
| WZ-467 | `Inflacja nie zabiera Ci banknotów. Zabiera to, co możesz za nie kupić.` | `wizard-state.js:135` — podpowiedź loadera. |
| WZ-468 | `Gotówka nie straci 30% w miesiąc. Przy inflacji 2,5% zajmie jej to spokojnie 14 lat.` | `wizard-state.js:136` — podpowiedź loadera. |
| WZ-469 | `Inflacja 3% brzmi niewinnie. Po 24 latach ceny są dwa razy wyższe.` | `wizard-state.js:137` — podpowiedź loadera. |
| WZ-470 | `Opłata 1% rocznie brzmi skromnie. Przez 30 lat zjada mniej więcej co czwartą złotówkę.` | `wizard-state.js:138` — podpowiedź loadera. |
| WZ-471 | `Podatki są pewne. Stopy zwrotu już niekoniecznie.` | `wizard-state.js:139` — podpowiedź loadera. |
| WZ-472 | `W PPK pracodawca i państwo dopłacają za to, że zostajesz. Mimo to spora część ludzi się wypisuje.` | `wizard-state.js:140` — podpowiedź loadera. |
| WZ-473 | `Emerytura z ZUS to kapitał podzielony przez długość dalszego życia. Matematyka jest prosta. Wynik — rzadko przyjemny.` | `wizard-state.js:141` — podpowiedź loadera. |
| WZ-474 | `ZUS to nie skarbonka, tylko ubezpieczenie od długiego życia. Portfel może się skończyć. Dożywotnia emerytura — z definicji nie.` | `wizard-state.js:142` — podpowiedź loadera. |
| WZ-475 | `Najgorszy scenariusz dla portfela to nie krach. To dożyć setki bez emerytury.` | `wizard-state.js:143` — podpowiedź loadera. |
| WZ-476 | `Ani ten symulator, ani kalkulator ZUS nie wie, co Sejm uchwali w 2040 roku.` | `wizard-state.js:144` — podpowiedź loadera. |
| WZ-477 | `Oglądanie portfela codziennie nie zwiększa stopy zwrotu.` | `wizard-state.js:148` — podpowiedź loadera. |
| WZ-478 | `Jeśli strategia wymaga codziennego sprawdzania, czy nadal działa, to raczej hobby niż strategia.` | `wizard-state.js:149` — podpowiedź loadera. |
| WZ-479 | `Zmiana strategii po każdym spadku to też strategia, tylko kosztowna.` | `wizard-state.js:150` — podpowiedź loadera. |
| WZ-480 | `Wybór strategii jest łatwy. Trudniej jest jej nie zmieniać co tydzień.` | `wizard-state.js:151` — podpowiedź loadera. |
| WZ-481 | `Czasem najlepszą decyzją inwestycyjną jest nie robić nic. Dla niektórych okazuje się to zadaniem ekstremalnie trudnym.` | `wizard-state.js:152` — podpowiedź loadera. |
| WZ-482 | `Człowiek potrafi racjonalizować niemal każdą decyzję. Szczególnie tę, którą już podjął.` | `wizard-state.js:153` — podpowiedź loadera. |
| WZ-483 | `Podnoszenie standardu życia wraz z pensją to inflacja na własne życzenie.` | `wizard-state.js:154` — podpowiedź loadera. |
| WZ-484 | `Najłatwiej wydaje się pieniądze, których nie widzimy. Dlatego karta kredytowa jest tak doskonałym wynalazkiem.` | `wizard-state.js:155` — podpowiedź loadera. |
| WZ-485 | `Twój portfel nie potrzebuje emocjonalnego wsparcia. Potrzebuje świętego spokoju.` | `wizard-state.js:156` — podpowiedź loadera. |
| WZ-486 | `Wiek FIRE to wynik oszczędności, nie odwagi.` | `wizard-state.js:160` — podpowiedź loadera. |
| WZ-487 | `Możesz pracować do siedemdziesiątki. To też jest strategia. Niekoniecznie dobra, ale matematycznie dopuszczalna.` | `wizard-state.js:161` — podpowiedź loadera. |
| WZ-488 | `Nie musisz być Warrenem Buffettem, żeby przejść na FIRE. On sam zresztą nigdy nie przeszedł.` | `wizard-state.js:162` — podpowiedź loadera. |
| WZ-489 | `Warren Buffett był milionerem przed 35. urodzinami, a pracował po dziewięćdziesiątkę. Najwyraźniej FI bez RE też się liczy.` | `wizard-state.js:163` — podpowiedź loadera. |
| WZ-490 | `Możesz przejść na emeryturę w wieku 35 lat. Wystarczy, że odziedziczysz kilka milionów.` | `wizard-state.js:164` — podpowiedź loadera. |
| WZ-491 | `Nie każda osoba z drogim zegarkiem jest bogata. Niektóre po prostu mają drogi zegarek.` | `wizard-state.js:165` — podpowiedź loadera. |
| WZ-492 | `Na starcie wpłaty biją stopę zwrotu. Dołożenie 1 000 zł do 1 000 zł to +100%. Żaden uczciwy fundusz tyle nie obiecuje.` | `wizard-state.js:169` — podpowiedź loadera. |
| WZ-493 | `Przy milionie w portfelu 8% zwrotu to 80 000 zł rocznie. Odkładając po 1 000 zł miesięcznie, zbierasz to prawie 7 lat.` | `wizard-state.js:170` — podpowiedź loadera. |
| WZ-494 | `Przy małym kapitale liczy się każda wpłata. Przy dużym — każdy ułamek procenta.` | `wizard-state.js:171` — podpowiedź loadera. |
| WZ-495 | `Pierwszy milion zbudują głównie Twoje wpłaty. Kolejne — w coraz większej części procent składany.` | `wizard-state.js:172` — podpowiedź loadera. |
| WZ-496 | `Duży ZUS (podstawa {kwota})` | `wizard-state.js:573` — etykieta dynamiczna. |
| WZ-497 | `{kwota} zł/rok` | `wizard-state.js:604` — etykieta limitu IKZE (dynamiczna). |
| WZ-498 | `Błąd planowania.` | `wizard-plan.js:49,627` — ogólny komunikat błędu. |
| WZ-499 | ` Spróbuj ponownie za {sekundy} s.` | `wizard-plan.js:79` — czas do ponowienia. |
| WZ-500 | ` Spróbuj ponownie za chwilę.` | `wizard-plan.js:79` — wariant. |
| WZ-501 | `Asystent ma limit zapytań.{waitText}` | `wizard-plan.js:80` — baner limitu zapytań; `{waitText}` to WZ-499/500. |
| WZ-502 | `Liczę tabelę rok po roku…` | `wizard-plan.js:173` — placeholder tabeli. |
| WZ-503 | `Nie udało się wczytać tabeli rok po roku.` | `wizard-plan.js:195` — błąd tabeli. |
| WZ-504 | `wcześniejszy zwrot` | `wizard-plan.js:223` — etykieta. |
| WZ-505 | `ZUS od {wiek} zamiast {wiek} r.ż.` | `wizard-plan.js:271` — opis rekomendacji. |
| WZ-506 | `podział {mix}` | `wizard-plan.js:274` — opis rekomendacji. |
| WZ-507 | `+{kwota} zł łącznie` | `wizard-plan.js:276` — korzyść. |
| WZ-508 | `+{kwota} zł/mies.` | `wizard-plan.js:277` — korzyść. |
| WZ-509 | `inny wariant wypłat` | `wizard-plan.js:278` — etykieta. |
| WZ-510 | `Rekomendacja: {what} → {gain} względem Twojego podziału.` | `wizard-plan.js:279` — linia rekomendacji. |
| WZ-511 | `Bez krachu: {kwota} zł/mies. ({różnica} zł).` | `wizard-plan.js:304,310` — wynik testu krachu. |
| WZ-512 | `Bez krachu: też {lata} lat — krach kosztuje mniej niż rok pracy.` | `wizard-plan.js:315` — wariant testu krachu. |
| WZ-513 | `Bez krachu: {lata} lat ({różnica} {jednostka}).` | `wizard-plan.js:317` — wariant testu krachu. |
| WZ-514 | `Budżet na życie: co najmniej {kwota} zł/mies.` | `wizard-plan.js:376,387` — odpowiedź Asystenta. |
| WZ-515 | `Budżet na życie, co najmniej` | `wizard-plan.js:377,388` — etykieta metryki odpowiedzi. |
| WZ-516 | `Wariant pod najwyższą sumę: łącznie {kwota} zł, średnio {kwota} zł/mies. budżetu.` | `wizard-plan.js:382` — odpowiedź dla priorytetu „Wyższa suma”. |
| WZ-517 | `Pełne FIRE` | `wizard-plan.js:349` — etykieta odpowiedzi `fireAge`. |
| WZ-518 | `Budżet` | `wizard-plan.js:449` — etykieta odpowiedzi. |
| WZ-519 | `To najwcześniejszy wiek przejścia na FIRE z gwarancją budżetu na życie co najmniej {kwota} zł/mies. po zobowiązaniach.` | `wizard-plan.js:452` — opis odpowiedzi. |
| WZ-520 | `Plan wymaga korekty założeń` | `wizard-plan.js:399` — tytuł komunikatu. |
| WZ-521 | `Zwiększ oszczędności, wydłuż horyzont lub obniż oczekiwania.` | `wizard-plan.js:400` — podpowiedź korekty. |
| WZ-522 | ` ({pct} pensji netto)` | `wizard-plan.js:409` — dopisek do kwoty oszczędności. |
| WZ-523 | `Pensji netto` | `wizard-plan.js:413` — etykieta wiersza. |
| WZ-524 | `Odkładaj {kwota} zł/mies.{pct}` | `wizard-plan.js:417` — tytuł odpowiedzi. |
| WZ-525 | `Odkładaj co miesiąc` | `wizard-plan.js:418` — etykieta odpowiedzi. |
| WZ-526 | `Tyle wystarczy, aby utrzymać budżet na życie {kwota} zł/mies. przez cały horyzont planu.` | `wizard-plan.js:423` — opis odpowiedzi. |
| WZ-527 | `Cel {kwota} zł/mies. budżetu wymaga korekty założeń` | `wizard-plan.js:429` — tytuł korekty. |
| WZ-528 | `Rozważ późniejszy wiek FIRE lub niższy cel budżetu.` | `wizard-plan.js:430` — podpowiedź. |
| WZ-529 | `Wiek FIRE` | `wizard-plan.js:442` — etykieta odpowiedzi. |
| WZ-530 | `Cel {kwota} zł/mies. nieosiągalny przed emeryturą` | `wizard-plan.js:458` — tytuł komunikatu. |
| WZ-531 | `Rozważ wyższe miesięczne oszczędności lub niższy docelowy budżet.` | `wizard-plan.js:459` — podpowiedź. |
| WZ-532 | `Twoje odpowiedzi w trzech wersjach rynku:` | `wizard-plan.js:496` — nagłówek sekcji scenariuszy. |
| WZ-533 | `- Bessa — wyższa inflacja, niższy zwrot (na krypto nawet ujemny), słabsza waloryzacja ZUS,` | `wizard-plan.js:497` — lista. |
| WZ-534 | `- Realne — założenia z Twojej Konfiguracji,` | `wizard-plan.js:498` — lista. |
| WZ-535 | `- Hossa — niższa inflacja, wyższy zwrot, mocniejsza waloryzacja ZUS.` | `wizard-plan.js:499` — lista. |
| WZ-536 | `Asystent przelicza każdą wersję od nowa, więc wiek FIRE albo wymagane oszczędności mogą się różnić.` | `wizard-plan.js:500` — akapit. |
| WZ-537 | `Wybrany scenariusz pokazujemy w całych wynikach poniżej.` | `wizard-plan.js:501` — akapit. |
| WZ-538 | `trzy scenariusze` | `wizard-plan.js:516` — etykieta/aria. |
| WZ-539 | `Przeliczam plan z krachem…` | `wizard-plan.js:543` — stan ładowania. |
| WZ-540 | `Trwa obliczanie planu z krachem` | `wizard-plan.js:543` — `aria-label`/status. |
| WZ-541 | `Plan bez zmian ma zapas na krach — budżet nie spada poniżej {kwota}/mies.` | `wizard-plan.js:562` — wynik testu krachu. |
| WZ-542 | `, a potem budżet wyniesie około {kwota}/mies.` | `wizard-plan.js:567` — dopisek. |
| WZ-543 | `Gdyby nic nie zmieniać w planie, portfel skończy się w wieku {wiek} lat{after}` | `wizard-plan.js:571` — wynik krachu. |
| WZ-544 | `Gdyby nic nie zmieniać w planie, budżet spada miejscami do {kwota}/mies.` | `wizard-plan.js:576` — wynik krachu. |
| WZ-545 | `Asystent ma limit zapytań. Spróbuj ponownie za chwilę.` | `wizard-plan.js:634` — błąd limitu. |
| WZ-546 | `Nie udało się przeliczyć planu z krachem.` | `wizard-plan.js:635` — błąd. |
| WZ-547 | `Plan FIRE — {kwota} zł/mies.` | `wizard-plan.js:708,746` — domyślna nazwa pliku eksportu. |
| WZ-548 | `Plan FIRE {data}` | `wizard-plan.js:709,747` — nazwa pliku z datą. |

Uwaga: w `static/js/wizard-steps.js` znajdują się też etykiety wyliczane w podglądzie pensji: `Twoja pensja netto (zł/{period})`, `Twoja pensja brutto (zł/{period})`, `Kwota na rękę po ZUS i podatku (zł/mies.)`, `Przychód z faktur (bez VAT, zł/mies.)` (WZ-078/079/144/145), a także `Przeliczam podział…`, `Wylicz plan`, `Dostosuj w symulatorze` (WZ-350–353).


### 4.5. Symulator i Konfiguracja (`simulator.html`, `simulator.js`, `sim-*.js`)

#### 4.5.1. Powłoka Symulatora, pusty stan, pasek akcji

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| SIM-001 | `Symulator niezależności finansowej` | `simulator.html:3` — podtytuł w topbarze (dotyczy też widoku Konfiguracji). |
| SIM-002 | `Zbuduj plan etap po etapie` | `simulator.html:13` — nagłówek pustego stanu. |
| SIM-003 | `Zacznij od etapu akumulacji: wybierz konta, wpisz salda i wpłaty. Potem dodaj etap realizacji, w którym wypłacasz z portfela.` | `simulator.html:14` — opis pustego stanu. |
| SIM-004 | `Dodaj etap akumulacji` | `simulator.html:16` — przycisk w pustym stanie. |
| SIM-005 | `Wolę Asystenta` | `simulator.html:17` — link do Asystenta w pustym stanie. |
| SIM-006 | `Etapy` | `simulator.html:24` — tytuł listy etapów. |
| SIM-007 | `Z Asystenta` | `simulator.html:26` — chip źródła planu. |
| SIM-008 | `Ten plan pochodzi z Asystenta. Sprawdź etapy i kliknij Symuluj, żeby zobaczyć wyniki.` | `simulator.html:29` — tooltip, akapit 1; „Symuluj” pogrubione. |
| SIM-009 | `Odpowiedzi zmienisz w Asystencie — przycisk ze strzałką w menu wraca do Twojego wyniku.` | `simulator.html:30` — tooltip, akapit 2. |
| SIM-010 | `Plan ma już doliczone przekierowania zobowiązań do wpłat w etapach. Przełącznik „Po zakończeniu zobowiązania” w Symulatorze nie zmieni już wyniku. Aby zmienić przekierowanie, wróć do Asystenta, cofnij się do kroku „Oszczędności” i wylicz plan ponownie.` | `simulator.html:31` — tooltip warunkowy (ukryty domyślnie). |
| SIM-011 | `Usuń wszystkie etapy` | `simulator.html:35` — `title` przycisku „Wyczyść”. |
| SIM-012 | `Wyczyść` | `simulator.html:35` — przycisk czyszczenia etapów. |
| SIM-013 | `Wyniki symulacji` | `simulator.html:42` — nagłówek dostępności wyników (`visually-hidden`). |
| SIM-014 | `Dodaj etap akumulacji` | `simulator.html:49` — `aria-label`/`title` przycisku paska akcji. |
| SIM-015 | `Etap akumulacji` | `simulator.html:49` — etykieta przycisku (szeroka). |
| SIM-016 | `Akumulacja` | `simulator.html:49` — etykieta skrócona przycisku (mobile). |
| SIM-017 | `Dodaj etap realizacji` | `simulator.html:50` — `aria-label`/`title` przycisku. |
| SIM-018 | `Etap realizacji` | `simulator.html:50` — etykieta szeroka. |
| SIM-019 | `Realizacja` | `simulator.html:50` — etykieta skrócona. |
| SIM-020 | `Dodaj zdarzenie` | `simulator.html:52` — `aria-label`/`title` przycisku. |
| SIM-021 | `Zdarzenie` | `simulator.html:52` — etykieta przycisku. |
| SIM-022 | `Rodzaj zdarzenia` | `simulator.html:53` — `aria-label` menu. |
| SIM-023 | `Zmiana rynku` | `simulator.html:54` — opcja menu. |
| SIM-024 | `Wydatek lub wpływ` | `simulator.html:55` — opcja menu. |
| SIM-025 | `Koszt miesięczny przez okres` | `simulator.html:56` — opcja menu. |
| SIM-026 | `Dodaj` | `simulator.html:61` — przycisk menu dodawania (mobile). |
| SIM-027 | `Dodaj do planu` | `simulator.html:62` — `aria-label` menu. |
| SIM-028 | `Etap` | `simulator.html:63` — nagłówek grupy menu. |
| SIM-029 | `Akumulacja` | `simulator.html:64` — pozycja menu. |
| SIM-030 | `Pracujesz i odkładasz` | `simulator.html:64` — opis pozycji menu. |
| SIM-031 | `Realizacja` | `simulator.html:65` — pozycja menu. |
| SIM-032 | `Wypłacasz z portfela` | `simulator.html:65` — opis pozycji menu. |
| SIM-033 | `Zdarzenie` | `simulator.html:66` — nagłówek grupy menu. |
| SIM-034 | `Zmiana rynku` | `simulator.html:67` — pozycja menu; opis: „Krach albo hossa w danym wieku”. |
| SIM-035 | `Krach albo hossa w danym wieku` | `simulator.html:67` — opis pozycji menu. |
| SIM-036 | `Wydatek lub wpływ` | `simulator.html:68` — pozycja menu. |
| SIM-037 | `Jednorazowa kwota, np. remont albo odziedziczone pieniądze` | `simulator.html:68` — opis pozycji menu. |
| SIM-038 | `Koszt miesięczny przez okres` | `simulator.html:69` — pozycja menu. |
| SIM-039 | `Np. kredyt albo alimenty` | `simulator.html:69` — opis pozycji menu. |
| SIM-040 | `Eksportuj plan jako .sim.json` | `simulator.html:72` — `title` przycisku eksportu. |
| SIM-041 | `Eksportuj JSON` | `simulator.html:72` — etykieta przycisku. |
| SIM-042 | `Wczytaj plan z pliku JSON` | `simulator.html:76` — `aria-label` przycisku importu. |
| SIM-043 | `Wczytaj plan z pliku .sim.json` | `simulator.html:76` — `title` przycisku importu. |
| SIM-044 | `Wczytaj JSON` | `simulator.html:78` — etykieta przycisku importu. |
| SIM-045 | `Symuluj` | `simulator.html:81` — główny przycisk uruchomienia symulacji. |
| SIM-046 | `Wróć do edycji etapów` | `simulator.html:82` — `title` przycisku „Edytuj etapy”. |
| SIM-047 | `Edytuj etapy` | `simulator.html:82` — etykieta przycisku. |

#### 4.5.2. Widok Konfiguracji — powłoka i presety

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| SIM-048 | `Konfiguracja` | `simulator.html:90` — nagłówek widoku. |
| SIM-049 | `Założenia podatkowe i parametry systemu emerytalnego używane przez symulator i Asystenta. Przepisy: stan na {data}. Zmiany zapisują się automatycznie.` | `simulator.html:91` — lead; `{data}` to `legal_review`. |
| SIM-050 | `Preset` | `simulator.html:95` — etykieta wyboru presetu. |
| SIM-051 | `Akcje konfiguracji` | `simulator.html:98` — `aria-label` grupy przycisków. |
| SIM-052 | `Rozwiń sekcje` | `simulator.html:99` — przycisk rozwijania. |
| SIM-053 | `Zwiń sekcje` | `simulator.js:921` — wariant tekstu przycisku. |
| SIM-054 | `Zapisz jako` | `simulator.html:100` — przycisk zapisu presetu. |
| SIM-055 | `Eksportuj konfigurację jako .config.json` | `simulator.html:101` — `title`. |
| SIM-056 | `Eksportuj JSON` | `simulator.html:101` — etykieta przycisku. |
| SIM-057 | `Wczytaj konfigurację z pliku .config.json` | `simulator.html:102` — `title`. |
| SIM-058 | `Wczytaj JSON` | `simulator.html:102` — etykieta przycisku. |
| SIM-059 | `Przywróć domyślne` | `simulator.html:104` — `aria-label` przycisku resetu. |
| SIM-060 | `Przywróć domyślne ({default_preset})` | `simulator.html:104` — `title` przycisku resetu. |
| SIM-061 | `Usuń preset` | `simulator.html:107` — przycisk usuwania presetu. |
| SIM-062 | `Przywrócić domyślne wartości konfiguracji? Bieżące zmiany zostaną utracone.` | `simulator.js:1110` — `confirm` resetu konfiguracji. |
| SIM-063 | `Zmiana presetu zastąpi bieżące wartości i usunie ich nadpisania. Kontynuować?` | `simulator.js:1188` — `confirm` zmiany presetu. |
| SIM-064 | `Nazwa nowego presetu:` | `simulator.js:1200` — `prompt` zapisu presetu. |
| SIM-065 | `Na pewno usunąć ten preset? Po usunięciu zostanie wczytana konfiguracja {DEFAULT_PRESET_NAME}.` | `simulator.js:1225` — `confirm` usunięcia presetu. |
| SIM-066 | `To plik symulacji (.sim.json) — wczytaj go w Porównywarce.` | `simulator.js:1258` — błąd importu konfiguracji. |
| SIM-067 | `Oczekiwano pliku .config.json (schema {CONFIG_SCHEMA}).` | `simulator.js:1264` — błąd importu konfiguracji. |
| SIM-068 | `Nazwa dla zaimportowanego presetu:` | `simulator.js:1268` — `prompt`. |
| SIM-069 | `Importowany preset zastąpi bieżące wartości i usunie ich nadpisania. Kontynuować?` | `simulator.js:1270` — `confirm`. |
| SIM-070 | `Nieprawidłowy plik konfiguracji: ` | `simulator.js:1283` — prefiks błędu importu (z `err.message`). |
| SIM-071 | `Własna konfiguracja` | `simulator.js:615,617,620,969,984,1294,1305,1323` — nazwa konfiguracji spoza presetu; także w etykietach przywracania. |
| SIM-072 | `Własna konfiguracja` | `simulator.js:944,985` — `CONFIG_BASELINE_NAME`/stan. |
| SIM-073 | `Błąd lokalnego zapisu konfiguracji: ` | `simulator.js:680` — błąd zapisu w przeglądarce. |
| SIM-074 | `Nie udało się wczytać konfiguracji:` | `simulator.js:640` — błąd wczytania. |
| SIM-076 | `Przywróć domyślne` | `simulator.js:839,840` — `title`/`aria-label` przycisku. |
| SIM-077 | `Wartość różni się od presetu` | `simulator.js:849` — `title` wskaźnika. |
| SIM-078 | `1 zmienione pole` | `simulator.js:898` — etykieta licznika. |
| SIM-079 | `{count} zmienionych pól` | `simulator.js:898` — etykieta licznika. |
| SIM-080 | `Nie ustawiono` | `simulator.js:944` — wyświetlana wartość pusta. |
| SIM-081 | `Przywróć zapisaną wartość` | `simulator.js:970` — etykieta przycisku przy własnej konfiguracji. |
| SIM-082 | `Przywróć z presetu` | `simulator.js:971` — etykieta przycisku przy presecie. |
| SIM-083 | `Wartość różni się od zapisanej konfiguracji` | `simulator.js:985` — `title`/`aria-label`. |
| SIM-084 | `Wartość różni się od presetu` | `simulator.js:986` — `title`/`aria-label`. |
| SIM-085 | `Zmniejsz {label}` | `simulator.js:1013` — `aria-label` steppera w polu konfiguracji. |
| SIM-086 | `Zwiększ {label}` | `simulator.js:1015` — `aria-label` steppera. |
| SIM-087 | `Nieprawidłowy plik symulacji: ` | `simulator.js:1443` — prefiks błędu importu planu. |
| SIM-088 | `To plik konfiguracji (.config.json) — wczytaj go w Konfiguracji.` | `simulator.js:1392` — błąd importu planu. |
| SIM-089 | `Ten plik nie jest planem zapisanym w bieżącej wersji ({SIM_SCHEMA}). ` | `simulator.js:1396` — błąd wersji planu. |
| SIM-090 | `Wyeksportuj plan z Symulatora lub Asystenta i wczytaj nowy plik.` | `simulator.js:1397` — dalsza część błędu. |
| SIM-091 | `Błąd: {err.message}` | `simulator.js:223` — alert błędu. |
| SIM-092 | `Plan FIRE ` | `simulator.js:1379` — prefiks domyślnej nazwy pliku eksportu. |
| SIM-093 | `Nieprawidłowy plik konfiguracji: ` | `simulator.js:1283` — patrz SIM-070. |
| SIM-094 | `Nazwa nowego presetu:` / `Nazwa dla zaimportowanego presetu:` — patrz SIM-064/068. |  |

#### 4.5.3. Konfiguracja — etykiety pól, sekcje i tooltipy

Wszystkie teksty poniżej są w `static/js/simulator.js` (`renderConfigView`, `renderAccountRulesCard`, `configField`, etc.). Tooltipy zawierają składnię `tipRich` (akapity po `\n\n`, listy po `\n- `).

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| SIM-095 | `Skala podatkowa` | `simulator.js:713` — tytuł sekcji (z badge roku). |
| SIM-096 | `Kwota wolna od podatku` / tooltip: `Kwota wolna od podatku w skali PIT.` | `simulator.js:714` — etykieta + tooltip pola. |
| SIM-097 | `Próg I` / tooltip: `Próg wejścia w stawkę środkową (skala 3-progowa) albo wyższą (skala 2-progowa).` | `simulator.js:715`. |
| SIM-098 | `Próg II (3 progi)` / tooltip: `Drugi próg skali 3-progowej. Puste = skala 2-progowa.` | `simulator.js:716`. |
| SIM-099 | `Stawka niższa` / tooltip: `Stawka podatku do progu I.` | `simulator.js:717`. |
| SIM-100 | `Stawka środkowa` / tooltip: `Stawka między progiem I a II. Puste = skala 2-progowa.` | `simulator.js:718`. |
| SIM-101 | `Stawka wyższa` / tooltip: `Stawka podatku powyżej najwyższego progu.` | `simulator.js:719`. |
| SIM-102 | `Koszty uzyskania przychodu` / tooltip: `Roczne koszty uzyskania przychodu pracownika.` | `simulator.js:720`. |
| SIM-103 | `Limit 50% KUP` / tooltip: `Roczny limit przychodów, do którego przysługują 50% koszty autorskie.` | `simulator.js:721`. |
| SIM-104 | `Danina solidarnościowa` / tooltip: `Stawka daniny solidarnościowej od nadwyżki dochodu ponad próg daniny.` | `simulator.js:722`. |
| SIM-105 | `Inflacja roczna` / tooltip: `Jedno założenie o inflacji dla całego planu. Kwoty w wynikach są zawsze w dzisiejszych złotych.\n\nOd inflacji zależą podatek Belki (liczony od zysku nominalnego) i podatek od aktywów OKI oraz to, ile realnie traci gotówka.` | `simulator.js:723`. |
| SIM-106 | `OKI — stawka 2027` / tooltip: `Ustawowa stawka podatku od wartości aktywów OKI w pierwszym roku (2027). Pobierana od średniego stanu ponad wspólny limit zwolnienia, niezależnie od zysku.` | `simulator.js:724`. |
| SIM-107 | `OKI — stopa referencyjna NBP` / tooltip: `Od 2028 stawka OKI to {cfg:oki_nbp_tax_rate\|pct} stopy referencyjnej NBP z 31 października roku poprzedniego, nie mniej niż {cfg:oki_rate_floor\|pct}. Plan przyjmuje tę stopę na cały horyzont.` | `simulator.js:725`. |
| SIM-108 | `Indeksacja progów PIT` / tooltip: `O ile co roku rosną nominalnie kwota wolna, progi, KUP i próg daniny.\n- puste = tyle co inflacja, progi realnie stałe,\n- 0% = progi zamrożone, realnie maleją co roku o inflację.` | `simulator.js:726`. |
| SIM-109 | `Limity rocznych wpłat` | `simulator.js:729` — tytuł sekcji. |
| SIM-110 | `IKE` / tooltip: `Roczny limit wpłat na IKE (3× prognozowane przeciętne wynagrodzenie).` | `simulator.js:730`. |
| SIM-111 | `IKZE — etat` / tooltip: `Roczny limit IKZE dla zatrudnionych (1,2× prognozowane przeciętne wynagrodzenie).` | `simulator.js:731`. |
| SIM-112 | `IKZE — przedsiębiorca` / tooltip: `Roczny limit IKZE dla prowadzących działalność (1,8× prognozowane przeciętne wynagrodzenie).` | `simulator.js:732`. |
| SIM-113 | `OIPE` / tooltip: `Roczny limit wpłat na OIPE (3× prognozowane przeciętne wynagrodzenie, niezależny od IKE).` | `simulator.js:733`. |
| SIM-114 | `PPE — składka dodatkowa` / tooltip: `Roczny limit składki dodatkowej PPE (4,5× prognozowane przeciętne wynagrodzenie).` | `simulator.js:734`. |
| SIM-115 | `Profile ryzyka — limity nowych wpłat` | `simulator.js:752` — tytuł sekcji. |
| SIM-116 | `Spokojny — max krypto` / `Maksymalny udział nowych wpłat w krypto dla tego profilu.` | `simulator.js:746` — dynamiczna etykieta/tooltip (dla każdego profilu). |
| SIM-117 | `Spokojny — max rynkowe` / `Maksymalny udział nowych wpłat w aktywach rynkowych — łącznie w IKE/IKZE/OIPE i zwykłych kontach.` | `simulator.js:747`. |
| SIM-118 | `Spokojny — max pojedyncze` / `Maksymalny udział nowych wpłat w jednym zwykłym koncie rynkowym, np. maklerskim.` | `simulator.js:748`. |
| SIM-119 | `Spokojny — min bezpieczne` / `Minimalny udział nowych wpłat w aktywach bezpiecznych — łącznie z oszczędnościowymi IKE/IKZE/OIPE.` | `simulator.js:749`. |
| SIM-120 | `Rynkowy — max krypto` / `Dynamiczny — max krypto` | `simulator.js:746` — warianty etykiety dla profili `balanced` i `dynamic` (te same tooltipy co SIM-116). |
| SIM-121 | `Rynkowy — max rynkowe` / `Dynamiczny — max rynkowe` | `simulator.js:747` — warianty. |
| SIM-122 | `Rynkowy — max pojedyncze` / `Dynamiczny — max pojedyncze` | `simulator.js:748` — warianty. |
| SIM-123 | `Rynkowy — min bezpieczne` / `Dynamiczny — min bezpieczne` | `simulator.js:749` — warianty. |
| SIM-124 | `Rodzaje inwestycji w IKE/IKZE/OIPE` | `simulator.js:762` — tytuł sekcji. |
| SIM-125 | `Maklerskie — ROI` / tooltip: `Domyślny realny zwrot (ROI) z samodzielnego inwestowania w akcje i ETF wewnątrz IKE, IKZE i OIPE. Wpisz go już po opłatach ETF i prowizjach.` | `simulator.js:755`. |
| SIM-126 | `Funduszowe — ROI` / tooltip: `Domyślny realny zwrot (ROI) funduszy i portfeli zarządzanych. Wpisz go już po opłatach za zarządzanie.` | `simulator.js:756`. |
| SIM-127 | `Oszczędnościowe — ROI` / tooltip: `Domyślny realny zwrot (ROI) z lokat, obligacji i funduszy obligacji wewnątrz IKE, IKZE i OIPE.` | `simulator.js:757`. |
| SIM-128 | `IKE — dostępne rodzaje` / tooltip: `Zaznacz rodzaje inwestycji, które chcesz dopuścić w IKE.` | `simulator.js:758`. |
| SIM-129 | `IKZE — dostępne rodzaje` / tooltip: `Zaznacz rodzaje inwestycji, które chcesz dopuścić w IKZE.` | `simulator.js:759`. |
| SIM-130 | `OIPE — dostępne rodzaje` / tooltip: `Domyślnie tylko funduszowe, bo tak działa dziś OIPE w Polsce. Gdy pojawią się inne, włączysz je tutaj.` | `simulator.js:760`. |
| SIM-131 | `PPK — parametry` | `simulator.js:765` — tytuł sekcji. |
| SIM-132 | `Wpłata pracownika` / tooltip: `Domyślna wpłata pracownika w nowych planach, w % pensji brutto.` | `simulator.js:765`. |
| SIM-133 | `Wpłata pracodawcy` / tooltip: `Ustawowo min. 1,5%, max 4% wynagrodzenia.` | `simulator.js:766`. |
| SIM-134 | `Limit sumy wpłat` / tooltip: `Ustawowy limit sumy wpłat pracownika i pracodawcy, w % pensji brutto.` | `simulator.js:767`. |
| SIM-135 | `Dopłata powitalna` / tooltip: `Jednorazowa dopłata państwa w pierwszym roku oszczędzania w PPK.` | `simulator.js:768`. |
| SIM-136 | `Dopłata roczna` / tooltip: `Coroczna dopłata państwa, gdy suma wpłat podstawowych w roku osiągnie próg z ustawy (3,5% z 6× płacy minimalnej).` | `simulator.js:769`. |
| SIM-137 | `PPE — parametry` | `simulator.js:773` — tytuł sekcji. |
| SIM-138 | `Wpłata pracodawcy` / tooltip: `Typowa składka podstawowa pracodawcy, domyślna w nowych planach.` | `simulator.js:773`. |
| SIM-139 | `Limit składki podstawowej` / tooltip: `Ustawowy limit składki podstawowej pracodawcy, w % pensji brutto.` | `simulator.js:774`. |
| SIM-140 | `ZUS — parametry` | `simulator.js:778` — tytuł sekcji. |
| SIM-141 | `Składka emerytalna` / tooltip: `Część podstawy, która co miesiąc trafia na Twoje konto emerytalne w ZUS.` | `simulator.js:778`. |
| SIM-142 | `Część składki do OFE` / tooltip: `Część podstawy, która u członków OFE trafia do funduszu zamiast do ZUS.` | `simulator.js:779`. |
| SIM-143 | `Limit rocznej podstawy (30×)` / tooltip: `Roczna podstawa wymiaru składek (30× przeciętne wynagrodzenie; 0 = brak limitu).` | `simulator.js:780`. |
| SIM-144 | `Waloryzacja składek` / tooltip: `Roczna waloryzacja kapitału zgromadzonego w ZUS, ponad inflację.` | `simulator.js:781`. |
| SIM-145 | `Waloryzacja świadczenia` / tooltip: `Roczna waloryzacja wypłacanej emerytury, ponad inflację. Ustawowe minimum to inflacja plus 20% realnego wzrostu płac.` | `simulator.js:782`. |
| SIM-146 | `Wiek emerytalny — kobiety` / tooltip: `Powszechny wiek emerytalny kobiet (od 1.10.2017).` | `simulator.js:783`. |
| SIM-147 | `Wiek emerytalny — mężczyźni` / tooltip: `Powszechny wiek emerytalny mężczyzn (od 1.10.2017).` | `simulator.js:784`. |
| SIM-148 | `Emerytura minimalna` / tooltip: `Najniższa gwarantowana emerytura. Model jej nie dopłaca — tylko ostrzega, gdy emerytura z kapitału jest niższa.` | `simulator.js:785`. |
| SIM-149 | `Długowieczność` | `simulator.js:788` — tytuł sekcji. |
| SIM-150 | `Wydłużenie życia (mies./rok)` / tooltip: `O ile miesięcy co rok wydłuża się prognozowane życie.\n\nDłuższe życie to niższa emerytura ZUS (kapitał dzieli się na więcej lat) i dłuższy domyślny horyzont w Asystencie.` | `simulator.js:789`. |
| SIM-151 | `Horyzont: odsetek dożywających` / tooltip: `Domyślny horyzont Asystenta to wiek, którego dożywa taki odsetek osób w Twoim wieku i płci (tablice GUS z wydłużaniem życia).\n- 50% = mediana: połowa osób żyje dłużej niż plan,\n- mniej = ostrożniej: dłuższy plan i niższa wypłata.` | `simulator.js:790`. |
| SIM-152 | `Test krachu` | `simulator.js:793` — tytuł sekcji. |
| SIM-153 | `Głębokość krachu` / tooltip: `O ile tracą akcje i fundusze w pierwszym roku FIRE, gdy w wynikach Asystenta włączysz test krachu.\n\nKrypto traci {cfg:crash.high_risk_multiplier}× tyle. Lokaty, obligacje i ZUS się nie zmieniają.` | `simulator.js:794`. |
| SIM-154 | `Lata odrabiania straty` / tooltip: `Przez tyle lat po krachu rynek odrabia stratę, aż saldo bez wypłat wróci na ścieżkę bez krachu. Dłużej = trudniej dla planu, bo wypłaty dłużej sprzedają tanio.` | `simulator.js:795`. |
| SIM-155 | `Konta — reguły wypłat i podatków` | `simulator.js:800` — tytuł sekcji. |
| SIM-156 | `Domyślne ROI (realne)` / tooltip: `Domyślny zwrot ponad inflację i po opłatach dla tego konta — w Asystencie i w nowej karcie konta w Symulatorze.` | `simulator.js:1073` — w karcie reguł konta. |
| SIM-157 | `Model podatkowy` / tooltip: `Sposób opodatkowania wypłat z konta.` | `simulator.js:1074`. |
| SIM-158 | `Stawka ryczałtowa` / tooltip: `Stawka podatku od wypłaty (od zysku albo od całości) od wieku z pola „Wiek zmiany zasad”.` | `simulator.js:1075`. |
| SIM-159 | `Podstawa` / tooltip: `Podstawa opodatkowania ryczałtem: zysk albo cała wypłata.` | `simulator.js:1076`. |
| SIM-160 | `Wiek zmiany zasad` / tooltip: `Od tego wieku obowiązuje stawka ryczałtowa konta. Wcześniej — zasady „przed wiekiem”.` | `simulator.js:1077`. |
| SIM-161 | `Model przed wiekiem` / tooltip: `Jak opodatkowane są wypłaty przed wiekiem zmiany zasad (np. IKZE: skala PIT).` | `simulator.js:1078`. |
| SIM-162 | `Stawka przed wiekiem` / tooltip: `Stawka podatku przed wiekiem zmiany zasad.` | `simulator.js:1079`. |
| SIM-163 | `Próg zwolnienia aktywów` / tooltip: `Do tej kwoty nie płacisz corocznego podatku od wartości aktywów na koncie.` | `simulator.js:1080`. |
| SIM-164 | `Ryczałt` / `Skala PIT` / `Od wartości aktywów` | `static/js/simulator.js:3` — etykiety modeli podatkowych (`TAX_MODEL_LABELS`). |
| SIM-165 | `od zysku` / `od całości` | `simulator.js:4` — etykiety podstawy (`TAX_BASIS_LABELS`). |
| SIM-166 | `Domyślna konfiguracja` | `simulator.js:12` — domyślna nazwa konfiguracji. |

#### 4.5.4. Edytor etapów i kont (`sim-stages.js`, `sim-cards.js`, `sim-events.js`, `sim-metadata.js`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| SIM-167 | `Kontynuacja poprzedniego etapu` | `sim-stages.js:78` — etykieta/status. |
| SIM-168 | `Przeciągnij, aby zmienić kolejność` | `sim-stages.js:279` — `title` uchwytu. |
| SIM-169 | `Przesuń w górę` | `sim-stages.js:282` — `title`/`aria-label`. |
| SIM-170 | `Przesuń w dół` | `sim-stages.js:283` — `title`/`aria-label`. |
| SIM-171 | `Usuń etap` | `sim-stages.js:284` — `title`/`aria-label`. |
| SIM-172 | `Nazwa` | `sim-stages.js:289` — etykieta pola nazwy etapu. |
| SIM-173 | `Wiek rozpoczęcia` | `sim-stages.js:293` — etykieta pola. |
| SIM-174 | `Wiek zakończenia` / tooltip: `Pierwszy wiek poza etapem. Etap 40–60 obejmuje lata od 40 do 59, a kolejny może zacząć się od 60.` | `sim-stages.js:301`. |
| SIM-175 | `Cel wypłaty (zł/mies.)` / tooltip: `Kwota brutto przed podatkiem; emerytura z ZUS ją pomniejsza. Wpisz 0, żeby wypłata zależała od pola Bufor na koniec etapu. Przy wartości większej od 0 pole Bufor nie zmienia wypłat.` | `sim-stages.js:317`. |
| SIM-176 | `stały cel wypłaty w złotych miesięcznie` | `sim-stages.js:323` — `aria-label`/opis. |
| SIM-177 | `Konta w tym etapie` | `sim-stages.js:325` — etykieta grupy kont. |
| SIM-178 | `Część wpływów na to konto pochodzi ze zwrotu ulgi IKZE.` | `sim-stages.js:393` — nota. |
| SIM-179 | `Ten etap ma ustawiony stały cel wypłaty (większy od 0), więc pola Bufor w kartach kont nie zmieniają wypłat. Wpisz 0 w polu „Cel wypłaty”, żeby wypłata liczyła się do bufora.` | `sim-stages.js:453` — podpowiedź. |
| SIM-180 | `{konto} nie ma etapu akumulacji — nie ma skąd wypłacać kapitału. Włącz to konto w polu „Konta w tym etapie” w etapie akumulacji albo dodaj etap akumulacji.` | `sim-stages.js:463-465` — ostrzeżenie etapu. |
| SIM-181 | `ZUS wyliczany z kapitału od {startAge} r.ż. — przed powszechnym wiekiem emerytalnym ({em} r.ż.). Realnie świadczenie nie przysługuje wcześniej.` | `sim-stages.js:476-477` — ostrzeżenie. |
| SIM-182 | `Czynsz po ryczałcie od najmu zasila wypłaty` | `sim-stages.js:488` — podpowiedź/info. |
| SIM-183 | `PPK wypłacane od {startAge} r.ż. — przed {min_age} r.ż. dopłaty państwa przepadają, a 30% środków z wpłat pracodawcy trafia do ZUS; podatek Belki od zysku.` | `sim-stages.js:500-501` — ostrzeżenie. |
| SIM-184 | `{label} wypłacane od {startAge} r.ż. — przed {min_age} r.ż. cała kwota jest opodatkowana jednorazowo (według skali podatkowej {skala}). Reszta po podatku trafia na konto wybrane w polu „Cel zwrotu podatku”. Po {min_age} r.ż. {normalTaxDescription(acc)}.` | `sim-stages.js:515-518` — ostrzeżenie dla kont z modelem skali (IKZE itp.). |
| SIM-185 | `{label} wypłacane od {startAge} r.ż. — przed {min_age} r.ż. opodatkowanie {earlyTaxDescription(acc)}. Po {min_age} r.ż. {normalTaxDescription(acc)}.` | `sim-stages.js:524-525` — ostrzeżenie dla kont z wcześniejszym ryczałtem. |
| SIM-186 | `Najpierw dodaj etap akumulacji, aby wybrać konta do wypłaty.` | `sim-stages.js:534` — komunikat. |
| SIM-187 | `Czynsz po ryczałcie od najmu zasila płynny portfel` | `sim-stages.js:547` — komunikat. |
| SIM-188 | `Składka emerytalna ≈ {kwota} zł/rok; kapitał rośnie o {pct}% rocznie ponad inflację.` | `sim-stages.js:563-564` — podpowiedź ZUS. |
| SIM-189 | `Wpłaty do PPK ≈ {kwota} zł/rok` | `sim-stages.js:582` — podpowiedź PPK. |
| SIM-190 | `Suma wpłat do PPK ({pct}%) przekracza ustawowy limit {maxPct}%.` | `sim-stages.js:590` — ostrzeżenie. |
| SIM-191 | `Składki do PPE ≈ {kwota} zł/rok (podstawowa pracodawcy {kwota} zł, dodatkowa {kwota} zł).` | `sim-stages.js:605-606` — podpowiedź. |
| SIM-192 | `Składka podstawowa PPE ({pct}%) przekracza ustawowy limit {maxPct}%.` | `sim-stages.js:612` — ostrzeżenie. |
| SIM-193 | `Składka dodatkowa PPE ({kwota} zł/rok) przekracza roczny limit {limit} zł.` | `sim-stages.js:620` — ostrzeżenie. |
| SIM-194 | ` (~{kwota} zł/rok od salda)` | `sim-stages.js:631` — dopisek do gotówki. |
| SIM-195 | `Gotówka realnie traci {pct}% wartości rocznie{loss}.` | `sim-stages.js:634` — ostrzeżenie. |
| SIM-196 | `{label}: saldo przekracza próg zwolnienia {kwota} zł — od nadwyżki zapłacisz co roku podatek od wartości aktywów.` | `sim-stages.js:649` — ostrzeżenie OKI. |
| SIM-197 | `Wpłata roczna ({kwota} zł) przekracza próg zwolnienia {kwota} zł.` | `sim-stages.js:655` — ostrzeżenie. |
| SIM-198 | `Dopłaty na {label} ({kwota} zł/rok) przekraczają roczny limit {limit} zł.` | `sim-stages.js:678` — ostrzeżenie. |
| SIM-199 | `Wybierz konto, na które ma trafiać zwrot IKZE (albo „Nie reinwestuj”).` | `sim-stages.js:691` — podpowiedź. |
| SIM-200 | `Wiek zakończenia musi być większy niż wiek rozpoczęcia.` | `sim-stages.js:754` — walidacja. |
| SIM-201 | `Etap realizacji musi zaczynać się ≥ {lastEnd} r.ż. (koniec akumulacji).` | `sim-stages.js:767` — walidacja. |
| SIM-202 | `Akumulacja → Realizacja` | `sim-stages.js:886` — etykieta separatora (ze strzałką). |
| SIM-203 | `Plan może mieć maksymalnie 20 etapów.` | `sim-stages.js:903` — alert limitu. |
| SIM-204 | `Na pewno wyczyścić wszystkie etapy i zdarzenia?` | `sim-stages.js:1030` — `confirm`. |
| SIM-205 | `Uzupełnij brakujące ustawienia etapów (wiek, kolejność lub cel zwrotu podatku z IKZE).` | `sim-stages.js:1068` — alert walidacji. |
| SIM-206 | `Dodaj kolejne niezależne konto tego typu (np. drugą lokatę w innym banku lub drugiego brokera o innym ROI)` | `sim-cards.js:215` — `title` przycisku dodawania instancji. |
| SIM-207 | `Dodaj kolejne konto {label}` | `sim-cards.js:215` — `aria-label`. |
| SIM-208 | `Kolejne` | `sim-cards.js:215` — etykieta przycisku. |
| SIM-209 | `Limit roczny IKE` | `sim-cards.js:11` — etykieta/limit w karcie. |
| SIM-210 | `MAX etat` | `sim-cards.js:13` — skrót limitu IKZE. |
| SIM-211 | `Limit roczny IKZE (etat)` | `sim-cards.js:13` — etykieta. |
| SIM-212 | `MAX przeds.` | `sim-cards.js:16` — skrót. |
| SIM-213 | `Limit roczny IKZE (przedsiębiorca)` | `sim-cards.js:17` — etykieta. |
| SIM-214 | `Limit roczny OIPE` | `sim-cards.js:20` — etykieta. |
| SIM-215 | `MAX dodatk.` | `sim-cards.js:24` — skrót. |
| SIM-216 | `Limit roczny składki dodatkowej PPE` | `sim-cards.js:25` — etykieta. |
| SIM-217 | `Kobieta` / `Mężczyzna` | `sim-cards.js:149` — opcje płci w karcie konta ZUS. |
| SIM-218 | `Nazwa` | `sim-events.js:68` — etykieta pola nazwy zdarzenia/obowiązania. |
| SIM-219 | `Nazwa wydatku lub wpływu` | `sim-events.js:103` — `aria-label` pola nazwy. |
| SIM-220 | `Wydatek` / `Wpływ` | `sim-events.js:103,297` — domyślne nazwy i etykiety (z `inflow ? "Wpływ" : "Wydatek"`). |
| SIM-221 | `Wieku` / `Wiek` | `sim-events.js:105` — etykieta pola wieku. |
| SIM-222 | `Kwota (zł)` | `sim-events.js:108` — etykieta pola kwoty. |
| SIM-223 | `Kierunek przepływu` | `sim-events.js:114` — `aria-label` grupy. |
| SIM-224 | `Wydatek z portfela` | `sim-events.js:115` — opcja. |
| SIM-225 | `Wpływ do portfela` | `sim-events.js:116` — opcja. |
| SIM-226 | `Nazwa zobowiązania` / `Nazwa` / `Kwota mies. (zł)` / `Od wieku` / `Do wieku` | `simulator.js:1482,1489,1496,1505,1514` — wiersz zobowiązania w Symulatorze. |
| SIM-227 | `Po zakończeniu zobowiązania` | `simulator.js:1522` — etykieta przełącznika. |
| SIM-228 | `Po przekierowaniu uwolniona kwota zwiększa wpłaty w etapie akumulacji po końcu zobowiązania. Bez przekierowania zostaje w budżecie na życie.` | `simulator.js:1524` — tooltip. |
| SIM-229 | `Przekierować na oszczędności` | `simulator.js:1530` — opcja. |
| SIM-230 | `Zostawić w budżecie` | `simulator.js:1535` — opcja. |
| SIM-231 | `To zobowiązanie trwa także po FIRE — w latach realizacji plan wypłaci z portfela budżet na życie plus tę kwotę.` | `simulator.js:1541` — nota. |
| SIM-232 | `Zmiana rynku` | `sim-events.js:18` — nazwa rodzaju zdarzenia. |
| SIM-233 | `Na początku roku akcje i fundusze zmieniają wartość o podany procent, krypto mocniej. ` | `sim-events.js:19` — tooltip zmiany rynku. |
| SIM-234 | `Lokaty, obligacje, oszczędnościowe IKE/IKZE i ZUS bez zmian.` | `sim-events.js:20`. |
| SIM-235 | `Przez podaną liczbę lat rynek odrabia zmianę. Saldo wróci na dawną ścieżkę tylko wtedy, gdy w latach odrabiania nie wypłacasz z portfela — wypłaty w tym czasie zmniejszają saldo. 0 lat = zmiana trwała.` | `sim-events.js:21-23`. |
| SIM-236 | `Ujemna zmiana to krach, dodatnia — hossa.` | `sim-events.js:24`. |
| SIM-237 | `Wydatek lub wpływ` | `sim-events.js:27` — nazwa rodzaju zdarzenia. |
| SIM-238 | `Jednorazowa kwota na początku roku, w dzisiejszych złotych.` | `sim-events.js:28`. |
| SIM-239 | `Wydatek podajesz na rękę — podatek od wypłaty dochodzi osobno. Pokrywają go najpierw konta z najniższym podatkiem: gotówka, lokata, potem konta z podatkiem od zysku. ZUS, nieruchomość, IKZE, PPK i PPE go nie pokrywają.` | `sim-events.js:29-31`. |
| SIM-240 | `Wpływ trafia na pierwsze konto w aktywnym etapie, z którego można wypłacać: broker, obligacje, lokata, OKI inwestycyjne albo gotówka. Jeśli żadnego z nich nie ma, plan doda gotówkę. Nie wybierasz konta docelowego. Podatek zapłacisz tylko od późniejszego zysku.` | `sim-events.js:32-34`. |
| SIM-241 | `Koszt miesięczny przez okres` | `sim-events.js:37` — nazwa rodzaju zdarzenia. |
| SIM-242 | `Zobowiązanie (kredyt, alimenty, czynsz) to koszt ponad budżet na życie.` | `sim-events.js:38`. |
| SIM-243 | `W Symulatorze obniża Twój budżet, dopóki sam nie podniesiesz wypłat. Asystent dolicza je do wypłaty automatycznie.` | `sim-events.js:39-40`. |
| SIM-244 | `Plan może mieć maksymalnie {SIM_EVENT_LIMIT} zdarzeń.` | `sim-events.js:255` — alert limitu. |
| SIM-245 | `Ryczałt` / `Skala PIT` / `Od wartości aktywów` | `sim-metadata.js:169-174` — etykiety dynamiczne (`normalTaxDescription`). |
| SIM-246 | `od zysku` / `od całości` | `sim-metadata.js:172` — część `ryczałt {pct}% od {basis}`. |
| SIM-247 | `skalą {pct}/{pct}/{pct}% od całości` | `sim-metadata.js:156` — 3-progowa skala w opisie podatku. |
| SIM-248 | `skalą {pct}/{pct}% od całości` | `sim-metadata.js:158` — 2-progowa skala. |
| SIM-249 | `ryczałtem {pct}% od zysku` | `sim-metadata.js:161` — opis wcześniejszego podatku. |
| SIM-250 | `bez podatku` | `sim-metadata.js:163,174` — opis braku podatku. |
| SIM-251 | `skala PIT` | `sim-metadata.js:169` — opis podatku. |
| SIM-252 | `ryczałt {pct}% od {zysku\|całości}` | `sim-metadata.js:172` — opis podatku. |
| SIM-253 | `Krypto` / `Gotówka` / `Nieruchomość` / `OKI inwestycyjne` / `OKI oszczędnościowe` | `sim-metadata.js:24-33` — etykiety kont (spójne z METADATA/ACCOUNT_LABELS). |
| SIM-254 | `Nie udało się odczytać STAGE_TYPES:` | `sim-metadata.js:9` — komunikat błędu technicznego (konsola; nie jest widoczny w UI, nie redagujemy). |
| SIM-257 | `TAK` / `NIE` — zobacz pola `Nie`/`Tak` (WZ-129). |  |

Uwaga: w `sim-cards.js` etykiety pól pochodzą głównie z `STAGE_META` (`field_metadata.py`) — patrz sekcja 4.8. Teksty dynamiczne typu „Maks. …” i przeliczenia limitów są generowane z `config.py`; nie wpisujemy w nie liczb na sztywno.

#### 4.5.5. Wyniki w Symulatorze — nagłówki, scenariusze i krach

Te teksty są w `static/js/simulator.js` (sekcja budowania wyniku); same karty wspólne dla Asystenta opisuje sekcja 4.7.

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| SIM-258 | `Ten sam plan w trzech wersjach rynku:` | `simulator.js:241` — intro scenariuszy. |
| SIM-259 | `- Bessa — wyższa inflacja, niższy zwrot (na krypto nawet ujemny), słabsza waloryzacja ZUS,` | `simulator.js:242` — lista. |
| SIM-260 | `- Realne — ROI kont z etapów i założenia z Konfiguracji,` | `simulator.js:243` — lista. |
| SIM-261 | `- Hossa — niższa inflacja, wyższy zwrot, mocniejsza waloryzacja ZUS.` | `simulator.js:244` — lista. |
| SIM-262 | `Etapy i wpłaty się nie zmieniają; wypłaty liczymy od nowa dla innego rynku. Wybrany scenariusz pokazujemy w całych wynikach poniżej.` | `simulator.js:245-246`. |
| SIM-263 | `TWÓJ PLAN · {label}{ · Z KRACHEM}` | `simulator.js:295` — kicker wyniku; wariant z kracherem dopisany. |
| SIM-264 | ` Bez krachu: {kwota} zł/mies. ({różnica} zł).` | `simulator.js:306` — porównanie wyniku z kracherem. |
| SIM-265 | ` Wypłaty pochodzą wyłącznie z ZUS.` | `simulator.js:335` — dopisek. |
| SIM-266 | ` Zobowiązania czasowe (średnio {kwota}/mies.) są dodatkowym kosztem poza budżetem.` | `simulator.js:338` — dopisek. |
| SIM-267 | `, po opłaceniu zobowiązań` | `simulator.js:340` — dopisek do budżetu. |
| SIM-268 | ` Prywatne oszczędności starczają tylko do {wiek} r.ż.` | `simulator.js:347` — ostrzeżenie w hero. |
| SIM-269 | ` Od {wiek} r.ż. zostaje ok. {kwota}/mies.` | `simulator.js:348` — ostrzeżenie w hero. |
| SIM-270 | ` Średnia z całego okresu ukrywa ten spadek.` | `simulator.js:349` — ostrzeżenie w hero. |
| SIM-271 | `Budżet na życie: średnio {kwota}/mies.` | `simulator.js:356` — wynik hero. |
| SIM-272 | `Budżet na życie, średnio` | `simulator.js:357` — etykieta wyniku. |
| SIM-273 | `zł/mies.` | `simulator.js:359` — jednostka. |
| SIM-274 | `Wypłaty` | `simulator.js:362` — etykieta. |
| SIM-275 | `Średnio tyle co miesiąc zostaje Ci na życie{afterObligations}. Majątek na koniec: {kwota} netto.{obligationsNote}{zusOnlyNote}{depletionNote}{simCrashNote(data, variant)}` | `simulator.js:366` — opis pod hero (części dynamiczne). |
| SIM-276 | `Plan kończy się w wieku {wiek} lat` | `simulator.js:372` — opis wyniku. |
| SIM-277 | `Majątek końcowy netto: {kwota}.{zusOnlyNote}{depletionNote}` | `simulator.js:373` — opis wyniku. |
| SIM-278 | `Wróć do wyniku Asystenta` | `simulator.js:559` — przycisk/link powrotu. |
| SIM-279 | `Konfigurator niezależności finansowej` | `simulator.js:576` — tytuł/etykieta? (nazwa trybu). |
| SIM-280 | `Symulator niezależności finansowej` | `simulator.js:576` — nazwa trybu. |

#### 4.5.6. Wyniki Symulatora — wykresy i tabela (wspólne moduły results-*)

Patrz 4.7; teksty są wspólne dla Asystenta i Symulatora. W Symulatorze dodatkowo pojawiają się:

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| SIM-285 | `Wyniki symulacji` | `simulator.html:42` — patrz SIM-013. |
| SIM-286 | `Brak wypłat w tym planie.` | `results-charts.js:1320` — pusty stan wykresu. |
| SIM-287 | `Brak kapitału prywatnego w tym planie.` | `results-charts.js:1330` — pusty stan wykresu. |
| SIM-288 | `Brak danych rocznych do pokazania.` | `results-table.js:65` — pusty stan tabeli. |
| SIM-289 | `Brak szczegółowych danych o wypłatach z kont w tym planie.` | `results-plan-time.js:575` — pusty stan przepływów. |
| SIM-290 | `Brak wypłat w tym roku.` | `results-charts.js:799` — wariant tooltipa. |
| SIM-291 | `Brak kapitału w tym roku.` | `results-charts.js:802` — wariant tooltipa. |


### 4.6. Porównywarka (`compare.html`, `compare.js`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| CMP-001 | `Porównywarka planów FIRE` | `compare.html:3` — podtytuł w topbarze. |
| CMP-002 | `Porównywarka planów` | `compare.html:9` — nagłówek strony. |
| CMP-003 | `Zestaw do czterech planów i zobacz, co je różni.` | `compare.html:10` — lead. |
| CMP-004 | `Dodaj ostatnio przeliczony plan z Symulatora` | `compare.html:13` — `title` przycisku „Z Symulatora”. |
| CMP-005 | `Z Symulatora` | `compare.html:16` — przycisk dodawania planu. |
| CMP-006 | `Dodaj ostatni wynik Asystenta` | `compare.html:19` — `title` przycisku „Z Asystenta”. |
| CMP-007 | `Z Asystenta` | `compare.html:22` — przycisk dodawania planu. |
| CMP-008 | `Wczytaj JSON` | `compare.html:27`, `:34` — przycisk importu plików (także w pustym stanie). |
| CMP-009 | `Plan dodasz na trzy sposoby: ostatni plan przeliczony w Symulatorze, ostatni wynik Asystenta (w wybranym scenariuszu) albo plik .sim.json.` | `compare.html:30` — tooltip, akapit 1. |
| CMP-010 | `Liczymy na serwerze, ale niczego tam nie zapisujemy. Lista planów zostaje w tej przeglądarce.` | `compare.html:31` — tooltip, akapit 2. |
| CMP-011 | `Wyczyść` | `compare.html:32` — przycisk czyszczenia porównania. |
| CMP-012 | `Nie masz jeszcze planów do porównania` | `compare.html:37` — nagłówek pustego stanu. |
| CMP-013 | `Ułóż plan w Asystencie albo w Symulatorze. Potem wróć tutaj i porównaj go z innymi planami. Możesz też wczytać plik .sim.json.` | `compare.html:38` — opis pustego stanu. |
| CMP-014 | `Plan z Symulatora` | `compare.html:41` — przycisk w pustym stanie. |
| CMP-015 | `Wynik Asystenta` | `compare.html:42` — przycisk w pustym stanie. |
| CMP-016 | `Nie masz jeszcze planu? Ułóż plan w Asystencie albo otwórz Symulator.` | `compare.html:44` — podpowiedź z linkami. |
| CMP-017 | `bez zmian` | `compare.js:31` — wartość różnicy, gdy brak zmiany. |
| CMP-018 | `+{kwota} zł` / `−{kwota} zł` | `compare.js:36` — format różnicy (znak + liczba zł). |
| CMP-019 | `Nie udało się przeliczyć planów.` | `compare.js:167` — błąd obliczenia. |
| CMP-020 | `Porównasz najwyżej {CMP_MAX_PLANS} plany naraz. Usuń jeden, aby dodać kolejny.` | `compare.js:181` — błąd limitu planów. |
| CMP-021 | `Dodano {free} z {items.length} planów — porównasz najwyżej {CMP_MAX_PLANS}.` | `compare.js:192` — komunikat po dodaniu. |
| CMP-022 | `To plik konfiguracji (.config.json) — wczytaj go w Konfiguracji.` | `compare.js:203` — błąd pliku. |
| CMP-023 | `Ten plik nie jest planem zapisanym w bieżącej wersji ({SIM_SCHEMA}). ` | `compare.js:207` — błąd wersji. |
| CMP-024 | `Wyeksportuj plan z Symulatora lub Asystenta i wczytaj nowy plik.` | `compare.js:208` — dalsza część błędu. |
| CMP-025 | `Nieprawidłowy plik JSON: {file.name}` | `compare.js:224` — błąd parsowania. |
| CMP-026 | `punkt odniesienia` | `compare.js:262` — opis karty planu odniesienia. |
| CMP-027 | `{różnica}/mies. względem odniesienia` | `compare.js:263` — różnica budżetu względem planu odniesienia. |
| CMP-028 | `Wypłaty` | `compare.js:265` — etykieta statystyki. |
| CMP-029 | `Odniesienie` | `compare.js:272` — chip planu odniesienia. |
| CMP-030 | `Ustaw jako odniesienie` | `compare.js:273` — przycisk. |
| CMP-031 | `; od {wiek} r.ż. ok. {kwota}/mies.` | `compare.js:279` — dopisek do ostrzeżenia o wyczerpaniu. |
| CMP-032 | `Prywatne oszczędności starczają do {wiek} r.ż.{afterText}` | `compare.js:281` — baner ostrzeżenia. |
| CMP-033 | `Usuń z porównania` | `compare.js:285` — `title` przycisku usuwania. |
| CMP-034 | `Usuń {name} z porównania` | `compare.js:285` — `aria-label`. |
| CMP-035 | `Średni budżet na życie` | `compare.js:292` — etykieta z tooltipem: `Średnio tyle co miesiąc zostaje na życie w latach wypłat: portfel, ZUS i praca na część etatu minus zobowiązania.` |
| CMP-036 | `zł/mies.` | `compare.js` (w szablonie karty planu) — jednostka przy budżecie. |
| CMP-037 | `—` | `compare.js:292` — brak wartości budżetu. |
| CMP-038 | `Otwórz w Symulatorze` | `compare.js:304` — przycisk na karcie planu. |
| CMP-039 | `Start planu` / `Początek wypłat` / `ZUS` / `Horyzont` / `Kapitał początkowy` / `Wpłaty własne` / `Inflacja` / `Konta` / `Zdarzenia` / `Zobowiązania` | `compare.js:310-320` — etykiety wierszy tabeli „Co się różni”. |
| CMP-040 | `Założenie` | `compare.js:336` — nagłówek tabeli różnic. |
| CMP-041 | `Plany mają te same główne założenia — różnią się szczegółami etapów.` | `compare.js:340` — pusty stan różnic. |
| CMP-042 | `Co się różni` | `compare.js:344` — tytuł sekcji. |
| CMP-043 | `Założenia, w których plany się różnią. Różnica w wynikach zawsze wynika z różnicy w założeniach.\n\nWiersze z identycznymi wartościami pomijamy.` | `compare.js:344` — tooltip sekcji. |
| CMP-044 | `Plany mają różne horyzonty — sumy z całego planu nie są porównywalne. Porównuj kwoty miesięczne.` | `compare.js:403` — baner ostrzeżenia. |
| CMP-045 | `Kluczowe liczby` | `compare.js:408` — tytuł sekcji. |
| CMP-046 | `Te same wskaźniki co w wynikach planu, obok siebie.\n\nRóżnica przy każdym planie jest liczona względem **planu odniesienia** — zmienisz go na karcie planu. To nie jest ranking: lepszy wynik w jednej liczbie często kosztuje w innej.` | `compare.js:408` — tooltip sekcji. |
| CMP-047 | `Plany mają różne horyzonty — suma z całego planu nie jest porównywalna` | `compare.js:376` — `title` ostrzeżenia przy metrykach sumarycznych. |
| CMP-048 | `Budżet na życie` / `Majątek` | `compare.js:417,427` — etykiety metryk w kluczowych liczbach (oraz opcje wykresu). |
| CMP-049 | `zł/mies.` / `tys. zł` | `compare.js:418,428` — jednostki metryk. |
| CMP-050 | `{def.label} w czasie, {n} plan(y), wiek {od}–{do}. Strzałki zmieniają wiek odczytu.` | `compare.js:484` — `aria-label` wykresu (warianty gramatyczne `plan`/`plany`). |
| CMP-051 | `**Budżet na życie** — ile co miesiąc zostaje na życie w latach wypłat (portfel, ZUS i praca minus zobowiązania).\n\n**Majątek** — suma sald prywatnych kont na koniec roku, przed podatkiem, bez ZUS.\n\nDotknij wykresu, najedź na niego albo użyj strzałek, by odczytać wartości w danym wieku.` | `compare.js:594` — tooltip sekcji „W czasie”. |
| CMP-052 | `Budżet na życie` / `Majątek` | `compare.js:595,660-661` — opcje wykresu i tabeli. |
| CMP-053 | `Co pokazać na wykresie` | `compare.js:595` — `aria-label` grupy przełączników. |
| CMP-054 | `Częściowe FIRE` | `compare.js:623` — etykieta fazy w Gancie. |
| CMP-055 | `{name}, {start}–{end} r.ż.{, wpłaty\|, wypłata netto} {kwota}` | `compare.js:626` — `title`/`aria-label` segmentu etapu. |
| CMP-056 | `Etapy każdego planu na wspólnej osi wieku: akumulacja (wpłaty) i wypłaty. Kreska to horyzont planu.\n\nDotknij etapu albo najedź na niego, aby zobaczyć wiek i kwotę.` | `compare.js:649` — tooltip sekcji „Etapy w czasie”. |
| CMP-057 | `Dotknij etapu albo najedź na niego, aby zobaczyć wiek i kwotę.` | `compare.js:650` — podpowiedź pod Ganttem (live region). |
| CMP-058 | `Horyzont planu: {wiek} r.ż.` | `compare.js:638` — `title`/`aria-label` linii horyzontu. |
| CMP-059 | `Budżet na życie` / `Majątek` / `Podatek` | `compare.js:660-661` — opcje tabeli. |
| CMP-060 | `Wartość w tabeli` | `compare.js:686` — `aria-label` przełącznika tabeli. |
| CMP-061 | `Wiersze` | `compare.js:687` — etykieta wyboru gęstości. |
| CMP-062 | `co roku` / `co 5 lat` / `co 10 lat` | `compare.js:690` — opcje gęstości (generowane z `[1,5,10]`). |
| CMP-063 | `Rok po roku` | `compare.js:698` — tytuł tabeli. |
| CMP-064 | `Wartości planów na koniec każdego roku, w tym samym wieku.\n\n**Majątek** to suma sald prywatnych kont przed podatkiem, bez ZUS. „—” znaczy, że plan w tym wieku już się skończył albo jeszcze nie wypłaca.` | `compare.js:698` — tooltip sekcji. |
| CMP-065 | `Nie udało się odtworzyć porównania: {err.message}` | `compare.js:811` — błąd przywracania porównania. |
| CMP-066 | `Symulator` / `Asystent` / `Plik` | `compare.js:10` — etykiety źródła planu (`CMP_SOURCE_LABELS`). |
| CMP-067 | `Plan z Symulatora` / `Plan z Asystenta` / `Plan z pliku`? | `compare.js:115,123,135` — nazwy domyślne? Sprawdź: `cmpSimulatorSource` zwraca `"Plan z Symulatora"`; `cmpWizardSource` zwraca `"Plan z Asystenta"`; dla pliku nazwa pochodzi z pliku lub fallback. |
| CMP-068 | `Porównywane plany` | `compare.js:723` — `aria-label` sekcji kart planów. |

### 4.7. Wspólne wyniki (Asystent i Symulator) — `results-*.js`, `hint-loader.js`, `results-view.js`

#### 4.7.1. Pasek scenariuszy i testu krachu (`results-view.js`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| RES-001 | `Bessa` / `Realne` / `Hossa` | `results-view.js:26-28` — nazwy scenariuszy (`SCENARIOS`). |
| RES-002 | `Scenariusz rynkowy` | `results-view.js:81,90` — tytuł z tooltipem/aria grupy. |
| RES-003 | `Plan nieosiągalny w tym scenariuszu` | `results-view.js:61` — `title` ostrzeżenia. |
| RES-004 | `Bez krachu` | `results-view.js:70` — opcja testu krachu. |
| RES-005 | `Krach −{depth}%` | `results-view.js:73` — opcja testu krachu. |
| RES-006 | `Plan nieosiągalny z krachem` | `results-view.js:72` — `title` ostrzeżenia. |
| RES-007 | `Test krachu` | `results-view.js:87` — tytuł/aria grupy. |
| RES-008 | `Ten sam plan, ale w pierwszym roku FIRE akcje i fundusze tracą **{depth}%** (krypto więcej), a przez {lata} lat odrabiają stratę.\n\nŚredni zwrot się nie zmienia, tylko kolejność: wypłaty w dołku sprzedają tanio. Lokaty, obligacje, oszczędnościowe IKE/IKZE/OIPE i ZUS nie tracą.\n\nGłębokość i czas odrabiania zmienisz w Konfiguracji.` | `results-view.js:74-78` — tooltip testu krachu. |
| RES-009 | `Wypłaty netto w czasie` | `results-view.js:149` — tytuł wykresu (tooltip: `Wypłaty na rękę z kont i ZUS, rok po roku.\n\nZobowiązania są pod wykresami, jako koszt, a nie źródło pieniędzy. Szczegóły każdego roku znajdziesz w tabeli „Rok po roku”.`). |
| RES-010 | `Majątek w czasie` | `results-view.js:151` — tytuł wykresu. |
| RES-011 | `Kluczowe liczby` | `results-view.js:129` — tytuł sekcji. |
| RES-012 | `Na co uważać` | `results-view.js:132` — nagłówek listy not; tooltip: `Skutki planu, które warto znać, choć nie podważają wyniku — np. podatek od wypłaty z IKE przed {cfg:accounts.ike.min_withdrawal_age}. rokiem życia.` |
| RES-013 | `Twój plan w czasie` | `results-view.js:137` — tytuł sekcji; tooltip: `Górna oś to etapy życia. Pasek kont pokazuje, na które konta wpłacasz i z których wypłacasz w danym wieku.\n\nKliknij etap albo pasek, aby zobaczyć szczegóły.` |
| RES-014 | `Wykresy` | `results-view.js:146` — tytuł sekcji. |
| RES-015 | `Rok po roku` | `results-view.js:172` — tytuł sekcji; tooltip: `**Majątek** to suma sald prywatnych kont na koniec roku, przed podatkiem, bez ZUS i OFE. ZUS ma osobną kolumnę.\n\nMajątek „na koniec” w kluczowych liczbach jest już po podatku od wypłaty wszystkiego.\n\nWiersz po horyzoncie pokazuje już tylko ZUS — prywatnego majątku plan dalej nie liczy.` |
| RES-016 | `Ukryj kamienie milowe` / `Pokaż kamienie milowe` | `results-charts.js:526-527` — przełącznik na wykresach. |
| RES-017 | `Zamknij podpowiedź` | `results-view.js:159,163` — `aria-label` przycisków zamykania tooltipów. |
| RES-018 | `Zamknij opis kamienia milowego` | `results-view.js:166` — `aria-label` zamykania opisu. |
| RES-019 | `Kliknij etap albo pasek, aby zobaczyć szczegóły.` | `results-view.js:138` — fragment tooltipa (patrz RES-013). |

#### 4.7.2. Hero, metryki i fakty (`results-summary.js`, `results-model.js`, `results-metrics.js`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| RES-020 | `Wypłaty` / `ZUS` / `Horyzont` | `compare.js` i `results-summary.js` — etykiety mini-statystyk (patrz CMP-028, CMP-039). |
| RES-021 | `portfela` / `ZUS` / `pracy na część etatu` | `results-summary.js:40` — fragmenty `incomeSourcesText` (źródła wypłat); pełne zdanie składa się dynamicznie, np. „z portfela, ZUS i pracy na część etatu”. |
| RES-022 | `z portfela` / `z portfela i ZUS` / `z portfela, ZUS i pracy na część etatu` | `results-summary.js:43-44` — wynik funkcji źródeł wypłat (dynamiczne warianty). |
| RES-023 | `Błąd planowania.` | `wizard-plan.js:49` — patrz WZ-498. |
| RES-024 | `W tym planie IKZE wypłacasz wcześniej, a IKE i PPK później.` | `results-summary.js:151` — opis kolejności wypłat. |
| RES-025 | `W tym planie IKZE nie jest wypłacane przed czasem — najpierw idą konta dostępne, potem IKE, OIPE i PPK. ` | `results-summary.js:152` — opis kolejności. |
| RES-026 | `Jeśli portfel nie wystarczy, plan sięgnie po IKZE wcześniej.` | `results-summary.js:153` — kontynuacja. |
| RES-027 | `Kolejność wypłat z kont:` | `results-summary.js:145` — nagłówek w tooltipie kolejności. |
| RES-028 | `- najpierw konta dostępne bez kary,` | `results-summary.js:146` — lista. |
| RES-029 | `- potem IKE i OIPE przed {ikeAge}. rokiem życia, z podatkiem Belki od zysku,` | `results-summary.js:147` — lista. |
| RES-030 | `- potem PPK i PPE przed {ppkAge}. rokiem życia — tracisz też dopłaty państwa i część wpłat pracodawcy,` | `results-summary.js:148` — lista. |
| RES-031 | `- na końcu IKZE przed {ikzeAge}. rokiem życia, w całości do PIT według skali.` | `results-summary.js:149` — lista. |
| RES-032 | `Wśród kont z tej samej grupy wypłaty idą proporcjonalnie do sald.` | `results-summary.js:154` — akapit. |
| RES-033 | `wybrane konto` | `results-summary.js:169` — fallback nazwy celu. |
| RES-034 | `Podatek jednorazowy: {kwota}. Na rękę {kwota}{, przeniesione na: ...}.` | `results-summary.js:170` — tooltip zwrotu IKZE. |
| RES-035 | `Wcześniejszy zwrot IKZE: {kwota} → {konto}` | `results-summary.js:174` — chip. |
| RES-036 | `Zwrot nie trafia na żadne konto — tylko obniża podatek.` | `results-summary.js:187` — fragment tooltipa. |
| RES-037 | ` Zwrot wraca co roku i powiększa kapitał.` | `results-summary.js:188` — fragment. |
| RES-038 | ` Pozostałe {kwota} tylko obniża podatek.` | `results-summary.js:191` — fragment. |
| RES-039 | `Zwrot podatku z IKZE: {kwota}{ → konto}` | `results-summary.js:195` — chip. |
| RES-040 | `Zainwestowano: {konta}.` | `results-summary.js:183` — fragment tooltipa. |
| RES-041 | `po zakończeniu wypłata wraca do budżetu` | `results-summary.js:243` — opis zobowiązania. |
| RES-042 | `po zakończeniu zostaje w budżecie` | `results-summary.js:245` — opis. |
| RES-043 | `po zakończeniu na oszczędności` | `results-summary.js:246` — opis. |
| RES-044 | `- {nazwa}: {kwota}/mies. od {od} do {do} r.ż., {redirect}.` | `results-summary.js:247` — linia listy w tooltipie zobowiązań. |
| RES-045 | ` do {wiek} r.ż.` | `results-summary.js:249` — dopisek „do”. |
| RES-046 | `Zobowiązania: do {kwota}/mies.{endLabel}` | `results-summary.js:251` — chip. |
| RES-047 | `Zobowiązania to koszt ponad budżet na życie. Asystent dolicza je do wypłaty w latach ich trwania; w Symulatorze budżet to kwota, która zostaje po ich opłaceniu.\n\n{lista}` | `results-summary.js:251` — tooltip zobowiązań. |
| RES-048 | `średnio {kwota}/mies.` | `results-summary.js:265` — wariant etykiety budżetu. |
| RES-049 | ` Minimalny budżet: {kwota}/mies., średni: {kwota}/mies.` | `results-summary.js:267` — fragment tooltipa. |
| RES-050 | ` Średni budżet: {kwota}/mies.` | `results-summary.js:268` — fragment. |
| RES-051 | `Budżet na życie: {label}` | `results-summary.js:269` — chip budżetu. |
| RES-052 | `Budżet na życie to kwota do wydania po opłaceniu zobowiązań — z portfela, ZUS i pracy, nie tylko z portfela.\n\n{detail}\n\nJak zmienia się wypłata po końcu zobowiązania, zobaczysz w tabeli „Rok po roku”.` | `results-summary.js:269` — tooltip budżetu. |
| RES-053 | `Na koniec brutto: {kwota}` | `results-summary.js:283` — chip. |
| RES-054 | `Majątek na koniec planu, zanim zapłacisz podatek od wypłaty wszystkiego. Wartość po podatku jest w kluczowych liczbach.` | `results-summary.js:283` — tooltip. |
| RES-055 | `Kolejność wypłat` | `results-summary.js:289` — chip z tooltipem. |
| RES-056 | `Kolejność wypłat zależy od ustawień planu.` | `results-results`/`results-plan-time.js` i `results-summary.js` — fallback opisu kolejności (w `results-plan-time.js:787`). |
| RES-057 | `Brak wypłat w tym planie.` | `results-charts.js:1320` — pusty stan. |
| RES-058 | `Brak kapitału prywatnego w tym planie.` | `results-charts.js:1330` — pusty stan. |
| RES-059 | `Brak danych rocznych do pokazania.` | `results-table.js:65` — pusty stan. |
| RES-060 | `Brak szczegółowych danych o wypłatach z kont w tym planie.` | `results-plan-time.js:575` — pusty stan. |
| RES-061 | `Brak wypłat w tym roku.` / `Brak kapitału w tym roku.` | `results-charts.js:799,802` — tooltip. |
| RES-062 | `Średni budżet na życie` / `Wpłaty a wypłaty` / `Skąd wypłaty` / `Majątek` / `Podatki i składki` | `results-metrics.js:108,137,194,272,296` — nagłówki kafli infografiki. |
| RES-063 | `na rękę z każdej wpłaconej złotówki` | `results-metrics.js:140` — podpis mnożnika. |
| RES-064 | `Wpłacasz` / `Wypłacasz` | `results-metrics.js:145,153` — etykiety słupków. |
| RES-065 | `kapitał startowy` / `wpłaty` / `wypłaty z portfela` / `zostaje na koniec` | `results-metrics.js:159-162` — legenda. |
| RES-066 | `Portfel` / `ZUS {kwota}/mies.` | `results-metrics.js:198-199` — legenda źródeł. |
| RES-067 | `z portfela` / `z ZUS {pct}` / `Na rękę zostaje {pct} wypłat` | `results-metrics.js:196,298` — opisy pierścieni / aria. |
| RES-068 | `szczyt{wiek} lat` / `na koniec` | `results-metrics.js:274` — etykiety kafla majątku. |
| RES-069 | `≈ 0 zł` / `plan zużywa cały majątek` / `po podatku` | `results-metrics.js:254-255,274` — warianty majątku. |
| RES-070 | `Zwrot podatku z IKZE` | `results-metrics.js:291` — wiersz w kaflu podatków. |
| RES-071 | `stały w całym planie` / `od {kwota} do {kwota}` | `results-metrics.js:102,104` — opis zakresu budżetu. |
| RES-072 | `średnio przez {lata} lat wypłat · {range}` | `results-metrics.js:104` — podpis kafla budżetu. |
| RES-073 | `Wypłaty rok po roku od {od} do {do} lat; ZUS od {wiek} lat` / `Wypłaty rok po roku od {od} do {do} lat, tylko z portfela` | `results-metrics.js:81-82` — `aria-label` wykresu słupkowego. |
| RES-074 | `Wpłacasz {kwota}, wypłacasz z portfela {kwota}{ (w tym … na koniec)}` | `results-metrics.js:143` — `aria-label` słupków. |
| RES-075 | `Szczyt majątku {kwota}{ w wieku … lat}, na koniec {tekst}` | `results-metrics.js:258` — `aria-label` sparkline. |
| RES-076 | `Na rękę zostaje {pct} wypłat` | `results-metrics.js:298` — `aria-label` pierścienia podatków. |
| RES-077 | `Majątek na koniec` / `Majątek końcowy netto` / `Szczyt majątku` / `Suma podatków` / `Zwrot IKZE` / `Mnożnik kapitału` / `Efektywność podatkowa` / `Kapitał początkowy` / `Wpłaty własne` / `Lata symulacji` / `Ostrzeżenia` | `results-model.js:175-291` — etykiety metryk (`METRIC_DEFS`); pełne pary etykieta + tooltip są w `results-model.js`. |
| RES-078 | `Łącznie na rękę` / `Suma wypłat netto` / `Suma wypłat z portfela` / `Minimalny budżet na życie` / `Minimalna wypłata netto` / `Średnia wypłata netto` / `Zobowiązania mies.` / `Minimalna wypłata z portfela i ZUS` / `Średnia wypłata z portfela i ZUS` / `ZUS mies.` / `Podatki i składki` / `Średni budżet na życie` | `results-model.js:171-235` — etykiety metryk. |
| RES-079 | `Suma wypłat na rękę w całym planie plus majątek końcowy netto — po podatku, gdyby na koniec wypłacić wszystko.` | `results-model.js:172` — tooltip `totalNetBenefit`. |
| RES-080 | `Łączna kwota wypłacona na rękę po podatkach i składce zdrowotnej.` | `results-model.js:178` — tooltip `totalWithdrawn`. |
| RES-081 | `Wypłaty netto z kont prywatnych (broker, IKE, IKZE, PPK itd.), bez ZUS. ZUS pokazujemy osobno.` | `results-model.js:183` — tooltip. |
| RES-082 | `Kwota, którą możesz wydać co miesiąc po opłaceniu zobowiązań.\n\nTo **najniższy** budżet w całym planie: portfel, ZUS i praca minus zobowiązania. Najgorszy miesiąc, nie średnia.` | `results-model.js:188` — tooltip `minMonthly`. |
| RES-083 | `Najniższy miesięczny dochód na rękę z planu (portfel, ZUS i praca), przed odjęciem zobowiązań.` | `results-model.js:194` — tooltip. |
| RES-084 | `Średni miesięczny dochód na rękę z planu (portfel, ZUS i praca), przed odjęciem zobowiązań.` | `results-model.js:200` — tooltip. |
| RES-085 | `Średnia miesięczna kwota zobowiązań w latach, w których trwają.` | `results-model.js:206` — tooltip. |
| RES-086 | `Najniższa miesięczna wypłata na rękę z portfela i ZUS — bez pracy na część etatu, przed odjęciem zobowiązań.\n\n0 oznacza rok bez wypłat z portfela (ZUS albo praca pokrywają życie) albo pusty portfel.` | `results-model.js:212` — tooltip. |
| RES-087 | `Średnia miesięczna wypłata na rękę z portfela i ZUS — bez pracy na część etatu, przed odjęciem zobowiązań.` | `results-model.js:218` — tooltip. |
| RES-088 | `Miesięczna emerytura ZUS na koniec planu. Pokazujemy ją osobno, bo to nie są Twoje prywatne oszczędności.` | `results-model.js:224` — tooltip. |
| RES-089 | `Suma podatków (PIT/Belka/ryczałt) i składki zdrowotnej ZUS w całym horyzoncie.` | `results-model.js:230` — tooltip. |
| RES-090 | `Kwota, którą możesz wydać co miesiąc po opłaceniu zobowiązań.\n\nTo **średni** budżet w planie: portfel, ZUS i praca na część etatu minus zobowiązania.` | `results-model.js:235` — tooltip. |
| RES-091 | `Majątek na koniec planu, zanim zapłacisz podatek od wypłaty wszystkiego.` | `results-model.js:241` — tooltip. |
| RES-092 | `Majątek na koniec planu po podatku, gdyby wypłacić wszystko.` | `results-model.js:246` — tooltip. |
| RES-093 | `Najwyższa suma sald Twoich kont w trakcie planu, przed podatkiem. Bez ZUS i OFE — tego kapitału nie da się wypłacić.` | `results-model.js:251` — tooltip. |
| RES-094 | `Łączna kwota podatków po odliczeniu ulgi IKZE. Wartość ujemna oznacza, że ulga była większa niż podatki.` | `results-model.js:256` — tooltip. |
| RES-095 | `Suma zwrotów podatku z wpłat na IKZE w całym planie.` | `results-model.js:261` — tooltip. |
| RES-096 | `Łączna korzyść netto podzielona przez kapitał początkowy i wpłaty własne.` | `results-model.js:266` — tooltip. |
| RES-097 | `Jaka część pieniędzy wypłacanych z planu zostaje Ci na rękę: wypłaty netto podzielone przez wypłaty netto plus podatki i składkę zdrowotną. Im wyżej, tym mniej oddajesz w podatkach.` | `results-model.js:271` — tooltip. |
| RES-098 | `Suma sald startowych wszystkich kont.` | `results-model.js:276` — tooltip. |
| RES-099 | `Suma Twoich wpłat w całym planie.` | `results-model.js:281` — tooltip. |
| RES-100 | `Liczba lat objętych planem.` | `results-model.js:286` — tooltip. |
| RES-101 | `Liczba ostrzeżeń w planie.` | `results-model.js:291` — tooltip. |
| RES-102 | `Plan z Asystenta` | `results-model.js:333` — domyślna nazwa planu. |
| RES-103 | `Plan z Symulatora` | `results-model.js:350` — domyślna nazwa planu. |
| RES-104 | `Plan {n}` | `results-model.js:363` — domyślna nazwa planu z pliku. |
| RES-105 | `—` | `results-model.js:12` — brak wartości (formatowanie). |

#### 4.7.3. Wykresy (`results-charts.js`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| RES-106 | `OKI inw.` / `OKI oszcz.` / `Gotówka` / `Nieruchomość` / `Pozostałe` | `results-charts.js:42-48` — skrócone etykiety grup kont w legendzie/wykresach. |
| RES-107 | `średnia` | `results-charts.js:256,258` — etykieta linii średniej. |
| RES-108 | `{label} {kwota} zł/mies.` vs `{label} {kwota} zł · {wiek} r.ż.` | `results-charts.js:297-298` — tooltip odczytu wartości (zależnie od wykresu). |
| RES-109 | `Średnia wypłata {kwota} zł/mies.` / `Minimalna wypłata {kwota} zł/mies.` | `results-charts.js:325-326` — `aria-label` osi. |
| RES-110 | ` Horyzont planu: {wiek} r.ż.; dalsze lata pokazują sam ZUS.` | `results-charts.js:328` — dopisek do opisu wykresu. |
| RES-111 | `Wykres miesięcznych wypłat netto według kont, wiek {od}–{do}. Łącznie w horyzoncie {kwota} zł netto.{horizonText} {extra} Użyj strzałek, aby czytać szczegóły.` | `results-charts.js:330` — `aria-label` wykresu wypłat. |
| RES-112 | `Wykres kapitału prywatnego według kont, wiek {od}–{do}. Kapitał szczytowy {kwota} zł w wieku {wiek}. Użyj strzałek, aby czytać szczegóły.` | `results-charts.js:333` — `aria-label` wykresu kapitału. |
| RES-113 | `Pełne FIRE: {wiek} r.ż. Od tego roku żyjesz z portfela zamiast z pensji.` | `results-charts.js:403` — anotacja. |
| RES-114 | `Zwrot IKZE` | `results-charts.js:409` — anotacja/legenda. |
| RES-115 | `W wieku {wiek} r.ż. IKZE zostało zamknięte: {kwota} netto przeniesione do kont docelowych po podatku {kwota}. Pionowa linia oznacza ten transfer.` | `results-charts.js:411` — anotacja. |
| RES-116 | `ZUS startuje od {wiek} r.ż.` / `ZUS startuje od {wiek} r.ż. Ustawowy wiek emerytalny to {statutoryAge} lat.` / `ZUS startuje od {wiek} r.ż. To ustawowy wiek emerytalny ({statutoryAge} lat).` | `results-charts.js:417-420` — anotacje ZUS (warianty). |
| RES-117 | `wypłata zależy od ustawionych wypłat` / `wypłata z portfela wraca do budżetu` / `zostaje w budżecie` / `na oszczędności` | `results-charts.js:441-445` — opisy przekierowania po zobowiązaniu. |
| RES-118 | `{nazwa}: {kwota} zł/mies. ({redirect})` | `results-charts.js:446` — tooltip zobowiązania na wykresie. |
| RES-119 | `Od {wiek} r.ż. kończy się: {details}. To wiek FIRE — w Symulatorze budżet zależy od ustawionych wypłat.` | `results-charts.js:451` — tooltip zakończenia zobowiązania (wariant). |
| RES-120 | `Od {wiek} r.ż. kończy się: {details}. To wiek FIRE, więc zobowiązanie nie obniża już wypłaty z portfela.` | `results-charts.js:452` — wariant. |
| RES-121 | `Od {wiek} r.ż. kończy się: {details}. W Symulatorze wypłata nie spada sama; budżet wzrośnie, jeśli ją obniżysz.` | `results-charts.js:455` — wariant. |
| RES-122 | `Od {wiek} r.ż. kończy się: {details}. Wypłata z portfela wraca do poziomu budżetu; różnica netto zależy od podatków i pozostałych dochodów.` | `results-charts.js:456` — wariant. |
| RES-123 | `Od {wiek} r.ż. kończy się: {details}. Uwalnia to {kwota} zł/mies.` | `results-charts.js:458` — wariant. |
| RES-124 | `Koniec zobowiązania` / `Koniec zob.` | `results-charts.js:462,465` — anotacja i skrót. |
| RES-125 | `Wydatek lub wpływ` / `Zmiana rynku` | `results-charts.js:471` — etykiety zdarzeń. |
| RES-126 | `{nazwa}: wydatek {kwota} na początku {wiek} r.ż., pokryty z portfela (podatek od wypłaty dochodzi osobno).` | `results-charts.js:478` — anotacja. |
| RES-127 | `{nazwa}: wpływ {kwota} na początku {wiek} r.ż., wpłacony na konto płynne.` | `results-charts.js:479` — anotacja. |
| RES-128 | `przez kolejne {lata} lat rynek odrabia zmianę` / `zmiana jest trwała` | `results-charts.js:485-486` — opis odrabiania. |
| RES-129 | `{nazwa}: akcje i fundusze {tracą\|zyskują} {pct}% na początku {wiek} r.ż.; {recovery}. Lokaty, obligacje i ZUS bez zmian.` | `results-charts.js:487` — anotacja zdarzenia rynkowego. |
| RES-130 | `Horyzont planu: {wiek} r.ż., ostatni pełny rok planu to {rok}. Do tego wieku liczymy wyniki i majątek końcowy; dalej wykres pokazuje ZUS i wzrost tego, co zostało na kontach.` | `results-charts.js:501` — opis w legendzie/aria. |
| RES-131 | `Kamienie milowe — wypłaty netto` / `Kamienie milowe — kapitał prywatny` | `results-charts.js:696` — tytuł warstwy kamieni milowych. |
| RES-132 | `{annotation.label}, {annotation.age} r.ż. — pokaż szczegóły` | `results-charts.js:710` — `aria-label` znacznika. |
| RES-133 | `Wypłaty netto` | `results-charts.js:796` — etykieta tooltipa. |
| RES-134 | `Majątek` | `results-charts.js:802` — etykieta tooltipa. |
| RES-135 | `zł/mies.` | `results-charts.js:799,982` — jednostka. |
| RES-136 | `zobowiązania w tym roku (dodatkowy koszt)` | `results-charts.js:831` — wiersz tooltipa. |
| RES-137 | `Wiek {wiek}` | `results-charts.js:837` — nagłówek tooltipa. |
| RES-138 | `zł/mies.` / `tys. zł` / `zł` | `results-charts.js:982-983` — przełącznik jednostek. |
| RES-139 | `źródło zależne od etapu` | `results-charts.js:1181` — opis źródła. |
| RES-140 | `{nazwa}: {kwota} zł/mies., {start}–{end} r.ż., {funding}.` | `results-charts.js:1189` — `title` wiersza kosztów. |
| RES-141 | `{nazwa}` (domyślnie `Zobowiązanie`) + `{kwota} zł/mies.` + `{start}–{end} r.ż.` | `results-charts.js:1190-1197` — wiersz kosztów zobowiązań. |
| RES-142 | `Zobowiązania` | `results-charts.js:1214` — nagłówek listy kosztów. |
| RES-143 | `Koszty poza budżetem życia` | `results-charts.js:1215` — podtytuł. |

#### 4.7.4. Plan w czasie, Gantt i tabele przepływów (`results-plan-time.js`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| RES-144 | `Etapy` | `results-plan-time.js:63` — nagłówek listy etapów. |
| RES-145 | `Akumulacja` / `Realizacja` | `results-plan-time.js:53` — etykiety etapów na osi. |
| RES-146 | `Horyzont planu: {wiek} r.ż.` | `results-plan-time.js:104,106,147` — `title`/aria linii horyzontu. |
| RES-147 | `{phaseName}: {start}–{end} r.ż., {wpłaty\|wypłata netto} {kwota} zł/mies. — szczegóły` | `results-plan-time.js:90` — `aria-label` segmentu osi. |
| RES-148 | `Wpłaty miesięcznie` / `Łącznie wpłacono (≈)` | `results-plan-time.js:159,162` — wiersze podsumowania. |
| RES-149 | `Dochód netto` / `Część etatu` / `Zobowiązania` / `Na życie` / `Razem dochód (≈)` | `results-plan-time.js:167,177,183,187,192` — etykiety podsumowania faz. |
| RES-150 | `Częściowe FIRE` | `results-plan-time.js:86,196,479,695` — etykieta fazy. |
| RES-151 | `Wypłaty` / `Miesięcznie netto` / `Razem netto` / `Kapitał ZUS` / `Saldo na start` / `Saldo na koniec` / `Składka zdrowotna` / `Podatek jednorazowy IKZE` | `results-plan-time.js:425-440` — etykiety podsumowania fazy. |
| RES-152 | `Faza {phaseLabel} · {start}–{last} r.ż. · {lata}` | `results-plan-time.js:443` — nagłówek podsumowania. |
| RES-153 | `Wypłaty łączne` / `Wpłata miesięcznie` / `Wpłaty łącznie` / `Kapitał startowy` / `Kapitał na koniec ({wiek} r.ż.)` | `results-plan-time.js:480-496` — etykiety podsumowania. |
| RES-154 | `Transfery — {wiek} r.ż.` / `Przepływ kapitału` | `results-plan-time.js:516` — nagłówki. |
| RES-155 | `Podatek od wcześniejszego zwrotu IKZE` | `results-plan-time.js:512,550` — etykieta. |
| RES-156 | `Konto` / `Okres` / `Wpłata miesięcznie` / `Wpłaty łącznie` / `Wzrost` / `Saldo końcowe` | `results-plan-time.js:521,530` — nagłówki tabeli przepływów. |
| RES-157 | `Akumulacja` | `results-plan-time.js:530` — podtytuł tabeli. |
| RES-158 | `Transfery kapitału` | `results-plan-time.js:552` — podtytuł tabeli. |
| RES-159 | `Wiek` / `Z konta` / `Na konto` / `Kwota netto` | `results-plan-time.js:552` — nagłówki tabeli transferów. |
| RES-160 | `Brak szczegółowych danych o wypłatach z kont w tym planie.` | `results-plan-time.js:575` — pusty stan (patrz RES-060). |
| RES-161 | `Konto` | `results-plan-time.js:618` — etykieta osi Gantta. |
| RES-162 | `Akumulacja {start}–{end} r.ż., {kwota} zł/mies. — szczegóły` | `results-plan-time.js:639` — `aria-label` segmentu Gantta. |
| RES-163 | `{konto}: faza {phaseLabel}, {start}–{last} r.ż., {kwota} zł/mies. netto — szczegóły` | `results-plan-time.js:655` — `aria-label` wiersza. |
| RES-164 | `Transfery {wiek} r.ż.: {summary} — szczegóły` | `results-plan-time.js:677` — `aria-label`. |
| RES-165 | `Transfery` | `results-plan-time.js:680` — etykieta wiersza. |
| RES-166 | `{phaseName}: {start}–{end} r.ż., {kwota} zł/mies. netto — szczegóły` | `results-plan-time.js:696` — `aria-label`. |
| RES-167 | `Razem` | `results-plan-time.js:699` — etykieta wiersza sumy. |
| RES-168 | `w tym {kwota} zł jednorazowo` | `results-plan-time.js:716` — dopisek. |
| RES-169 | `PIT {kwota} zł + zdrowotna {kwota} zł` | `results-plan-time.js:719` — szczegóły podatku. |
| RES-170 | `Faza` / `Konto` / `Okres` / `Średnio netto` / `Łącznie netto` / `Podatki i składki` / `Saldo końcowe` | `results-plan-time.js:723,751` — nagłówki tabeli wypłat. |
| RES-171 | `Wypłaty` | `results-plan-time.js:751` — podtytuł tabeli. |
| RES-172 | `Kolejność wypłat zależy od ustawień planu.` | `results-plan-time.js:765` — tooltip polityki. |
| RES-173 | `Z czego żyjesz w kolejnych latach` | `results-plan-time.js:787` — tytuł sekcji. |
| RES-174 | `Kolejność wypłat` | `results-plan-time.js:790` — `aria-label` tooltipa. |
| RES-175 | `Kolejność wypłat zależy od ustawień planu.` | `results-plan-time.js:790` — treść tooltipa (domyślna). |
| RES-176 | `Etapy planu na osi wieku` | `results-plan-time.js:790` — `aria-label` osi. |
| RES-177 | `Przepływy między kontami: wpłaty, wypłaty i transfery według wieku` | `results-plan-time.js:790` — `aria-label` Gantta. |
| RES-178 | `Przewiń w poziomie, aby zobaczyć cały horyzont.` | `results-plan-time.js:790` — podpowiedź pod Ganttem. |
| RES-179 | `Tabela przepływów` | `results-plan-time.js:790` — summary rozwijanej tabeli. |

#### 4.7.5. Tabela „Rok po roku” (`results-table.js`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| RES-183 | `Rok po roku` | `results-table.js:1,47` — domyślny tytuł. |
| RES-184 | `Tylko ZUS (po horyzoncie)` | `results-table.js:35` — nazwa etapu po horyzoncie. |
| RES-185 | `Po horyzoncie planu pokazujemy samą emeryturę ZUS: {kwota} na rękę miesięcznie.` | `results-table.js:38` — tooltip wiersza po horyzoncie. |
| RES-186 | `Brak danych rocznych do pokazania.` | `results-table.js:65` — pusty stan. |
| RES-187 | `Wypłata mies.` | `results-table.js:79` — nagłówek kolumny. |
| RES-188 | `Budżet na życie` | `results-table.js:81` — nagłówek kolumny. |
| RES-189 | `Majątek` | `results-table.js:83` — nagłówek kolumny. |
| RES-190 | `Wypłata roczna` | `results-table.js:84` — nagłówek kolumny. |
| RES-191 | `Podatek` | `results-table.js:85` — nagłówek kolumny. |
| RES-192 | `ZUS (kapitał)` | `results-table.js:91` — nagłówek kolumny. |
| RES-193 | `Suma sald prywatnych kont na koniec roku, przed podatkiem. Bez ZUS i OFE.` | `results-table.js:94` — tooltip kolumny Majątek. |
| RES-194 | `Budżet na życie: dochód na rękę (portfel, ZUS, praca) minus zobowiązania.` | `results-table.js:95` — tooltip kolumny Budżet. |
| RES-195 | `Po horyzoncie plan liczy już tylko ZUS.` | `results-table.js:127` — `title` komórki. |
| RES-196 | `Tylko ZUS` | `results-table.js:178` — fallback nazwy etapu. |
| RES-197 | `Wybierz kolumny` | `results-table.js:198` — `aria-label`. |
| RES-198 | `Kolumny` | `results-table.js:200` — etykieta przycisku. |
| RES-199 | `Wiersze` | `results-table.js:209` — etykieta gęstości. |
| RES-200 | `co roku` / `co 5 lat` / `co 10 lat` | `results-table.js:212-214` — opcje gęstości. |
| RES-201 | `Wiek` / `Etap` | `results-table.js:227` — nagłówki pierwszych kolumn. |
| RES-202 | `{tytuł} · {lata} lat` | `results-table.js:237` — summary rozwijanej tabeli. |
| RES-203 | `zł` / `mln zł` / `tys. zł` | `results-model.js`, `results-metrics.js`, `compare.js` — jednostki formatowania kwot; patrz też jednostki w §4.10. |

#### 4.7.6. Loader i komunikaty wspólne (`hint-loader.js`, `results-banners.js`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| RES-204 | `Warto wiedzieć` | `hint-loader.js:45` — etykieta podpowiedzi w loaderze (rotujące teksty z `wizard-state.js` / `wizard-plan.js`: WZ-427–WZ-495). |
| RES-205 | `Trwa obliczanie` | `hint-loader.js:52` — status/`aria-label` loadera. |
| RES-206 | `Nie udało się przetworzyć danych.` | `helpers.js:110` — domyślny błąd API. |
| RES-207 | `Nieprawidłowa wartość — popraw dane i spróbuj ponownie.` | `helpers.js:106` — domyślny komunikat walidacji. |
| RES-208 | `Wpisz liczbę.` | `helpers.js:99` — walidacja typu. |
| RES-209 | `Wybrano nieprawidłową opcję.` | `helpers.js:92` — walidacja. |
| RES-210 | `Brakuje wymaganej wartości.` | `helpers.js:94` — walidacja. |
| RES-211 | `Wartość musi być prawdą albo fałszem.` | `helpers.js:102` — walidacja. |
| RES-212 | `Nie udało się odczytać danych.` | `helpers.js:104` — walidacja JSON. |
| RES-213 | `Pole jest za długie (maks. {n} znaków).` | `helpers.js:80` — walidacja długości. |
| RES-214 | `Pole jest za krótkie (min. {n} znaków).` | `helpers.js:82` — walidacja długości. |
| RES-215 | `Wartość musi wynosić co najmniej {n}.` | `helpers.js:84` — walidacja. |
| RES-216 | `Wartość musi być większa niż {n}.` | `helpers.js:86` — walidacja. |
| RES-217 | `Wartość nie może przekraczać {n}.` | `helpers.js:88` — walidacja. |
| RES-218 | `Wartość musi być mniejsza niż {n}.` | `helpers.js:90` — walidacja. |


### 4.8. Metadane pól, kont i etapów (`app/web/field_metadata.py`)

Teksty z tego pliku trafiają do Symulatora (karty kont, etykiety pól, tooltipy), do Asystenta (opisy kont w kroku kapitału, opisy pól) oraz do wspólnych wyników. Składnia tooltipów: akapity `\n\n`, listy `\n- `, pogrubienie `**…**`, wartości z configu `{cfg:ścieżka|fmt}`.

#### 4.8.1. Opisy kont (`ACCOUNT_INFO`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| META-001 | `Zwykły rachunek maklerski.\n\nOd zysku przy sprzedaży płacisz **{cfg:accounts.broker.tax_rate\|pct}** podatku Belki — od nadwyżki ponad wpłacony kapitał.` | `field_metadata.py:17-22` — tooltip konta `broker` (nagłówek karty konta). |
| META-002 | `Lokata bankowa. Od odsetek bank pobiera {cfg:accounts.deposit.tax_rate\|pct} podatku Belki na koniec każdego okresu.` | `field_metadata.py:24-28` — `deposit`. |
| META-003 | `Obligacje skarbowe. Od odsetek płacisz {cfg:accounts.bonds.tax_rate\|pct} podatku Belki.\n\nW obligacjach indeksowanych inflacją (EDO, COI) realny zwrot to marża ponad inflację.` | `field_metadata.py:30-36` — `bonds`. |
| META-004 | `Gotówka bez oprocentowania. Realnie traci co roku tyle, ile wynosi inflacja ({cfg:inflation\|pct}).` | `field_metadata.py:38-42` — `cash`. |
| META-005 | `Indywidualne Konto Emerytalne, z rocznym limitem wpłat.\n\nPo **{cfg:accounts.ike.min_withdrawal_age}. roku życia** wypłacasz bez podatku od zysku. Wcześniej płacisz {cfg:accounts.ike.early_tax_rate\|pct} podatku Belki.` | `field_metadata.py:44-50` — `ike`. |
| META-006 | `Indywidualne Konto Zabezpieczenia Emerytalnego, z rocznym limitem wpłat.\n- wpłaty odliczasz od dochodu, więc co roku płacisz mniej podatku,\n- po {cfg:accounts.ikze.min_withdrawal_age}. roku życia płacisz {cfg:accounts.ikze.tax_rate\|pct} ryczałtu od wypłaty,\n- wcześniejsza wypłata trafia w całości do PIT według skali.` | `field_metadata.py:52-59` — `ikze`. |
| META-007 | `Ogólnoeuropejski produkt emerytalny o zasadach jak IKE, z osobnym limitem wpłat.\n\nPo {cfg:accounts.oipe.min_withdrawal_age}. roku życia wypłacasz bez podatku od zysku.` | `field_metadata.py:61-67` — `oipe`. |
| META-008 | `Pracownicze Plany Kapitałowe. Wpłacasz Ty i pracodawca, a państwo dopłaca {cfg:ppk.state_welcoming\|zl} na start i {cfg:ppk.state_annual\|zl} co roku.\n\nPo {cfg:accounts.ppk.min_withdrawal_age}. roku życia wypłacasz bez podatku od zysku.` | `field_metadata.py:69-77` — `ppk`; link `https://www.mojeppk.pl/`. |
| META-009 | `Pracowniczy Program Emerytalny. Składkę podstawową płaci pracodawca, do {cfg:ppe.max_employer_pct\|pct} pensji. Możesz dopłacać składkę dodatkową do rocznego limitu.\n\nPo {cfg:accounts.ppe.min_withdrawal_age}. roku życia wypłacasz bez podatku od zysku.` | `field_metadata.py:79-86` — `ppe`. |
| META-010 | `OKI inwestycyjne (od 2027). Zamiast podatku Belki płacisz co roku podatek od wartości konta ponad wspólny limit zwolnienia wszystkich OKI ({cfg:accounts.oki_inw.asset_exemption\|zl}).\n\nWypłaty w każdym wieku bez podatku od zysku. Stawki zmienisz w Konfiguracji.` | `field_metadata.py:88-95` — `oki_inw`. |
| META-011 | `OKI oszczędnościowe (od 2027): lokaty i obligacje skarbowe na koncie OKI.\n\nWe wspólnym limicie OKI część oszczędnościowa jest zwolniona tylko do {cfg:accounts.oki_osk.asset_exemption\|zl}. Od nadwyżki płacisz co roku podatek od wartości aktywów.` | `field_metadata.py:97-104` — `oki_osk`. |
| META-012 | `Kryptowaluty. Od zysku przy sprzedaży za złotówki płacisz {cfg:accounts.crypto.tax_rate\|pct} podatku. Zamiana jednej kryptowaluty na inną nie jest opodatkowana.` | `field_metadata.py:106-111` — `crypto`. |
| META-013 | `Obowiązkowy system emerytalny. Na Twoje konto emerytalne trafia {cfg:zus.contribution_rate\|pct} podstawy wymiaru składek, czyli zwykle Twojej pensji brutto. Kapitał co roku rośnie o waloryzację.\n\nEmerytura to zebrany kapitał podzielony przez średnią długość dalszego życia z tablic GUS.` | `field_metadata.py:113-121` — `zus`; link `https://www.zus.pl/`. |
| META-014 | `Nieruchomość na wynajem albo pod wzrost wartości. Nie da się jej sprzedawać po kawałku.\n- wartość rośnie o realny zwrot (ROI),\n- czynsz po ryczałcie od najmu zasila portfel, gdy odkładasz, albo wypłaty, gdy z niego żyjesz,\n- możesz ją sprzedać w wybranym wieku, bez PIT po 5 latach od zakupu.` | `field_metadata.py:123-132` — `real_estate`. |

#### 4.8.2. Krótkie podpowiedzi pól (`FIELD_HINTS`) i ROI (`ROI_HINTS`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| META-015 | `Saldo na początku etapu. Kolejny etap przejmuje je sam.` | `field_metadata.py:136` — `starting_balance`. |
| META-016 | `Wpłata roczna, w równych ratach przez cały etap.` | `:137` — `annual_contribution`. |
| META-017 | `Kwota, która zostaje na koncie na koniec etapu i nie jest wypłacana.` | `:138` — `buffer`. |
| META-018 | `Miesięczna pensja brutto. Od niej liczymy składki ZUS, PPK i PPE oraz ulgę z IKZE.` | `:139-141` — `monthly_base`. |
| META-019 | `Twoja wpłata, w % pensji brutto.` | `:142` — `employee_pct`. |
| META-020 | `Wpłata pracodawcy, w % pensji brutto.` | `:143` — `employer_pct`. |
| META-021 | `Dopłaty państwa: {cfg:ppk.state_welcoming\|zl} na start i {cfg:ppk.state_annual\|zl} co roku.` | `:144-147` — `state_topups`. |
| META-022 | `Kapitał zebrany w OFE.` | `:148` — `starting_balance_ofe`. |
| META-023 | `W OFE część składki ({cfg:zus.ofe_rate\|pct} podstawy wymiaru składek, czyli zwykle pensji brutto) trafia do funduszu i rośnie o jego zwrot (ROI).` | `:149-153` — `ofe_member`. |
| META-024 | `O ile co roku rośnie kapitał zebrany w ZUS.` | `:154` — `contribution_indexation`. |
| META-025 | `O ile co roku rośnie wypłacana emerytura.` | `:155` — `pension_indexation`. |
| META-026 | `Zaznacz, jeśli znasz cenę zakupu. Wtedy podatek liczymy tylko od zysku, a nie od całej wypłaty.` | `:156-159` — `cost_basis_enabled`. |
| META-027 | `Łączna kwota wpłacona na zakup. Podatek zapłacisz tylko od nadwyżki.` | `:160` — `cost_basis`. |
| META-028 | `Miesięczny czynsz po opłatach administracyjnych, przed podatkiem. Ryczałt od najmu ({cfg:rental_lump_rate_lower\|pct} do {cfg:rental_lump_threshold\|zl} rocznie, {cfg:rental_lump_rate_upper\|pct} od nadwyżki) plan potrąci sam.` | `:161-166` — `rental_income_monthly`. |
| META-029 | `Wiek sprzedaży nieruchomości. 0 = nie sprzedajesz, tylko pobierasz czynsz. W podanym wieku cała wartość trafia do portfela, bez PIT.` | `:167-170` — `liquidation_age`. |
| META-030 | `Średni roczny zwrot ponad inflację i po opłatach` | `:172` — wspólny początek hintów ROI (`_ROI_REAL`). |
| META-031 | `Średni roczny zwrot ponad inflację i po opłatach, brutto — przed Belką. Podatek od zysku plan nalicza przy wypłacie.` | `:183` — `ROI_HINTS` dla `broker`, `crypto`, `bonds` (`_ROI_BELKA`). |
| META-032 | `Średni roczny zwrot ponad inflację i po opłatach, brutto — przed Belką. Belkę plan pobiera na koniec każdego okresu lokaty.` | `:188-190` — `deposit`. |
| META-033 | `Średni roczny zwrot ponad inflację i po opłatach, brutto — przed podatkiem od wypłaty. Po {cfg:accounts.ike.min_withdrawal_age}. roku życia ten podatek zwykle wynosi 0.` | `:176-181` — `ike` (przez `_roi_wrapper_hint`). |
| META-034 | `Średni roczny zwrot ponad inflację i po opłatach, brutto. Podatek od wypłaty: {cfg:accounts.ikze.tax_rate\|pct} ryczałtu po {cfg:accounts.ikze.min_withdrawal_age}. roku życia, wcześniej skala PIT.` | `:191-196` — `ikze`. |
| META-035 | `Średni roczny zwrot ponad inflację i po opłatach, brutto — przed podatkiem od wypłaty. Po {cfg:accounts.ppk.min_withdrawal_age}. roku życia ten podatek zwykle wynosi 0.` | `:176-181` — `ppk`. |
| META-036 | `Średni roczny zwrot ponad inflację i po opłatach, brutto — przed podatkiem od wypłaty. Po {cfg:accounts.ppe.min_withdrawal_age}. roku życia ten podatek zwykle wynosi 0.` | `:176-181` — `ppe`. |
| META-037 | `Średni roczny zwrot ponad inflację i po opłatach, brutto — przed podatkiem od wypłaty. Po {cfg:accounts.oipe.min_withdrawal_age}. roku życia ten podatek zwykle wynosi 0.` | `:176-181` — `oipe`. |
| META-038 | `Średni roczny zwrot ponad inflację i po opłatach, brutto — przed rocznym podatkiem od wartości aktywów (stawka w Konfiguracji).` | `:201-208` — `oki_inw`, `oki_osk`. |
| META-039 | `Zwrot części kapitału w OFE. Reszta kapitału w ZUS rośnie o waloryzację.` | `:209` — `zus`. |
| META-040 | `Realna zmiana wartości samej nieruchomości, ponad inflację. Czynsz podaj w osobnym polu.` | `:210-212` — `real_estate`. |

#### 4.8.3. Etykiety pól i opcji w `STAGE_META`

Poniżej unikalne etykiety pól i opcji; występują w kartach kont w Symulatorze i w krokach Asystenta (opisy kont powyżej). Pełne przypisanie do kont:

- **Akumulacja**: broker, ike, ikze, oipe, oki_inw, oki_osk, crypto, ppk, ppe, cash, deposit, bonds, zus, real_estate.
- **Realizacja**: broker, ike, ikze, oipe, oki_inw, oki_osk, crypto, ppk, ppe, cash, deposit, bonds, zus, real_estate.

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| META-041 | `Akumulacja` | `field_metadata.py` — `label` etapu `accumulation`; także etykieta w UI (spójna z WZ/SIM). |
| META-042 | `Realizacja` | `field_metadata.py` — `label` etapu `withdrawal`. |
| META-043 | `Saldo startowe` | `STAGE_META` — etykieta pola salda początkowego (większość kont). |
| META-044 | `Wpłata roczna` | etykieta `annual_contribution` (większość kont). |
| META-045 | `ROI` | etykieta `roi` (większość kont). |
| META-046 | `Koszty zakupu` / `Koszt zakupu (zł)` | etykiety pól `cost_basis_enabled`/`cost_basis` (broker, crypto, bonds). |
| META-047 | `Rodzaj inwestycji` | etykieta `vehicle` (IKE, IKZE). |
| META-048 | `Maklerskie` / `Funduszowe` / `Oszczędnościowe` | opcje `vehicle` (IKE, IKZE) i etykiety wrapperów w Konfiguracji; patrz także config. |
| META-049 | `Opodatkowanie dochodu` | etykieta `ikze_tax_regime` (IKZE). |
| META-050 | `Skala PIT` / `Podatek liniowy` / `Ryczałt` | opcje `ikze_tax_regime`; odpowiedniki w config/JS. |
| META-051 | `Stawka ryczałtu` | etykieta `ikze_lump_sum_rate`; opcje `5,5%`, `8,5%`, `12%`, `14%`, `15%`. |
| META-052 | `Cel zwrotu podatku` | etykieta `ikze_refund_target`; opcje: `— wybierz konto —`, `Auto (IKE → OIPE → broker)`, `IKE`, `OIPE`, `Broker`, `Lokata`, `Obligacje`, `OKI (instrumenty)`, `OKI (oszczędności)`, `Krypto`, `Gotówka`, `Nie reinwestuj`. |
| META-053 | `Konto, na które co roku trafia zwrot podatku z IKZE. Jeśli go nie ma w etapie, dodamy je.\n\nIKE i OIPE przyjmą zwrot tylko do rocznego limitu. „Nie reinwestuj” oznacza, że ulga tylko obniża podatek.` | tooltip `ikze_refund_target` (`field_metadata.py:344-350`). |
| META-054 | `Wpłata roczna, do ustawowego limitu (wartość w Konfiguracji).` | hint `annual_contribution` dla IKE/OIPE. |
| META-055 | `Wpłata roczna. Limit zależy od formy pracy: etat albo działalność (wartości w Konfiguracji).` | hint `annual_contribution` dla IKZE. |
| META-056 | `Od formy opodatkowania zależy ulga IKZE. Na skali wpłata obniża dochód, więc ulga zależy od progu. Na liniowym i ryczałcie zwrot to Twoja stawka razy wpłata.` | hint `ikze_tax_regime`. |
| META-057 | `W co inwestujesz wewnątrz konta. Maklerskie i funduszowe tracą w krachu i zyskują w hossie, oszczędnościowe (lokaty, obligacje) nie. Zwrot (ROI) ustawiasz osobno.` | hint `vehicle` (IKE, IKZE). |
| META-058 | `Wpłata roczna. Powyżej wspólnego limitu OKI ({cfg:accounts.oki_inw.asset_exemption\|zl}) płacisz co roku podatek od wartości nadwyżki.` | hint `annual_contribution` OKI inwestycyjne. |
| META-059 | `Wpłata roczna. We wspólnym limicie OKI część oszczędnościowa jest zwolniona do {cfg:accounts.oki_osk.asset_exemption\|zl}.` | hint `annual_contribution` OKI oszczędnościowe. |
| META-060 | `Wpłata roczna (zakup kryptowalut za złotówki).` | hint `annual_contribution` Krypto. |
| META-061 | `Wynagrodzenie (brutto)` | etykieta `monthly_base` (IKZE, ZUS, PPK, PPE). |
| META-062 | `Wpłata pracownika` / `Wpłata pracodawcy` | etykiety `employee_pct`/`employer_pct` w PPK; w PPE `Składka pracodawcy`, `Składka dodatkowa`. |
| META-063 | `Dopłaty państwa` | etykieta checkboxa `state_topups` (PPK). |
| META-064 | `Składka pracodawcy` | etykieta `employer_pct` (PPE). |
| META-065 | `Składka dodatkowa` | etykieta `annual_contribution` (PPE). |
| META-066 | `Składka podstawowa pracodawcy, w % pensji brutto (najwyżej {cfg:ppe.max_employer_pct\|pct}).` | hint `employer_pct` (PPE). |
| META-067 | `Twoja dodatkowa składka roczna, do ustawowego limitu.` | hint `annual_contribution` (PPE). |
| META-068 | `Oprocentowanie` | etykieta `roi` (Lokata). |
| META-069 | `Czas lokaty` | etykieta `deposit_term_months`; opcje `1 mies.`, `2 mies.`, `3 mies.`, `4 mies.`, `6 mies.`, `12 mies.`, `24 mies.`, `36 mies.`, `60 mies.`. |
| META-070 | `Długość jednej lokaty. Na koniec każdego okresu bank pobiera Belkę, a resztę odsetek dolicza do kapitału.` | hint `deposit_term_months`. |
| META-071 | `Średni roczny zwrot ponad inflację. Dla obligacji indeksowanych (EDO, COI) wpisz marżę ponad inflację (np. 2%).` | hint `roi` (bonds). |
| META-072 | `Kapitał dziś` | etykieta `starting_balance` (ZUS). |
| META-073 | `Kapitał na koncie i subkoncie ZUS (sprawdzisz w eZUS albo w aplikacji mZUS).` | hint `starting_balance` (ZUS). |
| META-074 | `Kapitał OFE` | etykieta `starting_balance_ofe` (ZUS). |
| META-075 | `Członek OFE` | etykieta `ofe_member` (ZUS). |
| META-076 | `ROI (OFE)` | etykieta `roi` (ZUS, gdy członek OFE). |
| META-077 | `Waloryzacja` | etykieta `contribution_indexation`/`pension_indexation` (ZUS). |
| META-078 | `Wartość obecna` | etykieta `starting_balance` (Nieruchomość). |
| META-079 | `Dzisiejsza wartość rynkowa nieruchomości.` | hint `starting_balance` (Nieruchomość). |
| META-080 | `Przychód z najmu (mies.)` | etykieta `rental_income_monthly` (Nieruchomość, oba etapy). |
| META-081 | `Wzrost wartości` | etykieta `roi` (Nieruchomość). |
| META-082 | `Wiek sprzedaży (0 = brak)` | etykieta `liquidation_age` (Nieruchomość). |
| META-083 | `Bufor` | etykieta `buffer` (konta w realizacji). |
| META-084 | `Płeć` | etykieta `gender` (ZUS w realizacji). |
| META-085 | `Od płci zależy ustawowy wiek emerytalny: {cfg:zus.retirement_age_f} lat dla kobiet, {cfg:zus.retirement_age_m} dla mężczyzn. Plan ostrzeże, jeśli emerytura zacznie się wcześniej.` | hint `gender` (ZUS). |
| META-086 | `Emerytura mies.` | etykieta `monthly_pension` (ZUS). |
| META-087 | `Emerytura miesięczna. 0 = policz z kapitału i średniej długości dalszego życia z tablic GUS.` | hint `monthly_pension`. |
| META-088 | `ZUS (składki)` / `ZUS (emerytura)` | etykiety konta ZUS w `STAGE_META` (akumulacja / realizacja). |
| META-089 | `OKI (instrumenty)` / `OKI (oszczędności)` | etykiety opcji `ikze_refund_target` (odpowiedniki `OKI inwestycyjne`/`OKI oszczędnościowe`). |
| META-090 | `Maklerskie` / `Funduszowe` / `Oszczędnościowe` | opcje `vehicle`; patrz META-048. |
| META-091 | `Oszczędnościowe` | `wizard-state.js:50` — etykieta rodzaju inwestycji w Asystencie (spójna z META-048). |

### 4.9. Komunikaty backendu (błędy walidacji, ostrzeżenia planu, błędy API)

Te teksty są generowane w Pythonie i trafiają do UI przez API (`warnings`, `detail`, komunikaty błędów). Zmienne w `{}` to wartości wstawiane dynamicznie — zachowaj je.

#### 4.9.1. Ostrzeżenia planu (`app/simulation/engine/plan_warnings.py`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| BACK-001 | `{ACCOUNT_LABELS['zus']} wyliczana z kapitału od {start} r.ż. — przed powszechnym wiekiem emerytalnym ({retirement_age} r.ż.). Realnie świadczenie nie przysługuje wcześniej; wynik ma charakter poglądowy.` | `plan_warnings.py:47-52` — ostrzeżenie ZUS przed wiekiem emerytalnym. |
| BACK-002 | `{label}: pierwsza wypłata w wieku {first_age} lat — przed {min_age} r.ż. dopłaty państwa przepadają, a {pct} środków z wpłat pracodawcy trafia do ZUS; podatek Belki {pct} od zysku, po {min_age} r.ż. {pct}.` | `plan_warnings.py:75-79` — wcześniejsza wypłata PPK. |
| BACK-003 | `{label}: {wcześniejszy zwrot całego salda\|pierwsza wypłata} w wieku {first_age} lat — przed {min_age} r.ż. cała kwota jest opodatkowana jednorazowo (według skali podatkowej {skala}). Reszta po podatku trafia na konto wybrane w polu „Cel zwrotu podatku”. po {min_age} r.ż. ryczałt {pct} od każdej wypłaty.` | `plan_warnings.py:82-89` — wcześniejsza wypłata IKZE/rachunku ze skalą. |
| BACK-004 | `{label}: pierwsza wypłata w wieku {first_age} lat — przed {min_age} r.ż. podatek {pct} od zysku; po {min_age} r.ż. {pct}.` | `plan_warnings.py:91-95` — wcześniejsza wypłata z różnicą stawek. |
| BACK-005 | `IKZE: zwrot podatku nie jest reinwestowany — w etapie nie ma konta docelowego (IKE, OIPE, obligacje, lokata, OKI oszczędnościowe, broker, gotówka).` | `plan_warnings.py:157-160` — brak celu zwrotu IKZE. |
| BACK-006 | `IKZE: limit wpłat na {ACCOUNT_LABELS} jest już wykorzystany — zwrot nie zostanie zainwestowany.` | `plan_warnings.py:168-171` — limit IKE/OIPE. |
| BACK-007 | `Suma wpłat do PPK ({pct} podstawy) przekracza ustawowy limit {pct}.` | `plan_warnings.py:178-180` — limit PPK. |
| BACK-008 | `Składka podstawowa PPE ({pct} podstawy) przekracza ustawowy limit {pct}.` | `plan_warnings.py:184-187` — limit PPE. |
| BACK-009 | `Dopłaty na {ACCOUNT_LABELS} ({kwota}/rok) przekraczają roczny limit wpłat ({kwota}).` | `plan_warnings.py:195-197` — limit wpłat. |
| BACK-010 | `Stawki i limity są z {rok} r., a mamy {now} r. — mogą być nieaktualne. Sprawdź preset w Konfiguracji.` | `plan_warnings.py:215-216` — nieaktualne stawki. |
| BACK-011 | `Gotówka — inflacja {pct} — zakładasz brak inflacji lub wieloletnią deflację. Realnie gotówka traci na wartości o inflację; wynik mało prawdopodobny.` | `plan_warnings.py:229-231` — ostrzeżenie gotówki. |
| BACK-012 | `Prywatne oszczędności (bez ZUS) kończą się na koniec roku w wieku {depletion - 1} lat.` | `plan_warnings.py:247` — ostrzeżenie wyczerpania. |
| BACK-013 | ` Od {depletion} r.ż. zostaje Ci ok. {kwota}/mies.` | `plan_warnings.py:249` — dopisek. |
| BACK-014 | ` Sprawdź wypłaty w tabeli rok po roku — średnia za cały okres ukrywa ten spadek.` | `plan_warnings.py:250` — dopisek. |
| BACK-015 | `Zobowiązania „{name}” nakładają się na siebie w latach {lo}–{hi - 1} i łącznie odejmują {kwota}/mies. Jeśli to ta sama pozycja, usuń jeden z wpisów.` | `plan_warnings.py:277-280` — nakładające się zobowiązania. |

#### 4.9.2. Błędy walidacji i komunikaty planera (`schemas.py`, `planner/models.py`, `planner/stages.py`, `planner/solvers.py`, `planner/projection.py`, `optimizer.py`, `engine/state.py`, `web/routes.py`, `limits.py`)

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| BACK-016 | `Nieprawidłowy cel zwrotu podatku z IKZE: {v}` | `schemas.py:77` — walidacja. |
| BACK-017 | `Stały cel wypłaty brutto (zł/mies.) dla fazy realizacji bez ZUS. >0 = tryb stałego celu (wypłata z portfela, pomniejszona o rentę ZUS); ...` | `schemas.py:95-97` — opis pola (docstring/schema; sprawdź, czy trafia do UI; w razie wątpliwości zostaw bez zmian). |
| BACK-018 | `Miesięczny dochód netto z pracy na część etatu w okresie częściowego FIRE (Barista FIRE / Sabbatical), zmniejszający zapotrzebowanie na wypłatę z portfela.` | `schemas.py:105-106` — opis pola. |
| BACK-019 | `Podstawa miesięczna ZUS z pracy na część etatu w okresie częściowego FIRE (dopisuje składki do kapitału ZUS przed osiągnięciem wieku emerytalnego).` | `schemas.py:123-124` — opis pola. |
| BACK-020 | `Wiek końca etapu musi być większy niż wiek start.` | `schemas.py:131` — walidacja. |
| BACK-021 | `Wiek końca zobowiązania musi być większy niż wiek start.` | `schemas.py:147` — walidacja. |
| BACK-022 | `Plan może mieć maksymalnie {MAX_LOGICAL_STAGES} etapów.` | `schemas.py:233`, `planner/stages.py:294-295` (wersja z „Usuń część etapów lub połącz je w jeden.”) — walidacja. |
| BACK-023 | `Usuń część etapów lub połącz je w jeden.` | `planner/stages.py:295` — dalsza część komunikatu. |
| BACK-024 | `IKE, IKZE i OIPE są pojedynczymi opakowaniami — nie można tworzyć ich instancji.` | `planner/models.py:182-183` — walidacja podziału. |
| BACK-025 | `Udział {name} nie może być ujemny.` | `planner/models.py:186` — walidacja. |
| BACK-026 | `Suma udziałów przekracza 100%.` | `planner/models.py:189` — walidacja. |
| BACK-027 | `Cel budżetu musi wynosić co najmniej {kwota}/mies.` | `planner/models.py:219,237`, `planner/solvers.py:729` — walidacja celu. |
| BACK-028 | `Nie da się jednocześnie utrzymać budżetu i zostawić spadku. Obniż spadek, wydłuż horyzont lub zwiększ oszczędności.` | `planner/solvers.py:719-721` — błąd solvera. |
| BACK-029 | `Wymagane oszczędności ({kwota}/mies.) przekraczają Twoją pensję netto ({kwota}/mies.) — to {pct}% pensji netto. Symulacja zakłada wzrost dochodów, cięcie kosztów lub dłuższy horyzont.` | `planner/solvers.py:743-746` — ostrzeżenie/komunikat. |
| BACK-030 | `Cel budżetu nieosiągalny nawet przy bardzo wysokiej skali oszczędności — rozważ późniejszy wiek FIRE, niższy budżet lub bardziej agresywną strategię.` | `planner/solvers.py:751-753` — komunikat. |
| BACK-031 | `Nie znaleziono wieku FIRE spełniającego cel budżetu — także przy pracy do pełnego wieku emerytalnego. Rozważ niższy budżet, większe oszczędności lub agresywniejszą strategię.` | `planner/solvers.py:772-774` — komunikat. |
| BACK-032 | `Coast/Barista FIRE nie został uwzględniony: wiek części etatu musi być wcześniejszy niż wiek pełnego FIRE. Podnieś wiek FIRE albo obniż wiek przejścia na część etatu.` | `planner/solvers.py:419-421` — ostrzeżenie. |
| BACK-033 | `B2B: ulga na start działa przez pierwsze {months} mies. horyzontu, potem model przechodzi na duży ZUS.` | `planner/solvers.py:432-433` — ostrzeżenie. |
| BACK-034 | `B2B: mały/preferencyjny ZUS działa przez pierwsze {months} mies. horyzontu, potem model przechodzi na duży ZUS.` | `planner/solvers.py:437-438` — ostrzeżenie. |
| BACK-035 | `Plan nie uwzględnia kapitału ZUS zgromadzonego do tej pory. Emerytura jest liczona tylko ze składek od dziś, więc wynik może być zaniżony.` | `planner/solvers.py:463-464` — ostrzeżenie. |
| BACK-036 | `Coast FIRE zakłada, że pensja z części etatu pokrywa życie, zobowiązania i ewentualne oszczędności. W wieku {age} r.ż. wymagany przepływ to ok. {kwota}/mies. (budżet {budżet} + zobowiązania {zob.} + oszczędności {oszcz.}), a pensja z części etatu to {kwota}/mies. Brakuje ok. {kwota}/mies. Plan może być zbyt optymistyczny.` | `planner/solvers.py:506-512` — ostrzeżenie. |
| BACK-037 | `Z oszczędności {kwota}/mies. pozostaje w gotówce ...` | `planner/solvers.py:393-396` — ostrzeżenie (pełny tekst: `Z oszczędności {kwota}/mies. pozostaje w gotówce ... Rozważ konto maklerskie, lokatę albo obligacje w kroku „Jak zaplanować wpłaty?”.`). Sprawdź pełny źródłowy tekst przed redakcją. |
| BACK-038 | `Najwcześniejszy wiek FIRE z gwarancją budżetu ...` | `planner/solvers.py:793-798` — komentarz/etykieta? sprawdź, czy trafia do UI. |
| BACK-039 | `ZUS startuje z końcem pracy.` | `planner/solvers.py:798` — etykieta/nota. |
| BACK-040 | `ZUS jest wyłączony — nie ma czego optymalizować.` | `optimizer.py:348` — ostrzeżenie optymalizatora. |
| BACK-041 | `Brak miesięcznej puli wpłat — optymalizator nie ma czego dzielić.` | `optimizer.py:362` — ostrzeżenie. |
| BACK-042 | `Brak dostępnych kont do podziału wpłat.` | `optimizer.py:368` — ostrzeżenie. |
| BACK-043 | `Nie znaleziono wariantu spełniającego jednocześnie wypłatę i spadek. Obniż spadek, wydłuż horyzont lub zwiększ oszczędności.` | `optimizer.py:382-383` — ostrzeżenie/komunikat. |
| BACK-044 | `Rekomendacja nie spełnia pełnego celu (wypłata/spadek) — sprawdź założenia lub obniż wymagania.` | `optimizer.py:434-435` — ostrzeżenie. |
| BACK-045 | `Etap realizacji (od {real_start} r.ż.) nie może zaczynać się przed końcem etapu akumulacji ({akum_end} r.ż.).` | `engine/state.py:72-73` — walidacja. |
| BACK-046 | `ROI konta {label} nie może być mniejsze lub równe -100% (otrzymano {pct}%).` | `engine/state.py:86-87` — walidacja. |
| BACK-047 | `Za dużo żądań. Spróbuj za chwilę.` | `app/web/limits.py:36` — błąd rate limitu. |
| BACK-048 | `Wróć do Asystenta` / `Wróć do Symulatora` / `Wróć do Porównywarki` | `app/web/routes.py:115-117` — etykiety przycisku powrotu w Pomocy (patrz HELP-150–152). |
| BACK-049 | `Coast FIRE (część etatu)` / `Częściowe FIRE (praca + portfel)` / `Brydż do emerytury` / `Dopłata do emerytury` | `planner/stages.py:470,553,566,577` — nazwy etapów generowane w planie Asystenta. |
| BACK-050 | `Częściowe FIRE` / `Brydż do emerytury` / `Emerytura + dopłata` / `Emerytura z portfela` | `planner/projection.py:288,309,371` — nazwy faz/etapów w projekcji. |
| BACK-051 | `ZUS (emerytura)` | `config.py` — `ACCOUNT_LABELS["zus"]`; patrz META-088. |

#### 4.9.3. Etykiety z `config.py` używane w UI

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| BACK-052 | `Broker`, `Gotówka`, `IKE`, `IKZE`, `Krypto`, `Lokata`, `Nieruchomość`, `Obligacje`, `OIPE`, `OKI inwestycyjne`, `OKI oszczędnościowe`, `PPE`, `PPK`, `ZUS (emerytura)` | `config.py:8-23` — `ACCOUNT_LABELS`; wykorzystywane w backendzie, też `sim-metadata.js` (te same etykiety). |
| BACK-053 | `Spokojny`, `Rynkowy`, `Dynamiczny` | `config.py:324-341` — nazwy profili ryzyka. |
| BACK-054 | `Maklerskie`, `Funduszowe`, `Oszczędnościowe` | `config.py:363-365` — etykiety wrapperów/rodzajów inwestycji. |
| BACK-055 | `Kryzys / bessa`, `Hossa / optymistyczne` | `config.py:400,423` — wewnętrzne etykiety scenariuszy (sprawdź, czy prezentowane w UI; jeśli nie, pomiń). |
| BACK-056 | `Domyślny 2026`, `Domyślny 2027` | `config.py:607-609` — nazwy presetów (`BUILTIN_PRESET_YEARS`). |
| BACK-057 | `grudzień 2026` | `config.py:613` — `LEGAL_REVIEW_LABEL` (data przeglądu przepisów; w UI jako „stan na grudzień 2026”). |

### 4.10. Powtarzalne etykiety, jednostki i warstwa dostępności

Te teksty występują w wielu miejscach — przy redakcji zmieniaj je spójnie we wszystkich wskazanych plikach.

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| A11Y-01 | `Wyjaśnienie` | `wizard.html`, `simulator.html`, `compare.html`, `results-*`, `sim-*` — `aria-label` znaku `?` przy tooltipach. Powtarzane dziesiątki razy; `static/js/sim-utils.js:94` generuje je dla tooltipów dynamicznych. |
| A11Y-02 | `Zamknij podpowiedź` | `results-view.js:159,163` — `aria-label` zamykania tooltipa na wykresie. |
| A11Y-03 | `Zamknij opis kamienia milowego` | `results-view.js:166` — `aria-label`. |
| A11Y-04 | `Wybierz kolumny` / `Kolumny` / `Wiersze` | `results-table.js:198,200,209` — narzędzia tabeli (patrz RES-197–199). |
| A11Y-05 | `Wybierz konto`? | brak w źródłach; nie dodawaj. |
| UNIT-01 | `zł`, `zł/mies.`, `zł/rok`, `zł/mc`, `tys. zł`, `mln zł` | różne pliki JS/template — jednostki kwot. `zł/mies.` w większości miejsc; `zł/mc` w ostrzeżeniach `wizard-steps.js:945`. Ujednolić wyłącznie po decyzji redakcyjnej; nie zmieniaj symboli w kodzie. |
| UNIT-02 | `%, %/rok`, `pkt proc.` | miejsca stawek/ROI w UI; nie zmieniaj matematycznego znaczenia. |
| UNIT-03 | `r.ż.`, `lat`, `lata`, `rok`, `mies.`, `mc` | skróty wieku/czasu; `r.ż.` po liczbie wieku, `lat/lata/rok` zgodnie z odmianą. |
| UNIT-04 | `—` | brak wartości; używane w wynikach, porównywarce i tabelach. |
| UNIT-05 | `×` | znak mnożnika w `fmtMultiple` (`results-model.js`) i w opisach (np. „3×”). |

---

## 4.11. Uzupełnienia drobnych i dynamicznych tekstów

Poniższe wpisy uzupełniają miejsca, w których tekst składa się z wartości dynamicznych lub powtarza się w kilku modułach.

| ID | Tekst | Gdzie / kontekst |
| --- | --- | --- |
| A11Y-06 | `Wartość procentowa` | `percent-slider.js:97` — domyślny `aria-label` suwaka procentowego, gdy nie podano etykiety. |
| A11Y-07 | `wartość` | `controls.js:13` — domyślna etykieta `aria` dla pól liczbowych (`numControlsHtml`), używana w `aria-label` i `Zmniejsz …`/`Zwiększ …`. |
| A11Y-08 | `Zmniejsz {aria}` / `Zwiększ {aria}` | `controls.js:25,27` — `aria-label` stepperów; `{aria}` to etykieta pola (np. „wiek”, „pensja”). |
| META-092 | `Stawka ryczałtu od przychodów ewidencjonowanych.` | `field_metadata.py` — hint `ikze_lump_sum_rate` (IKZE). |
| META-093 | `Wybierz konto` / `— wybierz konto —` | `field_metadata.py` — placeholder/opcja pusta w `ikze_refund_target` (META-052). |
| RES-219 | `Słupki to wypłaty na rękę rok po roku: z portfela i z ZUS, przed odjęciem zobowiązań.` | `results-metrics.js:111` — drugi akapit tooltipa kafla „Średni budżet na życie” (doklejany do tooltipa `avgMonthly` z `results-model.js`). |
| RES-220 | `Ile na rękę daje Twój portfel na każdą wpłaconą złotówkę.\n\nPorównujemy kapitał startowy i wpłaty własne z wypłatami netto z portfela i majątkiem końcowym netto. Kwoty są w dzisiejszych pieniądzach. ZUS nie jest tu liczony, a dopłaty pracodawcy i państwa do PPK oraz ulga IKZE zwiększają wynik.` | `results-metrics.js:138` — tooltip kafla „Wpłaty a wypłaty”. |
| RES-221 | `Suma wypłat na rękę w całym planie: z Twojego portfela (konta prywatne) i z emerytury ZUS. Kwota ZUS pod legendą to miesięczna emerytura na koniec planu.` | `results-metrics.js:195` — tooltip kafla „Skąd wypłaty”. |
| RES-222 | `**Na koniec** to majątek po podatku, który trzeba by zapłacić, wypłacając wszystko na końcu planu — np. kwota dla spadkobierców.` | `results-metrics.js:273` — drugi akapit tooltipa kafla „Majątek” (doklejany do tooltipa `peakWealth`). |
| RES-223 | `Podatek od wcześniejszego zwrotu IKZE: {kwota} łącznie.` | `results-plan-time.js:550` — podpowiedź pod tabelą transferów. |
| RES-224 | `Wypłaty netto` / `Majątek` | `results-charts.js:796,802` — etykiety w tooltipie wykresu. |
| RES-225 | `IKE` / `IKZE` / `OIPE` / `PPK` / `PPE` / `Broker` / `Obligacje` / `Lokata` / `OKI inw.` / `OKI oszcz.` / `Gotówka` / `Krypto` / `Nieruchomość` / `ZUS` / `Pozostałe` | `results-charts.js:31-49` — etykiety kont/serii na wykresach (`WZ_CHART_LABELS`). |
| RES-226 | `min` / `szczyt` | `results-charts.js:261,272` — etykiety linii referencyjnych na wykresie. |
| RES-227 | `≈ {kwota} zł rocznie` | `results-charts.js:797` — podpis w tooltipie wypłat (gdy są wypłaty). |
| RES-228 | `na koniec roku · brutto` | `results-charts.js:803` — podpis w tooltipie majątku. |
| RES-229 | `{percent}%` / `<1%` | `results-charts.js:811` — udział grupy w tooltipie wykresu. |
| RES-230 | `Faza {phaseLabel} · {okres} · {lata}` | `results-plan-time.js:443` — podpis panelu fazy. |
| RES-231 | `{konto} — akumulacja` / `Akumulacja` | `results-plan-time.js:495` — tytuł/podtytuł tooltipa fazy akumulacji. |
| RES-232 | `{konto} → {konto}` / `{kwota} zł netto` | `results-plan-time.js:506` — wiersz transferu w tooltipie. |
| WZ-551 | `Co najmniej tyle co miesiąc zostaje Ci na życie po zobowiązaniach — {źródła}.` | `wizard-plan.js:393` — opis odpowiedzi „Budżet na życie”; `{źródła}` to wynik `incomeSourcesText` („z portfela”, „z portfela i ZUS” itd.; patrz RES-021/022). |
| WZ-552 | `{kwota} = {pct} pensji netto` | `wizard-steps.js:936` — podgląd oszczędności względem pensji netto. |
| WZ-553 | `Asystent ma limit zapytań.` | `wizard-plan.js:80` — początek komunikatu limitu (patrz WZ-501). |
| SIM-299 | `Nazwa` / `Kwota mies. (zł)` / `Od wieku` / `Do wieku` / `Po zakończeniu zobowiązania` | `simulator.js:1482-1522` — dynamiczny wiersz zobowiązania w Symulatorze (patrz SIM-226/227). |
| SIM-300 | `Po przekierowaniu uwolniona kwota zwiększa wpłaty w etapie akumulacji po końcu zobowiązania. Bez przekierowania zostaje w budżecie na życie.` | `simulator.js:1524` — tooltip (patrz SIM-228). |

---

## 5. Szybka lista kontrolna przed zwrotką

- Czy każdy wpis z sekcji 4 ma odpowiedź w JSON (także teksty bez zmian)?
- Czy zachowałeś wszystkie `{cfg:...}`, `${...}`, `**...**`, `\n\n`, listy `- ` i znaczniki HTML?
- Czy nie wpisałeś na sztywno stawek, limitów, wieków ani ROI, które w źródle są dynamiczne?
- Czy każdy termin jest zgodny z §2 (zwłaszcza „na rękę” vs „netto”, „etap” vs „faza”, „konto” vs „opakowanie”)?
- Czy usunąłeś żargon z kodu i słowa zakazane (silnik, planner, wrapper, taxable, ŚDTŻ poza słowniczkiem itd.)?
- Czy teksty widoczne są krótkie, a mechanika trafiła do tooltipów?
- Czy nie dodałeś porady inwestycyjnej, prognozy, rankingu ani obietnicy?
- Czy zachowałeś czasowniki w stronie czynnej z właściwym wykonawcą (Ty, ZUS, pracodawca, państwo, plan/Asystent)?
- Czy etykiety `aria-label`/`title`/`placeholder` są krótkie i jednoznaczne?

