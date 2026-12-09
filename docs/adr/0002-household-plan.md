# ADR 0002 — plan dla pary

Status: proponowane (grudzień 2026). Do decyzji po przerwie; przed
wdrożeniem plan zatwierdza właściciel (AGENTS §1).

## Kontekst

Model liczy plan jednej osoby. FIRE w Polsce to zwykle decyzja gospodarstwa:
wspólny budżet, dwie pensje, dwa konta w ZUS, dwa komplety limitów IKE/IKZE.
Dziś para ma dwa obejścia i oba mylą.

**Para wpisana jako jedna osoba** (suma pensji, oszczędności i kapitału).
Pomiar z grudnia 2026: ścieżka 1, FIRE w 52 r.ż., para w wieku 38 lat,
sugerowany podział wpłat.

| Profil | Bez składki zdrowotnej | Ze składką (§20 model.md) |
| --- | --- | --- |
| równe pensje 11 + 11 tys. zł | −3,1% budżetu | +0,2% |
| pensje 20 + 5 tys. zł | −5,3% | +2,1% |

Bez składki jedna osoba zaniża budżet: suma emerytur wpada w wyższy próg PIT
przy jednej kwocie wolnej, a limity IKE/IKZE są o połowę za małe. Ze składką
błąd przypadkiem się znosi, bo jedna osoba płaci jedną składkę zamiast dwóch.
To trafienie, nie model.

**Dwa osobne plany.** Każdy ma własny horyzont i budżet, więc suma nie jest
stałym budżetem gospodarstwa. Gubią też to, co w parze najważniejsze:
pracujący małżonek ubezpiecza drugiego w NFZ za darmo, a pieniądze mogą iść
do limitów tej osoby, która ma ich więcej wolnych.

**Horyzont.** Plan pary musi wystarczyć do śmierci drugiej osoby. Wiek,
w którym co najmniej jedna osoba żyje z prawdopodobieństwem 25% (Gompertz
z `longevity.py`):

| Para | Horyzont mężczyzny | Horyzont kobiety | Horyzont pary (w wieku mężczyzny) |
| --- | --- | --- | --- |
| 38 i 38 lat | 91 | 97 | 98 |
| 40 i 37 lat | 91 | 97 | 101 |
| 55 i 52 lata | 90 | 95 | 99 |

Względem dłużej żyjącej osoby to 1–2 lata, czyli rząd wrażliwości horyzontu
±2 lata z AGENTS §5.

### Reguły, które dla pary są inne

Przed kodowaniem każdą sprawdzić w tekście ustawy (AGENTS §1).

| Reguła | Wpływ | Źródło | Status |
| --- | --- | --- | --- |
| Małżonek może być zgłoszony do NFZ jako członek rodziny osoby ubezpieczonej | brak składki zdrowotnej, gdy druga osoba pracuje albo pobiera emeryturę | ustawa o świadczeniach opieki zdrowotnej, art. 5 pkt 3 lit. b, art. 66 ust. 1 pkt 16 (Dz.U. 2025 poz. 1461) | sprawdzone w grudniu 2026 |
| Limity IKE, IKZE, OIPE i zwolnienie OKI są na osobę | dwa razy więcej miejsca w ulgach | ustawa o IKE/IKZE; ustawa o OKI | do potwierdzenia |
| PIT wg skali, kwota wolna i danina na osobę | dwie emerytury opodatkowane osobno | ustawa o PIT | do potwierdzenia |
| Wspólne rozliczenie małżonków | niższy PIT przy nierównych dochodach na skali (emerytury, zwrot IKZE) | ustawa o PIT, art. 6 ust. 2 i warunki (wspólność majątkowa, cały rok) | do potwierdzenia |
| Ryczałt od najmu przy małżonkach | próg przychodu na osobę albo łącznie | ustawa o zryczałtowanym podatku dochodowym | do potwierdzenia (dziś pomijamy, §2 model.md) |
| Zbieg emerytury z rentą rodzinną po śmierci małżonka („renta wdowia”) | dochód osoby, która przeżyła | ustawa o emeryturach i rentach z FUS | poza zakresem (niżej) |

Związek nieformalny dostaje osobne limity i osobny PIT, ale nie dostaje
wspólnego rozliczenia ani ubezpieczenia jako członek rodziny.

## Decyzja (proponowana)

Gospodarstwo to **jedna oś czasu i jeden budżet dla dwóch osób**.

1. **Oś czasu.** Silnik dalej liczy po wieku osoby A („Ty”). Osoba B ma
   przesunięcie wieku (`age_offset`), a reguły zależne od wieku liczą jej
   wiek jako `age + age_offset`. Unikamy przebudowy silnika na lata
   kalendarzowe.
2. **Właściciel konta.** `AccountConfig.owner: "a" | "b"`. Wiek uprawniający
   (IKE/OIPE i PPK/PPE od 60 r.ż., IKZE od 65 r.ż.) i limity liczą się według
   właściciela. ZUS to osobne konto i osobny etap dla każdej osoby (np.
   `zus` i `zus:b`), z własnym wiekiem emerytalnym i płcią. PPK i PPE należą
   do osoby z etatem.
3. **Podatki.** PIT wg skali liczony osobno dla każdej osoby (emerytura,
   zwrot IKZE, ryczałt IKZE po 65). Dla małżeństwa silnik co roku wybiera
   tańszy wariant: osobno albo wspólnie, bo to wybór podatnika bez kosztu.
   Belka bez zmian, limit zwolnienia OKI na osobę.
4. **Budżet.** Jeden stały cel budżetu gospodarstwa. Ścieżki Asystenta
   znaczą to samo co dziś. Kolejność wypłat z model.md §5 bierze wiek
   właściciela konta.
