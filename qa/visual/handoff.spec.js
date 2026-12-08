import fs from "node:fs";
import { test, expect } from "@playwright/test";

// Plan z Asystenta przechodzi do Symulatora bez utraty założeń: Symulator
// wysyła do API te same pola kont, które dostał (poza wartościami domyślnymi,
// które pydantic i tak uzupełni).
const INPUTS = JSON.parse(
    fs.readFileSync(new URL("./fixtures/handoff-inputs.json", import.meta.url), "utf8")
);

// Wartości domyślne AccountConfig: brak pola w żądaniu oznacza właśnie je.
const DEFAULTS = {
    annual_contribution: 0,
    monthly_base: 0,
    buffer: 0,
    ikze_limit: "employee",
    ikze_tax_regime: "scale",
    ikze_lump_sum_rate: 0.12,
};

function close(a, b) {
    if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 0.01;
    return a === b;
}

for (const [name, input] of Object.entries(INPUTS)) {
    test(`Asystent → Symulator zachowuje pola kont (${name})`, async ({ page }) => {
        test.skip((page.viewportSize()?.width ?? 0) <= 640, "desktop functional check");
        await page.goto("/sim", { waitUntil: "networkidle" });
        await page.evaluate((data) => {
            localStorage.setItem(
                "fire.wizardDraft",
                JSON.stringify({ version: 4, input: data, source: "test" })
            );
        }, input);
        await page.goto("/sim?wizard=1", { waitUntil: "networkidle" });

        const request = page.waitForRequest((r) => new URL(r.url()).pathname === "/api/simulate");
        await page.locator("#simulateBtn").click();
        const sent = JSON.parse((await request).postData());

        const lost = [];
        input.stages.forEach((stage, i) => {
            for (const [acc, fields] of Object.entries(stage.accounts)) {
                for (const key of [
                    "annual_contribution",
                    "monthly_base",
                    "ikze_limit",
                    "ikze_tax_regime",
                    "ikze_lump_sum_rate",
                    "ikze_income_annual",
                    "buffer",
                    "roi",
                    "vehicle",
                ]) {
                    if (fields[key] === undefined || fields[key] === null) continue;
                    if (acc !== "ikze" && key.startsWith("ikze_")) continue;
                    if (key === "vehicle" && !["ike", "ikze"].includes(acc)) continue;
                    // Rodzaj inwestycji ma znaczenie od pierwszego etapu konta.
                    if (key === "vehicle" && i > 0) continue;
                    // ROI gotówki to zawsze −inflacja, a ZUS rośnie waloryzacją.
                    if ((acc === "cash" || acc === "zus") && key === "roi") continue;
                    const got = sent.stages[i]?.accounts?.[acc]?.[key] ?? DEFAULTS[key];
                    if (!close(fields[key], got)) lost.push(`${i}.${acc}.${key}: ${fields[key]} → ${got}`);
                }
            }
            if (!close(stage.withdrawal_target_gross_monthly, sent.stages[i]?.withdrawal_target_gross_monthly)) {
                lost.push(`${i}.withdrawal_target_gross_monthly`);
            }
        });
        expect(lost).toEqual([]);
        // Karty zdarzeń stoją według wieku; kolejność listy nie ma znaczenia dla silnika.
        const byAge = (list) => [...(list || [])].sort((a, b) => a.age - b.age || a.name.localeCompare(b.name));
        expect(byAge(sent.events)).toEqual(byAge(input.events));
    });
}
