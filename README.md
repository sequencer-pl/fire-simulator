# FIRE Simulator

**Kiedy możesz przestać pracować — i za ile.** Planer niezależności finansowej
(*Financial Independence, Retire Early*) na polskich zasadach: ZUS, PIT, Belka,
IKE, IKZE, PPK i OKI w jednym planie.

**Demo:** [fire-simulator-6v0w.onrender.com](https://fire-simulator-6v0w.onrender.com/)

## Po co to powstało

Większość kalkulatorów FIRE liczy po amerykańsku: 401k, Roth IRA, „reguła 4%”.
W Polsce o tym, ile naprawdę zostanie Ci na życie, decyduje co innego:

- **emerytura ZUS** — liczona z Twojego kapitału i tablic GUS, a nie „na oko”,
- **IKE, IKZE i OIPE** — limity wpłat, ulga w PIT i podatek przy wypłacie
  zależny od wieku,
- **PPK i PPE** — wpłaty pracodawcy i dopłaty państwa,
- **PIT i składki** — etat albo B2B: skala, liniowy, ryczałt,
- **podatek Belki** — od zysku, przy każdej wypłacie,
- **OKI** — nowe konto od 2027 r., z podatkiem od wartości zamiast Belki.

FIRE Simulator składa to w jeden plan rok po roku i odpowiada na jedno
z trzech pytań:

1. Ile będę mieć miesięcznie, gdy przestanę pracować?
2. Ile muszę dziś odkładać co miesiąc?
3. W jakim wieku mogę przestać pracować?

## Uczciwie o niepewności

To model, nie wróżba: narzędzie do myślenia „co, jeśli”, nie prognoza ani
porada inwestycyjna.

- **Dzisiejsze złotówki.** Każda kwota jest w dzisiejszej sile nabywczej.
- **Trzy scenariusze rynku** — bessa, realne i hossa — zamiast jednej liczby.
- **Test krachu.** Ten sam plan z krachem w pierwszym roku FIRE: średni zwrot
  bez zmian, gorsza kolejność.
- **Horyzont z zapasem.** Domyślnie plan sięga wieku, którego dożywa co
  czwarta osoba, a nie średniej długości życia, przy której pieniędzy
  zabrakłoby co drugiej.
- **Stały średni zwrot.** Model nie losuje rynku rok po roku; zły start
  pokazuje test krachu.
- **Każde założenie zmienisz** — inflację, zwroty, stawki i limity —
  w Konfiguracji.

## Trzy tryby

- **Asystent** — kilka pytań i gotowy plan w trzech scenariuszach. Najszybszy
  start.
- **Symulator** — etapy, konta i zdarzenia (krach, wydatek, kredyt) ustawiasz
  sam, rok po roku.
- **Porównywarka** — do czterech zapisanych planów obok siebie.

## Twoje dane

Bez konta i logowania. Ustawienia zostają w Twojej przeglądarce, a plan
zapisujesz jako plik `.sim.json` na swoim dysku. Serwer liczy plan, ale
niczego nie przechowuje.

## Uruchomienie lokalne

Wymagania: [uv](https://docs.astral.sh/uv/) i Python 3.12+.

```bash
make setup   # zależności
make dev     # serwer na http://localhost:8000
```

Produkcja: `make prod`. Dla deweloperów:

- [`AGENTS.md`](AGENTS.md) — architektura, testy, zasady pracy i deploy,
- [`DESIGN.md`](DESIGN.md) — system wizualny, komponenty i słowniczek,
- [`docs/model.md`](docs/model.md) — założenia modelu, źródła przepisów
  i świadome uproszczenia.

## Zastrzeżenie

Wyniki zależą od założeń, które warto samodzielnie sprawdzić. Model celowo
upraszcza rzeczywistość: zakłada stały średni zwrot i pomija część przepisów
oraz wahań rynku — pełna lista jest w [`docs/model.md`](docs/model.md).
**To nie jest porada inwestycyjna ani gwarancja.** Decyzje finansowe podejmuj
z głową — najlepiej z doradcą, który zna Twoją sytuację.

## Autorstwo

Projekt powstał metodą *vibe-coding*: cały kod napisali asystenci AI —
najpierw opencode (różne modele w kolejnych sesjach), potem Claude Code
(Claude) — w interaktywnych sesjach z właścicielem repozytorium (sequencer-pl).
Jego rola to nadzór merytoryczny, recenzja i akceptacja, czyli w praktyce
głównie przeszkadzanie. Wszelkie błędy modelowe są efektem wspólnych, czasem
zbyt śmiałych, decyzji. :)

## Licencja

MIT
