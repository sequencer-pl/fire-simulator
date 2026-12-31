// simulator.js — Main entry, config, results, save/load

const TAX_MODEL_LABELS = { none: "Brak", flat: "Ryczałt", scale: "Skala PIT", assets: "Od wartości aktywów" };
const TAX_BASIS_LABELS = { gains: "od zysku", full: "od całości" };
let CONFIG = null;
let USER_CONFIG = null;
let DEFAULT_CONFIG = null;
let PRESETS = [];
let SERVER_PRESETS = {};
let _currentPresetId = null;
// Nazwę domyślnego presetu (najnowszy rok podatkowy) podaje /api/presets.
let DEFAULT_PRESET_NAME = "Domyślna konfiguracja";
let _currentPresetName = DEFAULT_PRESET_NAME;
let CONFIG_BASELINE = null;
let CONFIG_BASELINE_NAME = DEFAULT_PRESET_NAME;
let CONFIG_IS_CUSTOM = false;
let CONFIG_OVERRIDE_PATHS = new Set();
const CONFIG_KEY = "fire.config";
const LOCAL_PRESETS_KEY = "fire.presets";

let lastInput = null;
let lastResult = null;
// Polityka wypłat przeniesiona z Asystenta (bez UI w edytorze).
let loadedWithdrawalPolicy = "defer_tier";
// Horyzont z wczytanego planu (np. draftu Asystenta). Zachowujemy go, bo etap
// ZUS może wystawać do 100 r.ż., a portfel ma się kończyć na plan_end.
let loadedMaxAge = null;
// Skalary z draftu/importu, których nie ma w edytorze etapów.
let loadedStartYear = null;
let loadedInflation = null;
let loadedMonthlyGross = null;
let loadedRedirectsApplied = false;
let simObligationRedirectSeq = 0;

function gatherFormData() {
    const stages = [];
    document.querySelectorAll(".stage-block").forEach((block) => {
        const accounts = {};
        block.querySelectorAll(".acc-field").forEach((input) => {
            if (input.dataset.skipSubmit === "true") return;
            const acc = input.dataset.account;
            const key = input.dataset.key;
            if (!acc || !key) return;
            if (!accounts[acc]) accounts[acc] = {};
            let val;
            if (input.type === "checkbox") {
                val = input.checked;
            } else if (input.type === "text") {
                val = input.value.trim();
            } else if (input.tagName === "SELECT") {
                const parsed = parseFloat(input.value);
                val = Number.isNaN(parsed) ? input.value : parsed;
            } else {
                val = parseFloat(input.value) || 0;
                if (input.dataset.percent) val /= 100;
            }
            accounts[acc][key] = val;
        });
        block.querySelectorAll(".account-card").forEach((card) => {
            const acc = card.dataset.account;
            if (acc !== "ikze" || !card.querySelector('[data-key="annual_contribution"]')) return;
            if (!accounts[acc]) accounts[acc] = {};
            accounts[acc].ikze_limit =
                ikzeLimitKey(card) === "ikze_annual_self_employed" ? "self_employed" : "employee";
            if (card.dataset.ikzeIncomeAnnual) {
                accounts[acc].ikze_income_annual = Number(card.dataset.ikzeIncomeAnnual);
            }
        });

        stages.push({
            stage_type: block.dataset.stageType,
            origin_stage_id: block.dataset.originStageId || null,
            name: block.querySelector(".stage-name").value,
            start_age: parseInt(block.querySelector(".start-age").value) || 0,
            end_age: parseInt(block.querySelector(".end-age").value) || 0,
            accounts: accounts,
            withdrawal_target_gross_monthly: parseFloat(block.querySelector('.withdrawal-target')?.value) || 0,
            part_time_net_monthly: parseFloat(block.dataset.partTimeNetMonthly) || 0,
            part_time_gross_monthly: parseFloat(block.dataset.partTimeGrossMonthly) || 0,
            part_time_zus_base: parseFloat(block.dataset.partTimeZusBase) || 0,
        });
    });

    const obligations = gatherObligations();
    const firstStart = Math.min(
        ...stages.map((stage) => Number(stage.start_age) || 0),
        120
    );
    const redirectsApplicable = !loadedRedirectsApplied && obligations.some(
        (item) => item.redirect_to_savings
            && Number(item.monthly) > 0
            && firstStart < Number(item.end_age)
            && hasAccumulationAfterStage(stages, item.end_age)
    );
    const adjustedStages = redirectsApplicable
        ? applyObligationStages(stages, obligations)
        : stages;
    return {
        stages: adjustedStages,
        obligations,
        events: simGatherEvents(),
        redirects_applied: loadedRedirectsApplied || redirectsApplicable,
        max_age: derivedMaxAge(adjustedStages),
        gender: currentGender(),
        monthly_gross: loadedMonthlyGross ?? 0,
        start_year: loadedStartYear,
        inflation: loadedInflation,
        withdrawal_policy: loadedWithdrawalPolicy,
        config: CONFIG,
    };
}

function currentGender() {
    const checked = document.querySelector(
        '.account-card[data-account="zus"] input[type="radio"]:checked'
    );
    return checked ? checked.value : "m";
}

function setGender(value) {
    const radio = document.querySelector(`.account-card[data-account="zus"] input[type="radio"][value="${value}"]`);
    if (radio) radio.checked = true;
}

function clampAge(value) {
    return Math.min(120, Math.max(0, Math.round(value)));
}

function latestByEndAge(stages) {
    if (!stages.length) return null;
    return stages.reduce((best, stage) => (
        Number(stage.end_age) > Number(best.end_age) ? stage : best
    ));
}

function derivedMaxAge(stages) {
    const all = Array.isArray(stages) ? stages : [];
    const realization = all.filter((stage) => stage.stage_type === "withdrawal");
    const portfolio = realization.filter((stage) =>
        Object.keys(stage.accounts || {}).some((account) => baseAccountKey(account) !== "zus")
    );
    const portfolioStage = latestByEndAge(portfolio);
    if (portfolioStage) return clampAge(Number(portfolioStage.end_age) - 1);
    if (loadedMaxAge != null && Number.isFinite(Number(loadedMaxAge))) {
        return clampAge(Number(loadedMaxAge));
    }
    const lastStage = latestByEndAge(all);
    if (lastStage) return clampAge(Number(lastStage.end_age) - 1);
    return 100;
}

function pensionAge(config) {
    return statutoryRetirementAge(config, currentGender());
}

let simResultsRoot = null;
// Wybrany wariant wyników: scenariusz rynkowy i test krachu. Każdy wariant
// to jedno przeliczenie tego samego planu na serwerze, liczone przy wyborze.
const SIM_SCENARIO_KEYS = ["conservative", "base", "optimistic"];

function simScenarioKey(value) {
    return SIM_SCENARIO_KEYS.includes(value) ? value : "base";
}

let simScenario = "base";
let simCrashMode = false;
let simVariantCache = new Map();
let simVariantSeq = 0;

const SIM_LOADER_TIPS = window.HintLoader.TIPS.filter((tip) => !tip.includes("trzy scenariusze"));
const SIM_LOADER_OPENING_TIPS = [
    "Za chwilę zobaczysz wyniki symulacji.",
    "Przeliczam cały plan od nowa — etapy, podatki i ZUS.",
];

function simVariantKey(scenario, crash) {
    return `${scenario}${crash ? ":krach" : ""}`;
}

function simOpenLoader() {
    window.HintLoader.showModal({
        title: "Liczę wyniki symulacji…",
        progressLabel: "Trwa obliczanie wyników symulacji",
        label: "Obliczanie wyników symulacji",
        tips: SIM_LOADER_TIPS,
        opening: SIM_LOADER_OPENING_TIPS,
    });
}

function simCloseLoader() {
    window.HintLoader.hideModal();
}

