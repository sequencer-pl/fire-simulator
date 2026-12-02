# Model i założenia

Ten dokument opisuje, co symulator modeluje, a czego nie. README trzyma tylko
skrót; tutaj są pełne założenia, wyjątki i ograniczenia.

## 1. Wszystko w dzisiejszej sile nabywczej

Silnik przechowuje i pokazuje wyniki w dzisiejszej sile nabywczej (realnie). `ROI` podajesz
**realne (ponad inflacją), brutto — przed podatkiem**. Inflacja nie jest
doliczana do wzrostu kont; wchodzi tylko w:

- nominalną Belkę od zysku (broker, IKE/PPK/PPE przed progami) i mechanikę lokaty,
- erozję gotówki (`ROI = -inflacja`),
- waloryzację ZUS i indeksację kapitału,
- indeksację progów PIT, kwoty wolnej, KUP i progu daniny — domyślnie **1,5%**
  (scenariusz Realne). Bessa obniża ją do 1,0%, hossa ustawia pełną indeksację
  (`None`).

Ryczałt IKZE i skala PIT liczą się od realnych kwot. Podatek od aktywów OKI jest
liczony od realnego salda (uproszczenie).

## 2. ROI realne, brutto, stałe

`ROI` to średnioroczny zwrot **przed** podatkiem od wypłat. Silnik nalicza podatek
według zasad konta (Belka, ryczałt, skala PIT). Wyjątki:

- **lokata** — Belka 19% pobierana co okres; silnik przelicza ROI na nominalne
  brutto i urealnia,
- **OKI** — ROI przed rocznym podatkiem od aktywów (0,85% w 2027; od 2028
  19% stopy NBP),
- **gotówka** — ROI = `-inflacja`,
- **ZUS** — waloryzacja, nie ROI; emerytura netto po 9% składce zdrowotnej.

Przykład: lokata 5% realnie brutto, inflacja 0% → po Belce 19% zostaje 4,05%
realnie. Przy inflacji 2,5% nominalne brutto ≈7,63%, po Belce ≈6,18% nominalnie,
czyli ≈3,59% realnie. Nie ma zmienności rynku: 6% średnio nie znaczy 6% co roku.

## 3. Emerytura ZUS = kapitał ÷ ŚDTŻ(GUS)

Emeryturę liczymy jako zgromadzony kapitał podzielony przez tablicę średniego
dalszego trwania życia. Bazą jest oficjalna tablica GUS 2026; dla emerytury
w późniejszym roku tabela jest wydłużana o `longevity.growth_months_per_year`
(domyślnie **1,5 mies./rok**). To **projekcja**, nie oficjalna tabela na dany rok.

Tablica jest **wspólna dla obu płci** (GUS publikuje jedną; zróżnicowanie usunął
wyrok TK K 1/13). Płeć zmienia jedynie **wiek emerytalny: kobiety 60, mężczyźni
65**. Silnik nie sprawdza warunków stażowych ani nie wyrównuje do emerytury
minimalnej — o tym tylko ostrzega.

## 4. Wiek emerytalny to sugestia

Silnik policzy emeryturę z dowolnego wieku (np. 55), bo „przed 60/65 realnie
świadczenie nie przysługuje” — dostaniesz ostrzeżenie, ale wynik się pojawi.
Traktuj go jako poglądowy.

## 5. Wypłaty przed wiekiem uprawniającym

Wypłaty przed progami kosztują i nie zawsze da się je zamodelować w 100%:

- **IKE przed 60** — Belka 19% od zysku (zamodelowane);
- **IKZE przed 65** — jednorazowe opodatkowanie całości skalą PIT; netto jest
  reinwestowane w konto docelowe (auto: IKE/OIPE do limitu, jeśli są w etapie,
  potem obligacje → lokata → OKI oszczędnościowe → broker → gotówka; **nigdy
  krypto**);
- **PPK przed 60** — środki pracodawcy i dopłaty państwa przepadają, podatek Belki
  od zysku tylko na części pracownika;
- **PPE** — 30% składki podstawowej pracodawcy trafia do ZUS subkonto
  (model księguje to corocznie; moment prawny do potwierdzenia).

## 6. Bufor to wartość końcowa, nie „poduszka”

PMT wylicza wypłatę tak, by na koniec etapu zostało dokładnie `bufor` złotych.
Chcesz zachować kapitał na później → wpisz go w bufor; chcesz przejeść wszystko
→ 0.

## 7. OKI (od 2027 r.)

Zamiast Belki coroczny podatek od wartości aktywów: **0,85% w 2027 r.**, a od
2028 r. **19% stopy referencyjnej NBP** (min. 0,1%, bez górnego limitu) od
średniego stanu ponad **wspólny limit 100 000 zł** dla wszystkich kont OKI,
z czego max 25 000 zł na część oszczędnościową (lokaty/obligacje). Podatek
płacisz niezależnie od zysku lub straty. Wypłaty nie podlegają Belce.

