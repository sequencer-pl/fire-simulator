// Asystent FIRE — stan, stałe i małe helpery (pierwszy z plików wizard-*.js).
// Kolejność: wizard-state, wizard-steps, wizard-answers, wizard-allocation,
// wizard-plan, wizard.js (zdarzenia i start).
// Wymaga: helpers.js, icons.js, sim-utils.js, controls.js, sim-metadata.js.

const WZ_STATE_KEY = "fire.wizardState";
const WZ_PLAN_KEY = "fire.wizardPlan";
const WZ_CONFIG_KEY = "fire.config";
const WZ_LEGACY_CONFIG_KEY = "fire.config.anonymous";
const WZ_LEGACY_STATE_KEY = "fire.wizardV2State";
const WZ_LEGACY_PLAN_KEY = "fire.wizardV2Plan";
const WZ_TINY_CASH_ANNUAL = 120;
const WZ_MIN_TARGET_MONTHLY = 500;
const WZ_STATE_SAVE_MS = 150;
// Wersje cache'y w localStorage. Niezgodne wpisy odrzucamy, żeby po zmianie
// schematu stary stan nie nadpisywał nowego planu.
const WZ_STATE_VERSION = 3;
const WZ_PLAN_VERSION = 3;
const WZ_DRAFT_VERSION = 3;

const WZ_RETIREMENT_DEFAULT = { k: 60, m: 65 };

const WZ_SHELTERS = [
    { account: "ike", label: "IKE" },
    { account: "ikze", label: "IKZE" },
    { account: "oipe", label: "OIPE" },
];

const WZ_OBLIGATION_TYPES = {
    kredyt: "Kredyt",
    alimenty: "Alimenty",
    czynsz: "Czynsz",
    czesne: "Czesne",
    inne: "Zobowiązanie",
};

const WZ_SAFE_BASES = ["lokata", "obligacje", "gotowka"];
const WZ_MARKET_BASES = ["broker", "krypto"];
const WZ_ALLOCATABLE_ACCOUNTS = [
    "ikze",
    "ike",
    "oipe",
    "broker",
    "obligacje",
    "oki_inw",
    "oki_osk",
    "lokata",
    "krypto",
];
const WZ_WRAPPER_ACCOUNTS = ["ike", "ikze", "oipe"];
const WZ_VEHICLE_LABELS = {
    broker: "Maklerskie",
    fund: "Funduszowe",
    savings: "Oszczędnościowe",
};
const WZ_VEHICLE_HINTS = {
    broker: "Akcje/ETF, samodzielne decyzje, wyższe oczekiwane ROI.",
    fund: "Fundusze lub portfel zarządzany, wyższe opłaty. OIPE jest dziś funduszowe.",
    savings: "Lokaty, obligacje i fundusze obligacji — bezpieczna część portfela.",
};

const WZ_SALARY_IDS = new Set([
    "wzEtatSalary",
    "wzEtatSalaryRange",
    "wzB2bSalary",
    "wzB2bSalaryRange",
    "wzB2bCosts",
    "wzB2bCostsRange",
    "wzB2bCustomZus",
    "wzB2bCustomZusRange",
    "wzB2bZusMonths",
    "wzPpkEmployeePct",
    "wzPpkEmployerPct",
    "wzPpeEmployerPct",
]);

const WZ_SALARY_NAMES = new Set([
    "wzB2bSickness",
    "wzEtatSalaryMode",
    "wzEtatPeriod",
    "wzPpkState",
    "wzPpeState",
    "wzB2bSalaryMode",
    "wzB2bTaxForm",
    "wzB2bLumpRate",
    "wzB2bZusMode",
]);

