import fs from "node:fs";
import { test, expect } from "@playwright/test";
import { advanceToStep, currentStepId, fillStep } from "./wizard-steps.js";

test.setTimeout(150_000);

async function expectNoHorizontalOverflow(page) {
    const dimensions = await page.evaluate(() => ({
        viewport: window.innerWidth,
        document: document.documentElement.scrollWidth,
    }));
    expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1);
}

async function openManualAllocation(page) {
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await advanceToStep(page, "strategia");
    await page.locator('label:has(input[name="wzOptimizeMode"][value="manual"])').click();
    await page.waitForFunction(() => {
        const list = document.getElementById("wzSuggestList");
        return list
            && !list.querySelector(".spinner")
            && Boolean(list.querySelector(
                ".wz-suggest-row, .wz-manual-alloc-row, .wz-suggest-empty, .banner"
            ));
    });
}

test("/wizard opens with empty facts and no preselected answers", async ({ page }) => {
    await page.goto("/wizard", { waitUntil: "networkidle" });

    await expect(page.locator(".wizard")).toBeVisible();
    await expect(page.locator("#wzAge")).toHaveValue("");
    await expect(page.locator("#wzAgeRange")).toBeEnabled();
    await expect(page.locator("#wzAgeRange")).toHaveClass(/is-unset/);
    await expect(page.locator("#wzAgeRange")).toHaveAttribute("aria-valuetext", "Nie ustawiono");
    await expect(page.locator('input[name="wzGender"]:checked')).toHaveCount(0);
    await expect(page.locator('input[name="wzEmployment"]:checked')).toHaveCount(0);
    await expect(page.locator("#wzEtatSalary")).toHaveValue("");
    await expect(page.locator("#wzZusWarning")).toBeHidden();
    await expect(page.locator("#wzStepCount")).toHaveText("Krok 1 / 9");
    if ((page.viewportSize()?.width ?? 0) <= 640) {
        await expect(page.locator("#siteMenuBtn")).toBeVisible();
    } else {
        await expect(page.locator("#siteMenuBtn")).toBeHidden();
    }
});

test("empty sliders set values without typing", async ({ page }) => {
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await page.locator("#wzNextBtn").click();
    await expect(page.locator('.wz-step[data-step-id="profil"]')).toBeVisible();
    const age = page.locator("#wzAge");
    const ageRange = page.locator("#wzAgeRange");
    await expect(age).toHaveValue("");
    await expect(ageRange).toBeEnabled();
    await expect(ageRange).toHaveClass(/is-unset/);
    await expect(ageRange).toHaveAttribute("aria-valuetext", "Nie ustawiono");
    await ageRange.evaluate((el) => {
        el.value = "42";
        el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await expect(age).toHaveValue("42");
    await expect(ageRange).not.toHaveClass(/is-unset/);
    await expect(ageRange).not.toHaveAttribute("aria-valuetext", /.*/);
    await age.fill("");
    await expect(ageRange).toHaveClass(/is-unset/);
    await expect(ageRange).toBeEnabled();
});

test("ZUS retirement age enforces the statutory minimum by gender", async ({ page }) => {
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await advanceToStep(page, "zus");
    await page.locator('label:has(input[name="wzHasZusCap"][value="no"])').click();
    await page.locator('label:has(input[name="wzHasOfe"][value="no"])').click();
    await page.locator('label:has(input[name="wzFamilyHealth"][value="no"])').click();
    const retirement = page.locator("#wzRetirement");
    await expect(retirement).toHaveAttribute("min", "65");
    await expect(retirement).toHaveValue("65");
    await retirement.fill("55");
    await page.locator("#wzNextBtn").click();
    await expect(page.locator('.wz-step[data-step-id="zus"]')).toBeVisible();
    await expect(page.locator("#wzValidationError"))
        .toContainText("ustawowym wiekiem emerytalnym (65 lat)");

    await page.locator("#wzBackBtn").click();
    await page.locator("#wzBackBtn").click();
    await expect(page.locator('.wz-step[data-step-id="profil"]')).toBeVisible();
    await page.locator('label:has(input[name="wzGender"][value="f"])').click();
    await page.locator("#wzNextBtn").click();
    await page.locator("#wzNextBtn").click();
    await expect(page.locator('.wz-step[data-step-id="zus"]')).toBeVisible();
    await expect(retirement).toHaveAttribute("min", "60");
    await expect(retirement).toHaveValue("60");
});

test("first-step onboarding is dismissible once per browser and also lives in help", async ({ page }) => {
    await page.goto("/wizard", { waitUntil: "networkidle" });
    const onboarding = page.locator("#wzOnboarding");
    await expect(onboarding).toBeVisible();
    await expect(onboarding).toContainText("Jak korzystać z Asystenta");
    await expect(onboarding.locator("li")).toHaveCount(3);
    await expect(onboarding).toContainText("Przybliżona kwota w zupełności wystarczy.");
    await onboarding.getByRole("button", { name: "Rozumiem" }).click();
    await expect(onboarding).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem("fire.asystentOnboarding"))).toBe("1");

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("#wzOnboarding")).toBeHidden();
    await page.goto("/help#jak-korzystac-z-asystenta", { waitUntil: "networkidle" });
    await expect(page.locator("#jak-korzystac-z-asystenta")).toBeVisible();
    await expect(page.locator("#jak-korzystac-z-asystenta")).toContainText("Nie wiesz, co wpisać?");
});

test("mobile navigation hides the tab bar during assistant steps and restores the saved step", async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) > 640, "mobile-only navigation check");
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await expect(page.locator(".tabbar")).toBeHidden();
    await page.locator("#wzNextBtn").click();
    await expect(page.locator('.wz-step[data-step-id="profil"]')).toBeVisible();

    await page.locator("#siteMenuBtn").click();
    const menu = page.locator("#siteMenu");
    await expect(menu).toBeVisible();
    await expect(menu).toContainText("Porównywarka");
    await expect(menu).toContainText("Konfiguracja");
    await expect(menu).toContainText("Pomoc");
    await expect(menu).toContainText("Dane i prywatność");
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(page.locator("#siteMenuBtn")).toHaveAttribute("aria-expanded", "false");

    await page.locator("#siteMenuBtn").click();
    await menu.locator('[data-site-link="sim"]').click();
    await expect(page).toHaveURL(/\/sim$/);
    await expect(page.locator('.wz-step[data-step-id="profil"]')).toHaveCount(0);
    await expect(page.locator(".tabbar")).toBeVisible();
    await expect(page.locator(".tabbar a")).toHaveCount(3);
    await expect(page.locator(".tabbar")).not.toContainText("Konfiguracja");

    await page.locator('.tabbar a[data-nav="asystent"]').click();
    await expect(page).toHaveURL(/\/wizard\?restore=1$/);
    await expect(page.locator('.wz-step[data-step-id="profil"]')).toBeVisible();
});

