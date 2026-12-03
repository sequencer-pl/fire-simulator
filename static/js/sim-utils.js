// sim-utils.js — Pure utility functions
// (escapeHtml jest wspólny — helpers.js z base.html)

function tipHtml(text, url, icon = "?") {
    const link = url
        ? ` <a href="${url}" target="_blank" rel="noopener">Więcej…</a>`
        : "";
    return ` <span class="tip" tabindex="0" aria-label="Wyjaśnienie">${icon}<span class="tooltip">${escapeHtml(text)}${link}</span></span>`;
}

function tipLabelHtml(label, description, url, icon = "?") {
    const tip = description ? tipHtml(description, url, icon) : "";
    return `<span class="tip-label-row"><span class="tip-label-text">${escapeHtml(label)}</span>${tip}</span>`;
}

// Przodek, który dla position: fixed staje się containing blockiem
// (transform, filter itp.); bez niego fixed liczy się od viewportu.
function _fixedContainingBlock(node) {
    for (let el = node.parentElement; el && el !== document.documentElement; el = el.parentElement) {
        const style = getComputedStyle(el);
        if ((style.transform && style.transform !== "none")
            || (style.filter && style.filter !== "none")
            || (style.backdropFilter && style.backdropFilter !== "none")
            || (style.perspective && style.perspective !== "none")
            || /paint|layout|strict|content/.test(style.contain || "")
            || /transform|filter|perspective/.test(style.willChange || "")) {
            return el;
        }
    }
    return null;
}

// Pozycjonuje tooltip tak, by cały znalazł się w viewporcie (klamp 8px).
// Dymek jest position: fixed, więc nie przycina go overflow przodka
// (tabele, przewijane panele); współrzędne liczymy od viewportu albo od
// przodka z transformem, który dla fixed jest containing blockiem.
function _positionTooltip(tip) {
    const tooltip = tip.querySelector(".tooltip");
    if (!tooltip) return;
    const tr = tip.getBoundingClientRect();
    const w = tooltip.offsetWidth;
    const h = tooltip.offsetHeight;
    const vw = window.innerWidth;
    let left = tr.left + tr.width / 2 - w / 2;
    left = Math.max(8, Math.min(left, vw - w - 8));
    let top = tr.top - h - 8;
    const below = top < 8;
    if (below) top = tr.bottom + 8;
    const block = _fixedContainingBlock(tip)?.getBoundingClientRect();
    tooltip.style.left = left - (block?.left ?? 0) + "px";
    tooltip.style.top = top - (block?.top ?? 0) + "px";
    tooltip.style.bottom = "auto";
    tip.classList.toggle("is-below", below);
    tip.classList.add("is-positioned");
}

function _repositionOpenTips() {
    document.querySelectorAll(".tip:hover, .tip:focus, .tip:focus-within").forEach(_positionTooltip);
}

function _positionAllTips() {
    document.querySelectorAll(".tip").forEach(_positionTooltip);
}

function _maybeShowTipHint() {
    if (navigator.webdriver) return;
    if (typeof window.matchMedia !== "function") return;
    if (!window.matchMedia("(max-width: 640px)").matches) return;
    try {
        if (sessionStorage.getItem("fire.tipHintSeen")) return;
        sessionStorage.setItem("fire.tipHintSeen", "1");
    } catch {
        return;
    }
    const hint = document.createElement("div");
    hint.className = "tip-hint";
    hint.setAttribute("role", "status");
    hint.setAttribute("aria-live", "polite");
    document.body.appendChild(hint);
    const remove = () => hint.remove();
    // Live region najpierw jest pusta w DOM — treść wpisaną w kolejnej klatce
    // czytnik ogłosi jako komunikat, a nie jako statyczny tekst przy montażu.
    const show = () => {
        hint.innerHTML = `<span>Stuknij <strong>?</strong>, aby zobaczyć wyjaśnienie.</span>
            <button type="button" class="btn btn-ghost btn-sm" aria-label="Zamknij podpowiedź">OK</button>`;
        hint.querySelector("button")?.addEventListener("click", remove);
    };
    if (typeof window.requestAnimationFrame === "function") {
        window.requestAnimationFrame(show);
    } else {
        show();
    }
    setTimeout(remove, 8000);
}

