// helpers.js — wspólne, czysto funkcjonalne helpery dla WSZYSTKICH stron.
// Ładowany w base.html przed skryptami strony; nie zawiera logiki UI.

// Saved-data formats. Bump on any incompatible change: older saves are rejected,
// there are no migrations.
const SIM_SCHEMA = "fire-simulation/v2";
const CONFIG_SCHEMA = "fire-config/v2";
// Wizard → Simulator hand-off in localStorage.
const WIZARD_DRAFT_KEY = "fire.wizardDraft";
const WIZARD_DRAFT_VERSION = 4;
// Last Assistant result (read by the Assistant restore and the comparison).
const WIZARD_PLAN_KEY = "fire.wizardPlan";
const WIZARD_PLAN_VERSION = 4;
// Last plan computed in the Simulator — the comparison can add it without a file.
const SIM_LAST_KEY = "fire.simLast";
const SIM_LAST_VERSION = 1;
// Plans in the comparison (inputs only; results are recomputed on load).
const COMPARE_KEY = "fire.compare";
const COMPARE_VERSION = 1;

// Statutory ZUS retirement age for the gender ("f" / "m"), read from the config.
function statutoryRetirementAge(config, gender) {
    const zus = config?.zus;
    const age = Number(gender === "f" ? zus?.retirement_age_f : zus?.retirement_age_m);
    return Number.isFinite(age) && age > 0 ? age : null;
}

function $(id) {
    return document.getElementById(id);
}

function show(id, on) {
    const el = $(id);
    if (!el) return;
    el.classList.toggle("hidden", !on);
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

// Kwota w złotych; `Math.round(v) || 0` normalizuje -0 (np. -0.3 zł) do 0.
function fmtMoney(v) {
    if (v == null) return "—";
    return (Math.round(v) || 0).toLocaleString("pl-PL") + " zł";
}

document.addEventListener("DOMContentLoaded", () => {
    if (typeof initTipAnchoring === "function") initTipAnchoring();
});