test("new plan from previous data copies facts, resets decisions and marks age", async ({ page }) => {
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await page.locator("#wzNextBtn").click();
    await page.locator('label:has(input[name="wzGender"][value="f"])').click();
    await page.locator("#wzAge").fill("33");
    await page.locator('label:has(input[name="wzEmployment"][value="employee"])').click();
    await page.locator("#wzNextBtn").click();
    await page.locator("#wzEtatSalary").fill("12345");
    await page.locator('label:has(input[name="wzPpkState"][value="never"])').click();
    await page.locator('label:has(input[name="wzPpeState"][value="never"])').click();
    await page.locator("#wzNextBtn").click();
    await page.locator('label:has(input[name="wzHasZusCap"][value="yes"])').click();
    await page.locator("#wzZusBalance").fill("100000");
    await page.evaluate(() => {
        wzSaveState();
        const input = {
            stages: [{
                stage_type: "withdrawal",
                name: "Wypłaty",
                start_age: 60,
                end_age: 85,
                accounts: {},
            }],
            max_age: 85,
        };
        localStorage.setItem(WIZARD_PLAN_KEY, JSON.stringify({
            version: WIZARD_PLAN_VERSION,
            plan: { input, scenario_inputs: { base: input } },
            body: { path: 1, answers: { strategy: "balanced", risk_profile: "balanced" } },
            selectedScenario: "base",
        }));
    });

    await page.goto("/wizard", { waitUntil: "networkidle" });
    await expect(page.locator("#wzResumePanel")).toBeVisible();
    await expect(page.locator("#wzSeedNote")).toBeHidden();
    await expect(page.locator("#wzAge")).toHaveValue("");
    await expect(page.locator("#wzEtatSalary")).toHaveValue("");
    await expect(page.locator("#wzSeedNewBtn")).toBeVisible();
    await expect(page.locator("#wzStartNewBtn")).toHaveCount(0);
    await expect(page.locator("#wzClearDataBtn")).toHaveCount(0);
    await expect(page.locator("#wzResetBtn")).toBeVisible();
    await page.locator("#wzSeedNewBtn").click();
    await expect(page.locator("#wzSeedConfirm")).toBeVisible();
    await expect(page.locator("#wzSeedDownloadBtn")).toBeVisible();
    const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.locator("#wzSeedDownloadBtn").click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.sim\.json$/);
    const downloaded = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
    expect(downloaded.schema).toBe("fire-simulation/v3");
    expect(downloaded.source).toBe("wizard");
    expect(downloaded.input.stages).toHaveLength(1);
    await page.locator("#wzSeedConfirmBtn").click();

    await expect(page.locator("#wzStepCount")).toHaveText("Krok 1 / 9");
    await expect(page.locator("#wzSeedNote")).toBeVisible();
    await expect(page.locator("#wzSeedNote")).toContainText(/\d{2}\.\d{2}\.\d{4}/);
    await expect(page.locator('input[name="wzPath"][value="1"]')).toBeChecked();

    expect(new URL(page.url()).searchParams.get("restore")).toBe("1");
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("#wzStepCount")).toHaveText("Krok 1 / 9");
    await expect(page.locator("#wzSeedNote")).toBeVisible();
    await page.locator("#wzNextBtn").click();
    await expect(page.locator('.wz-step[data-step-id="profil"]')).toBeVisible();
    await expect(page.locator('input[name="wzGender"][value="f"]')).toBeChecked();
    await expect(page.locator("#wzAge")).toHaveValue("33");
    await expect(page.locator("#wzCopiedAgeNote")).toBeVisible();
    await expect(page.locator("#wzCopiedAgeNote")).toContainText(/\d{2}\.\d{2}\.\d{4}/);
    await page.locator("#wzAge").fill("34");
    await expect(page.locator("#wzCopiedAgeNote")).toBeHidden();
    await page.locator("#wzNextBtn").click();
    await expect(page.locator("#wzEtatSalary")).toHaveValue("12345");

    await advanceToStep(page, "wynik");
    await expect(page.locator("#wzResult")).toBeVisible({ timeout: 120_000 });
    const afterPlan = await page.evaluate(() => JSON.parse(localStorage.getItem("fire.wizardState") || "null")?.copiedFrom);
    expect(afterPlan).toBeNull();
    await page.evaluate(() => wzShowStep("cel"));
    await expect(page.locator("#wzSeedNote")).toBeHidden();
});

test("partial saved wizard restores only answered facts and reset forgets the draft", async ({ page }) => {
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await page.locator("#wzNextBtn").click();
    await page.locator('label:has(input[name="wzGender"][value="f"])').click();
    await page.locator("#wzAge").fill("33");
    await page.locator('label:has(input[name="wzEmployment"][value="employee"])').click();
    await page.locator("#wzNextBtn").click();
    await expect(page.locator('.wz-step[data-step-id="employee"]')).toBeVisible();

    await page.goto("/wizard?restore=1", { waitUntil: "networkidle" });
    await expect(page.locator('.wz-step[data-step-id="employee"]')).toBeVisible();
    await expect(page.locator("#wzEtatSalary")).toHaveValue("");
    await expect(page.locator("#wzEtatSalaryRange")).toBeEnabled();
    await expect(page.locator("#wzEtatSalaryRange")).toHaveClass(/is-unset/);
    await expect(page.locator('input[name="wzPpkState"]:checked')).toHaveCount(0);
    await expect(page.locator('input[name="wzPpeState"]:checked')).toHaveCount(0);
    await page.evaluate(() => {
        localStorage.setItem(WIZARD_DRAFT_KEY, JSON.stringify({ version: WIZARD_DRAFT_VERSION, input: { stages: [] } }));
    });

    await page.locator("#wzResetBtn").click();
    await expect(page.locator("#wzResetConfirm")).toBeVisible();
    await expect(page.locator("#wzResetConfirm")).toContainText("szkic przekazany do Symulatora");
    await page.locator("#wzResetConfirmBtn").click();
    await expect(page).toHaveURL(/\/wizard$/);
    const keys = await page.evaluate(() => ({
        state: localStorage.getItem("fire.wizardState"),
        plan: localStorage.getItem("fire.wizardPlan"),
        draft: localStorage.getItem("fire.wizardDraft"),
    }));
    expect(keys).toEqual({ state: null, plan: null, draft: null });
});

