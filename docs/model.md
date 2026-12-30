# Model i założenia

Co symulator modeluje, jak i czego świadomie nie robi. README trzyma tylko
skrót. Liczby (stawki, limity, ROI) żyją w `app/simulation/config.py`; tutaj
opisujemy reguły i wzory, a konkretne wartości podajemy tylko jako przykład
albo tam, gdzie wynikają wprost z ustawy.

Przy każdej regule prawnej podajemy źródło. Wartości z projektów ustaw albo
prognoz są oznaczone jako projekcja.

## 1. Wszystko w dzisiejszej sile nabywczej

Silnik liczy i pokazuje wyniki realnie (w dzisiejszych złotych). `ROI` podajesz
**realne (ponad inflacją), brutto, przed podatkiem**. Inflacja nie jest
doliczana do wzrostu kont; wchodzi tylko w:

- nominalną Belkę od zysku (broker, obligacje, IKE/PPK/PPE przed progami)
  i mechanikę lokaty — podatek od nominalnego zysku jest realnym kosztem
  inflacji,
- erozję gotówki (`ROI = -inflacja`),
- waloryzację ZUS,
- realną wartość progów PIT, kwoty wolnej, KUP i progu daniny
  (`threshold_indexation`, §10).

Ryczałt IKZE i skala PIT liczą się od realnych kwot. Podatek od aktywów OKI
liczymy od realnego salda (uproszczenie).

## 2. ROI realne, brutto, stałe

`ROI` to średnioroczny zwrot **przed** podatkiem. Silnik nalicza podatek według
zasad konta (`AccountRules`):

- **od wypłat** — Belka od zysku (broker, obligacje, krypto), ryczałt IKZE,
  skala PIT (ZUS, IKZE przed 65),
- **periodycznie** — lokata: Belka pobierana co okres; silnik przelicza ROI na
  nominalne brutto i urealnia,
- **od aktywów** — OKI (§7),
- **od czynszu** — nieruchomość: ryczałt od przychodów z najmu prywatnego,
  stawka niższa do rocznego progu przychodu, wyższa od nadwyżki (ustawa
  z 20.11.1998 o zryczałtowanym podatku dochodowym; stawki i próg:
  `rental_lump_threshold`, `rental_lump_rate_*` w configu). Próg liczymy na
  osobę — podwojenie limitu przy opodatkowaniu całości przez jednego
  z małżonków pomijamy,
- **gotówka** — ROI = `-inflacja`.

Przykład lokaty: 5% realnie brutto, inflacja 2,5% → nominalnie ≈7,63%, po Belce
≈6,18%, realnie ≈3,59%. Przy inflacji 0% zostaje 4,05%.

Model jest deterministyczny: 6% średnio znaczy 6% co roku. Konsekwencje
opisuje §14.

**ROI po opłatach.** Model nie liczy opłat za zarządzanie (TER), prowizji ani
spreadów walutowych, więc ROI podajesz już po nich. Domyślne wartości są
celowo ostrożne — lepiej, żeby wynik pozytywnie zaskoczył:

- akcje leżą poniżej długoterminowej historii światowych rynków (UBS Global
  Investment Returns Yearbook 2026): dzisiejsze wyceny obniżają prognozy
  instytucji na kolejne dekady, a zwrot inwestora liczącego w złotych obniża
  realne umacnianie się PLN,
- fundusze (IKE/IKZE/OIPE funduszowe) są niżej niż maklerskie ETF-y przez
  wyższe opłaty; PPK i PPE także przez malejący z wiekiem udział akcji,
- lokaty, OKI oszczędnościowe i rodzaj oszczędnościowy zakładają średnie
  oprocentowanie, nie promocje; obligacje zostawiają zapas na obniżkę marży
  obligacji indeksowanych,
- nieruchomość rośnie wolno, bo czynsz w modelu nie uwzględnia pustostanów
  ani remontów, a budynek się starzeje,
- inflacja jest nieco powyżej celu NBP, bo w tym modelu wyższa inflacja
  działa ostrożnie (Belka od nominalnego zysku, realnie malejące progi PIT).

Pomiar (grudzień 2026, 3 profile, Asystent ścieżka 1, sugerowany podział
wpłat): ROI akcji −0,5 pp obniża maksymalny budżet o 7–8%; cały pakiet
ostrożniejszych założeń (akcje, fundusze, PPK, lokaty, inflacja, waloryzacja
ZUS) o 11–13%, a emeryturę ZUS na koniec horyzontu o 21–24%.

## 3. Emerytura ZUS = kapitał ÷ ŚDTŻ

Emerytura to zgromadzony kapitał (konto i subkonto łącznie) podzielony przez
średnie dalsze trwanie życia (ŚDTŻ) z tablicy GUS. Bazą jest tablica GUS 2026
(`app/simulation/tablica_sdtz.py`); dla emerytury w późniejszym roku tablica jest
wydłużana o `longevity.growth_months_per_year`. To **projekcja**, nie oficjalna
tablica.

