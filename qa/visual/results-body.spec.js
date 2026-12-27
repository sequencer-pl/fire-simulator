import fs from "node:fs";
import { test, expect } from "@playwright/test";

const PLAN = JSON.parse(
    fs.readFileSync(new URL("./fixtures/plan-response.json", import.meta.url), "utf8")
);

test("Asystent pokazuje wspólne Etapy i tabelę rok po roku", async ({ page }) => {
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await page.evaluate((plan) => {
        wzSaveState();
        localStorage.setItem(
            "fire.wizardPlan",
            JSON.stringify({
                version: WIZARD_PLAN_VERSION,
                plan,
                body: wzPlanBody(),
                selectedScenario: "base",
            })
        );
    }, PLAN);
    await page.goto("/wizard?restore=1", { waitUntil: "networkidle" });

    await expect(page.locator("#wzResult")).toBeVisible({ timeout: 120_000 });
    await expect(page.locator("#wzStageSummary .stage-line")).not.toHaveCount(0, {
        timeout: 30_000,
    });
    await expect(page.locator("#wzYearTable table")).toHaveCount(1, {
        timeout: 30_000,
    });
    await expect(page.locator("#wzYearTable tbody tr")).not.toHaveCount(0);
    await expect(page.locator("#wzYearTable .density-control")).toBeVisible();
    const postHorizon = page.locator("#wzYearTable tr.post-horizon");
    await expect(postHorizon).toHaveCount(1);
    await expect(postHorizon.locator(".col-age")).toHaveText("96+");
    await expect(postHorizon.locator(".col-stage")).toContainText("Tylko ZUS");
    await expect(postHorizon.locator("td").first()).toHaveCSS("position", "static");
    const postAccent = await postHorizon.locator("td").first()
        .evaluate((el) => getComputedStyle(el).boxShadow);
    expect(postAccent).not.toBe("none");
    const headers = page.locator("#wzYearTable thead th");
    await expect(headers.nth(2)).toHaveText("Wypłata mies.");
    await expect(headers.nth(3)).toHaveText("Majątek");
    await expect(headers.nth(4)).toHaveText("Wypłata roczna");
    await expect(headers.nth(5)).toHaveText("Podatek");
    await expect(page.locator("#wzYearTable tbody tr").first().locator("td.col-monthly"))
        .toHaveCSS("font-weight", "700");
    await expect(postHorizon.locator("td.col-monthly")).toHaveCSS("font-weight", "700");

    await expect(page.locator("#wzWithdrawalsChart .wz-chart-reference-label").first())
        .toContainText("średnia");
    await expect(page.locator("#wzCapitalChart .wz-chart-reference-label")).toContainText("szczyt");
    await expect(page.locator("#wzCapitalChart .wz-chart-reference-dot")).toHaveCount(1);

    const withdrawalAxis = await page.locator("#wzWithdrawalsChart .wz-chart-axis-y").allTextContents();
    const capitalAxis = await page.locator("#wzCapitalChart .wz-chart-axis-y").allTextContents();
    expect(new Set(withdrawalAxis).size).toBe(withdrawalAxis.length);
    expect(withdrawalAxis.some((label) => label.includes("tys."))).toBe(false);
    await expect(page.locator("#wzCapitalChart .wz-chart-unit")).toHaveText("tys. zł");
    expect(new Set(capitalAxis).size).toBe(capitalAxis.length);
    expect(capitalAxis.some((label) => label.includes("tys."))).toBe(false);
});

test("Dymek w kaflu Kluczowe liczby nie jest przycinany przez kontener", async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) <= 640, "desktop hover check");
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await page.evaluate((plan) => {
        wzSaveState();
        localStorage.setItem(
            "fire.wizardPlan",
            JSON.stringify({ version: WIZARD_PLAN_VERSION, plan, body: wzPlanBody(), selectedScenario: "base" })
        );
    }, PLAN);
    await page.goto("/wizard?restore=1", { waitUntil: "networkidle" });
    const tip = page.locator("#wzMetrics .ig-tile").first().locator(".tip");
    await tip.scrollIntoViewIfNeeded();
    await tip.hover();
    const tooltip = tip.locator(".tooltip");
    await expect(tooltip).toBeVisible();
    // Środek i górna krawędź dymka muszą być na wierzchu, nie pod kontenerem.
    const hit = await tooltip.evaluate((node) => {
        const r = node.getBoundingClientRect();
        return [[r.left + r.width / 2, r.top + 4], [r.left + r.width / 2, r.top + r.height / 2]]
            .every(([x, y]) => node.contains(document.elementFromPoint(x, y)));
    });
    expect(hit).toBe(true);
});

