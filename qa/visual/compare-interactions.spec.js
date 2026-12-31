import { test, expect } from "@playwright/test";

function simulationInput(roi, startBalance = 100_000, endAge = 70) {
    return {
        stages: [
            {
                stage_type: "accumulation",
                name: "Akumulacja",
                start_age: 40,
                end_age: 50,
                accounts: {
                    broker: { starting_balance: startBalance, roi, annual_contribution: 12_000 },
                },
            },
            {
                stage_type: "withdrawal",
                name: "Realizacja",
                start_age: 50,
                end_age: endAge,
                accounts: { broker: { roi } },
            },
        ],
        max_age: endAge - 1,
    };
}

function simFile(name, input) {
    return {
        name: `${name}.sim.json`,
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify({
            schema: "fire-simulation/v3",
            name,
            exported_at: new Date().toISOString(),
            source: "simulator",
            input,
        })),
    };
}

test.beforeEach(({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) <= 640, "desktop functional check");
});

test("Dymek przy tytule Porównywarki jest nad treścią strony", async ({ page }) => {
    await page.goto("/compare", { waitUntil: "networkidle" });
    const tip = page.locator(".page-title .tip");
    await tip.hover();
    const tooltip = tip.locator(".tooltip");
    await expect(tooltip).toBeVisible();
    const hit = await tooltip.evaluate((node) => {
        const r = node.getBoundingClientRect();
        return [[r.left + r.width / 2, r.top + 4], [r.left + r.width / 2, r.top + r.height / 2]]
            .every(([x, y]) => node.contains(document.elementFromPoint(x, y)));
    });
    expect(hit).toBe(true);
});

test("Porównywarka wczytuje .sim.json, pokazuje różnice i odrzuca .config.json", async ({ page }) => {
    await page.goto("/compare", { waitUntil: "networkidle" });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("#cmpEmptyState")).toBeVisible();

    await page.setInputFiles("#cmpJsonInput", [
        simFile("Plan A", simulationInput(0.05)),
        simFile("Plan B", simulationInput(0.03, 150_000, 75)),
    ]);

    const cards = page.locator(".cmp-plan");
    await expect(cards).toHaveCount(2);
    await expect(page.locator(".cmp-plan-name")).toHaveText(["Plan A", "Plan B"]);
    // Pierwszy plan jest punktem odniesienia, bez rankingu „lidera”.
    await expect(cards.first().locator(".chip-primary")).toContainText("Odniesienie");
    await expect(page.locator("#cmpResults")).not.toContainText("Lider");
    // Różne horyzonty: sumy nieporównywalne, różnice w założeniach widoczne.
    await expect(page.locator("#cmpResults .banner-warn")).toBeVisible();
    await expect(page.locator("#cmpResults .cmp-table").first()).toContainText("Horyzont");
    await expect(page.locator(".cmp-chart-svg")).toHaveCount(1);
    await expect(page.locator(".cmp-lane")).toHaveCount(3);

    await page.locator("#cmpClearBtn").click();
    await expect(page.locator("#cmpEmptyState")).toBeVisible();

    await page.setInputFiles("#cmpJsonInput", {
        name: "moj.config.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify({ schema: "fire-config/v2", name: "Moja konfiguracja", config: {} })),
    });
    await expect(page.locator("#errorMsg")).toBeVisible();
    await expect(page.locator("#errorMsg")).toContainText("plik konfiguracji");
});

test("Porównywarka dodaje plan z Symulatora, zmienia odniesienie i pamięta listę", async ({ page }) => {
    await page.goto("/compare", { waitUntil: "networkidle" });
    await page.evaluate((input) => {
        localStorage.clear();
        localStorage.setItem("fire.simLast", JSON.stringify({ version: 1, input }));
    }, simulationInput(0.04));
    await page.reload({ waitUntil: "networkidle" });

    await page.locator('#cmpEmptyState [data-cmp-add="simulator"]').click();
    await expect(page.locator(".cmp-plan")).toHaveCount(1);
    await page.locator('.cmp-head [data-cmp-add="simulator"]').click();
    await expect(page.locator(".cmp-plan-name")).toHaveText(["Plan z Symulatora", "Plan z Symulatora (2)"]);

    await page.locator("[data-cmp-ref='1']").click();
    await expect(page.locator(".cmp-plan").nth(1).locator(".chip-primary")).toContainText("Odniesienie");

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator(".cmp-plan")).toHaveCount(2);
    await expect(page.locator(".cmp-plan").nth(1).locator(".chip-primary")).toContainText("Odniesienie");

    await page.locator("[data-cmp-remove='0']").click();
    await expect(page.locator(".cmp-plan")).toHaveCount(1);
    await expect(page.locator(".cmp-plan-name")).toHaveText(["Plan z Symulatora (2)"]);
});