// Kotwiczy tooltipy w viewporcie (JS), by nie wypadały poza ekran.
let _tipAnchoringInit = false;
function initTipAnchoring() {
    if (!_tipAnchoringInit) {
        _tipAnchoringInit = true;
        document.addEventListener(
            "mouseenter",
            (e) => {
                const tip = e.target.closest?.(".tip");
                if (tip) _positionTooltip(tip);
            },
            true
        );
        document.addEventListener(
            "focusin",
            (e) => {
                const tip = e.target.closest?.(".tip");
                if (tip) _positionTooltip(tip);
            },
            true
        );
        let ticking = false;
        const schedule = () => {
            if (ticking) return;
            ticking = true;
            requestAnimationFrame(() => {
                ticking = false;
                _repositionOpenTips();
            });
        };
        window.addEventListener("resize", schedule);
        document.addEventListener("scroll", schedule, true);

        // Dynamiczne widoki (konfiguracja, krok 6) dokładają tooltipy po
        // pierwszym renderze. Bez tego ich ukryte boxy mogą wystawać poza
        // viewport i rozpychać stronę o kilka pikseli.
        let allTicking = false;
        const scheduleAll = () => {
            if (allTicking) return;
            allTicking = true;
            requestAnimationFrame(() => {
                allTicking = false;
                _positionAllTips();
            });
        };
        new MutationObserver(scheduleAll).observe(document.body, {
            childList: true,
            subtree: true,
        });
    }
    _positionAllTips();
    _maybeShowTipHint();
}

function formatMoney(val) {
    if (val === 0) return "—";
    return val.toLocaleString("pl-PL", { maximumFractionDigits: 0 }) + " zł";
}

function countDecimals(value) {
    const s = String(value);
    const dot = s.indexOf(".");
    if (dot === -1) return 0;
    return s.length - dot - 1;
}

function stepInputValue(input, dir) {
    let step = parseFloat(input.step);
    if (!Number.isFinite(step) || step <= 0) step = 1;
    const min = input.min === "" ? null : parseFloat(input.min);
    const max = input.max === "" ? null : parseFloat(input.max);
    let val = (parseFloat(input.value) || 0) + dir * step;
    if (min !== null && Number.isFinite(min) && val < min) val = min;
    if (max !== null && Number.isFinite(max) && val > max) val = max;
    const places = Math.max(countDecimals(input.value), countDecimals(step));
    input.value = places > 0 ? val.toFixed(places) : String(Math.round(val));
    input.dispatchEvent(new Event("input", { bubbles: true }));
}

function resolveBase(cfg, monthlyGross) {
    if (cfg.monthly_base > 0) return cfg.monthly_base;
    return monthlyGross || 0;
}

function computeTotalUserContributions(input) {
    if (!input || !input.stages) return 0;
    const monthlyGross = input.monthly_gross || 0;
    let total = 0;
    for (const stage of input.stages) {
        if (stage.stage_type !== "akumulacja") continue;
        const years = Math.max(0, (stage.end_age || 0) - (stage.start_age || 0));
        if (years <= 0) continue;
        for (const [name, cfg] of Object.entries(stage.accounts || {})) {
            const base = name === "zus:ofe" ? name : String(name).split(":")[0];
            if (base === "zus") continue;
            if (base === "ppk") {
                total += (cfg.employee_pct || 0) * resolveBase(cfg, monthlyGross) * years * 12;
            } else {
                total += (cfg.annual_contribution || 0) * years;
            }
        }
    }
    return total;
}

function computeInitialCapital(input) {
    if (!input || !input.stages) return 0;
    const seen = new Set();
    let total = 0;
    const sorted = [...input.stages].sort((a, b) => (a.start_age || 0) - (b.start_age || 0));
    for (const stage of sorted) {
        for (const [name, cfg] of Object.entries(stage.accounts || {})) {
            if (!seen.has(name) && (cfg.starting_balance || 0) > 0) {
                total += cfg.starting_balance;
                seen.add(name);
            }
        }
    }
    return total;
}

function _accountMonthly(name, cfg, monthlyGross) {
    const base = name === "zus:ofe" ? name : String(name).split(":")[0];
    if (base === "gotowka" || base === "lokata" || base === "zus") return 0;
    if (base === "ppk") return (cfg.employee_pct || 0) * resolveBase(cfg, monthlyGross);
    return (cfg.annual_contribution || 0) / 12;
}