const WZ_PLAN_LOADER_TIPS = [
    // Cierpliwość, czas i oczekiwanie

    "Procent składany wynagradza cierpliwość. Loader na razie tylko ją testuje.",
    "Plan FIRE to maraton, nie sprint. Szkoda tylko, że maraton nie ma opcji pominięcia pierwszych 30 kilometrów.",
    "Nie chodzi o szybki zysk. Chodzi o to, żeby nie musieć się spieszyć.",
    "Czas w rynku bije timing rynku. Przynajmniej w teorii, którą wyjątkowo łatwo zrozumieć na wykresie historycznym.",
    "Cierpliwość jest jak procent składany: początkowo niewidoczna, potem robi całą robotę.",
    "Spokojnie. Twoja wolność finansowa nie przyjdzie szybciej tylko dlatego, że patrzysz na pasek postępu.",
    "Dobre decyzje finansowe potrzebują czasu. Na szczęście nie musisz podejmować ich wszystkich dzisiaj.",
    "Nie ma trybu instant na niezależność finansową. Jest dobra mapa, konsekwencja i trochę szczęścia.",
    "Każdy chce efektów procentu składanego. Mało kto ma cierpliwość, żeby uzbierać potrzebny mu kapitał.",
    "Symulacja trwa sekundy. Oszczędzanie — lata.",
    "Za chwilę zobaczysz wynik symulacji, ale nie zobaczysz przyszłości.",
    "Za chwilę zobaczysz trzy scenariusze. Żaden nie jest przepowiednią.",
    "Ten symulator działa znacznie szybciej niż procent składany.",
    "Wynik — za chwilę. Konsekwencje — za dwadzieścia lat.",
    "Ten pasek postępu nie ma nic wspólnego z postępem Twojego portfela.",

    // Pieniądze i życie

    "Pieniądze szczęścia nie dają. Ale ich brak potrafi bardzo skutecznie je odebrać.",
    "Możesz mieć wszystko, czego chcesz. Problem w tym, że wtedy nie będziesz mieć pieniędzy.",
    "Nie musisz być bogaty. Wystarczy, że nie będziesz musiał udawać, że lubisz poniedziałki.",
    "Luksus to niekoniecznie drogi samochód. Czasem luksusem jest możliwość powiedzenia szefowi, co naprawdę o nim myślisz.",
    "Nie odkładasz życia na później. Próbujesz kupić sobie możliwość decydowania o nim wcześniej.",
    "Nie oszczędzasz po to, żeby umrzeć z największym portfelem. To byłaby dość kiepska strategia.",

    // Czas i rynek

    "Inwestowanie długoterminowe jest trudne głównie dlatego, że jest długoterminowe.",
    "Każdy potrafi czytać wykres w lewo.",
    "Długi horyzont nie naprawi złej strategii. Da Ci tylko więcej czasu na obserwowanie jej porażki.",
    "Nikt nie wie, kiedy rynek spadnie. Ci, którzy twierdzą inaczej, zwykle sprzedają szkolenia.",
    "Rynek nie wie, że istniejesz. I całe szczęście, bo nie musisz mu niczego udowadniać.",
    "Kupowanie tanio i sprzedawanie drogo brzmi banalnie. Dlatego większość ludzi robi dokładnie odwrotnie.",
    "Giełda jest jedynym miejscem, w którym ludzie uciekają ze sklepu, gdy przeceny są największe.",
    "Nie musisz pokonać rynku. Wystarczy, że nie pokonasz sam siebie.",
    "Trudno jest prognozować, szczególnie jeśli prognozy te dotyczą przyszłości.",
    "Tym razem jest inaczej. Najdroższe zdanie w historii inwestowania.",
    "Najlepszy moment na inwestowanie był wczoraj. Drugi najlepszy to wtedy, kiedy przestaniesz szukać najlepszego momentu.",

    // Ryzyko i niepewność

    "Każdy plan opiera się na założeniach. Przyszłość ma jednak irytujący zwyczaj, żeby ich nie przestrzegać.",
    "ROI z symulacji nie jest obietnicą. Jest hipotezą, dopóki rynek nie powie: sprawdzam.",
    "Zmienność to nie usterka rynku, tylko koszt uczestnictwa w nim.",
    "Dywersyfikacja nie eliminuje strat. Ogranicza ryzyko, że jedna zła decyzja pociągnie za sobą wszystko.",
    "Poduszka finansowa nie pracuje na Twój zysk. Pracuje na to, żebyś nie musiał podejmować desperackich decyzji.",
    "Spadek o 50% wymaga wzrostu o 100%, żeby wrócić do punktu wyjścia.",
    "Historyczna stopa zwrotu mówi, co się wydarzyło, a nie co się stanie.",
    "Jeśli nie znasz swojego horyzontu, każdy spadek wygląda jak katastrofa.",
    "Jeśli Twój plan zakłada ROI 15% rocznie, to może zamiast symulować FIRE, zasymuluj jednorożca.",
    "Jeśli plan działa wyłącznie przy optymistycznych założeniach, to nie jest plan. To życzenie z Excela.",
    "Ryzyko rynkowe możesz ograniczyć, trzymając gotówkę. Wtedy zaczynasz martwić się inflacją. Ryzyko nie lubi bezrobocia.",

    // Podatki i polskie realia

    "IKE i IKZE nie są magicznymi maszynkami do zarabiania. Ich przewaga tkwi w podatkach.",
    "Inflacja nie zabiera Ci banknotów. Zabiera to, co możesz za nie kupić.",
    "Podatki są pewne. Stopy zwrotu już niekoniecznie.",

    // Zachowanie i psychologia

    "Twój największy koszt inwestycyjny to nie prowizja. To decyzje pod wpływem emocji.",
    "Nie potrzebujesz perfekcyjnej strategii. Potrzebujesz takiej, której nie porzucisz po pierwszym spadku.",
    "Wybór strategii jest łatwy. Trudniej jest jej nie zmieniać co tydzień.",
    "Podnoszenie standardu życia wraz z pensją to inflacja, którą tworzysz sam.",
    "Oglądanie portfela codziennie nie zwiększa stopy zwrotu.",
    "Zmiana strategii po każdym spadku to też strategia, tylko kosztowna.",
    "Czasem najlepszą decyzją inwestycyjną jest nie robić nic. Dla niektórych okazuje się to zadaniem ekstremalnie trudnym.",
    "Człowiek potrafi racjonalizować niemal każdą decyzję. Szczególnie tę, którą już podjął.",
    "Nie każda zachcianka jest problemem. Problem zaczyna się wtedy, gdy każdą zachciankę nazywasz potrzebą.",
    "Najłatwiej wydaje się pieniądze, których nie widzimy. Dlatego karta kredytowa jest tak doskonałym wynalazkiem.",
    "Nie jesteś Warrenem Buffettem. I prawdopodobnie nie musisz nim być, żeby osiągnąć swój cel.",
    "Twój portfel nie potrzebuje emocjonalnego wsparcia. Potrzebuje, żebyś dał mu święty spokój.",
    "Jeśli strategia wymaga codziennego sprawdzania, czy nadal działa, być może to nie strategia, tylko źródło stresu.",

    // FIRE i niezależność finansowa

    "FIRE to nie moment, w którym przestajesz pracować. To moment, w którym przestajesz musieć pracować.",
    "Twoja stopa oszczędności jest ważniejsza niż stopa zwrotu z ostatniego miesiąca.",
    "Wiek FIRE to wynik oszczędności, nie odwagi.",
    "Im niższe wydatki, tym mniej kapitału potrzebujesz. Wydatki zmienisz szybciej niż stopę zwrotu.",
    "Celem nie jest emerytura w wieku 40 lat. Celem jest możliwość niepracowania w wieku 40 lat. To spora różnica.",
    "Wolność finansowa nie oznacza, że nie musisz nic robić. Oznacza, że nie musisz robić rzeczy, których nie chcesz.",
    "Możesz pracować do siedemdziesiątki. To też jest strategia. Niekoniecznie dobra, ale matematycznie dopuszczalna.",

    // Wpłaty a procent składany

    "Na początku oszczędzania liczą się wpłaty, nie stopa zwrotu. Dołożenie 1 000 zł do 1 000 zł podwaja kapitał.",
    "Przy 1 000 000 zł kapitału nawet 2% zwrotu daje więcej niż kolejne 1 000 zł odłożone z pensji.",
    "Przy małym kapitale liczy się każda wpłata. Przy dużym — każdy ułamek procenta.",
    "Na pierwszy milion w portfelu FIRE w większości zapracują wpłaty. Na kolejne — procent składany.",

    // Bezczelności i finansowe otrzeźwienie

    "Możesz próbować pokonać inflację, rynek i podatki. Ale jeśli przegrasz z własnym budżetem, cała reszta nie ma znaczenia.",
    "Możesz przejść na emeryturę w wieku 35 lat. Wystarczy, że odziedziczysz kilka milionów.",
    "Nie każda osoba z drogim zegarkiem jest bogata. Niektóre po prostu mają drogi zegarek.",
    "Rynek może pozostać nieracjonalny dłużej, niż Ty pozostaniesz wypłacalny.",
];