Tablica jest wspólna dla obu płci (GUS publikuje jedną). Płeć zmienia jedynie
powszechny wiek emerytalny. Silnik nie sprawdza warunków stażowych ani nie
wyrównuje do emerytury minimalnej — tylko ostrzega.

Emerytura netto = brutto − PIT wg skali − 9% składki zdrowotnej (bez odliczenia).

## 4. Wiek emerytalny ZUS

Asystent i planner nie pozwalają rozpocząć powszechnej emerytury ZUS przed
ustawowym wiekiem emerytalnym (60 lat dla kobiet, 65 dla mężczyzn — wartości
z `zus.retirement_age_f` / `zus.retirement_age_m`). Odroczenie jest dozwolone.
Wcześniejszy FIRE oznacza finansowanie luki z portfela do wieku emerytalnego.

Silnik nadal policzy scenariusz z wcześniejszym startem ZUS — z ostrzeżeniem,
bo realnie świadczenie wcześniej nie przysługuje; taki wynik jest poglądowy.
Model nie sprawdza warunków wcześniejszych świadczeń (np. pomostowych,
nauczycielskich, górniczych) ani stażu.

## 5. Wypłaty przed wiekiem uprawniającym

- **IKE / OIPE przed 60** — Belka od zysku.
- **IKZE przed 65** — zwrot: cała kwota opodatkowana skalą PIT w roku zwrotu.
  Netto jest reinwestowane w konto docelowe `ikze_refund_target` (auto:
  IKE/OIPE do limitu, jeśli są w etapie → obligacje → lokata → OKI
  oszczędnościowe → broker → gotówka; **nigdy krypto**).
- **PPK przed 60** — zwrot (ustawa o PPK; potwierdź artykuł przy zmianach): dopłaty państwa (powitalna
  i roczne) wracają do Funduszu Pracy, **30% środków z wpłat pracodawcy trafia
  na konto w ZUS** (jeśli ZUS jest w planie; inaczej znika z portfela), reszta
  zostaje u uczestnika z Belką od zysku. Model dzieli saldo proporcjonalnie
  do wpłat (wszystkie części rosną tym samym ROI).
- **PPE przed 60** — ustawowo wypłata przed 60 r.ż. jest możliwa tylko
  w wyjątkowych sytuacjach. Model pozwala na nią z Belką od zysku, żeby nie
  blokować planu; traktuj to jako przybliżenie. Przekazanie 30% składek
  podstawowych do ZUS dotyczy tylko zwrotu przy likwidacji programu (ustawa
  o PPE) i nie jest modelowane.

**Kolejność przy stałym celu wypłat** (Asystent): najpierw konta dostępne bez
kary, potem IKE i OIPE przed progiem, potem PPK i PPE przed progiem, na końcu
IKZE przed 65. PPK/PPE idą po IKE/OIPE, bo ich zwrot kosztuje więcej niż Belka
od zysku (dopłaty i 30% od pracodawcy). Zwrot PPK następuje dopiero wtedy, gdy
konta wcześniejszych grup nie pokrywają rocznej wypłaty. W ramach grupy
wypłata idzie proporcjonalnie do sald.

PPK, PPE, IKE i OIPE po 60 r.ż. oraz IKZE po 65 r.ż. — stawki docelowe z configu.
Model nie sprawdza 5-letniego stażu wpłat IKE/IKZE ani warunku rozłożenia
wypłaty PPK na raty.

## 6. Bufor to wartość końcowa, nie „poduszka”

W Symulatorze (tryb PMT) wypłata jest liczona tak, by na koniec etapu zostało
dokładnie `bufor` złotych. W Asystencie odpowiada temu **spadek** — minimalny
majątek netto na koniec horyzontu. `withdrawal_target_gross_monthly > 0` w etapie realizacji bez ZUS
wybiera tryb stałego celu (etapy z Asystenta), `0` — annuitetyzację do `buffer`. W Symulatorze cel jest
widoczny w polu „Cel wypłaty (zł/mies.)” w etapie bez ZUS, więc tryb wypłaty nie jest ukryty dla użytkownika.

Na ścieżkach 2 i 3 spadek to próg osiągalności odpowiedzi (oszczędności/wiek FIRE), a
nie instrukcja wydania majątku: wypłaty są dobrane do budżetu, niewydana nadwyżka
zostaje na kontach i rośnie wraz z rynkiem. Najwyższy stały budżet w rozwiązanym
wieku zwraca `affordable_monthly` (ścieżka 3).

## 7. OKI (od 2027 r.)

Ustawa o osobistych kontach inwestycyjnych (Dz.U. 2026 poz. 1098):

- zamiast Belki roczny **podatek od wartości aktywów** od średniego stanu ponad
  wspólny limit zwolnienia dla wszystkich OKI podatnika; w limicie mieści się
  mniejszy limit dla aktywów oszczędnościowych (lokaty, obligacje),
- stawka: w 2027 r. ustawowo stała; od 2028 r. 19% stopy referencyjnej NBP
  z 31 października roku poprzedniego, nie mniej niż 0,1%,