async function simFetchVariant(input, scenario, crash) {
    const key = simVariantKey(scenario, crash);
    if (simVariantCache.has(key)) return simVariantCache.get(key);
    const params = new URLSearchParams({ scenario, crash: String(crash) });
    const res = await fetch(`/api/simulate?${params}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
    });
    const result = await res.json();
    if (!res.ok) {
        const detail = apiErrorDetail(result.detail, "");
        throw new Error(detail || `HTTP ${res.status}`);
    }
    simVariantCache.set(key, result);
    return result;
}

// Symuluj: nowy plan, stary cache wariantów przestaje obowiązywać.
async function simRun(input) {
    simVariantCache = new Map();
    lastInput = input;
    try {
        localStorage.setItem(SIM_LAST_KEY, JSON.stringify({
            version: SIM_LAST_VERSION,
            saved_at: new Date().toISOString(),
            input,
        }));
    } catch {
        // Pełny localStorage nie blokuje symulacji — Porównywarka po prostu nie zobaczy planu.
    }
    await simShowVariant({ scroll: true });
}

async function simShowVariant({ scroll = false } = {}) {
    if (!lastInput) return;
    const seq = ++simVariantSeq;
    const scenario = simScenario;
    const crash = simCrashMode;
    const needsFetch = !simVariantCache.has(simVariantKey(scenario, crash))
        || (crash && !simVariantCache.has(simVariantKey(scenario, false)));
    if (needsFetch) simOpenLoader();
    else simCloseLoader();
    try {
        const [result, crashBase] = await Promise.all([
            simFetchVariant(lastInput, scenario, crash),
            crash ? simFetchVariant(lastInput, scenario, false) : null,
        ]);
        if (seq !== simVariantSeq) return;
        simCloseLoader();
        lastResult = result;
        renderResults(result, { scenario, crash, crashBase, scroll });
    } catch (err) {
        if (seq !== simVariantSeq) return;
        simCloseLoader();
        alert(`Błąd: ${err.message}`);
    }
}

function simSetVariant({ scenario = simScenario, crash = simCrashMode } = {}) {
    if (scenario === simScenario && crash === simCrashMode) return;
    simScenario = scenario;
    simCrashMode = crash;
    simShowVariant();
}

function renderSimPicks(root) {
    const box = root.querySelector("[data-results-scenarios]");
    if (!box) return;
    box.innerHTML = window.ResultsView.picksHtml({
        selected: simScenario,
        crashMode: simCrashMode,
        crash: lastInput?.config?.crash || USER_CONFIG?.crash || {},
        scenarioTip: "Ten sam plan w trzech wersjach rynku:\n"
            + "- **Bessa** — wyższa inflacja, niższy zwrot (na krypto nawet ujemny), słabsza waloryzacja ZUS,\n"
            + "- **Realne** — ROI kont z etapów i założenia z Konfiguracji,\n"
            + "- **Hossa** — niższa inflacja, wyższy zwrot, mocniejsza waloryzacja ZUS.\n\n"
            + "Etapy i wpłaty się nie zmieniają; wypłaty liczymy od nowa dla innego rynku. "
            + "Wybrany scenariusz pokazujemy w całych wynikach poniżej.",
    });
    if (!box.dataset.bound) {
        box.dataset.bound = "1";
        box.addEventListener("click", (event) => {
            const scenario = event.target.closest("[data-scenario]")?.dataset.scenario;
            if (scenario) simSetVariant({ scenario });
            const crash = event.target.closest("[data-crash-mode]")?.dataset.crashMode;
            if (crash) simSetVariant({ crash: crash === "on" });
        });
    }
}

function renderResults(data, variant = {}) {
    const body = document.getElementById("simResultBody");
    if (!body) return;
    if (!simResultsRoot || !body.contains(simResultsRoot)) {
        simResultsRoot = window.ResultsView.mount(body, { picks: true });
    }
    const root = simResultsRoot;
    renderSimPicks(root);
    // Wykresy liczą szerokość z żywego DOM. Najpierw pokazujemy wyniki,
    // dopiero potem renderujemy sekcje — inaczej SVG dostaje fallback 640 px
    // i po pokazaniu sekcji jest rozciągany do rzeczywistej szerokości.
    showResults();
    const summary = data.summary;
    const planView = {
        result: data,
        input: lastInput,
        summary,
        projection: data.projection || null,
    };

    window.ResultsSummary.render(root, {
        hero: simulatorHero(data, summary, variant),
        warnings: data.warnings || [],
        planView,
        facts: window.ResultsSummary.factsForSimulator(
            lastInput,
            data.projection || null,
            summary
        ),
    });

    renderPlanTime(root, data);
    renderSharedCharts(root, data);
    renderSimulatorTable(root, data);

    if (variant.scroll) scrollToResults();
}

// Kicker nagłówka: wariant wyniku (scenariusz, krach).
function simHeroKicker(variant) {
    const label = window.ResultsView.scenarioLabel(variant.scenario || "base").toUpperCase();
    return `TWÓJ PLAN · ${label}${variant.crash ? " · Z KRACHEM" : ""}`;
}

// Różnica budżetu względem tego samego scenariusza bez krachu.
function simCrashNote(data, variant) {
    if (!variant.crash || !variant.crashBase) return "";
    const before = variant.crashBase.projection?.mean_monthly;
    const after = data.projection?.mean_monthly;
    if (!(before > 0) || !(after > 0)) return "";
    const fmt = (value) => Math.round(value).toLocaleString("pl-PL");
    const diff = after - before;
    return ` Bez krachu: ${fmt(before)} zł/mies. (${diff > 0 ? "+" : "−"}${fmt(Math.abs(diff))} zł).`;
}

function simulatorHero(data, summary, variant = {}) {
    const fmt = window.ResultsModel.fmtMoney;
    const projection = data.projection || {};
    const payoutPhases = (projection.phase_metrics || []).filter(
        (phase) => phase.cashflow === "payout"
    );
    const mainPayouts = payoutPhases.filter((phase) => phase.key !== "zus_only");
    // Start liczymy z faktycznych wypłat, nie z pierwszego roku symulacji.
    const payoutStart = payoutPhases.length
        ? Math.min(...payoutPhases.map((phase) => phase.start_age))
        : null;
    const start = payoutStart ?? summary?.start_age;
    const phaseEnd = payoutPhases.length
        ? Math.max(...payoutPhases.map((phase) => phase.end_age))
        : null;
    const end = window.ResultsModel.horizonAge(lastInput, summary) ?? phaseEnd;
    // Hero pokazuje budżet na życie po zobowiązaniach, nie sumę wypłat.
    const monthly = projection.mean_monthly
        || projection.min_monthly
        || summary?.avg_monthly
        || 0;
    const avgObligations = Number(projection.avg_obligations_monthly)
        || Number(summary?.avg_obligations)
        || 0;
    const finalNet = summary?.final_wealth_net ?? data.final_wealth_net ?? 0;
    const zusOnlyNote = payoutPhases.length && !mainPayouts.length
        ? " Wypłaty pochodzą wyłącznie z ZUS."
        : "";
    const obligationsNote = avgObligations > 0.5
        ? ` Zobowiązania czasowe (średnio <strong>${fmt(avgObligations)}/mies.</strong>) są dodatkowym kosztem poza budżetem.`
        : "";
    const afterObligations = avgObligations > 0.5 ? ", po opłaceniu zobowiązań" : "";

    const depletionAge = Number(projection.depletion_age);
    const hasDepletion = projection.depletion_age != null
        && Number.isFinite(depletionAge) && depletionAge > 0;
    const afterBudget = projection.budget_after_depletion_monthly;
    const depletionNote = hasDepletion
        ? ` <strong>Prywatne oszczędności starczają tylko do ${Math.round(depletionAge - 1)} r.ż.</strong>`
            + (afterBudget != null ? ` Od ${Math.round(depletionAge)} r.ż. zostaje ok. ${fmt(afterBudget)}/mies.` : "")
            + " Średnia z całego okresu ukrywa ten spadek."
        : "";

    if (monthly > 0 && start != null && end != null) {
        const zus = window.ResultsSummary.zusStartAge(lastInput);
        return {
            kicker: simHeroKicker(variant),
            headline: `Budżet na życie: średnio ${fmt(monthly)}/mies.`,
            label: "Budżet na życie, średnio",
            value: Math.round(monthly).toLocaleString("pl-PL"),
            unit: "zł/mies.",
            icon: "target",
            stats: [
                { icon: "rocket", label: "Wypłaty", value: `od ${start} lat` },
                zus != null ? { icon: "zus", label: "ZUS", value: `od ${zus} lat` } : null,
                { icon: "calendar", label: "Horyzont", value: `do ${end} lat` },
            ],
            desc: `Średnio tyle co miesiąc zostaje Ci na życie${afterObligations}. Majątek na koniec: <strong>${fmt(finalNet)}</strong> netto.${obligationsNote}${zusOnlyNote}${depletionNote}${simCrashNote(data, variant)}`,
        };
    }
    return {
        kicker: simHeroKicker(variant),
        warn: true,
        headline: `Plan kończy się w wieku ${end ?? "—"}`,
        desc: `Majątek końcowy netto: <strong>${fmt(finalNet)}</strong>.${zusOnlyNote}${depletionNote}`,
    };
}

function renderSimulatorTable(root, data) {
    const box = root?.querySelector("[data-results-year-table]");
    if (!box || !window.ResultsTable) return;
    window.ResultsTable.render(box, {
        result: data,
        input: lastInput,
        density: 5,
        embedded: true,
        tableId: "resultsTable",
    });
}

function renderPlanTime(root, data) {
    const box = root?.querySelector("[data-results-plan-time]");
    if (!box) return;
    if (!data.projection || !window.ResultsPlanTime) {
        box.innerHTML = "";
        return;
    }
    window.ResultsPlanTime.render(box, {
        input: lastInput,
        projection: data.projection,
        summary: data.summary,
    });
}

function renderSharedCharts(root, data) {
    const section = root?.querySelector('[data-results-section="charts"]');
    const projection = data.projection;
    if (!projection?.chart?.ages?.length || !window.ResultsCharts) {
        section?.classList.add("hidden");
        return false;
    }
    window.ResultsCharts.render({
        input: lastInput,
        projection,
        summary: data.summary || {},
        mode: "simulator",
    });
    section?.classList.remove("hidden");
    return true;
}

function showResults() {
    document.getElementById("simConfigSection").classList.add("collapsed");
    document.getElementById("results").style.display = "block";
    document.querySelector(".form-actions")?.classList.add("config-collapsed");
}

function scrollToResults() {
    document.getElementById("results").scrollIntoView({ behavior: "smooth" });
}

function switchToConfig() {
    document.getElementById("simConfigSection").classList.remove("collapsed");
    document.getElementById("results").style.display = "none";
    document.querySelector(".form-actions")?.classList.remove("config-collapsed");
    document.getElementById("simConfigSection").scrollIntoView({ behavior: "smooth" });
}

// --- Init ---
document.addEventListener("DOMContentLoaded", () => {
    const container = document.getElementById("stages-container");
    const params = new URLSearchParams(location.search);

    if (params.get("view") === "config") switchMode("config");
    initConfig();
    initSimulationIO();
    initStageEventHandlers(container);
    initTipAnchoring();

    // "Edytuj" button — switch from results back to config
    const editBtn = document.getElementById("editConfigBtn");
    if (editBtn) {
        editBtn.addEventListener("click", () => switchToConfig());
    }

    // Steppery w konfiguracji (num-control; pct-control obsługuje guardedNumberInputStep)
    const configContent = document.getElementById("config-content");
    if (configContent) {
        initNumControls(configContent, guardedNumberInputStep);
    }
    simInitEvents();

    const draftApplied = applyWizardDraftIfPresent();
    updateStageButtons(container);
    updateStageHints(container);
    refreshRealizationToggles(container);
    container.addEventListener("input", syncObligationRedirects);
    container.addEventListener("change", syncObligationRedirects);
    if (draftApplied) {
        // Draft zostaje, żeby F5/back-forward nie gubiły planu. Czyścimy go
        // dopiero przy pierwszej edycji etapów albo po eksporcie.
        container.addEventListener("input", () => clearWizardDraft(), { once: true });
        container.addEventListener("click", (event) => {
            if (event.target.closest?.(".stage-block")) clearWizardDraft();
        }, { once: true });
        // „Dostosuj w symulatorze” ma otwierać edytor etapów, a nie wynik.
        // Użytkownik klika „Symuluj”, kiedy jest gotowy.
    }

    document.querySelectorAll(".topnav a[data-nav], .tabbar a[data-nav]").forEach((a) => {
        a.addEventListener("click", (e) => {
            const section = document.body.dataset.section;
            const nav = a.dataset.nav;
            const switchable = nav === "edytor" || nav === "konfiguracja";
            if ((section === "edytor" || section === "konfiguracja") && switchable) {
                window.setNavSection(nav);
                e.preventDefault();
            }
        });
    });

    updateEmptyState();
    syncObligationRedirects();
    new MutationObserver(() => {
        updateEmptyState();
        syncObligationRedirects();
    }).observe(container, { childList: true });
});

function updateEmptyState() {
    const el = document.getElementById("emptyState");
    if (!el) return;
    const container = document.getElementById("stages-container");
    const hasStages = container && container.querySelector(".stage-block");
    el.classList.toggle("hidden", hasStages);
    document.getElementById("stagesHead")?.classList.toggle("hidden", !hasStages);
}


function applyWizardDraftIfPresent() {
    const container = document.getElementById("stages-container");
    const raw = localStorage.getItem(WIZARD_DRAFT_KEY);
    if (!raw || !container) return false;
    try {
        const draft = JSON.parse(raw);
        if (Number(draft?.version) !== WIZARD_DRAFT_VERSION) {
            localStorage.removeItem(WIZARD_DRAFT_KEY);
            return false;
        }
        const input = draft.input;
        if (!Array.isArray(input?.stages) || !input.stages.length) return false;
        loadedWithdrawalPolicy = input.withdrawal_policy || "defer_tier";
        populateStages(input);
        simScenario = simScenarioKey(draft.scenario);
        showWizardDraftBanner();
        return true;
    } catch (err) {
        localStorage.removeItem(WIZARD_DRAFT_KEY);
        return false;
    }
}

let simWizardReturn = false;

// Plan z Asystenta: chip „Z Asystenta” przy etapach (szczegóły w dymku)
// i „Asystent” w menu, który wraca do wyniku zamiast zaczynać od nowa.
function showWizardDraftBanner() {
    simWizardReturn = true;
    simSyncWizardSource();
}

function clearWizardDraft() {
    localStorage.removeItem(WIZARD_DRAFT_KEY);
    simWizardReturn = false;
    simSyncWizardSource();
}

function simSyncWizardSource() {
    const baked = typeof loadedRedirectsApplied !== "undefined" && loadedRedirectsApplied;
    document.getElementById("simSourceChip")?.classList.toggle("hidden", !(simWizardReturn || baked));
    document.getElementById("simWizardReturnHint")?.classList.toggle("hidden", !simWizardReturn);
    document.getElementById("simRedirectsBakedHint")?.classList.toggle("hidden", !baked);
    document.querySelectorAll('[data-nav="asystent"]').forEach((link) => {
        if (!link.dataset.homeHref) {
            link.dataset.homeHref = link.getAttribute("href") || "/wizard";
            link.dataset.homeLabel = link.querySelector("span")?.textContent || "Asystent";
        }
        const active = simWizardReturn;
        link.classList.toggle("has-return", active);
        link.setAttribute("href", active ? "/wizard?restore=1" : link.dataset.homeHref);
        const label = active ? "Wróć do wyniku Asystenta" : link.dataset.homeLabel;
        link.title = label;
        link.setAttribute("aria-label", label);
        // Etykieta zostaje „Asystent” (stała szerokość menu); powrót znaczą strzałka i ramka.
        const icon = link.querySelector("svg");
        if (icon) icon.outerHTML = iconSvg(active ? "arrowLeft" : "bolt");
    });
}

// --- Tryby: Symulator / Konfiguracja ---

function switchMode(mode) {
    document.getElementById("simulatorView").classList.toggle("hidden", mode !== "sim");
    document.getElementById("configView").classList.toggle("hidden", mode !== "config");
    document.body.dataset.section = mode === "config" ? "konfiguracja" : "edytor";
    const subtitleEl = document.querySelector('.topbar .subtitle');
    if (subtitleEl) {
        subtitleEl.textContent = mode === "config" ? "Konfigurator niezależności finansowej" : "Symulator niezależności finansowej";
    }
    const url = new URL(window.location.href);
    if (mode === "config") {
        url.searchParams.set("view", "config");
    } else {
        url.searchParams.delete("view");
    }
    history.replaceState(null, "", url.pathname + url.search);
    if (typeof window.syncSiteNav === "function") window.syncSiteNav();
}

// Primary nav (Symulacje / Konfiguracja) na /sim — przełącza widok bez reloadu.
window.setNavSection = function (section) {
    switchMode(section === "konfiguracja" ? "config" : "sim");
};

// --- Konfiguracja (podatki, limity, reguły kont) ---

async function initConfig() {
    try {
        const defaultsRes = await fetch("/api/config");
        DEFAULT_CONFIG = await defaultsRes.json();
        try {
            const presetsRes = await fetch("/api/presets");
            const presetsBody = presetsRes.ok ? await presetsRes.json() : {};
            SERVER_PRESETS = presetsBody.presets || {};
            if (presetsBody.default) DEFAULT_PRESET_NAME = presetsBody.default;
        } catch {
            SERVER_PRESETS = {};
        }
        if (!Object.keys(SERVER_PRESETS).length) {
            SERVER_PRESETS = { [DEFAULT_PRESET_NAME]: structuredClone(DEFAULT_CONFIG) };
        }
        const localData = loadLocalConfig();

        if (localData) {
            USER_CONFIG = localData.config;
            CONFIG_BASELINE = localData.baseline || structuredClone(localData.config);
            CONFIG_BASELINE_NAME = localData.preset_name || "Własna konfiguracja";
            _currentPresetId = localData.preset_id ?? null;
            _currentPresetName = CONFIG_BASELINE_NAME === "Własna konfiguracja" ? null : CONFIG_BASELINE_NAME;
            CONFIG_OVERRIDE_PATHS = new Set(localData.overrides || []);
            CONFIG_IS_CUSTOM = CONFIG_OVERRIDE_PATHS.size > 0
                || CONFIG_BASELINE_NAME === "Własna konfiguracja";
        } else {
            USER_CONFIG = structuredClone(DEFAULT_CONFIG);
            CONFIG_BASELINE = structuredClone(DEFAULT_CONFIG);
            CONFIG_BASELINE_NAME = DEFAULT_PRESET_NAME;
            _currentPresetId = null;
            _currentPresetName = DEFAULT_PRESET_NAME;
            CONFIG_OVERRIDE_PATHS = new Set();
            CONFIG_IS_CUSTOM = false;
        }
        PRESETS = loadPresetList();
        if (!CONFIG) CONFIG = structuredClone(USER_CONFIG);
        setTipConfig(() => CONFIG || USER_CONFIG);
        applyZusWaloryzacjaDefaults();
        renderConfigView();
        initTipAnchoring();
        updateStageHints(document.getElementById("stages-container"));
        document.getElementById("configResetBtn").addEventListener("click", resetConfig);
        initPresetBar();
    } catch (err) {
        console.error("Nie udało się wczytać konfiguracji:", err);
    }
}

function setConfigPath(path, value) {
    const parts = path.split(".");
    let obj = USER_CONFIG;
    for (let i = 0; i < parts.length - 1; i++) obj = obj[parts[i]];
    obj[parts[parts.length - 1]] = value;
}

let _configSaveTimeout = null;
let _configSaveDirty = false;

function configSavePayload() {
    return {
        schema: CONFIG_SCHEMA,
        config: USER_CONFIG,
        baseline: CONFIG_BASELINE || USER_CONFIG,
        preset_id: _currentPresetId,
        preset_name: CONFIG_BASELINE_NAME,
        overrides: [...CONFIG_OVERRIDE_PATHS],
    };
}

function loadLocalConfig() {
    try {
        const payload = JSON.parse(localStorage.getItem(CONFIG_KEY) || "null");
        if (payload?.schema !== CONFIG_SCHEMA || !payload.config) return null;
        return payload;
    } catch {
        return null;
    }
}

function persistConfigLocal() {
    try {
        localStorage.setItem(CONFIG_KEY, JSON.stringify(configSavePayload()));
        return true;
    } catch (err) {
        console.error("Błąd lokalnego zapisu konfiguracji:", err);
        return false;
    }
}

function saveConfigNow() {
    clearTimeout(_configSaveTimeout);
    _configSaveTimeout = null;
    if (!_configSaveDirty) return;
    _configSaveDirty = false;
    _configSaveDirty = !persistConfigLocal();
}

function scheduleConfigSave() {
    _configSaveDirty = true;
    _configSaveDirty = !persistConfigLocal();
    fillConfigRefs(document);
}

function flushConfigSave() {
    if (_configSaveDirty) saveConfigNow({ keepalive: true });
}

window.addEventListener("pagehide", flushConfigSave);
document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushConfigSave();
});

function renderConfigView() {
    const root = document.getElementById("config-content");
    root.innerHTML = "";

    const skalaBadge = String(USER_CONFIG.year ?? DEFAULT_CONFIG?.year ?? "");
    root.appendChild(configSection("Skala podatkowa", [
        configNumberField("tax_free_amount", "Kwota wolna od podatku", USER_CONFIG.tax_free_amount, "Kwota wolna od podatku w skali PIT."),
        configNumberField("threshold", "Próg I", USER_CONFIG.threshold, "Próg wejścia w stawkę środkową (skala 3-progowa) albo wyższą (skala 2-progowa)."),
        configNullableNumberField("threshold2", "Próg II (3 progi)", USER_CONFIG.threshold2, "Drugi próg skali 3-progowej. Puste = skala 2-progowa."),
        configPercentField("rate_lower", "Stawka niższa", USER_CONFIG.rate_lower, "Stawka podatku do progu I."),
        configNullablePercentField("rate_middle", "Stawka środkowa", USER_CONFIG.rate_middle, "Stawka między progiem I a II. Puste = skala 2-progowa."),
        configPercentField("rate_upper", "Stawka wyższa", USER_CONFIG.rate_upper, "Stawka podatku powyżej najwyższego progu."),
        configNumberField("deductible_costs", "Koszty uzyskania przychodu", USER_CONFIG.deductible_costs, "Roczne koszty uzyskania przychodu pracownika."),
        configNumberField("author_costs_limit", "Limit 50% KUP", USER_CONFIG.author_costs_limit, "Roczny limit przychodów, do którego przysługują 50% koszty autorskie."),
        configPercentField("solidarity_levy_rate", "Danina solidarnościowa", USER_CONFIG.solidarity_levy_rate, "Stawka daniny solidarnościowej od nadwyżki dochodu ponad próg daniny."),
        configPercentField("inflation", "Inflacja roczna", USER_CONFIG.inflation, "Jedno założenie o inflacji dla całego planu. Kwoty w wynikach są zawsze w dzisiejszych złotych.\n\nOd inflacji zależą podatek Belki (liczony od zysku nominalnego) i podatek od aktywów OKI oraz to, ile realnie traci gotówka."),
        configPercentField("oki_rate_2027", "OKI — stawka 2027", USER_CONFIG.oki_rate_2027, "Ustawowa stawka podatku od wartości aktywów OKI w pierwszym roku (2027). Pobierana od średniego stanu ponad wspólny limit zwolnienia, niezależnie od zysku."),
        configPercentField("oki_nbp_reference_rate", "OKI — stopa referencyjna NBP", USER_CONFIG.oki_nbp_reference_rate, "Od 2028 stawka OKI to {cfg:oki_nbp_tax_rate|pct} stopy referencyjnej NBP z 31 października roku poprzedniego, nie mniej niż {cfg:oki_rate_floor|pct}. Plan przyjmuje tę stopę na cały horyzont."),
        configNullablePercentField("threshold_indexation", "Indeksacja progów PIT", USER_CONFIG.threshold_indexation, "O ile co roku rosną nominalnie kwota wolna, progi, KUP i próg daniny.\n- puste = tyle co inflacja, progi realnie stałe,\n- 0% = progi zamrożone, realnie maleją co roku o inflację.", { zeroIsNull: false }),
    ], skalaBadge));

    root.appendChild(configSection("Limity rocznych wpłat", [
        configNumberField("limits.ike_annual", "IKE", USER_CONFIG.limits.ike_annual, "Roczny limit wpłat na IKE (3× prognozowane przeciętne wynagrodzenie)."),
        configNumberField("limits.ikze_annual", "IKZE — etat", USER_CONFIG.limits.ikze_annual, "Roczny limit IKZE dla zatrudnionych (1,2× prognozowane przeciętne wynagrodzenie)."),
        configNumberField("limits.ikze_annual_self_employed", "IKZE — przedsiębiorca", USER_CONFIG.limits.ikze_annual_self_employed, "Roczny limit IKZE dla prowadzących działalność (1,8× prognozowane przeciętne wynagrodzenie)."),
        configNumberField("limits.oipe_annual", "OIPE", USER_CONFIG.limits.oipe_annual, "Roczny limit wpłat na OIPE (3× prognozowane przeciętne wynagrodzenie, niezależny od IKE)."),
        configNumberField("limits.ppe_additional_annual", "PPE — składka dodatkowa", USER_CONFIG.limits.ppe_additional_annual, "Roczny limit składki dodatkowej PPE (4,5× prognozowane przeciętne wynagrodzenie)."),
    ]));

    const riskFields = [];
    const riskLabels = {
        cautious: "Spokojny",
        balanced: "Rynkowy",
        dynamic: "Dynamiczny",
    };
    for (const [key, label] of Object.entries(riskLabels)) {
        const profile = USER_CONFIG.risk_profiles?.[key] || {};
        riskFields.push(
            configPercentField(`risk_profiles.${key}.max_crypto`, `${label} — max krypto`, profile.max_crypto ?? 0, "Maksymalny udział nowych wpłat w krypto dla tego profilu."),
            configPercentField(`risk_profiles.${key}.max_market`, `${label} — max rynkowe`, profile.max_market ?? 0, "Maksymalny udział nowych wpłat w aktywach rynkowych — łącznie w IKE/IKZE/OIPE i zwykłych kontach."),
            configPercentField(`risk_profiles.${key}.max_single_taxable`, `${label} — max pojedyncze`, profile.max_single_taxable ?? 0, "Maksymalny udział nowych wpłat w jednym zwykłym koncie rynkowym, np. maklerskim."),
            configPercentField(`risk_profiles.${key}.min_safe`, `${label} — min bezpieczne`, profile.min_safe ?? 0, "Minimalny udział nowych wpłat w aktywach bezpiecznych — łącznie z oszczędnościowymi IKE/IKZE/OIPE."),
        );
    }
    root.appendChild(configSection("Profile ryzyka — limity nowych wpłat", riskFields));

    const vehicleFields = [
        configPercentField("wrapper_vehicles.broker.default_roi", "Maklerskie — ROI", USER_CONFIG.wrapper_vehicles?.broker?.default_roi ?? 0.05, "Domyślny realny zwrot (ROI) z samodzielnego inwestowania w akcje i ETF wewnątrz IKE, IKZE i OIPE. Wpisz go już po opłatach ETF i prowizjach."),
        configPercentField("wrapper_vehicles.fund.default_roi", "Funduszowe — ROI", USER_CONFIG.wrapper_vehicles?.fund?.default_roi ?? 0.045, "Domyślny realny zwrot (ROI) funduszy i portfeli zarządzanych. Wpisz go już po opłatach za zarządzanie."),
        configPercentField("wrapper_vehicles.savings.default_roi", "Oszczędnościowe — ROI", USER_CONFIG.wrapper_vehicles?.savings?.default_roi ?? 0.018, "Domyślny realny zwrot (ROI) z lokat, obligacji i funduszy obligacji wewnątrz IKE, IKZE i OIPE."),
        configWrapperOptionsField("ike", "IKE — dostępne rodzaje", "Zaznacz rodzaje inwestycji, które chcesz dopuścić w IKE."),
        configWrapperOptionsField("ikze", "IKZE — dostępne rodzaje", "Zaznacz rodzaje inwestycji, które chcesz dopuścić w IKZE."),
        configWrapperOptionsField("oipe", "OIPE — dostępne rodzaje", "Domyślnie tylko funduszowe, bo tak działa dziś OIPE w Polsce. Gdy pojawią się inne, włączysz je tutaj."),
    ];
    root.appendChild(configSection("Rodzaje inwestycji w IKE/IKZE/OIPE", vehicleFields));

    root.appendChild(configSection("PPK — parametry", [
        configPercentField("ppk.employee_pct", "Wpłata pracownika", USER_CONFIG.ppk.employee_pct, "Domyślna wpłata pracownika w nowych planach, w % pensji brutto."),
        configPercentField("ppk.employer_pct", "Wpłata pracodawcy", USER_CONFIG.ppk.employer_pct, "Ustawowo min. 1,5%, max 4% wynagrodzenia."),
        configPercentField("ppk.max_total_pct", "Limit sumy wpłat", USER_CONFIG.ppk.max_total_pct, "Ustawowy limit sumy wpłat pracownika i pracodawcy, w % pensji brutto."),
        configNumberField("ppk.state_welcoming", "Dopłata powitalna", USER_CONFIG.ppk.state_welcoming, "Jednorazowa dopłata państwa w pierwszym roku oszczędzania w PPK."),
        configNumberField("ppk.state_annual", "Dopłata roczna", USER_CONFIG.ppk.state_annual, "Coroczna dopłata państwa, gdy suma wpłat podstawowych w roku osiągnie próg z ustawy (3,5% z 6× płacy minimalnej)."),
    ]));

    root.appendChild(configSection("PPE — parametry", [
        configPercentField("ppe.employer_pct", "Wpłata pracodawcy", USER_CONFIG.ppe.employer_pct, "Typowa składka podstawowa pracodawcy, domyślna w nowych planach."),
        configPercentField("ppe.max_employer_pct", "Limit składki podstawowej", USER_CONFIG.ppe.max_employer_pct, "Ustawowy limit składki podstawowej pracodawcy, w % pensji brutto."),
    ]));

    root.appendChild(configSection("ZUS — parametry", [
        configPercentField("zus.contribution_rate", "Składka emerytalna", USER_CONFIG.zus.contribution_rate, "Część podstawy, która co miesiąc trafia na Twoje konto emerytalne w ZUS."),
        configPercentField("zus.ofe_rate", "Część składki do OFE", USER_CONFIG.zus.ofe_rate, "Część podstawy, która u członków OFE trafia do funduszu zamiast do ZUS."),
        configNumberField("zus.limit_base_annual", "Limit rocznej podstawy (30×)", USER_CONFIG.zus.limit_base_annual, "Roczna podstawa wymiaru składek (30× przeciętne wynagrodzenie; 0 = brak limitu)."),
        configPercentField("zus.contribution_indexation", "Waloryzacja składek", USER_CONFIG.zus.contribution_indexation, "Roczna waloryzacja kapitału zgromadzonego w ZUS, ponad inflację."),
        configPercentField("zus.pension_indexation", "Waloryzacja świadczenia", USER_CONFIG.zus.pension_indexation, "Roczna waloryzacja wypłacanej emerytury, ponad inflację. Ustawowe minimum to inflacja plus 20% realnego wzrostu płac."),
        configNumberField("zus.retirement_age_f", "Wiek emerytalny — kobiety", USER_CONFIG.zus.retirement_age_f, "Powszechny wiek emerytalny kobiet (od 1.10.2017)."),
        configNumberField("zus.retirement_age_m", "Wiek emerytalny — mężczyźni", USER_CONFIG.zus.retirement_age_m, "Powszechny wiek emerytalny mężczyzn (od 1.10.2017)."),
        configNumberField("zus.min_pension", "Emerytura minimalna", USER_CONFIG.zus.min_pension, "Najniższa gwarantowana emerytura. Model jej nie dopłaca — tylko ostrzega, gdy emerytura z kapitału jest niższa."),
    ]));

    root.appendChild(configSection("Długowieczność", [
        configNumberField("longevity.growth_months_per_year", "Wydłużenie życia (mies./rok)", USER_CONFIG.longevity.growth_months_per_year, "O ile miesięcy co rok wydłuża się prognozowane życie.\n\nDłuższe życie to niższa emerytura ZUS (kapitał dzieli się na więcej lat) i dłuższy domyślny horyzont w Asystencie."),
        configPercentField("longevity.plan_survival_probability", "Horyzont: odsetek dożywających", USER_CONFIG.longevity.plan_survival_probability ?? 0.25, "Domyślny horyzont Asystenta to wiek, którego dożywa taki odsetek osób w Twoim wieku i płci (tablice GUS z wydłużaniem życia).\n- 50% = mediana: połowa osób żyje dłużej niż plan,\n- mniej = ostrożniej: dłuższy plan i niższa wypłata."),
    ]));

    root.appendChild(configSection("Test krachu", [
        configPercentField("crash.depth", "Głębokość krachu", USER_CONFIG.crash.depth, "O ile spada giełda i fundusze w pierwszym roku FIRE, gdy w wynikach włączysz test krachu.\n\nKrypto traci {cfg:crash.high_risk_multiplier}× tyle. Lokaty, obligacje i ZUS zachowują wartość."),
        configNumberField("crash.recovery_years", "Lata odrabiania straty", USER_CONFIG.crash.recovery_years, "Przez tyle lat po krachu rynek odrabia stratę. Dłużej = trudniej dla planu, bo wypłacając na życie w dołku, dłużej sprzedajesz tanio."),
    ]));

    const accountsSection = document.createElement("details");
    accountsSection.className = "config-section";
    accountsSection.innerHTML = `<summary class="config-section-summary"><span class="config-section-title">Konta — reguły wypłat i podatków</span><span class="config-section-modified" hidden></span><span class="config-section-chevron" aria-hidden="true">${iconSvg("chevron")}</span></summary>`;
    const grid = document.createElement("div");
    grid.className = "config-accounts config-section-body";
    for (const [key, rules] of Object.entries(USER_CONFIG.accounts)) {
        grid.appendChild(renderAccountRulesCard(key, rules));
    }
    accountsSection.appendChild(grid);
    root.appendChild(accountsSection);
    root.querySelectorAll("details.config-section").forEach((section) => {
        section.addEventListener("toggle", updateConfigExpandButton);
    });
    updateConfigExpandButton();
    refreshConfigSectionBadges();
}

function configWrapperOptionsField(wrapper, label, hint) {
    const path = `wrapper_vehicle_options.${wrapper}`;
    const all = Object.entries(USER_CONFIG.wrapper_vehicles || {});
    const current = USER_CONFIG.wrapper_vehicle_options?.[wrapper] || [];
    const wrap = document.createElement("div");
    wrap.className = "field config-field";
    wrap.innerHTML = `
        <div class="config-field-heading">
            <label class="config-field-label">${tipLabelHtml(label, hint)}</label>
            <span class="config-override-indicator" role="img" hidden></span>
        </div>
        <div class="config-field-control">
            <div class="config-inline-editor config-checkbox-row">
                ${all.map(([key, vehicle]) => `
                    <label class="config-checkbox">
                        <input type="checkbox" value="${key}" ${current.includes(key) ? "checked" : ""}>
                        <span>${escapeHtml(vehicle.label || key)}</span>
                    </label>`).join("")}
            </div>
            <button type="button" class="btn btn-ghost btn-icon config-restore-btn">${iconSvg("restore")}</button>
        </div>`;
    const inputs = [...wrap.querySelectorAll("input[type=checkbox]")];
    const indicator = wrap.querySelector(".config-override-indicator");
    const restoreBtn = wrap.querySelector(".config-restore-btn");
    restoreBtn.title = "Przywróć domyślne";
    restoreBtn.setAttribute("aria-label", "Przywróć domyślne");
    const baseline = () => configPathValue(CONFIG_BASELINE || DEFAULT_CONFIG, path) || [];
    function updateState() {
        const value = USER_CONFIG.wrapper_vehicle_options?.[wrapper] || [];
        const base = baseline();
        const changed = JSON.stringify([...value].sort()) !== JSON.stringify([...base].sort());
        if (changed) CONFIG_OVERRIDE_PATHS.add(path);
        else CONFIG_OVERRIDE_PATHS.delete(path);
        indicator.hidden = !changed;
        indicator.title = changed ? "Wartość różni się od presetu" : "";
        wrap.classList.toggle("has-override", changed);
        restoreBtn.disabled = !changed;
        syncConfigCustomState();
        refreshConfigSectionBadges();
    }
    inputs.forEach((input) => {
        input.addEventListener("change", () => {
            let selected = inputs.filter((item) => item.checked).map((item) => item.value);
            if (!selected.length) {
                input.checked = true;
                selected = [input.value];
            }
            setConfigPath(path, selected);
            updateState();
            scheduleConfigSave();
        });
    });
    restoreBtn.addEventListener("click", () => {
        setConfigPath(path, [...baseline()]);
        inputs.forEach((input) => {
            input.checked = baseline().includes(input.value);
        });
        updateState();
        scheduleConfigSave();
    });
    updateState();
    wrap._updateConfigState = updateState;
    return wrap;
}

function configSection(title, fields, badge = "") {
    const section = document.createElement("details");
    section.className = "config-section";
    const badgeHtml = badge
        ? `<span class="config-section-year">${escapeHtml(badge)}</span>`
        : "";
    section.innerHTML = `<summary class="config-section-summary"><span class="config-section-title">${escapeHtml(title)}</span>${badgeHtml}<span class="config-section-modified" hidden></span><span class="config-section-chevron" aria-hidden="true">${iconSvg("chevron")}</span></summary>`;
    const grid = document.createElement("div");
    grid.className = "config-fields config-section-body";
    fields.forEach((f) => grid.appendChild(f));
    section.appendChild(grid);
    return section;
}

function setModifiedBadge(badge, count) {
    if (!badge) return;
    badge.hidden = count === 0;
    badge.textContent = count > 0 ? String(count) : "";
    const label = count === 1 ? "1 zmienione pole" : `${count} zmienionych pól`;
    badge.title = count > 0 ? label : "";
    badge.setAttribute("aria-label", count > 0 ? label : "");
}

function refreshConfigSectionBadges() {
    document.querySelectorAll("#config-content details.config-section").forEach((section) => {
        const count = section.querySelectorAll(".config-field.has-override").length;
        setModifiedBadge(section.querySelector("summary .config-section-modified"), count);
        section.classList.toggle("has-override", count > 0);
    });
    document.querySelectorAll("#config-content .account-rules-card").forEach((card) => {
        const count = card.querySelectorAll(".config-field.has-override").length;
        setModifiedBadge(card.querySelector("summary .account-rules-modified"), count);
        card.classList.toggle("has-override", count > 0);
    });
}

function updateConfigExpandButton() {
    const btn = document.getElementById("configExpandBtn");
    if (!btn) return;
    const sections = [...document.querySelectorAll("#config-content details.config-section")];
    const allOpen = sections.length > 0 && sections.every((section) => section.open);
    btn.textContent = allOpen ? "Zwiń sekcje" : "Rozwiń sekcje";
    btn.setAttribute("aria-pressed", String(allOpen));
}

function toggleConfigSections() {
    const sections = [...document.querySelectorAll("#config-content details.config-section")];
    const allOpen = sections.length > 0 && sections.every((section) => section.open);
    sections.forEach((section) => {
        section.open = !allOpen;
    });
    updateConfigExpandButton();
}

function configPathValue(config, path) {
    return path.split(".").reduce((value, part) => value?.[part], config);
}

function configValuesEqual(a, b) {
    if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 1e-9;
    return a === b;
}

function formatConfigValue(value, percent = false) {
    if (value == null) return "Nie ustawiono";
    const number = percent ? value * 100 : value;
    const formatted = Number(number).toLocaleString("pl-PL", { maximumFractionDigits: 4 });
    return percent ? `${formatted}%` : formatted;
}

// Pole konfiguracji: edycja w miejscu (bez trybu podglądu). Kropka przy etykiecie
// i aktywny przycisk „przywróć” sygnalizują wartość inną niż w presecie.
function configFieldShell(path, label, hint, editorMarkup, displayValue, inputValue = (current) => current) {
    const wrap = document.createElement("div");
    wrap.className = "field config-field";
    wrap.innerHTML = `
        <div class="config-field-heading">
            <label class="config-field-label">${tipLabelHtml(label, hint)}</label>
            <span class="config-override-indicator" role="img" hidden></span>
        </div>
        <div class="config-field-control">
            <div class="config-inline-editor">${editorMarkup}</div>
            <button type="button" class="btn btn-ghost btn-icon config-restore-btn">${iconSvg("restore")}</button>
        </div>
    `;

    const input = wrap.querySelector(".acc-field, select");
    const indicator = wrap.querySelector(".config-override-indicator");
    const restoreBtn = wrap.querySelector(".config-restore-btn");
    const restoreLabel = CONFIG_BASELINE_NAME === "Własna konfiguracja"
        ? "Przywróć zapisaną wartość"
        : "Przywróć z presetu";
    restoreBtn.title = restoreLabel;
    restoreBtn.setAttribute("aria-label", restoreLabel);
    input.setAttribute("aria-label", label);

    function updateState() {
        const isChanged = !configValuesEqual(
            configPathValue(USER_CONFIG, path),
            configPathValue(CONFIG_BASELINE || DEFAULT_CONFIG, path)
        );
        if (isChanged) CONFIG_OVERRIDE_PATHS.add(path);
        else CONFIG_OVERRIDE_PATHS.delete(path);
        indicator.hidden = !isChanged;
        indicator.title = CONFIG_BASELINE_NAME === "Własna konfiguracja"
            ? "Wartość różni się od zapisanej konfiguracji"
            : "Wartość różni się od presetu";
        indicator.setAttribute("aria-label", indicator.title);
        wrap.classList.toggle("has-override", isChanged);
        restoreBtn.disabled = !isChanged;
        wrap.title = displayValue(configPathValue(USER_CONFIG, path));
        syncConfigCustomState();
        refreshConfigSectionBadges();
    }

    restoreBtn.addEventListener("click", () => {
        const baselineValue = configPathValue(CONFIG_BASELINE || DEFAULT_CONFIG, path);
        const restoredValue = inputValue(baselineValue);
        input.value = restoredValue == null ? "" : String(restoredValue);
        input.dispatchEvent(new Event(input.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
    });

    updateState();
    wrap._updateConfigState = updateState;
    return wrap;
}

function configField(path, label, value, percent, hint, ticks, nullable = false, zeroIsNull = true) {
    const raw = value == null ? null : percent ? value * 100 : value;
    const displayVal = raw == null ? "" : Math.round(raw * 1e4) / 1e4;
    const inputMin = ticks && ticks.length ? Math.min(...ticks) : 0;
    const hasTicks = Boolean(ticks && ticks.length);
    const emptyDefault = percent ? "24" : "150000";
    const editorMarkup = `<div class="num-control">
                <button type="button" class="stepper stepper-down" tabindex="-1" aria-label="Zmniejsz ${escapeHtml(label)}">&minus;</button>
                <input type="number" class="acc-field" min="${inputMin}" step="any" value="${displayVal}" ${nullable ? `placeholder="—" data-empty="${emptyDefault}"` : ""} />
                <button type="button" class="stepper stepper-up" tabindex="-1" aria-label="Zwiększ ${escapeHtml(label)}">+</button>
            </div>${percent ? '<span class="field-unit">%</span>' : ""}`;
    const wrap = configFieldShell(
        path,
        label,
        hint,
        editorMarkup,
        (current) => formatConfigValue(current, percent),
        (current) => current == null ? null : percent ? current * 100 : current
    );
    const input = wrap.querySelector(".acc-field");

    if (hasTicks) input.dataset.ticks = JSON.stringify(ticks);

    input.addEventListener("input", () => {
        const parsed = input.value === "" ? (nullable ? null : 0) : (parseFloat(input.value) || 0);
        const normalized = nullable && zeroIsNull && parsed === 0 ? null : parsed;
        setConfigPath(path, normalized == null ? null : percent ? normalized / 100 : normalized);
        wrap._updateConfigState();
        updateStageHints(document.getElementById("stages-container"));
        scheduleConfigSave();
    });
    input.addEventListener("change", () => saveConfigNow());
    return wrap;
}

function configNumberField(path, label, value, hint) {
    return configField(path, label, value, false, hint);
}

function configPercentField(path, label, value, hint, ticks) {
    return configField(path, label, value, true, hint, ticks);
}

function configNullableNumberField(path, label, value, hint) {
    return configField(path, label, value, false, hint, null, true);
}

function configNullablePercentField(path, label, value, hint, options = {}) {
    return configField(
        path, label, value, true, hint, null, true,
        options.zeroIsNull !== false
    );
}

function renderAccountRulesCard(key, rules) {
    const info = getAccountInfo(key);
    const card = document.createElement("details");
    card.className = "account-rules-card";
    card.open = false;
    card.innerHTML = `<summary class="account-rules-summary"><span class="account-rules-icon">${ACCOUNT_ICONS[key] || ""}</span>${tipLabelHtml(ACCOUNT_LABELS[key] || key, info)}<span class="account-rules-modified" hidden></span><span class="account-rules-chevron" aria-hidden="true">${iconSvg("chevron")}</span></summary><div class="account-rules-body"></div>`;
    card.querySelector(".account-rules-summary .tip")?.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
    });

    const body = card.querySelector(".account-rules-body");
    body.appendChild(configPercentField("accounts." + key + ".default_roi", "Domyślne ROI (realne)", rules.default_roi ?? 0.04, "Domyślny zwrot ponad inflację i po opłatach dla tego konta — w Asystencie i w nowej karcie konta w Symulatorze."));
    body.appendChild(configSelect("accounts." + key + ".tax_model", "Model podatkowy", rules.tax_model, TAX_MODEL_LABELS, "Sposób opodatkowania wypłat z konta."));
    body.appendChild(configPercentField("accounts." + key + ".tax_rate", "Stawka ryczałtowa", rules.tax_rate, "Stawka podatku od wypłaty (od zysku albo od całości) od wieku z pola „Wiek zmiany zasad”."));
    body.appendChild(configSelect("accounts." + key + ".tax_basis", "Podstawa", rules.tax_basis, TAX_BASIS_LABELS, "Podstawa opodatkowania ryczałtem: zysk albo cała wypłata."));
    body.appendChild(configNumberField("accounts." + key + ".min_withdrawal_age", "Wiek zmiany zasad", rules.min_withdrawal_age, "Od tego wieku obowiązuje stawka ryczałtowa konta. Wcześniej — zasady „przed wiekiem”."));
    body.appendChild(configSelect("accounts." + key + ".early_tax_model", "Model przed wiekiem", rules.early_tax_model, TAX_MODEL_LABELS, "Jak opodatkowane są wypłaty przed wiekiem zmiany zasad (np. IKZE: skala PIT)."));
    body.appendChild(configPercentField("accounts." + key + ".early_tax_rate", "Stawka przed wiekiem", rules.early_tax_rate, "Stawka podatku przed wiekiem zmiany zasad."));
    body.appendChild(configNumberField("accounts." + key + ".asset_exemption", "Próg zwolnienia aktywów", rules.asset_exemption, "Do tej kwoty nie płacisz corocznego podatku od wartości aktywów na koncie."));

    return card;
}

function configSelect(path, label, value, options, hint) {
    const editorMarkup = `<select class="select config-select"></select>`;
    const wrap = configFieldShell(path, label, hint, editorMarkup, (current) => {
        const option = options[current];
        return option || current;
    });
    const select = wrap.querySelector("select");
    for (const [val, text] of Object.entries(options)) {
        const opt = document.createElement("option");
        opt.value = val;
        opt.textContent = text;
        if (val === value) opt.selected = true;
        select.appendChild(opt);
    }
    select.addEventListener("change", () => {
        setConfigPath(path, select.value);
        wrap._updateConfigState();
        updateStageHints(document.getElementById("stages-container"));
        scheduleConfigSave();
        saveConfigNow();
    });
    return wrap;
}

async function resetConfig() {
    if (!confirm("Przywrócić domyślne wartości konfiguracji? Bieżące zmiany zostaną utracone.")) return;
    clearTimeout(_configSaveTimeout);
    _configSaveTimeout = null;
    _configSaveDirty = false;
    USER_CONFIG = structuredClone(DEFAULT_CONFIG);
    CONFIG_BASELINE = structuredClone(DEFAULT_CONFIG);
    CONFIG_BASELINE_NAME = DEFAULT_PRESET_NAME;
    CONFIG_IS_CUSTOM = false;
    CONFIG_OVERRIDE_PATHS.clear();
    _currentPresetId = null;
    _currentPresetName = DEFAULT_PRESET_NAME;
    renderConfigView();
    initTipAnchoring();
    updateStageHints(document.getElementById("stages-container"));
    refreshPresetBar();
    localStorage.removeItem(CONFIG_KEY);
}

// --- Presety ---

function readLocalPresets() {
    try {
        const raw = localStorage.getItem(LOCAL_PRESETS_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list)
            ? list.filter((p) => p?.schema === CONFIG_SCHEMA && p.id && p.name && p.config)
            : [];
    } catch {
        return [];
    }
}

function writeLocalPresets(list) {
    localStorage.setItem(LOCAL_PRESETS_KEY, JSON.stringify(list));
}

function loadPresetList() {
    const builtins = Object.keys(SERVER_PRESETS).map((name) => ({
        id: null,
        name,
        is_builtin: true,
    }));
    const local = readLocalPresets().map((p) => ({
        id: p.id,
        name: p.name,
        is_builtin: false,
    }));
    return [...builtins, ...local];
}

function configFileName(name) {
    const slug = String(name || "konfiguracja")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "konfiguracja";
    return `${slug}.config.json`;
}

function initPresetBar() {
    const select = document.getElementById("presetSelect");
    const saveBtn = document.getElementById("presetSaveBtn");
    const deleteBtn = document.getElementById("presetDeleteBtn");
    const exportBtn = document.getElementById("presetExportBtn");
    const importInput = document.getElementById("presetImportInput");
    const expandBtn = document.getElementById("configExpandBtn");
    if (expandBtn) expandBtn.addEventListener("click", toggleConfigSections);

    select.addEventListener("change", async () => {
        const opt = select.selectedOptions[0];
        if (!opt) return;
        if (opt.dataset.isCustom === "true") return;
        const presetId = opt.dataset.presetId;
        const presetName = opt.dataset.presetName;
        const isBuiltin = opt.dataset.isBuiltin === "true";
        const samePreset = !CONFIG_IS_CUSTOM && (isBuiltin
            ? presetName === CONFIG_BASELINE_NAME
            : String(presetId) === String(_currentPresetId));
        if (samePreset) return;
        if (CONFIG_OVERRIDE_PATHS.size && !confirm("Zmiana presetu zastąpi bieżące wartości i usunie Twoje poprawki. Kontynuować?")) {
            refreshPresetBar();
            return;
        }
        if (isBuiltin) {
            await applyPresetByName(presetName);
        } else if (presetId) {
            await applyPresetById(presetId);
        }
    });

    saveBtn.addEventListener("click", async () => {
        const name = prompt("Nazwa nowego presetu:");
        if (!name || !name.trim()) return;
        const local = readLocalPresets();
        const saved = {
            schema: CONFIG_SCHEMA,
            id: "local-" + Date.now(),
            name: name.trim().slice(0, 100),
            config: structuredClone(USER_CONFIG),
        };
        local.push(saved);
        writeLocalPresets(local);
        _currentPresetId = saved.id;
        _currentPresetName = null;
        CONFIG_BASELINE = structuredClone(USER_CONFIG);
        CONFIG_BASELINE_NAME = saved.name;
        CONFIG_IS_CUSTOM = false;
        CONFIG_OVERRIDE_PATHS.clear();
        await refreshPresets();
        renderConfigView();
        initTipAnchoring();
        refreshPresetBar();
        scheduleConfigSave();
    });

    deleteBtn.addEventListener("click", async () => {
        if (_currentPresetId === null || !confirm(`Na pewno usunąć ten preset? Po usunięciu wczytamy konfigurację ${DEFAULT_PRESET_NAME}.`)) return;
        writeLocalPresets(readLocalPresets().filter(
            (p) => String(p.id) !== String(_currentPresetId)
        ));
        await refreshPresets();
        await applyPresetByName(DEFAULT_PRESET_NAME);
    });

    exportBtn.addEventListener("click", () => {
        const name = _currentPresetId !== null
            ? (PRESETS.find((p) => String(p.id) === String(_currentPresetId))?.name || "preset")
            : (CONFIG_BASELINE_NAME || "preset");
        const payload = {
            schema: CONFIG_SCHEMA,
            name,
            exported_at: new Date().toISOString(),
            config: USER_CONFIG,
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = configFileName(name);
        a.click();
        URL.revokeObjectURL(a.href);
    });

    importInput.addEventListener("change", async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
            const text = await file.text();
            const parsed = JSON.parse(text);
            if (parsed?.schema === SIM_SCHEMA || parsed?.input?.stages) {
                throw new Error("To plik symulacji (.sim.json) — wczytaj go w Porównywarce.");
            }
            if (parsed?.schema !== CONFIG_SCHEMA
                || !parsed.config
                || typeof parsed.config !== "object"
                || Array.isArray(parsed.config)) {
                throw new Error(`Oczekiwano pliku .config.json (schema ${CONFIG_SCHEMA}).`);
            }
            const config = parsed.config;
            const fallback = file.name.replace(/\.config\.json$|\.json$/i, "") || "Konfiguracja z pliku";
            const name = prompt("Nazwa dla zaimportowanego presetu:", parsed?.name || fallback);
            if (!name || !name.trim()) return;
            if (CONFIG_OVERRIDE_PATHS.size && !confirm("Importowany preset zastąpi bieżące wartości i usunie Twoje poprawki. Kontynuować?")) return;
            const local = readLocalPresets();
            const saved = {
                schema: CONFIG_SCHEMA,
                id: "local-" + Date.now(),
                name: name.trim().slice(0, 100),
                config,
            };
            local.push(saved);
            writeLocalPresets(local);
            await refreshPresets();
            await applyPresetById(saved.id);
        } catch (err) {
            alert("Nieprawidłowy plik konfiguracji: " + err.message);
        } finally {
            importInput.value = "";
        }
    });

    refreshPresetBar();
}

function syncConfigCustomState() {
    const custom = CONFIG_OVERRIDE_PATHS.size > 0
        || CONFIG_BASELINE_NAME === "Własna konfiguracja";
    if (custom === CONFIG_IS_CUSTOM) return;
    CONFIG_IS_CUSTOM = custom;
    refreshPresetBar();
}

function refreshPresetBar() {
    const select = document.getElementById("presetSelect");
    const deleteBtn = document.getElementById("presetDeleteBtn");
    select.innerHTML = "";

    const showCustom = CONFIG_IS_CUSTOM || CONFIG_BASELINE_NAME === "Własna konfiguracja";
    for (const p of PRESETS) {
        const opt = document.createElement("option");
        opt.textContent = p.name;
        opt.dataset.presetId = p.id ?? "";
        opt.dataset.presetName = p.name;
        opt.dataset.isBuiltin = p.is_builtin;
        if (!showCustom && p.is_builtin && p.name === CONFIG_BASELINE_NAME) opt.selected = true;
        else if (
            !showCustom
            && _currentPresetId !== null
            && String(p.id) === String(_currentPresetId)
        ) opt.selected = true;
        select.appendChild(opt);
    }

    if (showCustom) {
        const opt = document.createElement("option");
        opt.textContent = "Własna konfiguracja";
        opt.dataset.isCustom = "true";
        opt.selected = true;
        select.appendChild(opt);
    }

    if (!select.value && select.options.length > 0) {
        select.selectedIndex = 0;
    }

    deleteBtn.hidden = _currentPresetId === null;
}

async function refreshPresets() {
    PRESETS = loadPresetList();
}

async function applyPresetByName(name) {
    const preset = SERVER_PRESETS[name];
    USER_CONFIG = structuredClone(preset || DEFAULT_CONFIG);
    CONFIG_BASELINE = structuredClone(USER_CONFIG);
    CONFIG_BASELINE_NAME = name;
    CONFIG_IS_CUSTOM = false;
    CONFIG_OVERRIDE_PATHS.clear();
    _currentPresetId = null;
    _currentPresetName = name;
    renderConfigView();
    initTipAnchoring();
    updateStageHints(document.getElementById("stages-container"));
    scheduleConfigSave();
    refreshPresetBar();
}


async function applyPresetById(presetId) {
    const preset = readLocalPresets().find(
        (p) => String(p.id) === String(presetId)
    );
    if (!preset) return;
    USER_CONFIG = structuredClone(preset.config);
    CONFIG_BASELINE = structuredClone(USER_CONFIG);
    CONFIG_BASELINE_NAME = preset.name;
    CONFIG_IS_CUSTOM = false;
    CONFIG_OVERRIDE_PATHS.clear();
    _currentPresetId = preset.id;
    _currentPresetName = null;
    renderConfigView();
    initTipAnchoring();
    updateStageHints(document.getElementById("stages-container"));
    scheduleConfigSave();
    refreshPresetBar();
}

// --- Eksport i import symulacji ---

function defaultSimName() {
    return "Plan FIRE " + new Date().toISOString().slice(0, 10);
}

function simulationFileName(name) {
    const slug = String(name || "plan-fire")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "plan-fire";
    return `${slug}.sim.json`;
}

function parseSimulationInput(parsed) {
    if (parsed?.schema === CONFIG_SCHEMA) {
        throw new Error("To plik konfiguracji (.config.json) — wczytaj go w Konfiguracji.");
    }
    if (parsed?.schema !== SIM_SCHEMA || !Array.isArray(parsed?.input?.stages)) {
        throw new Error(
            `Ten plik nie jest planem zapisanym w bieżącej wersji (${SIM_SCHEMA}). ` +
            "Wyeksportuj plan z Symulatora lub Asystenta i wczytaj nowy plik."
        );
    }
    return parsed.input;
}

function initSimulationIO() {
    const exportBtn = document.getElementById("exportSimBtn");
    const importInput = document.getElementById("importSimInput");

    if (exportBtn) {
        exportBtn.addEventListener("click", () => {
            // Eksportuj aktualny formularz, nie snapshot z ostatniej symulacji:
            // użytkownik mógł zmienić etapy lub zobowiązania bez ponownego kliknięcia.
            const data = gatherFormData();
            const name = defaultSimName();
            const payload = {
                schema: SIM_SCHEMA,
                name,
                exported_at: new Date().toISOString(),
                source: "simulator",
                input: data,
            };
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = simulationFileName(name);
            a.click();
            URL.revokeObjectURL(a.href);
            // Eksport oznacza, że plan został zachowany — draft nie może już
            // nadpisywać dalszej pracy na Symulatorze. Banner zostaje.
            clearWizardDraft();
        });
    }

    if (importInput) {
        importInput.addEventListener("change", async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            try {
                const text = await file.text();
                const parsed = JSON.parse(text);
                populateStages(parseSimulationInput(parsed));
                simScenario = simScenarioKey(parsed.scenario);
                switchToConfig();
            } catch (err) {
                alert("Nieprawidłowy plik symulacji: " + err.message);
            }
            importInput.value = "";
        });
    }
}

function defaultObligationAges() {
    const firstStart = parseInt(
        document.querySelector("#stages-container .stage-block .start-age")?.value,
        10
    );
    const start = Number.isFinite(firstStart) ? firstStart : 40;
    return { start, end: Math.min(120, start + 5) };
}

function hasAccumulationAfterBlock(endAge) {
    if (!Number.isFinite(endAge)) return true;
    return [...document.querySelectorAll(
        '#stages-container .stage-block[data-stage-type="accumulation"] .end-age'
    )].some((input) => parseInt(input.value, 10) > endAge);
}

function syncObligationRedirects() {
    document.querySelectorAll("#stages-container .obligation-row[data-obligation]").forEach((row) => {
        const endAge = parseInt(row.querySelector(".obligation-end")?.value, 10);
        const hasAccumulation = hasAccumulationAfterBlock(endAge);
        row.querySelector(".obligation-redirect")?.classList.toggle("hidden", !hasAccumulation);
        row.querySelector(".obligation-redirect-note")?.classList.toggle("hidden", hasAccumulation);
    });
}

function createObligationRow(data = {}) {
    const ages = defaultObligationAges();
    const row = document.createElement("div");
    const redirectName = `simObligationRedirect${++simObligationRedirectSeq}`;
    const redirectToSavings = data.redirect_to_savings !== false;
    row.className = "obligation-row";
    row.dataset.obligation = "true";
    row.innerHTML = `
        <div class="obligation-head">
            <label class="field obligation-name-field">
                <span class="obligation-label">Nazwa</span>
                <input type="text" class="input obligation-name" maxlength="200"
                       value="${escapeHtml(data.name || "Zobowiązanie")}"
                       aria-label="Nazwa zobowiązania">
            </label>
        </div>
        <div class="obligation-main">
            <div class="field">
                <span class="obligation-label">Kwota mies. (zł)</span>
                ${numControlsHtml({
                    value: String(Math.round(Number(data.monthly) || 0)),
                    min: "0", max: "100000", step: "100",
                    fieldClass: "obligation-monthly",
                    aria: "kwota zobowiązania",
                })}
            </div>
            <div class="field">
                <span class="obligation-label">Od wieku</span>
                ${numControlsHtml({
                    value: String(Number.isFinite(Number(data.start_age)) ? Number(data.start_age) : ages.start),
                    min: "0", max: "120", step: "1",
                    fieldClass: "obligation-start",
                    aria: "wiek start zobowiązania",
                })}
            </div>
            <div class="field">
                <span class="obligation-label">Do wieku</span>
                ${numControlsHtml({
                    value: String(Number.isFinite(Number(data.end_age)) ? Number(data.end_age) : ages.end),
                    min: "1", max: "120", step: "1",
                    fieldClass: "obligation-end",
                    aria: "wiek końca zobowiązania",
                })}
            </div>
        </div>
        <div class="obligation-redirect">
            <span class="obligation-redirect-title tip-label-row">
                <span class="tip-label-text">Po zakończeniu zobowiązania</span>
                <span class="tip" tabindex="0" aria-label="Wyjaśnienie">?<span class="tooltip obligation-redirect-hint">Po przekierowaniu uwolniona kwota zwiększa wpłaty w etapie akumulacji po końcu zobowiązania. Bez przekierowania zostaje w budżecie na życie.</span></span>
            </span>
            <div class="segmented is-sm segmented-stack obligation-redirect-switch"
                 role="radiogroup" aria-label="Po zakończeniu zobowiązania">
                <label class="seg-option">
                    <input type="radio" class="obligation-redirect-yes" name="${redirectName}" value="yes" ${redirectToSavings ? "checked" : ""}>
                    Przekierować na oszczędności
                </label>
                <label class="seg-option">
                    <input type="radio" class="obligation-redirect-no" name="${redirectName}" value="no" ${redirectToSavings ? "" : "checked"}>
                    Zostawić w budżecie
                </label>
            </div>
        </div>
        <p class="field-hint obligation-redirect-note hidden">To zobowiązanie trwa także po FIRE — w latach realizacji wypłacisz z portfela budżet na życie plus tę kwotę.</p>`;
    return row;
}

function renderObligations(list = []) {
    simRenderObligationEvents(list);
    syncObligationRedirects();
}

function gatherObligations() {
    return [...document.querySelectorAll("#stages-container .obligation-row[data-obligation]")]
        .map((row) => {
            const name = row.querySelector(".obligation-name")?.value.trim() || "Zobowiązanie";
            const monthly = parseFloat(row.querySelector(".obligation-monthly")?.value) || 0;
            const startAge = parseInt(row.querySelector(".obligation-start")?.value, 10);
            const endAge = parseInt(row.querySelector(".obligation-end")?.value, 10);
            return {
                name,
                monthly,
                start_age: Number.isFinite(startAge) ? startAge : 0,
                end_age: Number.isFinite(endAge) ? endAge : 0,
                redirect_to_savings: Boolean(row.querySelector(".obligation-redirect-yes")?.checked),
            };
        })
        .filter((item) => item.monthly > 0 && item.end_age > item.start_age);
}

function applyObligationsFromInput(inputData) {
    renderObligations(Array.isArray(inputData?.obligations) ? inputData.obligations : []);
}

function boostStageAccounts(stage, extraMonthly) {
    if (!stage?.accounts || extraMonthly <= 0) return;
    const eligible = Object.entries(stage.accounts).filter(([key, cfg]) => (
        !["ppk", "ppe", "zus"].includes(baseAccountKey(key))
        && (Number(cfg.annual_contribution) || 0) > 0
    ));
    const total = eligible.reduce(
        (sum, [, cfg]) => sum + (Number(cfg.annual_contribution) || 0),
        0
    );
    if (total <= 0) {
        const cash = stage.accounts.cash || { starting_balance: 0, roi: 0 };
        cash.annual_contribution = (Number(cash.annual_contribution) || 0) + extraMonthly * 12;
        stage.accounts.cash = cash;
        return;
    }
    eligible.forEach(([, cfg]) => {
        const share = (Number(cfg.annual_contribution) || 0) / total;
        cfg.annual_contribution = (Number(cfg.annual_contribution) || 0) + extraMonthly * 12 * share;
    });
}

function hasAccumulationAfterStage(stages, endAge) {
    return stages.some(
        (stage) => stage.stage_type === "accumulation"
            && Number(stage.end_age) > Number(endAge)
    );
}

function applyObligationStages(stages, obligations) {
    const out = stages.map((stage) => structuredClone(stage));
    const firstStart = Math.min(...out.map((stage) => Number(stage.start_age) || 0), 120);
    [...(obligations || [])]
        .filter((item) => item.redirect_to_savings
            && Number(item.monthly) > 0
            && firstStart < Number(item.end_age)
            && hasAccumulationAfterStage(out, item.end_age))
        .sort((a, b) => Number(a.end_age) - Number(b.end_age))
        .forEach((obligation) => {
            const endAge = Number(obligation.end_age);
            for (let index = 0; index < out.length; index += 1) {
                const stage = out[index];
                if (stage.stage_type !== "accumulation") continue;
                if (Number(stage.start_age) === endAge) {
                    boostStageAccounts(stage, Number(obligation.monthly));
                    break;
                }
                if (Number(stage.start_age) < endAge && endAge < Number(stage.end_age)) {
                    const first = structuredClone(stage);
                    first.end_age = endAge;
                    first.name = `${stage.name} (z zobowiązaniem)`;
                    const second = structuredClone(stage);
                    second.start_age = endAge;
                    second.name = `${stage.name} (po zobowiązaniu: ${obligation.name})`;
                    boostStageAccounts(second, Number(obligation.monthly));
                    out.splice(index, 1, first, second);
                    break;
                }
                if (Number(stage.end_age) === endAge) {
                    const following = out.slice(index + 1)
                        .find((item) => item.stage_type === "accumulation");
                    if (following) boostStageAccounts(following, Number(obligation.monthly));
                    break;
                }
            }
        });
    return out;
}

function populateStages(inputData) {
    const container = document.getElementById("stages-container");
    loadedMaxAge = inputData.max_age != null && Number.isFinite(Number(inputData.max_age))
        ? Number(inputData.max_age)
        : null;
    loadedStartYear = inputData.start_year != null && Number.isFinite(Number(inputData.start_year))
        ? Number(inputData.start_year)
        : null;
    loadedInflation = inputData.inflation != null && inputData.inflation !== ""
        ? Number(inputData.inflation)
        : null;
    if (loadedInflation != null && !Number.isFinite(loadedInflation)) {
        loadedInflation = null;
    }
    loadedMonthlyGross = Number.isFinite(Number(inputData.monthly_gross))
        ? Number(inputData.monthly_gross)
        : null;
    loadedRedirectsApplied = Boolean(inputData.redirects_applied);
    simSyncWizardSource();
    if (inputData.config) CONFIG = structuredClone(inputData.config);
    if (inputData.gender) setGender(inputData.gender);
    resetStartingBalanceValues();
    container.innerHTML = "";
    (inputData.stages || []).forEach((stage) => {
        container.appendChild(createStageBlock(stage));
    });
    // Karty zdarzeń dopiero po etapach: ich miejsce wynika z wieku startu etapów.
    applyObligationsFromInput(inputData);
    simRenderEvents(Array.isArray(inputData.events) ? inputData.events : []);
    applyZusWaloryzacjaDefaults();
    updateStageButtons(container);
    updateStageHints(container);
    refreshRealizationToggles(container);
}

// --- Czytelność wyników: kolumny, gęstość, wykres ---