let wzInitialized = false;
let wzCurrentStep = "cel";
let wzPlan = null;
let wzPlanSignature = "";
let wzPlanBodyCache = null;
let wzPlanSeq = 0;
let wzPlanLoading = false;
let wzSelectedScenario = "realne";
let wzSuggested = null;
let wzSuggestSignature = "";
let wzSuggestSeq = 0;
let wzSuggestTimer = null;
let wzSuggestLoading = false;
let wzSeedLoading = false;
let wzSalaryPreview = null;
let wzSalaryPreviewCache = Object.create(null);
let wzSalarySeq = 0;
let wzSalaryTimer = null;
let wzSalaryRetryTimer = null;
let wzSalaryRetries = 0;
let wzRetirementTouched = false;
let wzPlanEndTouched = false;
let wzSalaryTouched = false;
let wzPayrollRatesTouched = false;
let wzLongevityGrowth = 1.5;
let wzPlanSurvival = 0.25;
// Domyślny horyzont {m: {wiek: wiek końca}, k: {...}} liczony w backendzie.
let wzPlanEndTable = null;
let wzEtatPeriodPrev = "year";
let wzB2bZusModePrev = null;
let wzFormVersion = 0;
let wzObligationRedirectSeq = 0;
let wzAccountConfig = null;
let wzAllocationMode = "auto";
let wzManualAllocations = null;
let wzManualVehicles = {};
let wzManualTouched = false;
let wzLastSeedProfile = "zrownowazony";
let wzStateReady = false;
// Zapis z poprzedniej wizyty, do którego można wrócić z kroku 1.
let wzResumable = false;
let wzRestoring = false;
let wzStateTimer = null;
const wzFullResults = new Map();
let wzFullResultsSignature = "";
let wzFullResultSeq = 0;
// Przełącznik „Test krachu”: cały plan (trzy scenariusze) przeliczony
// z krachem na starcie FIRE, na żądanie, z pamięcią do zmiany planu.
let wzCrashMode = false;
let wzCrashPlan = null;
let wzCrashPlanSignature = "";
let wzCrashSeq = 0;
let wzCrashPending = false;
let wzCrashError = "";