- podatek płacisz niezależnie od zysku lub straty; wypłaty nie podlegają Belce.

Model przyjmuje stopę referencyjną NBP jako stałą na cały horyzont
(`oki_nbp_reference_rate`, edytowalna w Konfiguracji). Limity zwolnienia są
stałe realnie (ustawowo waloryzowane od 2030 r.). Sugestia alokacji uwzględnia
istniejące saldo OKI.

## 8. ZUS i składki w akumulacji

Kapitał ZUS rośnie przez **waloryzację** (`zus.contribution_indexation`, realnie),
nie przez ROI, plus składka emerytalna od podstawy do rocznego limitu
30-krotności. Członkowie OFE mają osobny strumień do OFE, który rośnie z ROI
konta `zus` (to jedyne zastosowanie ROI tego konta). Model nie rozróżnia konta
i subkonta ZUS ani suwaka OFE — łączny wpływ jest poniżej rozrzutu założeń.

Po przejściu na emeryturę świadczenie jest waloryzowane
`zus.pension_indexation` (realnie).

Ustawowo emerytura rośnie co roku o średnioroczną inflację (dla gospodarstw
emerytów) zwiększoną o co najmniej 20% realnego wzrostu przeciętnego
wynagrodzenia (art. 89 ustawy z 17.12.1998 o emeryturach i rentach z FUS).
Domyślna realna waloryzacja świadczeń leży blisko tego minimum, a scenariusz
bessy nie schodzi poniżej zera realnie. Waloryzacja kapitału w ZUS zależy od
inflacji i wzrostu sumy składek; domyślnie jest niższa niż w ostatnich latach,
bo kurczy się liczba pracujących.

### B2B (JDG)

Przychód B2B to przychód z faktur plus osobne koszty miesięczne. Przychód
podajemy bez VAT (art. 14 ust. 1 ustawy o PIT); przedsiębiorca zwolniony z VAT
wpisuje kwotę z faktury. Na ryczałcie koszty nie zmniejszają podstawy PIT ani
progu zdrowotnej — obniżają tylko gotówkę; na liniowym i skali zmniejszają
dochód.

Składka zdrowotna ryczałtu jest liczona narastająco miesiąc po miesiącu według
progów przychodu, a do netto trafia jej średnia miesięczna. 50% zapłaconej
zdrowotnej odlicza się od przychodu. Model nie rozdziela FP/FS od składek
społecznych — znane uproszczenie o małym wpływie.

Ulga na start (6 miesięcy bez składek społecznych, art. 18 ustawy Prawo
przedsiębiorców) i preferencyjny ZUS (kolejne 24 miesiące) są opcjonalne. Plany podają liczbę
pozostałych miesięcy (`b2b_zus_months_left`); model uśrednia podstawę na
horyzoncie akumulacji, a potem przechodzi na duży ZUS. Mały ZUS Plus wpisuje
się jako własną podstawę. Dobrowolne chorobowe obniża gotówkę i podstawę
PIT/zdrowotnej, ale nie buduje kapitału ZUS. Kwoty zdrowotnej, których GUS
jeszcze nie ogłosił, są projekcją (`health_amounts_projected`).

## 9. Horyzont planu i długowieczność

Domyślny horyzont Asystenta to **wiek, którego dożywa 25% osób** w wieku
i płci użytkownika (`longevity.plan_survival_probability`). Plan wydający
portfel do zera w wieku równym średniej długości życia zostawiałby bez
oszczędności mniej więcej co drugą osobę.

Wyliczenie (`app/simulation/longevity.py`):

1. dalsze trwanie życia z tablicy GUS 2024 wg płci,
2. powiększone o wzrost długowieczności: każdy pozostały rok wydłuża się
   o `longevity.growth_months_per_year` miesięcy (przybliżenie kohortowe),
3. rozkład przeżycia Gompertza ze stałym nachyleniem dla płci, dopasowany do
   tej wartości; horyzont to wiek, w którym przeżycie spada do zadanego odsetka.

Nachylenie dobrano tak, żeby model odtwarzał typowe w Polsce dożycie 90 lat
przez 65-latka. Użytkownik może nadpisać horyzont suwakiem. Po horyzoncie
emerytura ZUS jest nadal wypłacana (wykresy dorysowują ją do 100 r.ż.), ale
metryki kończą się na horyzoncie.

## 10. Konfiguracja, presety i indeksacja progów

Globalny config (`localStorage`, klucz `fire.config`) jest bazą scenariusza
„Realne”; Asystent używa go przez `base_config`. Wbudowane presety to tylko
`Domyślny 2026` i `Domyślny 2027`. Preset 2027 podnosi limity IKE/IKZE/OIPE/PPE
i limit podstawy ZUS do wartości ogłoszonych na 2027 r., ale **zostawia skalę
PIT z 2026 r.**: projekt UD458 (12/24/32%, progi 130/150 tys. zł, danina 5%)
został zawetowany 27.11.2026 i nie został opublikowany. Pola `threshold2` i
`rate_middle` pozostają w configu dla ręcznych wariantów.

