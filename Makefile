PYTHON := uv run
APP := app.main:app
QA := qa/visual
QA_JS := qa/jsdom

.PHONY: setup visual-setup dev dev-port prod prod-port test test-fast check check-fast lint typecheck format shots visual-baseline visual-fixtures visual scenarios harness-jsdom clean

## Instaluje zależności Pythona (.venv) i harnessu jsdom (potrzebny w check-fast)
setup:
	uv sync
	npm ci --prefix $(QA_JS)

## Uruchamia serwer deweloperski (auto-reload)
dev:
	$(PYTHON) uvicorn $(APP) --reload

## Uruchamia serwer deweloperski na 0.0.0.0, port z env PORT (domyślnie 8000)
dev-port:
	$(PYTHON) uvicorn $(APP) --reload --host 0.0.0.0 --port $${PORT:-8000}

## Uruchamia serwer produkcyjny (gunicorn + 1 worker uvicorn; aplikacja jest bezstanowa)
prod:
	$(PYTHON) gunicorn $(APP) -k uvicorn.workers.UvicornWorker -w 1 --bind 0.0.0.0:8000

## Uruchamia serwer produkcyjny na porcie z env PORT (np. Render)
prod-port:
	$(PYTHON) gunicorn $(APP) -k uvicorn.workers.UvicornWorker -w 1 --bind 0.0.0.0:$$PORT

## Uruchamia testy jednostkowe
test:
	$(PYTHON) pytest -n auto --dist worksteal

## Szybki zestaw dev: pomija testy oznaczone @pytest.mark.slow
test-fast:
	$(PYTHON) pytest -n auto --dist worksteal -m "not slow"

## Szybka weryfikacja w trakcie developmentu (bez Playwrighta)
check-fast: lint typecheck harness-jsdom test-fast

## Pełna weryfikacja przed pushem / w CI
check: lint typecheck test harness-jsdom visual

## Instaluje zależności harnessa wizualnego (Playwright, pierwszy raz)
visual-setup:
	npm ci --prefix $(QA)
	cd $(QA) && npx playwright install chromium

## Porównanie zrzutów ekranu z baseline'ami (5 stron, desktop + mobile)
visual:
	npm --prefix $(QA) run check

## Reprezentatywne scenariusze kreatora — pełne przejścia przez ścieżki 1–3
scenarios:
	npm --prefix $(QA) run scenarios

## Odświeża baseline'y po świadomej zmianie wizualnej
visual-baseline:
	npm --prefix $(QA) run shots

## Odświeża fixture planu Asystenta dla testów wizualnych (po zmianie formatu lub modelu)
visual-fixtures:
	PYTHONPATH=. $(PYTHON) python $(QA)/fixtures/generate_plan_response.py

## Harness jsdom — regresywne testy JS (wizard) bez przeglądarki
harness-jsdom:
	npm --prefix $(QA_JS) run test

## Uruchamia linter (ruff check)
lint:
	$(PYTHON) ruff check .
	$(PYTHON) ruff format --check .

## Sprawdza typy (mypy)
typecheck:
	$(PYTHON) mypy app/

## Formatuje kod (ruff format)
format:
	$(PYTHON) ruff format .
	$(PYTHON) ruff check --fix .

## Czyści artefakty builda i cache
clean:
	rm -rf .pytest_cache .ruff_cache
	find . -type d -name __pycache__ -prune -exec rm -rf {} +