// --- Małe helpery -----------------------------------------------------------

function wzEl(id) {
    return document.getElementById(id);
}

function wzRadio(name, fallback = null) {
    const el = document.querySelector(`input[name="${name}"]:checked`);
    return el ? el.value : fallback;
}

function wzNum(id, fallback = 0) {
    const el = wzEl(id);
    const value = parseFloat(el?.value);
    return Number.isFinite(value) ? value : fallback;
}

function wzInt(id, fallback = 0) {
    return Math.round(wzNum(id, fallback));
}

function wzCurrentPath() {
    return parseInt(wzRadio("wzPath", "1"), 10) || 1;
}

function wzEmployment() {
    return wzRadio("wzEmployment", "etat");
}

function wzBaseKey(account) {
    if (typeof baseAccountKey === "function") return baseAccountKey(account);
    if (account === "zus:ofe") return account;
    return String(account).split(":")[0];
}

function wzAccountLabel(account, customName = "") {
    if (typeof accountDisplayLabel === "function") {
        return accountDisplayLabel(account, customName);
    }
    return customName || account;
}

function wzAccountIcon(account) {
    if (typeof accountIconFor === "function") return accountIconFor(account);
    return "";
}

function wzWrapperVehiclesConfig() {
    return wzAccountConfig?.wrapper_vehicles || {};
}