Domyślny jest najnowszy wbudowany preset nie późniejszy niż bieżący rok
(`default_preset_year`), a plan startuje w bieżącym roku (`current_year`),
niezależnie od roku presetu. Gdy stawki i limity są z wcześniejszego roku niż
bieżący, plan pokazuje ostrzeżenie. Konfiguracja i stopka landingu podają
miesiąc ostatniego przeglądu przepisów (`LEGAL_REVIEW_LABEL`, §21).

`threshold_indexation` to nominalna roczna indeksacja kwoty wolnej, progów PIT, KUP
i progu daniny: `None` = równa inflacji (progi stałe realnie), `0.0` = progi
zamrożone nominalnie (realnie maleją o inflację). Domyślna wartość jest niższa
od inflacji, bo w historii PIT progi przez lata stały nominalnie. To założenie
o polityce fiskalnej — **scenariusze rynkowe go nie zmieniają**; realna
wartość progów zależy jednak od inflacji scenariusza.

Pierwsza ręczna zmiana w Konfiguracji przełącza select presetu na „Własna
konfiguracja”; przywrócenie wszystkich wartości wraca do nazwy presetu.

## 11. Scenariusze rynkowe

„Realne” to globalny config. **Bessa** i **hossa** to delty względem niego
(`TaxConfig.scenarios`): inflacja, ROI kont i rodzajów inwestycji we
wrapperach, waloryzacja ZUS. Jeśli użytkownik zapisał własną konfigurację,
scenariusze przesuwają jej wartości.

- **Kryzys / bessa** — słaby rynek przez cały horyzont, nie jednorazowy krach:
  akcje około zera realnie, wyższa inflacja, słabsza waloryzacja ZUS
  (emerytury nie poniżej inflacji, §8).
- **Realne / bazowe** — ostrożne, długoterminowe założenia.
- **Hossa / optymistyczne** — mocniejszy rynek, niższa inflacja, mocniejsza
  waloryzacja ZUS.

To założenia, nie prognozy. Przez procent składany „Realne” nie jest środkiem
wypłat — wynik leży bliżej bessy niż hossy.

**Scenariusze w Symulatorze** (`app/simulation/scenarios.py`,
`/api/simulate?scenario=…&crash=…`). Ta sama reguła co w Asystencie, ale
nakładana na gotowy plan: ROI każdego konta przesuwa się o deltę scenariusza
(IKE/IKZE/OIPE — o deltę rodzaju inwestycji z pierwszego etapu konta),
inflacja i waloryzacja ZUS o delty configu; własna inflacja planu przesuwa się
razem z nią. Gotówka zostaje przy ROI = −inflacja scenariusza. Etapy i wpłaty
się nie zmieniają; wypłaty etapów realizacji liczą się od nowa, jak zawsze
w Symulatorze (PMT do bufora). Każdy wariant to jedna symulacja, liczona
dopiero przy wyborze — bez dodatkowego kosztu dla domyślnego widoku.

Warianty scenariuszy opuszczają planer w formie bazowej: ROI etapów i config nie zawierają delt
scenariusza, a cele wypłat i wiek FIRE zostają rozwiązane. Pole `scenario` w odpowiedzi (i w pliku
`.sim.json`) to domyślny chip przy wczytywaniu — replay zawsze przechodzi przez
`scenario_input(input, scenario)`, więc Asystent, Porównywarka i Symulator pokazują te same liczby.

## 12. Limity wpłat

Limity roczne wynikają z prognozowanego przeciętnego wynagrodzenia z ustawy
budżetowej: IKE i OIPE 3×, IKZE 1,2× (działalność 1,8×), składka dodatkowa PPE
4,5×, roczna podstawa składek emerytalno-rentowych 30×. Wartości na dany rok są
w presetach w `config.py`.

Przekroczenie limitu to ostrzeżenie, nie automatyczne obcięcie — nadwyżka po
prostu wchodzi na konto i traci sens podatkowy. Limity są stałe realnie.

## 13. Nakładające się etapy

Dla danego konta wygrywa pierwszy etap. Konta nieobsługiwane w danym roku rosną
pasywnie z ostatnim znanym ROI (domyślnie `DEFAULT_ROI`).

## 14. Czego model nie robi

- **Ryzyko sekwencji jest na żądanie (§19).** Domyślnie plan liczy się przy
  stałym ROI; krach na starcie FIRE włącza przełącznik w wynikach Asystenta
  i Symulatora, a dowolne zdarzenia — lista zdarzeń w Symulatorze.
- Nie przewiduje rynku, inflacji, stóp procentowych ani zmian prawa.
- Nie jest Monte Carlo.
- Nie modeluje psychiki, nieprzewidzianych wydatków ani decyzji życiowych.
- Nie sprawdza 5-letniego stażu wpłat IKE/IKZE.
- Nie liczy prowizji, spreadów ani kosztów transakcyjnych — ROI podajesz po
  nich (§2).
- Nie gwarantuje, że ZUS, PPK/PPE, IKE/IKZE/OIPE i OKI będą działać tak samo
  za 20–30 lat.

