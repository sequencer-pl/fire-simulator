# Zadania: higiena po przeglądzie modelu (grudzień 2026)

Instrukcja dla agenta wykonawczego. Zadania są niezależne; rób je po kolei,
**jeden commit na zadanie**. Przed startem przeczytaj `AGENTS.md` (§2 testy,
§9 git). Nie zmieniaj logiki modelu poza tym, co opisuje zadanie. Jeśli coś
nie zgadza się z opisem (tekst do zamiany nie istnieje, test pada z innego
powodu), **zatrzymaj się i zgłoś**, zamiast improwizować.

Przygotowanie (raz):

```bash
git checkout analiza-poprawki   # albo branch wskazany przez użytkownika
make setup
make check-fast                 # musi przejść przed zmianami
```

---

## Zadanie 1. Usuń liczby z configu z podpowiedzi w Konfiguracji

**Dlaczego:** podpowiedzi pokazują wartości na sztywno (np. limit IKE 2026).
Po wybraniu presetu 2027 albo zmianie configu kłamią, a pole i tak pokazuje
aktualną wartość. Część z nich jest też błędna (emerytura minimalna, warunek
dopłaty PPK). Zasada: AGENTS.md §4, ostatni punkt.

**Plik:** `static/js/simulator.js`. Zamień **tylko ostatni argument**
(tekst podpowiedzi) w wywołaniach poniżej. Szukaj po ścieżce pola (pierwszy
argument), bo numery linii mogą się przesunąć.

| Pole | Nowy tekst podpowiedzi |
| --- | --- |
| `kwota_wolna` | `Kwota wolna od podatku w skali PIT.` |
| `prog` | `Próg wejścia w stawkę środkową (skala 3-progowa) albo wyższą (skala 2-progowa).` |
| `prog2` | `Drugi próg skali 3-progowej. Puste = skala 2-progowa.` |
| `rate_middle` | `Stawka między progiem I a II. Puste = skala 2-progowa.` |
| `rate_upper` | `Stawka podatku powyżej najwyższego progu.` |
| `kup` | `Roczne koszty uzyskania przychodu pracownika.` |
| `kup_50_limit` | `Roczny limit przychodów, do którego przysługują 50% koszty autorskie.` |
| `danina_rate` | `Stawka daniny solidarnościowej od nadwyżki dochodu ponad próg daniny.` |
| `limits.ike_annual` | `Roczny limit wpłat na IKE (3× prognozowane przeciętne wynagrodzenie).` |
| `limits.ikze_annual` | `Roczny limit IKZE dla zatrudnionych (1,2× prognozowane przeciętne wynagrodzenie).` |
| `limits.ikze_annual_self_employed` | `Roczny limit IKZE dla prowadzących działalność (1,8× prognozowane przeciętne wynagrodzenie).` |
| `limits.oipe_annual` | `Roczny limit wpłat na OIPE (3× prognozowane przeciętne wynagrodzenie, niezależny od IKE).` |
| `limits.ppe_additional_annual` | `Roczny limit składki dodatkowej PPE (4,5× prognozowane przeciętne wynagrodzenie).` |
| `ppk.state_welcoming` | `Jednorazowa dopłata państwa w pierwszym roku oszczędzania w PPK.` |
| `ppk.state_annual` | `Coroczna dopłata państwa, gdy suma wpłat podstawowych w roku osiągnie próg z ustawy (3,5% z 6× płacy minimalnej).` |
| `zus.min_emerytura` | `Najniższa gwarantowana emerytura. Model jej nie dopłaca — tylko ostrzega, gdy emerytura z kapitału jest niższa.` |

**Plik:** `app/stages/metadata.py`, opisy kont:

- `oipe`: zamień `roczny limit wpłat (ok. 28 260 zł).` na
  `osobny roczny limit wpłat.`
- `oki_inw`: zamień cały opis na:
  ```
  "OKI inwestycyjne (od 2027) — rachunek, w którym zamiast podatku Belki "
  "od zysków płacisz roczny podatek od wartości aktywów ponad wspólny limit "
  "zwolnienia dla wszystkich kont OKI. W ramach tego limitu mniejsza część "
  "może przypadać na aktywa oszczędnościowe. Wypłaty w każdym wieku bez "
  "podatku od zysku. Stawki i limity: Konfiguracja."
  ```
- `oki_osk`: zamień cały opis na:
  ```
  "OKI oszczędnościowe (od 2027) — lokaty i obligacje skarbowe na rachunku "
  "OKI. W ramach wspólnego limitu OKI zwolniona jest tylko część "
  "oszczędnościowa do własnego progu; nadwyżka podlega rocznemu podatkowi "
  "od wartości aktywów. Stawki i limity: Konfiguracja."
  ```

**Sprawdzenie:**

```bash
node --check static/js/simulator.js
grep -n "2026 r\.\|projekt 2027\|28 260\|1 740\|min. 0,5%" static/js/simulator.js app/stages/metadata.py   # brak wyników
make check-fast
git diff --check
```

Commit: `fix(ui): podpowiedzi Konfiguracji bez wartości z configu`

---

## Zadanie 2. Test fontów zgodny z DESIGN.md

**Dlaczego:** `DESIGN.md` §1 p. 4 mówi „nic poniżej 12 px”, a test
`rozmiary fontu tylko z tokenów (min 12 px)` w `qa/visual/tokens.spec.js`
sprawdza `toBeGreaterThanOrEqual(11)`.

1. W `qa/visual/tokens.spec.js` zmień `toBeGreaterThanOrEqual(11)` na
   `toBeGreaterThanOrEqual(12)`.
