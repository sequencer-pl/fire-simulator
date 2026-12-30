import { test, expect } from "@playwright/test";
import { currentStepId } from "./wizard-steps.js";

test.setTimeout(180_000);

async function chooseRadio(page, name, value) {
    await page.locator(`label:has(input[name="${name}"][value="${value}"])`).click();
}

async function fillInput(page, selector, value) {
    const input = page.locator(selector);
    await input.fill(String(value));
}

async function fillScenarioStep(page, step, scenario) {
    if (step === "profil") {
        await chooseRadio(page, "wzGender", scenario.gender || "m");
        await fillInput(page, "#wzAge", scenario.age ?? 40);
        await chooseRadio(page, "wzEmployment", scenario.employment || "employee");
    } else if (step === "employee") {
        await fillInput(page, "#wzEtatSalary", scenario.salary ?? 10_000);
        await chooseRadio(page, "wzPpkState", "never");
        await chooseRadio(page, "wzPpeState", "never");
    } else if (step === "b2b") {
        await chooseRadio(page, "wzB2bTaxForm", scenario.b2bTaxForm || "lump_sum");
        await chooseRadio(page, "wzB2bLumpRate", "0.12");
        await chooseRadio(page, "wzB2bZusMode", "full");
        await chooseRadio(page, "wzB2bSickness", "no");
        await fillInput(page, "#wzB2bSalary", scenario.salary ?? 18_000);
        await fillInput(page, "#wzB2bCosts", 0);
    } else if (step === "zus") {
        await chooseRadio(page, "wzHasZusCap", "no");
        await chooseRadio(page, "wzHasOfe", "no");
        await chooseRadio(page, "wzFamilyHealth", scenario.familyHealth || "no");
    } else if (step === "oszczednosci") {
        if (scenario.path !== 2) {
            await fillInput(page, "#wzSavings", scenario.savings ?? 2_000);
        }
        await chooseRadio(page, "wzHasObligations", "no");
    } else if (step === "kapital") {
        await chooseRadio(page, "wzHasRealEstate", "no");
    } else if (step === "sabbatical") {
        if (scenario.path !== 1) {
            await fillInput(page, "#wzTarget", scenario.target ?? 6_000);
        }
        if (scenario.re != null) {
            await fillInput(page, "#wzRe", scenario.re);
        }
    }
}

async function waitForAllocation(page) {
    await page.waitForFunction(() => {
        const list = document.getElementById("wzSuggestList");
        return list
            && !list.querySelector(".spinner")
            && Boolean(list.querySelector(
                ".wz-suggest-row, .wz-manual-alloc-row, .wz-suggest-empty, .banner"
            ));
    }, null, { timeout: 60_000 });
}

async function runWizardScenario(page, scenario) {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await chooseRadio(page, "wzPath", String(scenario.path));
    let step = await currentStepId(page);
    for (let attempt = 0; step !== "strategia" && attempt < 12; attempt += 1) {
        await fillScenarioStep(page, step, scenario);
        await page.locator("#wzNextBtn").click();
        step = await currentStepId(page);
    }
    expect(step).toBe("strategia");

    if (scenario.mode === "manual") {
        await chooseRadio(page, "wzOptimizeMode", "manual");
        await waitForAllocation(page);
        if (scenario.seedProfile) {
            const seed = page.locator(`[data-profile-seed="${scenario.seedProfile}"]`);
            await page.evaluate(() => {
                const original = window.fetch.bind(window);
                window.fetch = async (...args) => {
                    if (String(args[0]).includes("/api/wizard/suggest")) {
                        await new Promise((resolve) => setTimeout(resolve, 400));
                    }
                    return original(...args);
                };
            });
            await seed.click();
            await expect(page.locator("#wzSeedLoader")).toBeVisible();
            await expect(page.locator("#wzSuggestPreviewContent")).toBeHidden();
            await expect(page.locator("#wzSeedLoader")).toBeHidden({ timeout: 15_000 });
            await expect(seed).toHaveAttribute("aria-pressed", "true");
            await expect(seed).toHaveClass(/is-selected/);
            if (scenario.editAfterSeed) {
                await page.locator('.wz-manual-amount[data-account="broker"]').fill("1");
                await expect(seed).toHaveAttribute("aria-pressed", "false");
                await expect(seed).not.toHaveClass(/is-selected/);
            }
        }
    }

    const planResponsePromise = page.waitForResponse((response) => (
        response.url().includes("/api/wizard/plan") && response.request().method() === "POST"
    ), { timeout: 120_000 });
    await page.locator("#wzNextBtn").click();
    const planResponse = await planResponsePromise;
    const planData = await planResponse.json();
    if (scenario.noCashWarning) {
        const warnings = planData.projection?.warnings || [];
        expect(warnings.join(" ")).not.toContain("gotówce");
    }
    await expect(page.locator("#wzResult")).toBeVisible({ timeout: 120_000 });
    await expect(page.locator("#wzResultError")).toBeHidden();
    await expect(page.locator(".wz-hero-answer")).toBeVisible();
    expect(errors).toEqual([]);
}

const SCENARIOS = [
    {
        name: "ścieżka 1 — etat, auto, zwykłe oszczędności",
        path: 1,
        age: 32,
        salary: 12_000,
        savings: 2_500,
        re: 55,
        mode: "auto",
    },
    {
        name: "ścieżka 1 — B2B, ręczny podział z propozycji",
        path: 1,
        age: 35,
        employment: "b2b",
        salary: 18_000,
        savings: 4_000,
        re: 52,
        mode: "manual",
        seedProfile: "cautious",
        editAfterSeed: true,
    },
    {
        name: "ścieżka 2 — duża pula i auto",
        path: 2,
        age: 40,
        salary: 25_000,
        target: 8_000,
        re: 45,
        mode: "auto",
        noCashWarning: true,
    },
    {
        name: "ścieżka 2 — ręczny podział z propozycji",
        path: 2,
        age: 38,
        salary: 15_000,
        target: 5_000,
        re: 50,
        mode: "manual",
        seedProfile: "balanced",
    },
    {
        name: "ścieżka 3 — wiek FIRE, auto",
        path: 3,
        age: 35,
        salary: 10_000,
        savings: 2_500,
        target: 4_000,
        mode: "auto",
    },
    {
        name: "ścieżka 3 — bez pracy, ręczny podział z propozycji",
        path: 3,
        age: 45,
        employment: "not_working",
        savings: 3_000,
        target: 2_500,
        mode: "manual",
        seedProfile: "dynamic",
    },
];

for (const scenario of SCENARIOS) {
    test(`@scenarios ${scenario.name}`, async ({ page }) => {
        await runWizardScenario(page, scenario);
    });
}
