import fs from "node:fs";
import { test, expect } from "@playwright/test";

const PLAN = JSON.parse(
    fs.readFileSync(new URL("./fixtures/plan-response.json", import.meta.url), "utf8")
);

test("Symulator: zdarzenia dodane w UI trafiają do symulacji i tabeli", async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) <= 640, "desktop functional check");
    await page.goto("/sim", { waitUntil: "networkidle" });
    await page.evaluate((input) => {
        localStorage.setItem(
            "fire.wizardDraft",
            JSON.stringify({ version: 3, input: { ...input, events: [] }, source: "test" })
        );
    }, PLAN.input);
    await page.goto("/sim?wizard=1", { waitUntil: "networkidle" });

    const picker = page.locator("#eventKindPicker");
    await expect(picker).toBeHidden();
    await page.locator("#addEventBtn").click();
    await expect(picker).toBeVisible();
    await picker.locator('[data-event-kind="market"]').click();
    await expect(picker).toBeHidden();
    const market = page.locator("#eventsList .event-row[data-event-kind='market']");
    await market.locator(".event-age").fill("56");
    await market.locator(".event-change").fill("-40");
    await market.locator(".event-recovery").fill("0");

    await page.locator("#addEventBtn").click();
    await picker.locator('[data-event-kind="cash"]').click();
    const cash = page.locator("#eventsList .event-row[data-event-kind='cash']");
    await cash.locator(".event-name").fill("Leczenie");
    await cash.locator(".event-age").fill("60");
    await cash.locator(".event-amount").fill("100000");

    const request = page.waitForRequest((r) => r.url().endsWith("/api/simulate"));
    await page.locator("#simulateBtn").click();
    const sent = JSON.parse((await request).postData());
    expect(sent.events).toEqual([
        { kind: "market", name: "Krach", age: 56, change: -0.4, recovery_years: 0 },
        { kind: "cash", name: "Leczenie", age: 60, amount: -100000 },
    ]);

    await expect(page.locator("#results")).toBeVisible({ timeout: 30_000 });
    const row60 = page.locator('#simResultBody tr[data-age="60"]');
    await expect(row60).toContainText("Leczenie");
    await expect(row60).toBeVisible();
    await expect(page.locator('#simResultBody tr[data-age="56"]')).toContainText("Krach −40%");

    // Eksport niesie zdarzenia, więc wczytany plan je odtwarza.
    const download = page.waitForEvent("download");
    await page.locator("#exportSimBtn").click();
    const file = JSON.parse(fs.readFileSync(await (await download).path(), "utf8"));
    expect(file.input.events).toHaveLength(2);
});