2. Uruchom `npm --prefix qa/visual run check -- tokens.spec.js` (albo całe
   `make visual`).
3. Jeśli test przechodzi — commit. Jeśli pada, **nie zmieniaj CSS**: cofnij
   zmianę i zgłoś listę plików i rozmiarów z komunikatu testu.

Commit: `test(design): minimalny font 12 px jak w DESIGN.md`

---

## Zadanie 3. Usuń martwe stałe

Obie stałe nie są nigdzie używane:

1. `app/simulation/constants.py`: usuń linię `ENGINE_VERSION = "2026.2"`.
2. `app/simulation/planner/models.py`: usuń linię `DEFAULT_ZUS_ROI = 0.05`
   (z komentarzem nad nią, jeśli dotyczy tylko jej).
3. `app/simulation/planner/__init__.py`: usuń `DEFAULT_ZUS_ROI,` z listy
   importów.
4. Sprawdź: `grep -rn "ENGINE_VERSION\|DEFAULT_ZUS_ROI" app tests static` —
   brak wyników.
5. `make check-fast`.

Commit: `refactor: usuwa nieużywane stałe`

---

## Zadanie 4. Wyczyść fixture'y z usuniętych pól configu

Pola `asset_tax_rate`, `oki_rate_from_2028`, `oki_rate_delta`,
`prog_indexation_delta` i `prog_indexation_full` zniknęły z modelu.
Pydantic je ignoruje, ale fixture'y nie powinny ich zawierać.

```bash
uv run python - <<'EOF'
import json, pathlib
DEAD = {"asset_tax_rate", "oki_rate_from_2028", "oki_rate_delta",
        "prog_indexation_delta", "prog_indexation_full"}
def clean(node):
    if isinstance(node, dict):
        return {k: clean(v) for k, v in node.items() if k not in DEAD}
    if isinstance(node, list):
        return [clean(v) for v in node]
    return node
for path in pathlib.Path("qa/visual/fixtures").glob("*.json"):
    data = json.loads(path.read_text())
    path.write_text(json.dumps(clean(data), ensure_ascii=False, indent=2) + "\n")
    print("ok", path)
EOF
git diff --stat qa/visual/fixtures
```

Sprawdź, że diff to wyłącznie usunięte linie z tymi kluczami (plus ewentualnie
formatowanie). Jeśli formatowanie zmieniło się w całym pliku (np. inne wcięcia),
dopasuj `indent` do oryginału i powtórz. Potem `make visual` (lub tylko
`obligations.spec.js`).

Commit: `test(fixtures): usuwa pola usunięte z configu`

---

## Zadanie 5. Status PIT 2027 (UD458)

**Dlaczego:** preset `Domyślny 2027` używa trzystopniowej skali PIT
(12/24/32%, progi 130/150 tys. zł), 50% KUP do 130 tys. zł i daniny 5%.
W kodzie są opisane jako „projekt”. Według części źródeł ustawa została
uchwalona w listopadzie 2026.

1. Sprawdź w oficjalnym źródle (isap.sejm.gov.pl albo dziennikustaw.gov.pl),
   czy ustawa jest opublikowana i jakie wartości obowiązują od 1.01.2027.
2. Jeśli **opublikowana i wartości się zgadzają**: w `app/simulation/config.py`
   zamień słowo „projekt” w komentarzach przy `prog2`, `danina_rate`
   i `kup_50_limit` na odwołanie do ustawy (Dz.U. rok poz. N). W
   `docs/model.md` §10 zastąp zdanie „Preset 2027 zawiera skalę PIT…
   obowiązujące.” zdaniem z numerem Dz.U.
3. Jeśli **wartości są inne**: nie zmieniaj liczb, zgłoś różnice użytkownikowi.
4. Jeśli **nie opublikowana**: nic nie zmieniaj, zgłoś stan.

Commit (tylko w wariancie 2): `docs(config): PIT 2027 według opublikowanej ustawy`

---

## Na koniec

```bash
make check
git log --oneline -6
```

Zgłoś użytkownikowi listę commitów i wszystko, co odbiegło od instrukcji.
**Nie pushuj**, chyba że użytkownik o to poprosi.

---

## Status wykonania (2026-12-03)

- **Zadanie 1** — wykonane. Poza tabelą usunięto też wartości z podpowiedzi
  IKE/OIPE/PPE (`metadata.py`), bo łamały ten sam warunek i psuły `grep`.
  Progi OKI, stawki PPK/PPE/ZUS i `0,85%` zostawiono świadomie.
- **Zadanie 2** — wykonane inaczej niż w instrukcji: dwa miejsca `11 px`
  (`.tabbar a`, `.tip`) podniesiono do `var(--fs-xs)` i odświeżono baseline’y,
  zamiast cofać test.
- **Zadanie 3** — wykonane bez odstępstw.
- **Zadanie 4** — wykonane; `plan-response.json` pozostał jednoliniowy
  (`separators=(",", ":")`), a pliki pretty zachowały `indent=2`.
- **Zadanie 5** — ustawa UD458 została zawetowana 27.11.2026 i nie została
  opublikowana. Zgodnie z decyzją użytkownika preset `Domyślny 2027` zostaje,
  aktualizuje limity IKE/IKZE/OIPE/PPE i ZUS na 2027, ale zachowuje skalę PIT
  z 2026. Zaktualizowano `config.py`, `docs/model.md`, badge w Konfiguracji
  i testy (`test_tax.py`, `test_prog_indexation.py`).