test("global clear from help removes app data and keeps unrelated browser keys", async ({ page }) => {
    await page.goto("/help", { waitUntil: "networkidle" });
    await page.evaluate(() => {
        localStorage.setItem("fire.config", JSON.stringify({ schema: "fire-config/v2", config: {} }));
        localStorage.setItem("fire.wizardState", "{}");
        localStorage.setItem("other.app", "keep");
    });
    await page.locator("#helpClearDataBtn").click();
    await expect(page.locator("#helpClearConfirm")).toBeVisible();
    await page.locator("#helpClearConfirmBtn").click();
    await expect(page.locator("#helpClearStatus")).toContainText("Usunięto dane");
    const remaining = await page.evaluate(() => ({
        config: localStorage.getItem("fire.config"),
        state: localStorage.getItem("fire.wizardState"),
        other: localStorage.getItem("other.app"),
    }));
    expect(remaining).toEqual({ config: null, state: null, other: "keep" });
});

test("salary starts empty and converts modes", async ({ page }) => {
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await advanceToStep(page, "employee");
    const salary = page.locator("#wzEtatSalary");
    await expect(salary).toHaveValue("");
    await expect(page.locator("#wzEtatSalaryRange")).toBeEnabled();
    await expect(page.locator("#wzEtatSalaryRange")).toHaveClass(/is-unset/);
    await expect(page.locator("#wzEtatSalaryLabel")).toContainText("brutto (zł/mies.)");
    await salary.fill("10000");
    await expect(page.locator("#wzEtatSalaryRange")).toBeEnabled();
    await expect(page.locator("#wzEtatSalaryPreview")).toBeVisible({ timeout: 10_000 });
    const resultValues = page.locator("#wzEtatSalaryPreview .wz-salary-preview-value.is-result");
    await expect(resultValues).toHaveCount(2);
    await expect(resultValues.first()).toContainText("/rok");
    await expect(resultValues.first()).toHaveCSS("font-weight", "700");
    await expect(page.locator("#wzEtatSalaryPreview .wz-salary-preview-sub").first())
        .toHaveCSS("font-weight", "500");

    await page.locator('label:has(input[name="wzEtatPeriod"][value="year"])').click();
    await expect(salary).toHaveValue("120000");
    await expect(page.locator("#wzEtatSalaryLabel")).toContainText("brutto (zł/rok)");
    await expect(resultValues.first()).toContainText("/mies.");
    await page.locator('label:has(input[name="wzEtatPeriod"][value="month"])').click();
    await expect(salary).toHaveValue("10000");
    await expect(page.locator("#wzEtatSalaryLabel")).toContainText("brutto (zł/mies.)");
    await expect(resultValues.first()).toContainText("/rok");

    await page.locator('label:has(input[name="wzEtatSalaryMode"][value="net"])').click();
    await expect(page.locator("#wzEtatSalaryLabel")).toContainText("netto (zł/mies.)");
    const netMonthly = Number(await salary.inputValue());
    expect(netMonthly).toBeGreaterThan(0);
    expect(netMonthly).toBeLessThan(10000);
    await expect(page.locator("#wzEtatSalaryPreview .wz-salary-preview-item")).toHaveCount(2);
    await page.locator('label:has(input[name="wzEtatSalaryMode"][value="gross"])').click();
    await expect(salary).toHaveValue("10000");
});

test("help link from the salary tooltip restores the employee step and saved salary", async ({ page }) => {
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await advanceToStep(page, "employee");
    await expect(page.locator('.wz-step[data-step-id="employee"]')).toBeVisible();
    const salary = page.locator("#wzEtatSalary");
    await salary.fill("9300");

    const tip = page.locator('.wz-step[data-step-id="employee"] .tip').first();
    await tip.scrollIntoViewIfNeeded();
    await tip.focus();
    const link = tip.locator('a[href="/help?from=wizard#etat"]');
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(/\/help\?from=wizard#etat$/);
    await expect(page.locator("#etat")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.locator('.help-head-actions a[href="/wizard?restore=1"]').click();
    await expect(page).toHaveURL(/\/wizard\?restore=1$/);
    await expect(page.locator('.wz-step[data-step-id="employee"]')).toBeVisible();
    await expect(page.locator("#wzEtatSalary")).toHaveValue("9300");
});

test("help is reachable from landing, keeps the glossary there, and returns to landing", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.locator(".landing-glossary")).toHaveCount(0);
    await expect(page.locator(".ln-help-link")).toContainText("Nie wiesz, skąd wziąć dane do planu?");
    await page.locator(".ln-help-link a").click();
    await expect(page).toHaveURL(/\/help\?from=home$/);
    await expect(page.locator("#slownik")).toBeVisible();
    await expect(page.locator("#jak-korzystac-z-asystenta")).toBeVisible();
    await expect(page.locator('.help-head-actions a[href="/"]')).toContainText("Wróć na stronę główną");
    await expect(page.locator('.help-head-actions a[href="/wizard"]')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);

    await page.goto("/help", { waitUntil: "networkidle" });
    await expect(page.locator(".help-head-actions")).toHaveCount(0);
    await expect(page.locator(".help-footer a")).toContainText("Przejdź do Asystenta");
    await expect(page.locator(".help-footer a")).toHaveAttribute("href", "/wizard");
});

test("help return link follows the section that opened it", async ({ page }) => {
    await page.goto("/sim", { waitUntil: "networkidle" });
    if ((page.viewportSize()?.width ?? 0) <= 640) {
        await page.locator("#siteMenuBtn").click();
        await page.locator('#siteMenu [data-site-link="help"]').click();
    } else {
        await page.locator('.topnav a[data-nav="pomoc"]').click();
    }
    await expect(page).toHaveURL(/\/help\?from=sim$/);
    await expect(page.locator(".help-head-actions")).toContainText("Wróć do Symulatora");
    await expect(page.locator(".help-head-actions a")).toHaveAttribute("href", "/sim");
});