Zasada: mechanizmy o wpływie mniejszym niż rozrzut założeń (ROI, inflacja,
horyzont, długowieczność) pomijamy świadomie i opisujemy tutaj, zamiast
dokładać szczegół.

## 15. Wspólne metryki wyników

Wszystkie ekrany biorą metryki z `app/simulation/summary.py` (`ResultSummary`):

- **Łączna korzyść netto** = suma wypłat netto + majątek końcowy netto po
  podatku od likwidacji. Metryka porównawcza (Porównywarka), nie „gotówka na
  rękę”.
- **Suma wypłat z portfela** = wypłaty netto z kont prywatnych (bez ZUS)
  w horyzoncie.
- **Średni/Minimalny dochód netto** = miesięczny dochód z planu: portfel, ZUS
  i ewentualna praca, **przed** zobowiązaniami czasowymi.
- **Średni/Minimalny budżet na życie** = dochód netto minus aktywne
  zobowiązania czasowe w danym roku; cel Asystenta na ścieżkach 2 i 3. Liczymy
  wszystkie lata okna realizacji, także bez wypłaty, więc minimum może
  pokazać 0 przy wyczerpaniu portfela.
- **Średnia/Minimalna wypłata z portfela** = wypłaty z portfela i ZUS, bez
  części etatu i bez zobowiązań.
- **ZUS mies.** = miesięczna emerytura ZUS na koniec horyzontu.
- **Podatki i składki** = podatki plus składka zdrowotna w horyzoncie.
- **Efektywność podatkowa** = wypłaty netto / (wypłaty netto + podatki +
  zdrowotna), maks. 100%.
- **Mnożnik kapitału** = łączna korzyść netto / (kapitał początkowy + wpłaty
  własne). Wpłaty własne liczymy tylko w akumulacji; obejmują dopłaty do
  gotówki, ale nie składki ZUS.
- **Mnożnik portfela** (kafel „Wpłaty a wypłaty”) = (wypłaty netto z portfela
  + majątek końcowy netto) / (kapitał początkowy + wpłaty własne). Bez ZUS,
  więc mówi, ile na rękę daje każda wpłacona złotówka; dopłaty pracodawcy
  i państwa do PPK oraz ulga IKZE go zwiększają.
- **Majątek szczytowy** = najwyższa suma sald kont prywatnych (początek lub
  koniec roku), bez kapitału ZUS i OFE — tak jak kolumna „Majątek” w tabeli.
  Kapitału ZUS nie da się wypłacić, więc nie jest majątkiem do wydania.
  **Majątek końcowy netto** to wartość po podatku od likwidacji kont.

**Wyczerpanie prywatnego portfela (`depletion_age`, `budget_after_depletion_monthly`)** — nie mylimy go z
`met` budżetowym. `depletion_age` to pierwszy rok okna realizacji z portfelem prywatnym wydawalnym (bez ZUS,
OFE i nieruchomości) poniższym niż `DEPLETED_BELOW` na początek roku; portfel wydany do zera dopiero na koniec
ostatniego roku nie jest flagowany. Planer pokazuje wtedy ostrzeżenie (także w Symulatorze i Porównywarce)
oraz budżet po wyczerpaniu, a fazę „Emerytura + dopłata” dzieli na granicy wyczerpania zamiast uśredniać
lata ZUS do horyzontu. Test krachu (`planner/crash.py`) korzysta z tej samej definicji.

## 16. Zobowiązania czasowe

Lista `TemporaryObligation` (nazwa, kwota, wiek start/koniec, przekierowanie
na oszczędności). To koszt poza budżetem na życie:

- przed FIRE finansuje je pensja — nie zmieniają zadeklarowanej wpłaty,
  ograniczają budżet konsumpcyjny,
- po FIRE zwiększają wypłatę z portfela.

Planner dzieli realizację na granicach zobowiązań i na wieku uprawniającym kont
etapu (`min_withdrawal_age`, np. IKE/OIPE/PPK/PPE i IKZE) i ustawia osobny cel
brutto dla każdego segmentu. Dzięki temu budżet netto nie skacze, gdy znika
podatek od wypłat. W segmencie budżet może się jeszcze lekko wahać przy
przejściu z jednego konta na inne (inny udział zysku pod Belką); wiąże
najsłabszy rok. Gdy cel zmusza portfel do wyczerpania przed końcem segmentu, minimum wypada w latach
na samym ZUS/pracy i nie jest miarą doboru stawki: solver schodzi wtedy z celem w dół i przy zatrzymaniu
zostawia najlepszy dotychczasowy niebankrutujący punkt. `_solve_stage_targets` zapisuje wyliczone cele
w `data.stages`. Pomiar (grudzień 2026, 7 profili, ścieżka 1): minimalny budżet
+0…+2,5%. Segmenty techniczne dziedziczą `origin_stage_id`; fazy,
Gantt i podsumowania grupują je z powrotem po etapie logicznym. Limit etapów
dotyczy etapów logicznych. Jeśli zobowiązanie z przekierowaniem kończy się
przed realizacją, planner dodaje etap akumulacji z uwolnioną kwotą;
`redirects_applied` pilnuje, żeby Symulator nie doliczył jej drugi raz.

