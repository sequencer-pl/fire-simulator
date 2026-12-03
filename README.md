# FIRE Simulator

Polski symulator niezależności finansowej (*Financial Independence, Retire Early*):
ile oszczędzać, w co inwestować i jak długo, żeby móc przestać pracować w wieku X —
z podatkami, limitami i ZUS.

## Czym jest

**Modelem, nie wróżbą.** Bierze Twoje zarobki, oszczędności, wiek i założenia,
a potem pokazuje rok po roku, co z nich wynika: wpłaty, podatki, wypłaty z kont
i ZUS. Ma pomóc zrozumieć mechanikę, a nie zastąpić doradcy.

**Jest** modelem deterministycznym: pokazuje „co się stanie, jeśli”, a nie
„co będzie”. **Nie jest** poradą inwestycyjną, prognozą rynku ani gwarancją.
Nie zna przyszłej inflacji, stóp procentowych, prawa ani Twojej psychiki.
Jeśli szukasz rekomendacji „kup X, sprzedaj Y” — to nie tutaj.

## Po co powstał

Narzędzia do planowania FIRE są zwykle oparte na rynkach amerykańskich
(401k, Roth IRA, stopa wycofania 4%). W Polsce układ jest inny: ZUS, PPK, PPE,
IKE, IKZE, OIPE i OKI, skala PIT, Belka, ryczałt IKZE oraz inne progi wiekowe.
Ten projekt modeluje właśnie tę układankę:

- **polskie podatki i limity** — PIT, Belka, ryczałt IKZE, podatek od aktywów OKI;
- **ZUS liczony z kapitału** — emerytura = kapitał ÷ ŚDTŻ (tablica GUS), a nie
  „życzeniowa” kwota;
- **etapy życia** — akumulacja, sabatical, wcześniejsza emerytura, dopłata z ZUS;
- **trzy scenariusze rynkowe** — bessa, realne i hossa — zamiast jednej magicznej
  liczby;
- **horyzont z przeżycia** — domyślnie plan sięga wieku, którego dożywa co
  czwarta osoba, a nie średniej długości życia;
- **test krachu i zdarzenia** — Asystent jednym przełącznikiem przelicza plan
  z krachem w pierwszym roku FIRE, a w Symulatorze dodasz własne zdarzenia:
  krach, hossę, jednorazowy wydatek albo wpływ.

## Główne założenia

- **Wszystko w dzisiejszej sile nabywczej.** Wyniki są realne i netto; `ROI` podajesz
  realne, brutto, przed podatkiem.
- **Model deterministyczny.** Stałe ROI, bez Monte Carlo i zmienności rynku.
  W rzeczywistości „6% średnio” nie znaczy „6% co roku”; zły start wczesnej
  emerytury pokazuje test krachu na żądanie.
- **Podatki per konto.** Belka, ryczałt IKZE, skala PIT i podatek od aktywów OKI
  są liczone według zasad konta, a nie ukryte w jednej stopie zwrotu.
- **ZUS to kapitał ÷ ŚDTŻ.** Wiek emerytalny jest sugestią, nie twardą granicą;
  silnik policzy emeryturę także z wcześniejszego wieku (z ostrzeżeniem).
- **Scenariusze to delty.** „Realne” to globalny config, a bessa i hossa to
  modyfikatory względem niego — nie osobne, ukryte presety.
- **Bezstanowość.** Brak bazy, logowania i sesji; dane żyją w `localStorage`
  i plikach `.sim.json` / `.config.json`.

Pełne założenia, wyjątki i ograniczenia: [`docs/model.md`](docs/model.md).

## Co dostajesz

- **Asystent** — krok po kroku dopasowuje pytania do Twojej sytuacji i tworzy
  plan w trzech scenariuszach. Pokazuje oś czasu, etapy, Gantt wypłat i wyniki
  per konto.
- **Symulator** — pełna kontrola: etapy, konta, wpłaty, wypłaty i tabela rok
  po roku. Plany importujesz i eksportujesz jako `.sim.json`.
- **Porównywarka** — wczytaj od 1 do 4 plików `.sim.json` i porównaj wypłaty,
  podatki, majątek i strukturę etapów. Nic nie zapisujemy na serwerze.

## Obsługiwane konta

| Konto | Podatki | Uwagi |
|---|---|---|
| Broker / krypto | Belka od zysku przy wypłacie | |
| Lokata / obligacje | Belka (lokata: co okres) | |
| Gotówka | brak | realnie traci tyle, ile wynosi inflacja |
| IKE / OIPE | brak po 60 r.ż.; wcześniej Belka od zysku | roczny limit wpłat |
| IKZE | ryczałt po 65 r.ż.; wcześniej skala PIT od całości | ulga w roku wpłaty |
| PPK | brak po 60 r.ż.; zwrot wcześniej: dopłaty państwa przepadają, część środków pracodawcy idzie do ZUS | składki pracodawcy i państwa |
| PPE | brak po 60 r.ż. | składka pracodawcy i dodatkowa |
| OKI | podatek od wartości aktywów ponad limit zwolnienia, bez Belki | od 2027 r. |
| ZUS | skala PIT i składka zdrowotna | kapitał ÷ ŚDTŻ (projekcja GUS) |

Aktualne stawki i limity są w `app/simulation/config.py` i w Konfiguracji
aplikacji.

## Szybki start

Wymagania: [uv](https://docs.astral.sh/uv/) i Python 3.12+.

```bash
make setup
make dev
```

Otwórz [http://localhost:8000](http://localhost:8000) — landing prowadzi do Asystenta (`/wizard`).
Produkcja: `make prod` albo `PORT=... make prod-port`.
Szczegóły pracy z kodem, testów i deployu: [`AGENTS.md`](AGENTS.md).

## Dokumentacja

- [`AGENTS.md`](AGENTS.md) — praca z kodem, testy, architektura, deploy.
- [`DESIGN.md`](DESIGN.md) — system wizualny, komponenty i słowniczek.
- [`docs/model.md`](docs/model.md) — pełne założenia i ograniczenia modelu.
- `app/simulation/config.py` — źródło prawdy dla stawek, limitów, ROI i presetów.

## Zastrzeżenie

To narzędzie do myślenia, nie do wróżenia. **Nie jest poradą inwestycyjną ani
gwarancją.** Wyniki zależą od założeń, które musisz samodzielnie zweryfikować.
Model celowo upraszcza rzeczywistość: zakłada stałe ROI, uproszczony ZUS i pomija
zmienność rynku oraz część realnych zasad. Decyzje finansowe podejmuj z głową —
najlepiej z doradcą, który zna Twoją sytuację.

## Autorstwo

Projekt powstał metodą *vibe-coding*: kod napisali asystenci AI (opencode — różne
modele w kolejnych sesjach) w trakcie interaktywnych sesji z właścicielem
repozytorium (sequencer-pl), który pełnił rolę nadzoru merytorycznego, recenzenta
i akceptanta — w jego imieniu i pod jego czujnym okiem. Wszelkie błędy modelowe
są efektem wspólnych, czasem zbyt śmiałych, decyzji. :)

## Licencja

MIT