test("ZUS warning is visible in the step and in the plan result", async ({ page }) => {
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await advanceToStep(page, "zus");
    await expect(page.locator('.wz-step[data-step-id="zus"]')).toBeVisible();
    await expect(page.locator("#wzZusWarning")).toBeHidden();

    await page.locator('label:has(input[name="wzHasZusCap"][value="no"])').click();
    await expect(page.locator("#wzZusWarning")).toBeVisible();
    await expect(page.locator("#wzZusWarning")).toContainText("Wynik może być mocno zaniżony.");
    await expect(page.locator('#wzZusWarning a[href="/help?from=wizard#zus"]')).toBeVisible();
    await expect(page.locator("#wzZusCapBox")).toBeHidden();
    const answers = await page.evaluate(() => wzCollectAnswers({ withAllocations: false }));
    expect(answers.zus_capital_omitted).toBe(true);

    await page.locator('label:has(input[name="wzHasZusCap"][value="yes"])').click();
    await expect(page.locator("#wzZusCapBox")).toBeVisible();
    await expect(page.locator("#wzZusWarning")).toBeHidden();
    await page.locator("#wzZusBalance").fill("400000");
    await expect(page.locator("#wzZusWarning")).toBeHidden();
    const knownAnswers = await page.evaluate(() => wzCollectAnswers({ withAllocations: false }));
    expect(knownAnswers.zus_capital_omitted).toBe(false);
    expect(knownAnswers.capital.zus).toBe(400000);

    await page.locator('label:has(input[name="wzHasZusCap"][value="no"])').click();
    await expect(page.locator("#wzZusWarning")).toBeVisible();
    await expect(page.locator("#wzZusCapBox")).toBeHidden();

    await advanceToStep(page, "wynik");
    await expect(page.locator("#wzResult")).toBeVisible({ timeout: 120_000 });
    await expect(page.locator("#wzWarnings")).toContainText("kapitału ZUS zgromadzonego do tej pory");
    await expect(page.locator("#wzFooter #wzHelpBtn")).toHaveAttribute("href", "/help?from=wizard");
    await expect(page.locator("#wzCompareBtn")).toHaveCount(0);
    if ((page.viewportSize()?.width ?? 0) <= 640) {
        await expect(page.locator(".tabbar")).toBeVisible();
        await expect(page.locator(".tabbar a")).toHaveCount(3);
    }
});

test("mobile layout stays within the screen throughout the employment path", async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) > 640, "mobile-only layout check");
    let planCalls = 0;
    page.on("request", (request) => {
        if (!request.url().includes("/api/wizard/plan")) return;
        // Plan z krachem dociąga się w tle; liczymy tylko zwykłe przeliczenia.
        if (JSON.parse(request.postData() || "{}").answers?.crash_at_fire) return;
        planCalls += 1;
    });
    await page.setViewportSize({ width: 320, height: 780 });
    await page.goto("/wizard", { waitUntil: "networkidle" });

    for (let step = 1; step < 9; step += 1) {
        await expect(page.locator("#wzStepCount")).toHaveText(`Krok ${step} / 9`);
        await expectNoHorizontalOverflow(page);

        const segmentOverflows = await page.locator(".wz-step:not(.hidden) .segmented").evaluateAll((segments) =>
            segments.some((segment) => segment.scrollWidth > segment.clientWidth + 1)
        );
        expect(segmentOverflows).toBe(false);

        const stepId = await currentStepId(page);
        await fillStep(page, stepId);
        await page.locator("#wzNextBtn").click();
    }

    await expect(page.locator("#wzStepCount")).toHaveText("Krok 9 / 9");
    await expect(page.locator("#wzResult")).toBeVisible({ timeout: 120_000 });
    await expect(page.locator("#wzHeroAnswer")).not.toBeEmpty();
    await expect(page.locator("#wzScenariosBox [data-scenario]")).toHaveCount(3);
    await expect(page.locator("#wzMetrics .wz-metrics-variant")).toHaveCount(0);
    await expect(page.locator("#wzFlowsGantt .wz-gantt-row").first()).toBeVisible();
    await expect(page.locator("#wzChartsWrap")).toBeVisible();
    await expect(page.locator("#wzWithdrawalsChart svg")).toBeVisible();
    await expect(page.locator("#wzCapitalChart svg")).toBeVisible();
    await expect(page.locator("#wzWithdrawalsLegend .wz-chart-legend-item").first()).toBeVisible();
    await expect(page.locator("#wzFlowsTableDetails")).not.toHaveAttribute("open", "");
    await expect(page.locator("#wzAccountFlows .wz-phase-badge").first()).toBeAttached();
    await expect(page.locator("#wzFlowsGantt .wz-gantt-tick").last()).toHaveText("100");
    await expect(page.locator("#wzAccountFlows .wz-phase-badge").first()).toBeHidden();
    await expect(page.locator("#wzAccumulationFlows tbody tr").first()).toBeHidden();
    await page.locator("#wzFlowsTableDetails summary").click();
    await expect(page.locator("#wzAccountFlows .wz-phase-badge").first()).toBeVisible();
    await expect(page.locator("#wzAccumulationFlows tbody tr").first()).toBeVisible();
    const milestonesToggle = page.locator("#wzChartMilestonesToggle");
    await expect(milestonesToggle).toBeVisible();
    await expect(milestonesToggle).toHaveAttribute("aria-pressed", "true");
    await expect(milestonesToggle).toContainText("Ukryj kamienie milowe");
    const milestones = page.locator(".wz-chart-milestone");
    await expect(milestones.first()).toBeVisible();
    await expect(page.locator(".wz-chart-milestone-line.is-active")).toHaveCount(0);
    await milestones.first().click();
    await expect(page.locator("#wzChartMilestoneTip")).toBeVisible();
    await expect(page.locator("#wzChartMilestoneTipBody")).not.toBeEmpty();
    await expect(page.locator(".wz-chart-milestone.is-active")).toHaveCount(2);
    const zusMilestone = page.locator('.wz-chart-milestone[data-annotation-id^="zus-"]').first();
    await zusMilestone.click();
    await expect(page.locator("#wzChartMilestoneTipBody")).toContainText("65");
    await expect(page.locator("#wzChartMilestoneTipBody")).not.toContainText("40 r.ż.");
    await zusMilestone.click();
    await expect(page.locator("#wzChartMilestoneTip")).toBeHidden();
    await expect(page.locator(".wz-chart-milestone.is-active")).toHaveCount(0);
    await milestonesToggle.click();
    await expect(milestonesToggle).toHaveAttribute("aria-pressed", "false");
    await expect(milestonesToggle).toContainText("Pokaż kamienie milowe");
    await expect(page.locator(".wz-chart-milestone")).toHaveCount(0);
    await expect(page.locator(".wz-chart-milestone-line")).toHaveCount(0);
    await page.locator("#wzChartsWrap").scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await page.locator("#wzWithdrawalsChart svg").click();
    await expect(page.locator("#wzChartTip")).toBeVisible();
    await expect(page.locator("#wzChartTip")).toContainText(/Wiek \d+/);
    await expect(page.locator("#wzChartTip .wz-chart-tip-total")).toBeVisible();
    await expect(page.locator("#wzChartTip .wz-chart-tip-total .metric-label")).toHaveText("Wypłaty netto");
    await expect(page.locator("#wzChartTip .wz-chart-tip-total .metric-value")).toContainText("/mies.");
    await page.locator("#wzChartTipClose").click();

    await page.locator("#wzTimeline .wz-timeline-segment").first().click();
    await expect(page.locator("#wzGanttTip")).toBeVisible();
    await expect(page.locator("#wzGanttTip")).toContainText(/wpłaty|wypłata netto/i);
    await page.locator("#wzGanttTipClose").click();

    await page.locator("#wzFlowsGantt").scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -180));
    await page.locator("#wzFlowsGantt .wz-gantt-phase").first().evaluate((element) => {
        element.click();
    });
    await expect(page.locator("#wzGanttTip")).toBeVisible();
    await expect(page.locator("#wzGanttTip")).toContainText(/Faza|PIT|Składka zdrowotna|Podatek jednorazowy IKZE/);
    await page.locator("#wzGanttTipClose").click();

    await expect(page.locator("#wzAccountFlows .wz-flows-table")).toBeVisible();
    await expect(page.locator("#wzAccountFlows tbody tr").first()).toBeVisible();
    await expect(page.locator("#wzPolicyTipText")).toContainText("najpierw konta dostępne");
    await expectNoHorizontalOverflow(page);

    await expectNoHorizontalOverflow(page);
    const answerBeforeReturn = await page.locator("#wzHeroAnswer").evaluate((el) =>
        el.textContent.replace(/\s+/g, " ").trim()
    );
    await page.locator("#wzNextBtn").click();
    await page.waitForURL("**/sim?wizard=1");
    await expect(page.locator(".stage-block").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#results")).toBeHidden();
    await page.locator("#simulateBtn").click();
    await expect(page.locator("#results")).toBeVisible({ timeout: 30_000 });
    const back = page.locator('[data-nav="asystent"].has-return:visible');
    await expect(back).toHaveAttribute("title", "Wróć do wyniku Asystenta");
    if (await page.locator(".nav-item.has-return").isVisible()) {
        await expect(page.locator(".nav-item.has-return span")).toHaveText("Asystent");
    }
    await back.click();
    await page.waitForURL("**/wizard?restore=1");
    await expect(page.locator("#wzResult")).toBeVisible();
    await expect(page.locator("#wzWithdrawalsChart svg")).toBeVisible();
    await expect(page.locator("#wzCapitalChart svg")).toBeVisible();
    const answerAfterReturn = await page.locator("#wzHeroAnswer").evaluate((el) =>
        el.textContent.replace(/\s+/g, " ").trim()
    );
    expect(answerAfterReturn).toBe(answerBeforeReturn);
    expect(planCalls).toBe(1);
});

