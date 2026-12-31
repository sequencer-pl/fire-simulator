import fs from "node:fs";
import { test, expect } from "@playwright/test";

test("wiek zakończenia musi być większy niż wiek rozpoczęcia", async ({ page }) => {
    await page.goto("/sim", { waitUntil: "networkidle" });
    await page.locator("#emptyAddAccumulationBtn").click();
    const block = page.locator(".stage-block").first();
    await block.locator(".start-age").fill("50");
    await block.locator(".end-age").fill("40");

    await expect(page.locator("#simulateBtn")).toBeDisabled();
    await expect(block.locator(".stage-hint")).toContainText(
        "Wiek zakończenia musi być większy niż wiek rozpoczęcia."
    );
});

test("IKZE: cel zwrotu jest wymagany, auto-dodaje konto i blokuje symulację", async ({ page }) => {
    await page.goto("/sim", { waitUntil: "networkidle" });
    await page.locator("#emptyAddAccumulationBtn").click();
    await page.locator('.account-toggle[data-account="ikze"]').first().click();

    const ikzeCard = page.locator('.account-card[data-account="ikze"]');
    const select = ikzeCard.locator('[data-key="ikze_refund_target"]');
    await expect(select).toHaveValue("");

    // Dopłata > 0 bez wybranego celu blokuje „Symuluj”.
    await ikzeCard.locator('[data-key="annual_contribution"]').fill("11304");
    await expect(page.locator("#simulateBtn")).toBeDisabled();

    await select.selectOption("deposit");
    const lokataCard = page.locator('.account-card[data-account="deposit"]');
    await expect(lokataCard).toBeVisible();
    await expect(lokataCard).toContainText("pochodzi ze zwrotu ulgi IKZE");
    await expect(page.locator("#simulateBtn")).toBeEnabled();

    let payload = await page.evaluate(() => gatherFormData());
    expect(payload.stages[0].accounts.ikze.ikze_refund_target).toBe("deposit");
    expect(payload.stages[0].accounts.deposit).toBeDefined();

    // Usunięcie konta-celu czyści wybór i znowu blokuje symulację.
    await lokataCard.locator(".remove-account-btn").click();
    await expect(select).toHaveValue("");
    await expect(page.locator("#simulateBtn")).toBeDisabled();
    await expect(page.locator(".refund-source-note")).toHaveCount(0);

    await select.selectOption("none");
    await expect(page.locator("#simulateBtn")).toBeEnabled();
    payload = await page.evaluate(() => gatherFormData());
    expect(payload.stages[0].accounts.ikze.ikze_refund_target).toBe("none");
});

test("nazwa etapu z importu jest escapowana", async ({ page }) => {
    await page.goto("/sim", { waitUntil: "networkidle" });
    const evil = '"><img src=x onerror=alert(1)>';
    const payload = {
        schema: "fire-simulation/v3",
        name: "xss",
        input: {
            stages: [
                {
                    stage_type: "accumulation",
                    name: evil,
                    start_age: 40,
                    end_age: 41,
                    accounts: { broker: { starting_balance: 1000, roi: 0.0 } },
                },
            ],
            max_age: 100,
            gender: "m",
            monthly_gross: 0,
            inflation: null,
        },
    };

    let dialogSeen = false;
    page.on("dialog", async (dialog) => {
        dialogSeen = true;
        await dialog.dismiss();
    });

    await page.setInputFiles("#importSimInput", {
        name: "xss.sim.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(payload)),
    });
    await page.locator("#simulateBtn").click();
    await expect(page.locator("#results")).toBeVisible();

    await expect(page.locator(".stage-block .stage-name").first()).toHaveValue(evil);
    await expect(page.locator("#resultsTable td.col-stage").first()).toContainText("<img");
    expect(dialogSeen).toBe(false);

    const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.locator("#exportSimBtn").click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.sim\.json$/);
    const exported = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
    expect(exported.schema).toBe("fire-simulation/v3");
    expect(exported.input.stages.length).toBeGreaterThan(0);
});

test("Symulator przełącza scenariusz rynkowy i test krachu w wynikach", async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) <= 640, "desktop functional check");
    const plan = JSON.parse(
        fs.readFileSync(new URL("./fixtures/plan-response.json", import.meta.url), "utf8")
    );
    await page.goto("/sim", { waitUntil: "networkidle" });
    await page.evaluate((input) => {
        localStorage.setItem("fire.wizardDraft", JSON.stringify({ version: 5, input, source: "test" }));
    }, plan.input);
    await page.goto("/sim?wizard=1", { waitUntil: "networkidle" });
    await page.locator("#simulateBtn").click();

    const hero = page.locator("[data-results-hero]");
    await expect(hero).toContainText("REALNE");
    const base = await hero.locator(".wz-hero-value").textContent();

    const bear = page.waitForRequest((r) => r.url().includes("/api/simulate?scenario=conservative&crash=false"));
    await page.locator('[data-results-scenarios] [data-scenario="conservative"]').click();
    await bear;
    await expect(hero).toContainText("BESSA");
    await expect(hero.locator(".wz-hero-value")).not.toHaveText(base);

    await page.locator('[data-results-scenarios] [data-crash-mode="on"]').click();
    await expect(hero).toContainText("BESSA · Z KRACHEM");
    await expect(hero).toContainText("Bez krachu:");
    await expect(page.locator("[data-results-metrics] .wz-metrics-variant")).toHaveCount(0);
});