test("Plan z krachem dociągnięty w tle nie przesuwa wyniku", async ({ page }) => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const crashPlan = JSON.parse(JSON.stringify(PLAN));
    Object.values(crashPlan.scenarios || {}).forEach((scenario) => { scenario.feasible = false; });
    await page.route("**/api/wizard/plan", async (route) => {
        const body = JSON.parse(route.request().postData() || "{}");
        if (!body.answers?.crash_at_fire) return route.continue();
        await gate;
        await route.fulfill({ json: crashPlan });
    });
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await page.evaluate((plan) => {
        wzSaveState();
        localStorage.setItem(
            "fire.wizardPlan",
            JSON.stringify({ version: WIZARD_PLAN_VERSION, plan, body: wzPlanBody(), selectedScenario: "base" })
        );
    }, PLAN);
    const crashRequest = page.waitForRequest((r) => r.url().endsWith("/api/wizard/plan"));
    await page.goto("/wizard?restore=1");
    await expect(page.locator("#wzResult")).toBeVisible({ timeout: 120_000 });
    await crashRequest;
    await expect(page.locator("#wzYearTable table")).toHaveCount(1, { timeout: 30_000 });

    const positions = () => page.evaluate(() =>
        [...document.querySelectorAll("[data-results-section]")]
            .map((node) => Math.round(node.getBoundingClientRect().top + window.scrollY))
    );
    const before = await positions();
    const crashButton = page.locator('#wzScenariosBox [data-crash-mode="on"]');
    await expect(crashButton.locator(".wz-pick-warn")).toHaveCount(0);
    release();
    await expect(crashButton.locator(".wz-pick-warn")).toHaveCount(1);
    expect(await positions()).toEqual(before);

    // Wybór po dojściu wyniku nie czeka i nie pokazuje loadera.
    await crashButton.click();
    await expect(page.locator("[data-results-waiting]")).toHaveCount(0);
    await expect(page.locator("[data-results-hero]")).toContainText("z krachem");
    await expect(page.locator("#wzMetrics .wz-metrics-variant")).toHaveCount(0);

    // Powrót (np. z Symulatora) odtwarza krach z pamięci, bez nowego zapytania.
    let crashCalls = 0;
    page.on("request", (request) => {
        if (request.url().endsWith("/api/wizard/plan")) crashCalls += 1;
    });
    await page.goto("/wizard?restore=1", { waitUntil: "networkidle" });
    await expect(page.locator('#wzScenariosBox [data-crash-mode="on"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-results-hero]")).toContainText("z krachem");
    expect(crashCalls).toBe(0);
});

test("Symulator pokazuje wspólne planowanie i wykresy SVG", async ({ page }) => {
    const input = PLAN.input;

    await page.goto("/sim", { waitUntil: "networkidle" });
    await page.evaluate((input) => {
        localStorage.setItem(
            "fire.wizardDraft",
            JSON.stringify({ version: 5, input, source: "test" })
        );
    }, input);
    await page.goto("/sim?wizard=1", { waitUntil: "networkidle" });

    await expect(page.locator(".stage-block").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#results")).toBeHidden();
    await page.locator("#simulateBtn").click();
    await expect(page.locator("#results")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#wzHeroAnswer")).not.toBeEmpty();
    await expect(page.locator("#wzMetrics .ig-tile.is-budget")).toHaveCount(1);
    await expect(page.locator("#wzMetrics .ig-tile.is-wealth .ig-spark")).toHaveCount(1);
    await expect(page.locator("[data-results-plan-time] .wz-gantt-row")).not.toHaveCount(0);
    await expect(page.locator("[data-results-plan-time] .stage-line")).not.toHaveCount(0);
    await expect(page.locator("#wzAccountFlows tbody tr")).not.toHaveCount(0);
    await expect(page.locator("#wzWithdrawalsChart svg")).toBeVisible();
    await expect(page.locator("#wzCapitalChart svg")).toBeVisible();
    await expect(page.locator("#wzChartMilestonesToggle")).toBeVisible();
    await expect(page.locator("#wzYearTable tr.post-horizon")).toHaveCount(1);
    await expect(page.locator("#wzFacts .chip")).not.toHaveCount(0);
    await expect(page.locator("#wzWithdrawalsChart .wz-chart-axis-text").last()).toHaveText("100");
    await expect(page.locator("#wzCapitalChart .wz-chart-axis-text").last()).toHaveText("100");
    const chartAges = await page.evaluate(() => ({
        withdrawals: [
            ...document.querySelectorAll(
                "#wzWithdrawalsChart .wz-chart-axis-text:not(.wz-chart-axis-y)"
            ),
        ].map((node) => node.textContent),
        capital: [
            ...document.querySelectorAll(
                "#wzCapitalChart .wz-chart-axis-text:not(.wz-chart-axis-y)"
            ),
        ].map((node) => node.textContent),
    }));
    expect(chartAges.capital).toEqual(chartAges.withdrawals);
    const chartGeometry = await page.locator("#wzWithdrawalsChart").evaluate((container) => {
        const svg = container.querySelector("svg");
        return {
            clientWidth: container.clientWidth,
            viewBoxWidth: svg?.viewBox?.baseVal?.width || 0,
            height: Math.round(svg?.getBoundingClientRect().height || 0),
        };
    });
    expect(Math.abs(chartGeometry.viewBoxWidth - chartGeometry.clientWidth)).toBeLessThan(2);
    expect(chartGeometry.height).toBeLessThan(300);
});