function logicalStageName(name) {
    const text = String(name || "");
    for (const marker of [" (z zobowiązaniem)", " (po zobowiązaniu"]) {
        const index = text.indexOf(marker);
        if (index >= 0) return text.slice(0, index);
    }
    return text;
}

window.logicalStageName = logicalStageName;

function logicalStagesForSummary(input) {
    if (!input || !Array.isArray(input.stages)) return input;
    const groups = new Map();
    const stages = [];
    for (const stage of input.stages) {
        if (stage.stage_type !== "realizacja" || !stage.origin_stage_id) {
            stages.push(stage);
            continue;
        }
        const existing = groups.get(stage.origin_stage_id);
        if (!existing) {
            const merged = {
                ...stage,
                name: logicalStageName(stage.name),
                start_age: Number(stage.start_age),
                end_age: Number(stage.end_age),
            };
            groups.set(stage.origin_stage_id, merged);
            stages.push(merged);
        } else {
            existing.start_age = Math.min(existing.start_age, Number(stage.start_age));
            existing.end_age = Math.max(existing.end_age, Number(stage.end_age));
        }
    }
    return { ...input, stages };
}

function computeStageSummaries(input, result) {
    if (!input || !input.stages || !result || !result.years) return [];
    const summaryInput = logicalStagesForSummary(input);
    const yearsByAge = {};
    for (const y of result.years) yearsByAge[y.age] = y;

    // Collect unique age boundaries
    const bounds = new Set();
    for (const s of summaryInput.stages) {
        bounds.add(s.start_age);
        bounds.add(s.end_age);
    }
    const sorted = [...bounds].sort((a, b) => a - b);

    const segments = [];
    for (let i = 0; i < sorted.length - 1; i++) {
        const a = sorted[i];
        const b = sorted[i + 1];
        if (a >= b) continue;

        // Stages active for this entire segment
        const active = summaryInput.stages.filter((s) => s.start_age <= a && s.end_age >= b);
        if (active.length === 0) continue;

        const isAccum = active[0].stage_type === "akumulacja";

        // Merge accounts from all active stages (dedup by key)
        const accountMap = {};
        for (const stage of active) {
            for (const [key, cfg] of Object.entries(stage.accounts || {})) {
                accountMap[key] = cfg;
            }
        }

        const accounts = Object.entries(accountMap).map(([key, cfg]) => {
            const endAge = Math.min(b - 1, result.years[result.years.length - 1]?.age ?? b - 1);
            return {
                key,
                monthly: Math.round(_accountMonthly(key, cfg, input.monthly_gross || 0)),
                balance: Math.round(yearsByAge[endAge]?.balances?.[key] || 0),
            };
        });

        let totalMonthly = 0;
        let avgWithdrawal = 0;
        let avgZus = 0;
        if (isAccum) {
            totalMonthly = accounts.reduce((s, a) => s + a.monthly, 0);
        } else {
            const yearsInRange = [];
            for (let age = a; age < b; age++) {
                if (yearsByAge[age]) yearsInRange.push(yearsByAge[age]);
            }
            const withW = yearsInRange.filter((y) => y.monthly_withdrawal > 0);
            if (withW.length > 0) {
                avgWithdrawal = Math.round(
                    withW.reduce((s, y) => s + y.monthly_withdrawal, 0) / withW.length
                );
            }
            const withZus = yearsInRange.filter((y) => (y.zus_monthly || 0) > 0);
            if (withZus.length > 0) {
                avgZus = Math.round(
                    withZus.reduce((s, y) => s + y.zus_monthly, 0) / withZus.length
                );
                if (avgWithdrawal <= 0) avgWithdrawal = avgZus;
            }
        }

        const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);

        segments.push({
            type: isAccum ? "akumulacja" : "realizacja",
            label: isAccum ? "Akumulacja" : "Realizacja",
            start_age: a,
            end_age: b,
            duration: b - a,
            accounts,
            total_monthly: Math.round(totalMonthly),
            avg_withdrawal: avgWithdrawal,
            zus_monthly: avgZus,
            total_balance: Math.round(totalBalance),
        });
    }
    return segments;
}