test("capital pills add repeatable accounts with editable names and configured ROI", async ({ page }) => {
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await advanceToStep(page, "kapital");
    await expect(page.locator('.wz-step[data-step-id="kapital"]')).toBeVisible();

    const addDeposit = page.locator('.wz-add-multi[data-base="deposit"]');
    await expect(addDeposit).toContainText("Lokata");
    await expect(addDeposit).not.toContainText("Dodaj");
    await expect(addDeposit).not.toHaveClass(/has-items/);
    await expect(addDeposit.locator(".wz-add-count")).toBeHidden();
    await addDeposit.click();
    await expect(addDeposit).toHaveClass(/has-items/);
    await expect(addDeposit.locator(".wz-add-count")).toBeHidden();
    const first = page.locator('#wzSafeList .wz-cap-row[data-account="deposit"]');
    await expect(first.locator(".wz-cap-name-display")).toHaveText("Lokata");
    await expect(first.locator(".wz-cap-roi")).not.toHaveValue("");
    await expect(first.locator(".wz-cap-roi-note")).toHaveCount(0);
    await expect(first.locator(".wz-cap-roi-reset")).toBeHidden();
    const capitalColumns = await page.locator("#wzSafeList").evaluate((el) =>
        getComputedStyle(el).gridTemplateColumns.split(/\s+/).length
    );
    const expectedColumns = page.viewportSize().width <= 700 ? 1 : 3;
    expect(capitalColumns).toBe(expectedColumns);

    await first.locator(".wz-cap-name-edit-btn").click();
    await first.locator(".wz-cap-name").fill("Lokata wakacyjna");
    await first.locator(".wz-cap-name-save").click();
    await expect(first.locator(".wz-cap-name-display")).toHaveText("Lokata wakacyjna");

    await addDeposit.click();
    const second = page.locator('#wzSafeList .wz-cap-row[data-account="deposit:2"]');
    await expect(second.locator(".wz-cap-name-display")).toHaveText("Lokata #2");
    await expect(addDeposit.locator(".wz-add-count")).toHaveText("×2");
    await expect(addDeposit.locator(".wz-add-count")).toBeVisible();
    const singleOki = page.locator('.wz-add-single[data-account="oki_inw"]');
    await expect(singleOki).toContainText("OKI inwestycyjne");
    await expect(singleOki).not.toContainText("+");

    await second.locator(".wz-cap-remove").click();
    await expect(addDeposit.locator(".wz-add-count")).toBeHidden();
    await expect(addDeposit).toHaveClass(/has-items/);
    await first.locator(".wz-cap-remove").click();
    await expect(addDeposit).not.toHaveClass(/has-items/);

    const roiState = await page.evaluate(() => {
        const row = document.querySelector('#wzSafeList .wz-cap-row[data-account="deposit"]');
        return wzCollectCapital().roiOverrides.deposit || null;
    });
    expect(roiState).toBeNull();
});