function wzAllowedVehicles(wrapper) {
    const configured = wzAccountConfig?.wrapper_vehicle_options?.[wrapper];
    if (Array.isArray(configured) && configured.length) return configured;
    const keys = Object.keys(wzWrapperVehiclesConfig());
    if (keys.length) return keys;
    return wrapper === "oipe" ? ["fund"] : ["broker", "fund", "savings"];
}

function wzVehicleLabel(vehicle) {
    return wzWrapperVehiclesConfig()?.[vehicle]?.label
        || WZ_VEHICLE_LABELS[vehicle]
        || vehicle;
}

function wzVehicleRoi(vehicle) {
    const roi = Number(wzWrapperVehiclesConfig()?.[vehicle]?.default_roi);
    return Number.isFinite(roi) ? roi : null;
}

function wzVehicleRisk(vehicle) {
    return wzWrapperVehiclesConfig()?.[vehicle]?.risk_class || "market";
}

function wzDefaultVehicleFor(wrapper, profile = wzRiskProfile()) {
    const allowed = wzAllowedVehicles(wrapper);
    const preferences = profile === "spokojny"
        ? ["savings", "fund", "broker"]
        : ["broker", "fund", "savings"];
    return preferences.find((vehicle) => allowed.includes(vehicle)) || allowed[0] || null;
}

function wzApplyVehiclesToCapitalRows() {
    WZ_WRAPPER_ACCOUNTS.forEach((wrapper) => {
        const input = wzWrapperCapitalRoiInput(wrapper);
        if (!input || input.dataset.roiEdited === "true") return;
        const roi = wzVehicleRoi(wzManualVehicleFor(wrapper));
        if (roi != null) {
            input.value = (roi * 100).toFixed(1);
            input.dataset.defaultRoi = input.value;
            wzSyncRoiReset(input);
        }
    });
}

function wzSeedManualVehicles() {
    if (!Object.keys(wzManualVehicles).length) {
        const suggested = wzSuggested?.wrapperVehicles || {};
        const profile = wzRiskProfile();
        WZ_WRAPPER_ACCOUNTS.forEach((wrapper) => {
            const allowed = wzAllowedVehicles(wrapper);
            const vehicle = suggested?.[wrapper];
            const chosen = allowed.includes(vehicle) ? vehicle : wzDefaultVehicleFor(wrapper, profile);
            if (chosen) wzManualVehicles[wrapper] = chosen;
        });
    }
    wzApplyVehiclesToCapitalRows();
}

function wzManualVehicleFor(wrapper) {
    const allowed = wzAllowedVehicles(wrapper);
    const current = wzManualVehicles?.[wrapper];
    if (allowed.includes(current)) return current;
    return wzDefaultVehicleFor(wrapper) || allowed[0] || null;
}

function wzVehicleOptionsHtml(wrapper) {
    const current = wzManualVehicleFor(wrapper);
    return wzAllowedVehicles(wrapper).map((vehicle) => (
        `<option value="${vehicle}" title="${escapeHtml(WZ_VEHICLE_HINTS[vehicle] || "")}" ${vehicle === current ? "selected" : ""}>${escapeHtml(wzVehicleLabel(vehicle))}</option>`
    )).join("");
}

function wzWrapperCapitalRoiInput(wrapper) {
    return document.querySelector(
        `#wzSheltersList .wz-cap-row[data-account="${wrapper}"] .wz-cap-roi`
    );
}

function wzWrapperRoiOverride(wrapper) {
    const input = wzWrapperCapitalRoiInput(wrapper);
    if (input?.dataset.roiEdited !== "true") return null;
    const value = parseFloat(input.value);
    return Number.isFinite(value) ? value / 100 : null;
}

function wzEffectiveWrapperRoi(wrapper) {
    return wzWrapperRoiOverride(wrapper) ?? wzVehicleRoi(wzManualVehicleFor(wrapper));
}

