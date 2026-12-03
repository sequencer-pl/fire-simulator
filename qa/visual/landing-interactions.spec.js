import { test, expect } from "@playwright/test";

async function expectTooltipInHero(page, tip) {
    await tip.hover();
    const tooltip = tip.locator(".tooltip");
    await expect(tooltip).toBeVisible();

    const box = await tooltip.boundingBox();
    const hero = await page.locator(".hero").boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(hero).not.toBeNull();
    expect(viewport).not.toBeNull();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    // Tooltip nie może zostać obcięty przez overflow: clip na .hero.
    expect(box.x).toBeGreaterThanOrEqual(hero.x);
    expect(box.x + box.width).toBeLessThanOrEqual(hero.x + hero.width);
    expect(box.y).toBeGreaterThanOrEqual(hero.y);
    expect(box.y + box.height).toBeLessThanOrEqual(hero.y + hero.height);
}

test("tooltipy w hero mieszczą się w sekcji i viewporcie", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    await expectTooltipInHero(page, page.locator(".hero-copy .tip").first());
    await expectTooltipInHero(page, page.locator(".hero-preview .tip").first());
});
