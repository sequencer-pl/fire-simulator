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
// Keys owned by the app in localStorage, removed by the global privacy action.
const FIRE_STORAGE_KEYS = [
    "fire.wizardState",
    "fire.wizardPlan",
    "fire.wizardDraft",
    "fire.config",
    "fire.presets",
    "fire.simLast",
    "fire.compare",
    "fire.asystentOnboarding",
    "fire.tipHintSeen",
    "fire.wizardTipHintSeen",
];

function clearFireBrowserData() {
    try {
        FIRE_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
        return true;
    } catch {
        return false;
    }
}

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

// Komunikaty walidacji Pydantica przychodzą po angielsku i z technicznymi
// nazwami pól. Zamieniamy je na jedno polskie zdanie dla użytkownika.
function apiValidationMessage(item) {
    if (typeof item === "string") return item;
    if (!item || typeof item !== "object") return "";
    const ctx = item.ctx || {};
    const raw = String(item.msg || "");
    if (item.type === "value_error" && raw.startsWith("Value error, ")) {
        return raw.slice("Value error, ".length);
    }
    switch (item.type) {
        case "string_too_long":
            return `Pole jest za długie (maks. ${ctx.max_length} znaków).`;
        case "string_too_short":
            return `Pole jest za krótkie (min. ${ctx.min_length} znaków).`;
        case "greater_than_equal":
            return `Wartość musi wynosić co najmniej ${ctx.ge}.`;
        case "greater_than":
            return `Wartość musi być większa niż ${ctx.gt}.`;
        case "less_than_equal":
            return `Wartość nie może przekraczać ${ctx.le}.`;
        case "less_than":
            return `Wartość musi być mniejsza niż ${ctx.lt}.`;
        case "literal_error":
            return "Wybrano nieprawidłową opcję.";
        case "missing":
            return "Brakuje wymaganej wartości.";
        case "int_parsing":
        case "int_type":
        case "float_parsing":
        case "float_type":
            return "Wpisz liczbę.";
        case "bool_parsing":
        case "bool_type":
            return "Wartość musi być prawdą albo fałszem.";
        case "json_invalid":
            return "Nie udało się odczytać danych.";
        default:
            return "Nieprawidłowa wartość — popraw dane i spróbuj ponownie.";
    }
}

function apiErrorDetail(detail, fallback = "Nie udało się przetworzyć danych.") {
    if (!Array.isArray(detail)) return detail || fallback;
    const parts = detail.map(apiValidationMessage).filter(Boolean);
    return [...new Set(parts)].join(" ") || fallback;
}

// Kwota w złotych; `Math.round(v) || 0` normalizuje -0 (np. -0.3 zł) do 0.
function fmtMoney(v) {
    if (v == null) return "—";
    return (Math.round(v) || 0).toLocaleString("pl-PL") + " zł";
}

document.addEventListener("DOMContentLoaded", () => {
    if (typeof initTipAnchoring === "function") initTipAnchoring();
});