function wzVehicleRoiNote(wrapper) {
    const roi = wzEffectiveWrapperRoi(wrapper);
    if (roi == null) return "";
    const own = wzWrapperRoiOverride(wrapper) != null ? " (własne)" : "";
    return `ROI ${(roi * 100).toFixed(1).replace(".", ",")}%/rok${own}`;
}

function wzSetValue(id, value) {
    const el = wzEl(id);
    if (el) el.value = String(value);
}

function wzSyncRange(rangeId, inputId) {
    const range = wzEl(rangeId);
    const input = wzEl(inputId);
    if (!range || !input) return;
    input.addEventListener("input", () => {
        range.value = input.value;
    });
    range.addEventListener("input", () => {
        input.value = range.value;
    });
}

function wzPostJson(url, body, errorLabel) {
    return fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    }).then(async (res) => {
        let data = null;
        try {
            data = await res.json();
        } catch {
            data = {};
        }
        if (!res.ok) {
            let msg = data.detail;
            if (Array.isArray(msg)) {
                msg = msg.map((d) => d.msg || JSON.stringify(d)).join("; ");
            }
            const error = new Error(msg || errorLabel);
            error.status = res.status;
            error.retryAfter = res.headers?.get?.("Retry-After") || null;
            throw error;
        }
        return data;
    });
}

function wzAnonymousConfig() {
    try {
        const raw = localStorage.getItem(WZ_CONFIG_KEY)
            || localStorage.getItem(WZ_LEGACY_CONFIG_KEY);
        if (!raw) return null;
        const payload = JSON.parse(raw);
        if (!payload || typeof payload !== "object" || !payload.config) return null;
        if (!localStorage.getItem(WZ_CONFIG_KEY)) {
            localStorage.setItem(WZ_CONFIG_KEY, raw);
            localStorage.removeItem(WZ_LEGACY_CONFIG_KEY);
        }
        return payload.config;
    } catch {
        return null;
    }
}

function wzDefaultAccountRoi(account) {
    const rules = wzAccountConfig?.accounts?.[wzBaseKey(account)];
    const roi = Number(rules?.default_roi);
    return Number.isFinite(roi) ? roi : null;
}

function wzFormatRoiInput(roi) {
    return (roi * 100).toFixed(1);
}

function wzSeedManualAllocations() {
    if (wzManualAllocations !== null) return;
    // Manual startuje od zera: cała pula jest w gotówce, dopóki użytkownik
    // nie ustawi udziałów albo nie wybierze propozycji.
    wzManualAllocations = Object.fromEntries(
        WZ_ALLOCATABLE_ACCOUNTS.map((account) => [account, 0])
    );
}

function wzAssetMixForShares(shares) {
    const mix = { safe: 0, market: 0, high: 0 };
    Object.entries(shares || {}).forEach(([account, value]) => {
        const weight = Number(value) || 0;
        if (weight <= 0) return;
        const base = wzBaseKey(account);
        let risk = "safe";
        if (WZ_WRAPPER_ACCOUNTS.includes(base)) {
            risk = wzVehicleRisk(wzManualVehicleFor(base));
        } else if (base === "krypto") {
            risk = "high";
        } else if (base === "broker" || base === "oki_inw") {
            risk = "market";
        }
        mix[risk] = (mix[risk] || 0) + weight;
    });
    return Object.fromEntries(
        Object.entries(mix).map(([key, value]) => [key, Math.round(value * 10) / 10])
    );
}

function wzManualAllocationShares() {
    const inputs = [...document.querySelectorAll(".wz-manual-share")];
    if (!inputs.length) return wzManualAllocations || {};
    return Object.fromEntries(inputs.map((input) => [
        input.dataset.account,
        Math.max(0, parseFloat(input.value) || 0),
    ]));
}

function wzCurrentAllocations() {
    if (wzAllocationMode === "manual") return wzManualAllocationShares();
    return wzSuggested?.allocations || {};
}