## 17. Polityki wypłat i IKZE

Asystent porównuje `defer_tier` (odroczenie IKZE do 65) z `early_tier`
(wcześniejszy zwrot) i wybiera wariant o najwyższej wartości netto
(`total_withdrawn + final_wealth_net`). Warianty kolejności według ROI
albo kosztu podatkowego usunęliśmy: zmieniały wynik o mniej niż 1,5%, a mnożyły
symulacje przez scenariusze. Ulga IKZE obniża podatek w roku wpłaty.

## 18. Opakowania i profile ryzyka

IKE/IKZE/OIPE to opakowanie podatkowe; **rodzaj inwestycji** w środku
(maklerskie, funduszowe, oszczędnościowe) ustala ROI i klasę ryzyka. OIPE jest
domyślnie tylko funduszowe: to zarządzany produkt PEPP, a nie rachunek
maklerski, więc domyślne ROI i zmiany scenariuszowe idą dla niego jak dla
funduszy. Profile ryzyka ograniczają **nowe wpłaty**, nie istniejący portfel.

Tryb „Asystent dobierze” działa na każdej ścieżce: podział nowych wpłat
wynika z profilu ryzyka. Przy pustych `allocations` `plan()` liczy podział sugestią
`suggest_allocation_plan` raz dla planu (ścieżka 2: dla puli referencyjnej
`max(12 000, 12·cel)`) i trzyma stałe udziały w solverze; ręczny podział idzie bez zmian
do `_resolve_allocation`. Limity IKE/IKZE/OIPE przycinają wpłaty do rocznych
limitów, a w trybie ręcznym na ścieżce 2 suwaki procentowe też są przycinane do
limitu i nie liczą nadwyżki jako zajętej puli — reszta zostaje do przydzielenia.
Profile Rynkowy i Dynamiczny nie mają twardego limitu jednego konta rynkowego
(`max_single_taxable = 100%`: nadwyżka po IKE/IKZE/OIPE trafia najpierw do OKI
do limitu zwolnienia, a potem do brokera, nie do gotówki). W trybie
„Asystent dobierze” nadwyżka z limitów IKE/IKZE/OIPE też trafia do kont bez
limitu (OKI do limitu zwolnienia, potem konto z kolejności profilu, np. broker),
a nie do gotówki; gotówka zostaje tylko wtedy, gdy nie ma takiego konta. Własny limit poniżej
100% w Konfiguracji nadal może zepchnąć nadwyżkę do gotówki. IKZE wypełnia się przed IKE i OIPE, gdy ulga
z PIT przebija ryczałt na wyjściu (`IKZE_BREAKEVEN_RATE`), także przy dużej
puli; inaczej IKZE dostaje tylko resztę. Przy bardzo wczesnym FIRE i niskiej
stawce PIT wcześniejszy zwrot IKZE wg skali może kosztować ok. 2% budżetu —
poniżej rozrzutu założeń, więc reguła zostaje jedna. Tylko na ścieżce 1 Asystent sprawdza też późniejsze
starty ZUS (`optimizer.py`), bo tam wynikiem jest budżet, który ten wybór
zmienia. Na ścieżkach 2 i 3 wiek ZUS to odpowiedź z kroku „ZUS i OFE”.

Na ścieżce 3 wiek FIRE to pełne lata, więc przy celu budżetu część kapitału
zostaje na koniec planu. Dla głównego wariantu (bez krachu) Asystent liczy
też najwyższy stały budżet w tym samym wieku (`affordable_monthly`,
dokładność 10 zł, ok. 0,3–0,5 s na plan). Pomiar na profilu z FIRE w 50 r.ż.
i ZUS od 70: cel 7000 zł, możliwe ok. 7570 zł; ok. 640 tys. zł zostawało
na koniec. Budżet możliwy liczymy na kopii gotowego planu — nie zmienia zapisanych celów wypłaty planu bazowego, więc
`input` odtwarza dokładnie `projection` i `summary`. Wymagane są testy porównujące `simulate(r.input)`
z metrykami zwróconymi przez `plan` (także per scenariusz).

## 19. Zdarzenia i test krachu

Stałe ROI pomija najważniejsze ryzyko wczesnej emerytury: zły rynek w
pierwszych latach wypłat. Asystent celuje w wydanie portfela dokładnie do
spadku na koniec horyzontu, więc plan nie ma zapasu na zły start. Do tego
dochodzą jednorazowe kwoty (leczenie, remont, dziedziczenie), których nie da
się wyrazić etapem ani zobowiązaniem.

**Zdarzenia** (`SimulationInput.events`, do 20). Pod spodem są tylko dwa
mechanizmy; przyczyna (krach, choroba, dziedziczenie) to nazwa wpisana przez
użytkownika, nie osobny typ.

