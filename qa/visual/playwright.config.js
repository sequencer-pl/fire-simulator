import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

// Harness regresji wizualnej — urlopy screenshota porównują z baseline.
// Playwright sam startuje backend (uv run uvicorn) na osobnym porcie, żeby nigdy
// nie podpiąć się pod cudzy serwer. Port: PLAYWRIGHT_PORT (domyślnie 8010).
// Istniejący serwer wskazujemy przez PLAYWRIGHT_BASE_URL — wtedy nie startujemy własnego.
//
// Workers: lokalnie 4, w CI 2. Można nadpisać przez PLAYWRIGHT_WORKERS.
const workers = Number(process.env.PLAYWRIGHT_WORKERS) || (process.env.CI ? 2 : 4);
const port = Number(process.env.PLAYWRIGHT_PORT) || 8010;
const external = process.env.PLAYWRIGHT_BASE_URL;
const baseURL = external || `http://127.0.0.1:${port}`;
const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.spec.js",
  timeout: 60_000,
  fullyParallel: false,
  workers,
  snapshotDir: "baselines",
  expect: {
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.01,
      maxDiffPixel: 200,
      animations: "disabled",
    },
  },
  webServer: external
    ? undefined
    : {
        // Cały zestaw idzie z jednego IP — limity zapytań wyłączamy, a rok przypinamy,
        // żeby baseline'y nie zmieniały się 1 stycznia (produkcja ignoruje obie flagi).
        command: `uv run uvicorn app.main:app --host 127.0.0.1 --port ${port}`,
        env: { ...process.env, FIRE_RATE_LIMITS: "off", FIRE_CURRENT_YEAR: "2026" },
        cwd: repoRoot,
        url: `${baseURL}/healthz`,
        reuseExistingServer: false,
        timeout: 60_000,
      },
  use: {
    baseURL,
    viewport: { width: 1280, height: 900 },
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 900 } } },
    { name: "mobile", use: { viewport: { width: 390, height: 844 } } },
  ],
});