function wzCurrentVehicles() {
    if (wzAllocationMode === "manual") {
        return Object.fromEntries(
            WZ_WRAPPER_ACCOUNTS
                .map((wrapper) => [wrapper, wzManualVehicleFor(wrapper)])
                .filter(([, vehicle]) => Boolean(vehicle))
        );
    }
    return wzPlan?.wrapper_vehicles || wzSuggested?.wrapperVehicles || {};
}

function wzManualAllocationCap(account) {
    const limits = wzAccountConfig?.limits || {};
    if (account === "ike") return Number(limits.ike_annual) || 0;
    if (account === "oipe") return Number(limits.oipe_annual) || 0;
    if (account === "ikze") {
        const key = wzEmployment() === "b2b" ? "ikze_annual_self_employed" : "ikze_annual";
        return Number(limits[key]) || 0;
    }
    return 0;
}

function wzManualAllocationPoolMonthly() {
    return Number(wzSuggested?.pool_monthly) || 0;
}

function wzRoiResetButton(input) {
    return input.closest(".wz-field")?.querySelector(".wz-cap-roi-reset");
}

function wzSyncRoiReset(input) {
    const reset = wzRoiResetButton(input);
    if (reset) reset.classList.toggle("hidden", input.dataset.roiEdited !== "true");
}

function wzApplyDefaultAccountRois() {
    document.querySelectorAll(".wz-cap-roi").forEach((input) => {
        if (input.dataset.roiEdited === "true") {
            wzSyncRoiReset(input);
            return;
        }
        const roi = wzDefaultAccountRoi(input.closest(".wz-cap-row")?.dataset.account);
        if (roi == null) {
            input.dataset.defaultRoi = "";
            wzSyncRoiReset(input);
            return;
        }
        input.value = wzFormatRoiInput(roi);
        input.dataset.defaultRoi = input.value;
        wzSyncRoiReset(input);
    });
}

async function wzLoadAccountConfig() {
    let config = wzAnonymousConfig();
    if (!config) {
        try {
            const response = await fetch("/api/config");
            if (response.ok) config = await response.json();
        } catch {
            // Sam formularz pozostaje dostępny; backend nadal użyje swoich reguł.
        }
    }

    wzAccountConfig = config;
    setTipConfig(() => wzAccountConfig);
    const growth = Number(config?.longevity?.growth_months_per_year);
    if (Number.isFinite(growth)) wzLongevityGrowth = growth;
    const survival = Number(config?.longevity?.plan_survival_probability);
    if (Number.isFinite(survival)) wzPlanSurvival = survival;
    wzApplyDefaultAccountRois();
    await wzLoadPlanEndTable();
    wzApplyPlanEndDefault();
    wzApplyDefaultSalary();
    wzApplyPayrollRateDefaults();
    if (wzAllocationMode === "manual") wzUpdateManualAllocationAmounts();
    wzUpdateB2bZusLabels();
}

function wzUpdateB2bZusLabels() {
    const zl = (value) => `${Math.round(value).toLocaleString("pl-PL")} zł`;
    const base = Number(wzAccountConfig?.zus?.b2b_base_monthly);
    if (Number.isFinite(base) && base > 0) {
        const label = document.querySelector(".wz-b2b-zus-label");
        if (label) {
            label.textContent = `Duży ZUS (podstawa ${zl(base)})`;
        }
        const baseLabel = wzEl("wzB2bZusBase");
        if (baseLabel) baseLabel.textContent = zl(base);
        const rate = Number(wzAccountConfig?.zus?.skladka_rate);
        const contributionLabel = wzEl("wzB2bZusContribution");
        if (contributionLabel && Number.isFinite(rate) && rate > 0) {
            contributionLabel.textContent = zl(base * rate);
        }
        const socialRate = Number(wzAccountConfig?.b2b?.social_rate_full);
        const socialTotalLabel = wzEl("wzB2bZusSocialTotal");
        if (socialTotalLabel && Number.isFinite(socialRate) && socialRate > 0) {
            socialTotalLabel.textContent = zl(base * socialRate);
        }
        const custom = wzEl("wzB2bCustomZus");
        if (custom) {
            const current = parseFloat(custom.value);
            if (!Number.isFinite(current) || current <= 0) {
                custom.value = String(Math.round(base));
                wzSetValue("wzB2bCustomZusRange", Math.round(base));
            }
        }
    }
    const preferential = Number(wzAccountConfig?.b2b?.preferential_base_monthly);
    const preferentialLabel = wzEl("wzB2bPreferentialBase");
    if (preferentialLabel && Number.isFinite(preferential) && preferential > 0) {
        preferentialLabel.textContent = zl(preferential);
    }
    const ikzeLimit = Number(wzAccountConfig?.limits?.ikze_annual_self_employed);
    const ikzeLabel = wzEl("wzB2bIkzeLimit");
    if (ikzeLabel && Number.isFinite(ikzeLimit) && ikzeLimit > 0) {
        ikzeLabel.textContent = `${Math.round(ikzeLimit).toLocaleString("pl-PL")} zł/rok`;
    }
    const projectionNote = wzEl("wzB2bProjectionNote");
    if (projectionNote) {
        projectionNote.classList.toggle(
            "hidden",
            !wzAccountConfig?.b2b?.health_amounts_projected
        );
    }
}