- **Zmiana rynku** (`MarketEvent`, silnik: `_apply_market_events`). Na
  początku roku salda aktywów rynkowych mnożą się przez `1 + change`
  (krypto: `change × high_risk_multiplier`). Przez kolejne `recovery_years`
  lat zmiana się odwraca, aż bez wypłat saldo wróci na ścieżkę bez zdarzenia;
  średni zwrot się nie zmienia, zmienia się kolejność. `recovery_years = 0` to
  zmiana trwała. Lokaty, obligacje, gotówka, ZUS, nieruchomość i wrappery
  z `vehicle = savings` się nie zmieniają. Koszt nabycia zostaje, więc Belka
  i podatek OKI same reagują na zmianę cen.
- **Wydatek lub wpływ** (`CashEvent`, `_apply_cash_events`). Kwota w
  dzisiejszych złotych na początku roku. Wydatek jest netto: pokrywają go
  najpierw konta z najniższym krańcowym podatkiem od wypłaty, przy remisie
  zwykłe przed IKE/OIPE/OKI; podatek liczy `apply_tax` (także koszt
  nabycia i Belka od nominalnego zysku). Wydatku nie pokrywają ZUS,
  nieruchomość, IKZE, PPK i PPE — częściowa wypłata ma tam własne reguły.
  Wpływ trafia na pierwsze płynne konto etapu (albo gotówkę) jako koszt
  nabycia. Przepływ i jego podatek są w `YearResult.event_flow`/`event_tax`,
  poza budżetem na życie.
- **Koszt miesięczny przez okres** to dotychczasowe zobowiązanie czasowe
  (§16). W Symulatorze jest kartą zdarzenia na liście etapów, w danych
  zostaje osobnym polem `obligations`, bo ma logikę plannera (podział etapów,
  przekierowanie na oszczędności).

**Test krachu w Asystencie** (`WizardAnswers.crash_at_fire`,
`TaxConfig.crash`). Plan z krachem w pierwszym roku realizacji (start FIRE,
przy Bariście — start częściowego FIRE) liczymy dla trzech scenariuszy jednym
zapytaniem, dociąganym w tle zaraz po wyświetleniu wyniku; przełącznik
w wynikach tylko podmienia widok. Krach działa na początku roku, przed
wcześniejszym zwrotem IKZE i przeniesieniem do bezpiecznych kont, więc trafia
w IKZE przed transferem. Krach rok przed FIRE byłby łagodniejszy (zakupy po
niskich cenach i odrabianie przed pierwszą wypłatą), dlatego go nie stosujemy. Krach wchodzi przed solverem, więc odpowiedź jest na to
samo pytanie: niższa wypłata (ścieżka 1), wyższe oszczędności (2) albo
późniejszy wiek FIRE (3). Osobno, dla każdego scenariusza, liczymy jedną
symulację gotowego planu z krachem (`planner/crash.py`): co się stanie, jeśli
nic w planie nie zmienisz.

**Test krachu w Symulatorze** dokłada to samo zdarzenie
(`scenarios.crash_at_fire_event`) do planu w wybranym scenariuszu, w pierwszym
roku realizacji. Nie ma solvera, więc krach pokazuje skutek dla gotowego planu:
wypłaty PMT liczone od niższego salda. Nagłówek wyniku podaje różnicę budżetu
względem tego samego scenariusza bez krachu.

**Ablacja** (grudzień 2026, 3 profile: FIRE 45 z akcjami, FIRE 55 z buforem
obligacji, Barista 48→58; ścieżka 1):

| Zmiana | Maks. wypłata | Plan bez zmian po szoku |
| --- | --- | --- |
| krach −30%, 5 lat | −2…−5% | portfel kończy się 1–12 lat przed horyzontem |
| krach −40%, 5 lat | −2…−7% | podobnie |
| krach −30%, 10 lat | −3…−8% | do 17 lat przed horyzontem |
| ROI −0,5 pp | −6…−7% | 6–15 lat przed horyzontem |

Wpływ krachu na wypłatę jest rzędu ROI ±0,5 pp, czyli szumu założeń (AGENTS
§5), dlatego krach nie jest domyślnym widokiem. Koszt: każdy plan Asystenta
liczy się na serwerze mniej więcej dwa razy (ścieżka 1: ok. 2,4 s + 3,8 s;
z osobnym limitem zapytań `wizard_crash`). Widoczny efekt jest
gdzie indziej: plan „na styk” po złym starcie kończy się przed horyzontem,
a potem budżet spada mniej więcej o połowę. Najbardziej wrażliwe jest
wczesne FIRE z dużym udziałem akcji; bezpieczna część portfela i częściowe
FIRE wyraźnie łagodzą efekt. Jednorazowe wydatki i wpływy modelujemy, bo są
decyzją użytkownika (AGENTS §5, p. 2) i nie są marginalne: przy profilu FIRE 45
(szczyt majątku ok. 1,9 mln zł, wypłata PMT) wydatek 100 tys. zł obniża sumę
wypłat o 5–6%, tyle co ROI −0,5 pp, a wpływ 250 tys. zł podnosi ją o ok. 10%.

## 20. Składka zdrowotna po FIRE