## 8. ZUS w akumulacji

ZUS rośnie przez waloryzację (domyślnie 2%/rok dla kapitału i 1%/rok dla
świadczenia), nie przez ROI — plus składka 19,52% od podstawy do limitu
30× przeciętnego wynagrodzenia. Członkowie OFE mają rozdzielany strumień:
2,92 pkt do OFE (rośnie z ROI), reszta waloryzowana w ZUS.

### B2B (JDG)

Przychód B2B to przychód z faktur (brutto) plus osobne koszty miesięczne.
Na ryczałcie koszty nie zmniejszają podstawy PIT ani progu zdrowotnej —
obniżają tylko gotówkę; na liniowym i skali zmniejszają dochód.

Składka zdrowotna ryczałtu jest liczona narastająco miesiąc po miesiącu
(progi 60 tys. i 300 tys. zł), a do netto trafia jej średnia miesięczna.
50% zapłaconej zdrowotnej odlicza się od przychodu. Model nie rozdziela
FP/FS od składek społecznych — to znane uproszczenie o małym wpływie.

Ulga na start i preferencyjny ZUS są opcjonalne. Nowe plany podają liczbę
pozostałych miesięcy (`b2b_zus_months_left`); model uśrednia podstawę na
horyzoncie akumulacji i potem przechodzi na duży ZUS. Brak tej liczby
(`None`) oznacza stare plany z trybem stałym. Mały ZUS Plus wpisuje się
jako „własną podstawę”; model nie ma osobnego trybu.

Dobrowolne chorobowe (2,45%) jest opcjonalne: obniża gotówkę i podstawę
PIT/zdrowotnej, ale nie zwiększa kapitału emerytalnego ZUS. Kwoty
zdrowotnej na 2027 są projekcją (`health_amounts_projected`).

## 9. Horyzont i długowieczność

Domyślny horyzont Asystenta = oczekiwana długość życia (GUS 2024, wg płci)
powiększona o skumulowany wzrost długowieczności
(`longevity.growth_months_per_year`). To przybliżenie kohortowe: każdy pozostały
rok życia wydłuża się o założoną liczbę miesięcy. Użytkownik może nadpisać
horyzont suwakiem.

## 10. Asystent a Konfiguracja

Globalny config jest bazą scenariusza „Realne”. Bessa i hossa to **delty
względem tej bazy** (inflacja, ROI kont, waloryzacja ZUS), a nie osobne presety.
Jeśli użytkownik zapisał własną konfigurację, scenariusze przesuwają właśnie jej
wartości. Wbudowane presety to tylko `Domyślny 2026` i `Domyślny 2027`.

Pierwsza ręczna zmiana w Konfiguracji przełącza select presetu na „Własna
konfiguracja”, a przywrócenie wszystkich wartości wraca do nazwy presetu.
Konfiguracja jest zapisywana lokalnie (`localStorage`, klucz `fire.config`)
i Asystent używa jej przez `base_config`.

## 11. Scenariusze rynkowe

- **Kryzys / bessa** — słaby rynek przez cały horyzont, nie jednorazowy krach:
  akcje **0% realnie**, fundusze i PPK/PPE **+0,5%**, obligacje **+0,5%**,
  lokaty i OKI oszczędnościowe **0%**, nieruchomość **0%**, ZUS/OFE **+1%**,
  krypto **−8% realnie**. Gotówka traci tyle, ile wynosi inflacja.
- **Realne / bazowe** — globalny default: akcje **3,5% realnie**, fundusze,
  PPK/PPE i OKI inwestycyjne **+3,0%**, krypto **0%**, obligacje **+1,5%**,
  lokaty, OKI oszczędnościowe i nieruchomość **+1,0%**, ZUS/OFE **+3,0%**.
- **Hossa / optymistyczne** — mocniejszy rynek: wyższe ROI akcji, krypto
  i aktywów rynkowych, niższa inflacja i mocniejsza waloryzacja ZUS.

To założenia scenariuszowe, nie prognozy. Przez procent składany „Realne” nie
jest środkiem wypłat — wynik jest bliżej bessy niż hossy.

## 12. Limity wpłat

**2026:** IKE 28 260 zł, IKZE 11 304 zł (16 956 zł samozatrudnieni), OIPE
28 260 zł, składka dodatkowa PPE 42 390 zł, limit 30-krotności ZUS
282 600 zł.

**2027:** IKE i OIPE 30 099 zł, IKZE 12 039,60 zł (18 059,40 zł dla działalności
gospodarczej), PPE — składki dodatkowe 45 148,50 zł, limit 30-krotności ZUS
300 990 zł, duży ZUS B2B 6 019,80 zł. Preset `Domyślny 2027` używa progów PIT
130/150 tys. i stawek 12/24/32%.