test("step 8 allows a manual product split and submits the edited shares", async ({ page }) => {
    let submittedAllocations = null;
    page.on("request", (request) => {
        if (request.url().includes("/api/wizard/plan")) {
            submittedAllocations = JSON.parse(request.postData() || "{}").answers?.allocations || null;
        }
    });
    await openManualAllocation(page);

    await expect(page.locator(".wz-manual-alloc-row:not(.wz-manual-cash-row)")).toHaveCount(9);
    await expect(page.locator(".wz-manual-cash-row")).toBeVisible();
    await expect(page.locator('.wz-vehicle-select[data-account="ike"]')).toBeVisible();
    await expect(page.locator('.wz-vehicle-select[data-account="oipe"] option')).toHaveCount(1);
    await expectNoHorizontalOverflow(page);
    const pool = await page.evaluate(() => Math.round(wzManualAllocationPoolMonthly()));
    const amounts = page.locator(".wz-manual-amount");
    for (let index = 0; index < await amounts.count(); index += 1) await amounts.nth(index).fill("0");
    await page.locator('.wz-manual-amount[data-account="broker"]').fill(String(pool * 0.7));
    await page.locator('.wz-manual-fill[data-account="deposit"]').click();

    const submitted = await page.evaluate(() => wzCollectAnswers().allocations);
    expect(submitted.broker).toBeCloseTo(70, 9);
    expect(submitted.deposit).toBeCloseTo(30, 9);
    await expect(page.locator("#wzManualSum")).toContainText("Przydzielono");
    await expect(page.locator(".wz-manual-cash-row")).toContainText("0 zł/mies.");
    await expectNoHorizontalOverflow(page);

    await page.locator("#wzNextBtn").click();
    await expect(page.locator("#wzResult")).toBeVisible({ timeout: 120_000 });
    expect(submittedAllocations.broker).toBeCloseTo(70, 9);
    expect(submittedAllocations.deposit).toBeCloseTo(30, 9);

    await expect(page.locator("#wzFooter #wzExportBtn")).toBeVisible();
    if (page.viewportSize().width <= 640) {
        await expect(page.locator("#wzStepCount")).toBeHidden();
        const footer = page.locator("#wzFooter");
        expect(await footer.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        const exportBox = await page.locator("#wzExportBtn").boundingBox();
        expect(Math.round(exportBox.width)).toBe(34);
    }
    const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.locator("#wzExportBtn").click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.sim\.json$/);
    const exported = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
    expect(exported.schema).toBe("fire-simulation/v3");
    expect(exported.source).toBe("wizard");
    expect(exported.meta.allocation_mode).toBe("manual");
    expect(exported.meta.allocations.broker).toBeCloseTo(70, 9);
    expect(exported.input.stages.length).toBeGreaterThan(0);
});

test("manual split in zł respects account caps, free pool and never steals from other accounts", async ({ page }) => {
    await openManualAllocation(page);
    await page.evaluate(() => {
        wzSuggested.pool_monthly = 4600;
        wzManualAllocations = null;
        wzSeedManualFromSuggestion({
            allocations: { ike: 51.2, ikze: 20.5, broker: 28.3 },
            wrapper_vehicles: {},
            pool_monthly: 4600,
        });
        wzRenderManualAllocation();
    });
    const amount = (account) => page.locator(`.wz-manual-amount[data-account="${account}"]`);
    const ikeCap = await page.evaluate(() => wzManualCapMonthly("ike"));
    const ikzeCap = await page.evaluate(() => wzManualCapMonthly("ikze"));

    // Propozycja przycięta do limitów nie zostawia drobnych złotówek w gotówce.
    await expect(amount("ike")).toHaveValue(String(ikeCap));
    await expect(amount("ikze")).toHaveValue(String(ikzeCap));
    await expect(amount("broker")).toHaveValue(String(4600 - ikeCap - ikzeCap));
    await expect(page.locator(".wz-manual-cash-row")).toContainText("0 zł/mies.");
    await expect(page.locator(".wz-manual-fill:visible")).toHaveCount(0);

    const amounts = page.locator(".wz-manual-amount");
    for (let index = 0; index < await amounts.count(); index += 1) await amounts.nth(index).fill("0");
    await amount("broker").fill("3600");
    await expect(amount("broker")).toHaveValue("3600");

    // Lokata bierze tylko wolną pulę; broker zostaje na 3600 zł.
    await amount("deposit").fill("2000");
    await expect(amount("broker")).toHaveValue("3600");
    await expect(amount("deposit")).toHaveValue("1000");
    await expect(page.locator(".wz-manual-cash-row")).toContainText("0 zł/mies.");

    // IKE nie przekroczy limitu, nawet z „+reszta”.
    await amount("deposit").fill("0");
    await page.locator('.wz-manual-fill[data-account="ike"]').click();
    await expect(amount("ike")).toHaveValue(String(Math.min(ikeCap, 1000)));

    // Zmniejszenie jednego konta oddaje miejsce gotówce, nie innym kontom.
    await amount("ike").fill("500");
    await expect(amount("broker")).toHaveValue("3600");
    await expect(page.locator("#wzManualSum")).toContainText("Do przydzielenia: 500");
    await expect(page.locator(".wz-manual-cash-row")).toHaveClass(/is-warning/);
    await expectNoHorizontalOverflow(page);
});