5. **Składka zdrowotna** (model.md §20). W małżeństwie płacimy ją tylko
   w latach, w których żadna osoba nie ma tytułu do ubezpieczenia (praca,
   firma, emerytura), i wtedy dwie składki. Poza małżeństwem każda osoba
   osobno, jak dziś.
6. **Horyzont.** Domyślnie wiek, w którym co najmniej jedna osoba żyje
   z prawdopodobieństwem `plan_survival_probability`.
7. **Po śmierci jednej osoby.** Nie modelujemy: koszty gospodarstwa i oba
   świadczenia trwają do końca horyzontu. Opisujemy to w model.md
   (ograniczenie, którego kierunek zależy od proporcji emerytur).
8. **Jedna ścieżka kodu.** Plan jednej osoby to gospodarstwo bez osoby B, bez
   osobnej gałęzi. Format pliku: `fire-simulation/v3` (decyzja o zgodności:
   docs/tasks).

## Proporcjonalność (AGENTS §5)

| Mechanizm | Rząd wpływu | Uzasadnienie |
| --- | --- | --- |
| osobne limity i PIT dwóch osób | 3–5% budżetu (zmierzone) | blisko szumu, ale to realizm prawny i podstawa całej reszty |
| składka zdrowotna gospodarstwa | do 19% budżetu przy wczesnym FIRE (zmierzone dla jednej osoby, §20) | powyżej szumu, gdy jedna osoba pracuje dłużej |
| horyzont pary | +1–2 lata względem dłużej żyjącej osoby | rząd wrażliwości horyzontu |
| wspólne rozliczenie | do zmierzenia w fazie 0 | tylko przy nierównych dochodach na skali; po FIRE głównie emerytury |
| faza po śmierci, renta wdowia | duży, ale zależny od nieznanego wieku śmierci | deterministyczny wiek śmierci to pozorna precyzja; pomijamy |

## Odrzucone alternatywy

- **Para jako jedna osoba.** Zero kosztu, ale wynik jest trafny tylko
  przypadkiem (tabela wyżej). README i dymek Asystenta mogą najwyżej
  ostrzegać przed takim wpisem.
- **Dwa plany i suma w Porównywarce.** Tanie, ale bez wspólnego budżetu,
  horyzontu i składki zdrowotnej. Nie odpowiada na pytanie pary.
- **Silnik w latach kalendarzowych.** Najogólniejszy, ale silnik w całości
  indeksuje stan wiekiem. Przesunięcie wieku osoby B daje to samo przy
  ułamku zmian.
- **Osobne budżety osób w jednym planie.** Komplikuje solvery (dwa cele),
  a pary planują wspólny budżet.

## Plan wdrożenia

Każda faza to osobny branch z gate'em `make check-fast` i commitami po
zamkniętych zmianach (AGENTS §9).

**Faza 0. Weryfikacja i pomiar.** Sprawdzić reguły z tabeli w ustawach.
Zmierzyć wspólne rozliczenie na 2–3 profilach (emerytury równe i nierówne).
Jeśli wpływ jest poniżej szumu, skreślić fazę 3.

**Faza 1. Silnik.** `owner` i `age_offset` w `schemas.py`; wiek właściciela
w `engine/stages.py`, `engine/pension.py`, `engine/tax.py`; PIT wg skali
per osoba; dwa konta ZUS w `zus.py`; ostrzeżenia limitów per osoba
(`engine/plan_warnings.py`); `summary.py` z podziałem ZUS i podatków na
osoby. Testy: plan jednoosobowy daje wyniki identyczne jak dziś (snapshot
JSON kilku planów), a dla osoby B reguły wieku działają według jej wieku.

**Faza 2. Planer i Asystent.** `WizardAnswers.partner` (wiek, płeć, etat,
pensja, kapitał ZUS, PPK/PPE, wiek FIRE, małżeństwo). Alokacja
(`planner/allocation.py`) wypełnia limity obu osób. Składka zdrowotna
gospodarstwa w `planner/stages.py`. Horyzont pary w `longevity.py`.
UI: pytanie „Planujesz dla siebie czy dla dwóch osób?” w kroku Profil, dane
drugiej osoby w krokach Etat i ZUS, właściciel konta w kroku Kapitał.

**Faza 3. Wspólne rozliczenie** (jeśli przeszło fazę 0): `engine/tax.py`,
co roku tańszy wariant.

**Faza 4. Symulator i wyniki.** Wybór właściciela na karcie konta, etap ZUS
osoby B, w wynikach podział ZUS i podatków na osoby (`results-*.js`, bez
liczenia na froncie). Słowniczek DESIGN §7: termin „gospodarstwo” i nazwy
osób.

## Pytania otwarte

- Copy bez płci: „druga osoba”, „partner lub partnerka”? Decyzja w DESIGN §7
  przed fazą 2.
- Czy pytać wprost o małżeństwo i wspólność majątkową, czy o same skutki
  („czy możecie się rozliczać wspólnie”)?
- Dzieci (koszty, 800+): dziś wyrażalne zobowiązaniem czasowym; czy to
  wystarczy?
- Czy Porównywarka ma porównywać plan pary z planami jednoosobowymi?

## Konsekwencje

- Plan odpowiada na pytanie, które pary faktycznie zadają, z regułami,
  dla których produkt istnieje.
- Większa powierzchnia: nowe pola w schemacie, pytania w Asystencie,
  właściciel na kartach Symulatora, testy dla dwóch osób.
- Format `v3` łamie zapisy `v2`, chyba że wcześniej zapadnie inna decyzja
  o zgodności.