test("Symulator pokazuje loader z podpowiedzią podczas liczenia wyników", async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) <= 640, "desktop functional check");
    const plan = JSON.parse(
        fs.readFileSync(new URL("./fixtures/plan-response.json", import.meta.url), "utf8")
    );
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    await page.route(/\/api\/simulate/, async (route) => {
        await gate;
        await route.continue();
    });
    await page.goto("/sim", { waitUntil: "networkidle" });
    await page.evaluate((input) => {
        localStorage.setItem("fire.wizardDraft", JSON.stringify({ version: 5, input, source: "test" }));
    }, plan.input);
    await page.goto("/sim?wizard=1", { waitUntil: "networkidle" });

    await page.locator("#simulateBtn").click();
    const dialog = page.locator("dialog.wz-quick-modal");
    await expect(dialog).toBeVisible();
    const loader = dialog.locator("[data-hint-loader]");
    await expect(loader.locator(".progress")).toBeVisible();
    await expect(loader.locator(".spinner")).toHaveCount(0);
    await expect(loader.locator(".wz-loader-tip-text")).toHaveText(
        /Za chwilę zobaczysz wyniki symulacji\.|Przeliczam cały plan od nowa — etapy, podatki i ZUS\./
    );

    release();
    await expect(dialog).toBeHidden();
    await expect(page.locator("#results")).toBeVisible({ timeout: 30_000 });
});

test("Symulator pokazuje loader przy zmianie scenariusza, a cache pomija loader", async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) <= 640, "desktop functional check");
    const plan = JSON.parse(
        fs.readFileSync(new URL("./fixtures/plan-response.json", import.meta.url), "utf8")
    );
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    await page.route(/\/api\/simulate\?scenario=conservative/, async (route) => {
        await gate;
        await route.continue();
    });
    await page.goto("/sim", { waitUntil: "networkidle" });
    await page.evaluate((input) => {
        localStorage.setItem("fire.wizardDraft", JSON.stringify({ version: 5, input, source: "test" }));
    }, plan.input);
    await page.goto("/sim?wizard=1", { waitUntil: "networkidle" });

    const hero = page.locator("[data-results-hero]");
    await page.locator("#simulateBtn").click();
    await expect(hero).toContainText("REALNE", { timeout: 30_000 });

    const dialog = page.locator("dialog.wz-quick-modal");
    await page.locator('[data-results-scenarios] [data-scenario="conservative"]').click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(".wz-loader-tip-text")).toHaveText(
        /Za chwilę zobaczysz wyniki symulacji\.|Przeliczam cały plan od nowa — etapy, podatki i ZUS\./
    );
    release();
    await expect(dialog).toBeHidden();
    await expect(hero).toContainText("BESSA");

    await page.evaluate(() => {
        window.__loaderOpened = false;
        const observer = new MutationObserver(() => {
            if (document.getElementById("hintLoaderDialog")?.open) window.__loaderOpened = true;
        });
        observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
    });
    await page.locator('[data-results-scenarios] [data-scenario="base"]').click();
    await expect(hero).toContainText("REALNE");
    expect(await page.evaluate(() => window.__loaderOpened)).toBe(false);
});

test("Symulator: stały cel wypłaty z planu jest widoczny i edytowalny w UI", async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) <= 640, "desktop functional check");
    await page.goto("/sim", { waitUntil: "networkidle" });
    await page.evaluate(() => {
        populateStages({
            max_age: 89,
            monthly_gross: 12000,
            obligations: [],
            stages: [
                {
                    stage_type: "accumulation",
                    name: "Akumulacja",
                    start_age: 40,
                    end_age: 55,
                    accounts: { broker: { starting_balance: 100000, annual_contribution: 12000, roi: 0.03 } },
                    withdrawal_target_gross_monthly: 0,
                },
                {
                    stage_type: "withdrawal",
                    name: "Realizacja",
                    start_age: 55,
                    end_age: 90,
                    accounts: { broker: { starting_balance: 100000, roi: 0.03, buffer: 20000 } },
                    withdrawal_target_gross_monthly: 4321.5,
                },
            ],
        });
        updateStageHints(document.getElementById("stages-container"));
    });

    const target = page.locator(".stage-block").nth(1).locator(".withdrawal-target");
    await expect(target).toHaveValue("4321.5");
    await expect(page.locator(".stage-block").nth(1).locator(".stage-hint")).toContainText("Bufor");

    await target.fill("3500");
    await target.dispatchEvent("input");

    const requestPromise = page.waitForRequest((r) => new URL(r.url()).pathname === "/api/simulate");
    await page.locator("#simulateBtn").click();
    const request = await requestPromise;
    const sent = JSON.parse(request.postData());
    expect(sent.stages[1].withdrawal_target_gross_monthly).toBe(3500);
});
