import { expect } from "@playwright/test";

async function radioValue(page, name) {
    return page.evaluate((radioName) => {
        const checked = document.querySelector(`input[name="${radioName}"]:checked`);
        return checked ? checked.value : null;
    }, name);
}

async function chooseRadioIfUnset(page, name, value) {
    const current = await radioValue(page, name);
    if (current == null) {
        await page.locator(`label:has(input[name="${name}"][value="${value}"])`).click();
    }
}

async function fillIfEmpty(page, selector, value) {
    const input = page.locator(selector);
    if ((await input.inputValue()) === "") {
        await input.fill(String(value));
    }
}

export async function currentStepId(page) {
    return page.locator(".wz-step:not(.hidden)").getAttribute("data-step-id");
}

export async function fillStep(page, stepId) {
    if (stepId === "profil") {
        await chooseRadioIfUnset(page, "wzGender", "m");
        await fillIfEmpty(page, "#wzAge", 40);
        await chooseRadioIfUnset(page, "wzEmployment", "employee");
    } else if (stepId === "employee") {
        await fillIfEmpty(page, "#wzEtatSalary", 10000);
        await chooseRadioIfUnset(page, "wzPpkState", "never");
        await chooseRadioIfUnset(page, "wzPpeState", "never");
    } else if (stepId === "b2b") {
        await chooseRadioIfUnset(page, "wzB2bTaxForm", "lump_sum");
        if ((await radioValue(page, "wzB2bTaxForm")) === "lump_sum") {
            await chooseRadioIfUnset(page, "wzB2bLumpRate", "0.12");
        }
        await chooseRadioIfUnset(page, "wzB2bZusMode", "full");
        const zusMode = await radioValue(page, "wzB2bZusMode");
        if (zusMode === "custom") await fillIfEmpty(page, "#wzB2bCustomZus", 5000);
        if (zusMode === "startup_relief" || zusMode === "preferential") {
            await fillIfEmpty(page, "#wzB2bZusMonths", 0);
        }
        await chooseRadioIfUnset(page, "wzB2bSickness", "no");
        await fillIfEmpty(page, "#wzB2bSalary", 18000);
        await fillIfEmpty(page, "#wzB2bCosts", 0);
    } else if (stepId === "zus") {
        await chooseRadioIfUnset(page, "wzHasZusCap", "no");
        if ((await radioValue(page, "wzHasZusCap")) === "yes") {
            await fillIfEmpty(page, "#wzZusBalance", 100000);
        }
        await chooseRadioIfUnset(page, "wzHasOfe", "no");
        if ((await radioValue(page, "wzHasOfe")) === "yes") {
            await fillIfEmpty(page, "#wzOfeBalance", 10000);
        }
        await chooseRadioIfUnset(page, "wzFamilyHealth", "no");
    } else if (stepId === "oszczednosci") {
        if ((await radioValue(page, "wzPath")) !== "2") {
            await fillIfEmpty(page, "#wzSavings", 2000);
        }
        await chooseRadioIfUnset(page, "wzHasObligations", "no");
    } else if (stepId === "kapital") {
        await chooseRadioIfUnset(page, "wzHasRealEstate", "no");
        if ((await radioValue(page, "wzHasRealEstate")) === "yes") {
            await fillIfEmpty(page, "#wzReValue", 400000);
            await fillIfEmpty(page, "#wzReRent", 0);
        }
    } else if (stepId === "sabbatical") {
        if ((await radioValue(page, "wzPath")) !== "1") {
            await fillIfEmpty(page, "#wzTarget", 6000);
        }
    }
}

export async function advanceToStep(page, target) {
    for (let attempt = 0; attempt < 12; attempt += 1) {
        const step = await currentStepId(page);
        if (step === target) {
            const node = page.locator(`.wz-step[data-step-id="${target}"]`);
            // Podczas liczenia planu modal zasłania pusty krok wyniku.
            await (target === "wynik" ? expect(node).toBeAttached() : expect(node).toBeVisible());
            return;
        }
        await fillStep(page, step);
        await page.locator("#wzNextBtn").click();
    }
    throw new Error(`Nie udało się dojść do kroku ${target}`);
}
