import { test, expect } from "@playwright/test";

// Jedno źródło prawdy dla tokenów tła (DESIGN.md §1.3): strona = --bg,
// karta = --surface, wkład na karcie / kontrolka = --surface-2.
const SURFACE = "rgb(21, 24, 35)"; // #151823
const SURFACE_2 = "rgb(31, 36, 51)"; // #1f2433

// Niektóre selektory renderują się dopiero ze stanem symulacji — czytamy computed
// style z probe-elementu zastrzykniętego do DOM (styl dotyczy klasy globalnej).
const probe = (page, selector) =>
    page.evaluate((sel) => {
        const el = document.createElement("div");
        el.className = sel.replace(/^[.#]/, "");
        document.body.appendChild(el);
        const bg = getComputedStyle(el).backgroundColor;
        el.remove();
        return bg;
    }, selector);

test("Inter jest bundlowany i gotowy", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.fonts.check('16px "Inter"'))).toBe(true);
});

test("karty = --surface", async ({ page }) => {
    await page.goto("/sim", { waitUntil: "networkidle" });
    for (const sel of [".card", ".stage-block", ".config-section", ".toolbar", ".action-bar"]) {
        await expect.poll(() => probe(page, sel), { message: sel }).toBe(SURFACE);
    }
});

test("wkłady i kontrolki = --surface-2", async ({ page }) => {
    await page.goto("/sim", { waitUntil: "networkidle" });
    for (const sel of [".card-inset", ".account-card", ".metric", ".btn-secondary", ".pill-toggle", ".chip", ".num-control", ".segmented", ".stage-line", ".banner"]) {
        await expect.poll(() => probe(page, sel), { message: sel }).toBe(SURFACE_2);
    }
});

test("brak kolorów poza tokens.css i brak emoji w JS", async ({ request }) => {
    const files = ["base.css", "components.css", "landing.css", "library.css", "sim.css", "wizard.css", "help.css"];
    for (const f of files) {
        const css = await (await request.get(`/static/css/${f}`)).text();
        const stripped = css.replace(/url\("data:[^"]*"\)/g, "");
        expect(stripped, `${f}: kolor hex poza tokens.css`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
        expect(stripped, `${f}: rgba() poza tokens.css`).not.toMatch(/rgba?\(/);
    }
    for (const f of ["nav.js", "sim-metadata.js", "sim-stages.js", "sim-cards.js", "wizard-state.js", "wizard-steps.js", "wizard-answers.js", "wizard-allocation.js", "wizard-plan.js", "wizard-assumptions.js", "wizard.js", "simulator.js", "compare.js", "help.js"]) {
        const js = await (await request.get(`/static/js/${f}`)).text();
        expect(js, `${f}: emoji w kodzie UI`).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
    }
});

test("rozmiary fontu tylko z tokenów (min 12 px)", async ({ request }) => {
    const files = ["base.css", "components.css", "landing.css", "library.css", "sim.css", "wizard.css", "help.css"];
    for (const f of files) {
        const css = await (await request.get(`/static/css/${f}`)).text();
        const sizes = [...css.matchAll(/font-size:\s*([0-9.]+)(rem|px)/g)].map((m) => (m[2] === "px" ? Number(m[1]) : Number(m[1]) * 16));
        for (const px of sizes) expect(px, `${f}: font-size ${px}px poniżej 12 px`).toBeGreaterThanOrEqual(12);
    }
});

// WCAG AA dla normalnego tekstu to 4,5:1. Najciemniejszym tłem, na którym
// siedzą etykiety i podpisy, jest --surface-2 (karty, panele, kontrolki).
const contrast = (fgHex, bgHex) => {
    const lum = (hex) => {
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
        const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    };
    const [hi, lo] = [lum(fgHex), lum(bgHex)].sort((a, b) => b - a);
    return (hi + 0.05) / (lo + 0.05);
};

test("kontrast tekstu ≥ 4,5:1 na --surface-2", async ({ request }) => {
    const css = await (await request.get("/static/css/tokens.css")).text();
    const token = (name) => {
        const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
        expect(match, `brak tokenu --${name}`).not.toBeNull();
        return match[1];
    };
    const bg = token("surface-2");
    for (const name of ["text", "text-2", "text-3", "primary-text"]) {
        const ratio = contrast(token(name), bg);
        expect(ratio, `--${name} na --surface-2 = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    }
});

test("kontrast tekstu na akcji głównej ≥ 4,5:1", async ({ request }) => {
    const css = await (await request.get("/static/css/tokens.css")).text();
    const token = (name) => {
        const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
        expect(match, `brak tokenu --${name}`).not.toBeNull();
        return match[1];
    };
    for (const name of ["primary-btn", "primary-btn-hover"]) {
        const ratio = contrast(token("on-primary"), token(name));
        expect(ratio, `--on-primary na --${name} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    }
});

// Hierarchia tła i krawędzi: kolejne poziomy muszą być rozróżnialne, a ramki
// kontrolek widoczne na wypełnieniu (nie tylko przez różnicę odcienia).
test("poziomy tła mają czytelne skoki jasności", async ({ request }) => {
    const css = await (await request.get("/static/css/tokens.css")).text();
    const token = (name) => {
        const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
        expect(match, `brak tokenu --${name}`).not.toBeNull();
        return match[1];
    };
    const lightness = (hex) => {
        const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
        const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        return y > 0.008856 ? 116 * y ** (1 / 3) - 16 : 903.3 * y;
    };
    const levels = ["bg", "surface", "surface-2", "surface-hover"];
    for (let i = 1; i < levels.length; i += 1) {
        const step = lightness(token(levels[i])) - lightness(token(levels[i - 1]));
        expect(step, `--${levels[i]} względem --${levels[i - 1]} = ${step.toFixed(1)} L*`).toBeGreaterThanOrEqual(5);
    }
});

test("krawędzie kontrolek są widoczne na tle", async ({ request }) => {
    const css = await (await request.get("/static/css/tokens.css")).text();
    const token = (name) => {
        const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
        expect(match, `brak tokenu --${name}`).not.toBeNull();
        return match[1];
    };
    const bg = token("surface-2");
    for (const [name, min] of [["border", 1.5], ["border-strong", 2.3]]) {
        const ratio = contrast(token(name), bg);
        expect(ratio, `--${name} na --surface-2 = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(min);
    }
});