Przekroczenie limitu to ostrzeżenie, nie automatyczne obcięcie — dopłaty ponad
limit po prostu „wchodzą” i tracą sens podatkowy.

## 13. Nakładające się etapy

Dla danego konta wygrywa pierwszy etap. Konta nieobsługiwane w danym roku rosną
pasywnie z ostatnim znanym ROI (domyślnie 2%).

## 14. Czego model nie robi

- Nie przewiduje rynku, inflacji, stóp procentowych ani zmian prawa.
- Nie jest Monte Carlo — nie losuje ścieżek zwrotu.
- Nie modeluje psychiki, nieprzewidzianych wydatków ani decyzji życiowych.
- Nie zastępuje doradcy podatkowego ani finansowego.
- Nie gwarantuje, że ZUS, PPK/PPE, IKE/IKZE/OIPE i OKI będą działać tak samo
  za 20–30 lat.
- Nie sprawdza 5-letniego stażu wpłat IKE/IKZE — po 60/65 r.ż. stosuje stawkę
  docelową (0%/10%) także przy późnym starcie oszczędzania.
- Nie modeluje mechanizmów, których wpływ jest mniejszy niż rozrzut założeń
  (ROI, inflacja, horyzont, długowieczność). Prostszy model jest świadomą
  decyzją, nie przeoczeniem: nie liczymy np. prowizji, spreadów ani kosztów
  transakcyjnych, bo nie zmieniają odpowiedzi na pytanie o FIRE. Jeśli
  uproszczenie mogłoby istotnie zmienić wynik, opisujemy je w tym dokumencie,
  zamiast dokładać szczegół.

To model do myślenia „co się stanie, jeśli”, nie do wróżenia.

## 15. Wspólne metryki wyników

Wszystkie ekrany liczą te same metryki w `app/simulation/summary.py`:

- **Łączna korzyść netto** = suma wypłat netto + majątek końcowy netto po
  podatku wyjścia. To metryka porównawcza (Porównywarka), a nie „gotówka na
  rękę”. W Asystencie pokazujemy ją jako osobną sumę wypłat i majątek końcowy.
- **Suma wypłat z portfela** = wypłaty netto z kont prywatnych (bez ZUS) w
  horyzoncie.
- **Średni/Minimalny dochód netto** = łączny miesięczny dochód z planu:
  portfel, ZUS i ewentualna praca, **przed** zobowiązaniami czasowymi.
  To jest X, od którego odejmujemy kredyt, alimenty, czynsz itd.
- **Średni/Minimalny budżet na życie** = to, co zostaje z X po opłaceniu
  aktywnych zobowiązań czasowych w danym roku. To cel Asystenta na ścieżkach
  2 i 3. Uwzględniamy wszystkie lata okna realizacji, także te bez wypłaty.
  Minimum może pokazać 0, uczciwie sygnalizując wyczerpanie portfela.
- **Średnia/Minimalna wypłata z portfela** = tylko wypłaty z portfela i ZUS,
  bez części etatu i bez zobowiązań.
- **Zobowiązania czasowe** to lista `TemporaryObligation` (nazwa, kwota,
  wiek start/koniec, przekierowanie na oszczędności). Są dodatkowym kosztem
  poza budżetem: przed FIRE finansuje je pensja, ale nie zmieniają
  zadeklarowanej wpłaty — ograniczają budżet konsumpcyjny; po FIRE zwiększają
  wypłatę z portfela. Planner dzieli realizację na granicach zobowiązań i ustawia
  osobny cel brutto dla segmentu; segmenty zachowują `origin_stage_id`, więc
  prezentacja może pokazać pierwotny, logiczny etap. Limit 20 etapów dotyczy
  etapów logicznych, nie technicznych segmentów solvera. Jeśli zobowiązanie
  kończy się przed realizacją i ma włączone przekierowanie, planner dodaje
  etap akumulacji z uwolnioną kwotą. Wszystkie metryki liczy `summary.py`;
  front i eksport czytają gotowe wartości.
- **ZUS mies.** = miesięczna emerytura ZUS na koniec horyzontu.
- **Podatki i składki** = podatki plus składka zdrowotna ZUS w horyzoncie.
- **Efektywność podatkowa** = wypłaty netto / (wypłaty netto + podatki +
  składka zdrowotna), maksymalnie 100%.
- **Mnożnik kapitału** = łączna korzyść netto / (kapitał początkowy + wpłaty
  własne). Wpłaty własne liczymy tylko w etapach akumulacji; obejmują też
  dopłaty do gotówki, ale nie składki ZUS.
- **Majątek** (szczyt, koniec, brutto) obejmuje wszystkie salda, w tym ZUS.
  **Majątek końcowy netto** to wartość po podatku od likwidacji kont.