Kto nie pracuje, nie prowadzi firmy i nie pobiera emerytury, nie ma tytułu
do obowiązkowego ubezpieczenia zdrowotnego. Dochody z kapitału i prywatny
najem go nie dają. Ubezpieczenie w NFZ zapewnia wtedy umowa dobrowolna
(ustawa z 27.08.2004 o świadczeniach opieki zdrowotnej finansowanych ze
środków publicznych, tekst jednolity Dz.U. 2025 poz. 1461):

- art. 68 ust. 1 — dobrowolnie może się ubezpieczyć osoba niewymieniona
  w art. 66 ust. 1,
- art. 68 ust. 4 pkt 1 i art. 5 pkt 31 — podstawa to co najmniej przeciętne
  wynagrodzenie w sektorze przedsiębiorstw z poprzedniego kwartału,
- art. 79 ust. 1 — składka wynosi 9% podstawy,
- art. 66 ust. 1 pkt 16 — emeryt jest ubezpieczony obowiązkowo, a składkę
  potrąca się z emerytury (§3),
- art. 5 pkt 3 lit. b — małżonek osoby ubezpieczonej może być zgłoszony jako
  członek rodziny i wtedy nie płaci składki.

Asystent pyta, czy po FIRE będziesz w NFZ jako członek rodziny. Domyślnie
nie: planer dodaje zobowiązanie czasowe „Składka zdrowotna (dobrowolna)” od
wieku pełnego FIRE do startu emerytury ZUS (bez ZUS w planie — do końca
horyzontu). Praca na część etatu w Coast i Barista FIRE ubezpiecza, więc
składka zaczyna się dopiero po niej. Kwota to `voluntary_health_monthly`
w configu (kwota NFZ na IV kw. 2026). Jest stała realnie, jak limity wpłat
(§12): realny wzrost płac, który podnosi podstawę, pomijamy. W Symulatorze to
zwykła karta kosztu miesięcznego z Asystenta; edytor jej sam nie dodaje.
Zobowiązanie dodane automatycznie trafia do `input.obligations` wyniku, ale nie wraca do listy zobowiązań
użytkownika w kreatorze przy `?restore=1` — kreator przywraca własne odpowiedzi (`state.obligations` albo
`body.answers.obligations` z cache'u). Unika się w ten sposób podwójnego naliczenia NFZ przy kolejnym planie.

Pomijamy opłatę dodatkową za przerwę w ubezpieczeniu (art. 68 ust. 7–8):
nalicza się dopiero od 3 miesięcy przerwy, a zgłoszenie od razu po odejściu
z pracy jej unika.

Pomiar (grudzień 2026, ścieżka 1, sugerowany podział wpłat): maksymalny
budżet spada o 19% przy FIRE w 45 r.ż. (20 lat składki), o 7% przy Bariście
48→58 i o 3% przy FIRE w 55 r.ż. kobiety (5 lat do emerytury ZUS). Na ścieżce
3 ten sam budżet przesuwa wiek FIRE o 0–2 lata. Przy wczesnym FIRE to więcej
niż ROI −0,5 pp (§2), a sam mechanizm to tani realizm prawny i decyzja
użytkownika (AGENTS §5).

## 21. Coroczna aktualizacja

Model jest tak aktualny, jak jego dane. Kolejność kalendarzowa; daty są
orientacyjne, a każdą wartość sprawdzamy w źródle (AGENTS §1).

| Kiedy | Co | Gdzie w kodzie |
| --- | --- | --- |
| styczeń | podstawa zdrowotnej ryczałtu z przeciętnego wynagrodzenia w IV kw. (GUS); zdjąć oznaczenie projekcji | `B2bConfig.lump_health_amounts`, `health_amounts_projected` |
| co kwartał (wystarczy raz w roku) | dobrowolna składka zdrowotna NFZ | `voluntary_health_monthly` |
| marzec | tablica średniego dalszego trwania życia GUS (obowiązuje od 1 kwietnia); emerytura minimalna po waloryzacji | `tablica_sdtz.py`, `zus.min_pension` |
| wrzesień | płaca minimalna na kolejny rok | `ppk.min_wage`, `b2b.min_wage` i pochodne podstawy B2B |
| październik–listopad | limity IKE/IKZE/OIPE/PPE i 30-krotność; stopa referencyjna NBP z 31 października (OKI) | nowy rok w `default_config`, `BUILTIN_PRESET_YEARS`, `oki_nbp_reference_rate` |
| przy zmianie ustawy | skala PIT, kwota wolna, danina, zasady kont | `TaxConfig`, `AccountRules`, ten dokument |

Po przeglądzie:

1. dodaj preset nowego roku, jeśli zmieniły się limity albo stawki,
2. ustaw `LEGAL_REVIEW_LABEL` na miesiąc przeglądu,
3. `make visual-fixtures`, `make visual-baseline` i przejrzyj diff,
4. `make check`.

Bez przeglądu aplikacja dalej działa: od 1 stycznia domyślny jest najnowszy
preset, a plany ze starszymi stawkami pokazują ostrzeżenie (§10).
