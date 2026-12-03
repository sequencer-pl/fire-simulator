import { test, expect } from "@playwright/test";

test("tooltip przy 'Polski planer FIRE' mieści się w hero i viewporcie", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    const tip = page.locator(".eyebrow .tip").first();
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
    expect(box.y).toBeGreaterThanOrEqual(hero.y);
});