test("path 2 recalculates its required savings using manual product shares", async ({ page }) => {
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await page.locator('label:has(input[name="wzPath"][value="2"])').click();
    await advanceToStep(page, "strategia");
    await expect(page.locator('.wz-step[data-step-id="strategia"]')).toBeVisible();
    await page.locator('label:has(input[name="wzOptimizeMode"][value="manual"])').click();
    await page.waitForFunction(() => {
        const list = document.getElementById("wzSuggestList");
        return list
            && !list.querySelector(".spinner")
            && Boolean(list.querySelector(
                ".wz-suggest-row, .wz-manual-alloc-row, .wz-suggest-empty, .banner"
            ));
    });

    await expect(page.locator(".wz-manual-alloc-row:not(.wz-manual-cash-row)")).toHaveCount(9);
    await expect(page.locator(".wz-manual-cash-row")).toBeVisible();
    const seededTotal = await page.locator(".wz-manual-share").evaluateAll((inputs) =>
        inputs.reduce((sum, input) => sum + (Number(input.value) || 0), 0)
    );
    expect(seededTotal).toBeGreaterThan(0);
    await expect(page.locator("#wzManualSum")).toContainText("Suma udziałów:", { timeout: 30_000 });

    const manualSuggestion = page.waitForResponse((response) => {
        if (!response.url().includes("/api/wizard/suggest")) return false;
        const body = JSON.parse(response.request().postData() || "{}");
        const shares = body.answers?.allocations || {};
        return body.path === 2 && shares.broker === 100
            && Object.values(shares).reduce((sum, share) => sum + share, 0) === 100;
    });
    await page.evaluate(() => {
        const inputs = [...document.querySelectorAll(".wz-manual-share")];
        inputs.forEach((input) => {
            input.value = input.dataset.account === "broker" ? "100" : "0";
        });
        inputs.find((input) => input.dataset.account === "broker")
            .dispatchEvent(new Event("input", { bubbles: true }));
    });
    const response = await manualSuggestion;
    expect(response.status()).toBe(200);
    expect((await response.json()).pool_monthly).toBeGreaterThan(0);
    await expect(page.locator("#wzManualSum")).toContainText("Suma udziałów: 100%");
});

test("PPK/PPE choices are independent and balances live in the capital step", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await advanceToStep(page, "employee");
    await expect(page.locator('.wz-step[data-step-id="employee"]')).toBeVisible();

    await page.locator('label:has(input[name="wzPpkState"][value="active"])').click();
    await page.locator('label:has(input[name="wzPpeState"][value="active"])').click();
    const answers = await page.evaluate(() => wzCollectAnswers({ withAllocations: false }));
    expect(answers.ppk_contributions).toBe(true);
    expect(answers.ppe_contributions).toBe(true);
    expect(answers.use_ppk).toBe(true);
    expect(answers.use_ppe).toBe(true);
    await expect(page.locator("#wzPpkRates")).toBeVisible();
    await expect(page.locator("#wzPpeRates")).toBeVisible();
    await page.locator("#wzPpkRates summary").click();
    await page.locator("#wzPpkEmployeePct").fill("3");
    const withRate = await page.evaluate(() => wzCollectAnswers({ withAllocations: false }));
    expect(withRate.ppk_employee_pct).toBeCloseTo(0.03, 5);

    await advanceToStep(page, "kapital");
    await expect(page.locator('.wz-step[data-step-id="kapital"]')).toBeVisible();
    await expect(page.locator("#wzPpkBalance")).toBeVisible();
    await expect(page.locator("#wzPpeBalance")).toBeVisible();
    await expectNoHorizontalOverflow(page);
});

test("B2B step 3 orders tax forms by popularity and keeps salary fields apart", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await page.locator("#wzNextBtn").click();
    await page.locator('label:has(input[name="wzEmployment"][value="b2b"])').click();
    await page.locator("#wzAge").fill("40");
    await page.locator('label:has(input[name="wzGender"][value="m"])').click();
    await page.locator("#wzNextBtn").click();
    await expect(page.locator('.wz-step[data-step-id="b2b"]')).toBeVisible();

    await expect(page.locator('input[name="wzB2bTaxForm"]:checked')).toHaveCount(0);
    const formOrder = await page.locator('input[name="wzB2bTaxForm"]').evaluateAll(
        (els) => els.map((el) => el.value)
    );
    expect(formOrder).toEqual(["lump_sum", "scale", "flat"]);

    const lumpOrder = await page.locator('input[name="wzB2bLumpRate"]').evaluateAll(
        (els) => els.map((el) => el.value)
    );
    expect(lumpOrder).toEqual(["0.055", "0.085", "0.12", "0.14", "0.15"]);

    await expect(page.locator("#wzB2bCosts")).toBeVisible();
    await expect(page.locator('label:has(input[name="wzB2bSickness"][value="yes"])')).toBeVisible();
    await expect(page.locator("#wzB2bZusMonthsRow")).toBeHidden();
    await page.locator('label:has(input[name="wzB2bZusMode"][value="startup_relief"])').click();
    await expect(page.locator("#wzB2bZusMonthsRow")).toBeVisible();
    await expect(page.locator("#wzB2bZusMonths")).toHaveValue("");
    await page.locator('label:has(input[name="wzB2bZusMode"][value="full"])').click();
    await expect(page.locator("#wzB2bZusMonthsRow")).toBeHidden();

    const overlaps = (a, b) => !(
        a.right <= b.left + 1
        || a.bottom <= b.top + 1
        || b.right <= a.left + 1
        || b.bottom <= a.top + 1
    );
    const modesAndSalary = async () => page.evaluate(() => {
        const rect = (element) => {
            const box = element.getBoundingClientRect();
            return { top: box.top, bottom: box.bottom, left: box.left, right: box.right };
        };
        return {
            mode: rect(
                document.querySelector('input[name="wzB2bSalaryMode"][value="gross"]')
                    .closest(".segmented")
            ),
            salary: rect(document.querySelector("#wzB2bSalary").closest(".wz-slider")),
        };
    });

    const desktop = await modesAndSalary();
    expect(overlaps(desktop.mode, desktop.salary)).toBe(false);
    await expectNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const mobile = await modesAndSalary();
    expect(overlaps(mobile.mode, mobile.salary)).toBe(false);
    await expectNoHorizontalOverflow(page);

    const tooltipTransform = await page.locator(".wz-panel-title .tooltip").first().evaluate(
        (el) => getComputedStyle(el).textTransform
    );
    expect(tooltipTransform).toBe("none");
});

test("przejście do wyniku pokazuje modal z paskiem i podpowiedzią", async ({ page }) => {
    test.setTimeout(150_000);
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    await page.route("**/api/wizard/plan", async (route) => {
        await gate;
        await route.continue();
    });
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await advanceToStep(page, "strategia");
    await page.locator("#wzNextBtn").click();

    const dialog = page.locator("dialog.wz-quick-modal");
    await expect(dialog).toBeVisible();
    const loader = dialog.locator("[data-hint-loader]");
    await expect(loader.locator(".progress")).toBeVisible();
    await expect(loader.locator(".spinner")).toHaveCount(0);
    await expect(loader.locator(".wz-loader-tip-text")).toHaveText(
        /Za chwilę zobaczysz trzy scenariusze\. Żaden nie jest przepowiednią\.|Symulacja trwa sekundy\. Oszczędzanie — lata\.|Ten symulator działa znacznie szybciej niż procent składany\./
    );
    const layout = await dialog.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return {
            position: getComputedStyle(el).position,
            centered: Math.abs((rect.left + rect.right) / 2 - window.innerWidth / 2) < 2,
            backdrop: getComputedStyle(el, "::backdrop").backdropFilter,
        };
    });
    expect(layout.position).toBe("fixed");
    expect(layout.centered).toBe(true);
    expect(layout.backdrop).toContain("blur(2px)");

    release();
    await expect(dialog).toBeHidden({ timeout: 120_000 });
    await expect(page.locator("#wzResult")).toBeVisible({ timeout: 120_000 });
    await expect(page.locator("#wzResultError")).toBeHidden();
});