function wzFormatPercent(value) {
    const rounded = Math.round(value);
    return rounded < 1 ? "<1%" : `${rounded}%`;
}

function wzFormatYears(years) {
    if (years === 1) return "1 rok";
    if (years >= 2 && years <= 4) return `${years} lata`;
    return `${years} lat`;
}

async function wzLoadPlanEndTable() {
    const params = new URLSearchParams({ growth: String(wzLongevityGrowth), survival: String(wzPlanSurvival) });
    try {
        const response = await fetch(`/api/longevity/plan-end?${params}`);
        if (response.ok) wzPlanEndTable = await response.json();
    } catch {
        // Bez tabeli pole horyzontu zachowuje bieżącą wartość.
    }
}

function wzPlanEndDefault(gender, age) {
    const table = wzPlanEndTable && (wzPlanEndTable[gender] || wzPlanEndTable.m);
    if (!table) return null;
    const ages = Object.keys(table).map(Number);
    const lo = Math.min(...ages);
    const hi = Math.max(...ages);
    const ref = Math.min(hi, Math.max(lo, age));
    const end = Number(table[ref]) + (age - ref);
    return Math.min(120, Math.max(55, age + 1, end));
}

function wzApplyPlanEndDefault() {
    if (wzPlanEndTouched) return;
    const planEnd = wzEl("wzPlanEnd");
    if (!planEnd) return;
    const gender = wzRadio("wzGender", "m");
    const age = wzInt("wzAge", 40);
    const value = wzPlanEndDefault(gender, age);
    if (value == null) return;
    planEnd.value = String(value);
    wzSetValue("wzPlanEndRange", value);
}

function wzApplyDefaultSalary() {
    if (wzSalaryTouched || wzEmployment() !== "etat") return;
    const input = wzEl("wzEtatSalary");
    if (!input) return;
    const limit = Number(wzAccountConfig?.limits?.oipe_annual);
    const averageMonthly = Number.isFinite(limit) && limit > 0 ? limit / 3 : 9420;
    const annual = Math.max(0, Math.ceil((averageMonthly * 12) / 10000) * 10000);
    const value = wzEtatPeriod() === "year" ? annual : Math.round(annual / 12);
    input.value = String(value);
    input.dataset.monthlyValue = String(annual / 12);
    wzSetValue("wzEtatSalaryRange", value);
    wzUpdateSalaryLabels();
    wzScheduleSalaryPreview();
}

function wzCanonicalValue(value) {
    if (Array.isArray(value)) {
        return `[${value.map(wzCanonicalValue).join(",")}]`;
    }
    if (value && typeof value === "object") {
        const entries = Object.keys(value)
            .sort()
            .map((key) => `${JSON.stringify(key)}:${wzCanonicalValue(value[key])}`);
        return `{${entries.join(",")}}`;
    }
    return JSON.stringify(value);
}

function wzCanonicalJson(value) {
    return wzCanonicalValue(value);
}

