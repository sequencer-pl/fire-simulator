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
            JSON.stringify({ version: 4, input: { ...input, events: [] }, source: "test" })
        );
    }, PLAN.input);
    await page.goto("/sim?wizard=1", { waitUntil: "networkidle" });

    const menu = page.locator("#eventKindMenu");
    const container = page.locator("#stages-container");
    await expect(menu).toBeHidden();
    await page.locator("#addEventBtn").click();
    await expect(menu).toBeVisible();
    await menu.locator('[data-event-kind="market"]').click();
    await expect(menu).toBeHidden();

    // Nowe zdarzenie dostaje wiek FIRE i staje między akumulacją a realizacją.
    const fireAge = await page.locator('.stage-block[data-stage-type="withdrawal"] .start-age').first().inputValue();
    const market = container.locator(".event-block[data-event-kind='market']");
    await expect(market.locator(".event-age")).toHaveValue(fireAge);
    const nextOf = (locator) => locator.evaluate((node) => {
        let next = node.nextElementSibling;
        while (next && !next.matches(".stage-block, .event-block")) next = next.nextElementSibling;
        return next?.dataset.stageType || next?.dataset.eventKind || null;
    });
    expect(await nextOf(market)).toBe("withdrawal");

    // Strzałka „później” przenosi kartę za etap i ustawia wiek z nowego miejsca.
    await market.locator(".move-down").click();
    await expect(market.locator(".event-age")).not.toHaveValue(fireAge);
    // Zmiana wieku przestawia kartę dopiero po wyjściu z niej.
    await market.locator(".event-age").fill("56");
    await market.locator(".event-change").fill("-40");
    await market.locator(".event-recovery").fill("0");
    await market.locator(".event-name").click();
    await page.locator("#simulateBtn").focus();

    await page.locator("#addEventBtn").click();
    await menu.locator('[data-event-kind="cash"]').click();
    const cash = container.locator(".event-block[data-event-kind='cash']");
    await cash.locator(".event-name").fill("Leczenie");
    await cash.locator(".event-age").fill("60");
    await cash.locator(".event-amount").fill("100000");
    await page.locator("#simulateBtn").focus();
    const order = await container.locator(".event-block").evaluateAll(
        (nodes) => nodes.map((node) => node.dataset.eventKind)
    );
    expect(order).toEqual(["market", "cash"]);

    const request = page.waitForRequest((r) => new URL(r.url()).pathname === "/api/simulate");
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

test("Symulator: przeciągnięcie zdarzenia przed etap ustawia jego wiek", async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) <= 640, "desktop drag check");
    await page.goto("/sim", { waitUntil: "networkidle" });
    await page.evaluate((input) => {
        localStorage.setItem(
            "fire.wizardDraft",
            JSON.stringify({
                version: 4,
                source: "test",
                input: { ...input, events: [{ kind: "cash", name: "Remont", age: 99, amount: -50000 }] },
            })
        );
    }, PLAN.input);
    await page.goto("/sim?wizard=1", { waitUntil: "networkidle" });
    const card = page.locator(".event-block[data-event-kind='cash']");
    const target = page.locator(".stage-block").last();
    const targetStart = await target.locator(".start-age").inputValue();
    // Karta stoi za ostatnim etapem; upuszczona na górną połowę tego etapu staje przed nim.
    await target.scrollIntoViewIfNeeded();
    const handle = await card.locator(".stage-grip").boundingBox();
    const dest = await target.locator(".stage-handle").boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(dest.x + 60, dest.y + 4, { steps: 8 });
    await page.mouse.up();
    await expect(card.locator(".event-age")).toHaveValue(targetStart);
    const next = await card.evaluate((node) => node.nextElementSibling?.dataset.stageType);
    expect(next).toBe("withdrawal");
});