test("quick edit recalculates the plan from assumptions and keeps the chosen scenario", async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/wizard", { waitUntil: "networkidle" });
    await page.locator('label:has(input[name="wzPath"][value="3"])').click();
    await advanceToStep(page, "wynik");
    await expect(page.locator("#wzResult")).toBeVisible({ timeout: 120_000 });

    const section = page.locator("#wzAssumptions");
    await expect(section).toBeVisible();
    await expect(section.locator(".wz-assumptions-title")).toHaveText("Założenia");
    const assumptionsCard = page.locator('[data-results-section="assumptions"]');
    await expect(assumptionsCard).toHaveClass(/wz-result-card/);
    const heroCard = page.locator('[data-results-section="hero"]');
    await expect(heroCard).toHaveClass(/wz-result-card/);
    await expect(page.locator("#wzQuickToggle")).toHaveClass(/btn-secondary/);
    const frames = await page.evaluate(() => {
        const read = (selector) => {
            const rect = document.querySelector(selector).getBoundingClientRect();
            const style = getComputedStyle(document.querySelector(selector));
            return {
                left: Math.round(rect.left),
                width: Math.round(rect.width),
                paddingLeft: style.paddingLeft,
                paddingRight: style.paddingRight,
                borderColor: style.borderColor,
                borderRadius: style.borderRadius,
            };
        };
        return {
            heroCard: read('[data-results-section="hero"]'),
            assumptionsCard: read('[data-results-section="assumptions"]'),
            hero: read("#wzHeroAnswer"),
            assumptions: read("#wzAssumptions"),
        };
    });
    expect(frames.assumptionsCard).toEqual(frames.heroCard);
    expect(frames.assumptions.paddingLeft).toBe(frames.hero.paddingLeft);
    expect(frames.assumptions.paddingRight).toBe(frames.hero.paddingRight);
    expect(frames.assumptions.borderColor).toBe(frames.hero.borderColor);
    expect(frames.assumptions.borderRadius).toBe(frames.hero.borderRadius);
    const chips = section.locator(".wz-assumption-chips li");
    await expect(chips).toHaveCount(2);
    await expect(section.locator(".wz-assumption-chips")).toContainText("Teraz odkładasz");
    await expect(section.locator(".wz-assumption-chips")).toContainText("Na FIRE potrzebujesz");
    await expect(page.locator("#wzQuickPanel")).toBeHidden();
    const toggleByChips = await page.evaluate(() => {
        const chip = document.querySelector("#wzAssumptionChips li");
        const toggle = document.querySelector("#wzQuickToggle");
        if (!chip || !toggle) return false;
        const a = chip.getBoundingClientRect();
        const b = toggle.getBoundingClientRect();
        return Math.abs((a.top + a.height / 2) - (b.top + b.height / 2)) < 8
            && b.left >= a.right - 1;
    });
    expect(toggleByChips).toBe(true);

    await page.locator('#wzScenariosBox [data-scenario="conservative"]').click();
    await expect(page.locator('#wzScenariosBox [data-scenario="conservative"]'))
        .toHaveAttribute("aria-pressed", "true");
    const heroBefore = await page.locator("#wzHeroAnswer").innerText();

    await page.locator("#wzQuickToggle").click();
    await expect(page.locator("#wzQuickPanel")).toBeVisible();
    const submit = page.locator("#wzQuickSubmit");
    await expect(submit).toBeDisabled();
    await page.locator("#wzQuickField-target").fill("300");
    await submit.click();
    await expect(page.locator("#wzQuickErr-target")).toContainText("co najmniej 500");
    await expect(submit).toBeEnabled();

    await page.locator("#wzQuickField-target").fill("5000");
    await expect(page.locator("#wzQuickRange-target")).toHaveValue("5000");
    const responsePromise = page.waitForResponse((response) => {
        if (!response.url().endsWith("/api/wizard/plan")) return false;
        const body = JSON.parse(response.request().postData() || "{}");
        return !body.answers?.crash_at_fire;
    });
    await submit.click();
    const response = await responsePromise;
    expect(response.status()).toBe(200);
    const payload = JSON.parse(response.request().postData() || "{}");
    expect(payload.path).toBe(3);
    expect(payload.target_monthly).toBe(5000);
    expect(payload.answers.savings).toBe(2000);
    expect(payload.answers.retire_early_age).toBeNull();

    await expect(page.locator("#wzQuickPanel")).toBeHidden({ timeout: 60_000 });
    await expect(page.locator("#wzAssumptionChips")).toContainText("5000");
    await expect(page.locator('#wzScenariosBox [data-scenario="conservative"]'))
        .toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#wzHeroAnswer")).not.toHaveText(heroBefore);
    await expect(page.locator("#wzQuickToggle")).toBeFocused();
    await expect(page.locator("#wzTarget")).toHaveValue("5000");
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("fire.wizardState") || "{}"));
    expect((saved.fields || []).some((field) => field.id === "wzTarget" && field.value === "5000")).toBe(true);
    expect((saved.fields || []).some((field) => String(field.id || "").startsWith("wzQuick"))).toBe(false);
    await expectNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    const mobileChips = await page.evaluate(() => {
        const items = [...document.querySelectorAll("#wzAssumptionChips li")];
        if (items.length !== 2) return null;
        const [a, b] = items.map((el) => el.getBoundingClientRect());
        return {
            sameRow: Math.abs(a.top - b.top) < 2,
            sideBySide: b.left >= a.right - 1,
        };
    });
    expect(mobileChips).toEqual({ sameRow: true, sideBySide: true });
    await expectNoHorizontalOverflow(page);
});
