import { test, expect } from "@playwright/test";

// Karta przykładu ma overflow: hidden — dymek nie może zostać przez nią obcięty.
test("dymek przykładowego planu mieści się w viewporcie", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    const tip = page.locator(".ln-answer .tip").first();
    await tip.hover();
    const tooltip = tip.locator(".tooltip");
    await expect(tooltip).toBeVisible();

    const box = await tooltip.boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest(".tooltip") != null,
        { x: box.x + box.width / 2, y: box.y + 6 });
    expect(hit).toBe(true);
});

test("przełącznik scenariusza zmienia wiek FIRE i etapy przykładu", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    const age = page.locator("#lnFireAge");
    const budget = page.locator("#lnBudget");
    const before = await age.textContent();
    const budgetBefore = await budget.textContent();
    await page.locator('[data-ln-scenario="Bessa"]').click();
    await expect(age).not.toHaveText(before);
    await expect(budget).toHaveText(budgetBefore);
    await expect(page.locator('[data-ln-scenario="Bessa"]')).toHaveAttribute("aria-checked", "true");
    await expect(page.locator('[data-ln-ribbon="Bessa"]')).toBeVisible();
    await expect(page.locator('[data-ln-ribbon="Realne"]')).toBeHidden();
    await page.locator('[data-ln-scenario="Hossa"]').click();
    await expect(age).toHaveText("48");
    await expect(page.locator('[data-ln-ribbon="Hossa"]')).toBeVisible();
    await expect(page.locator('[data-ln-ribbon="Bessa"]')).toBeHidden();
});
