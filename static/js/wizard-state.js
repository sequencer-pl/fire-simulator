// Asystent FIRE — stan, stałe i małe helpery (pierwszy z plików wizard-*.js).
// Kolejność: wizard-state, wizard-steps, wizard-answers, wizard-allocation,
// wizard-plan, wizard.js (zdarzenia i start).
// Wymaga: helpers.js, icons.js, sim-utils.js, controls.js, sim-metadata.js.

const WZ_STATE_KEY = "fire.wizardState";
const WZ_CONFIG_KEY = "fire.config";
const WZ_TINY_CASH_ANNUAL = 120;
const WZ_MIN_TARGET_MONTHLY = 500;
const WZ_STATE_SAVE_MS = 150;
// Wersje cache'y w localStorage. Niezgodne wpisy odrzucamy, żeby po zmianie
// schematu stary stan nie nadpisywał nowego planu.
// v7: minimalny wiek ZUS wynika z ustawowego wieku; stare odpowiedzi odrzucamy.
// v8: zapisujemy zaznaczoną propozycję podziału.
const WZ_STATE_VERSION = 8;
const WZ_ONBOARDING_KEY = "fire.asystentOnboarding";
const WZ_ONBOARDING_VERSION = "1";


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

const WZ_SAFE_BASES = ["deposit", "bonds", "cash"];
const WZ_MARKET_BASES = ["broker", "crypto"];
const WZ_ALLOCATABLE_ACCOUNTS = [
    "ikze",
    "ike",
    "oipe",
    "broker",
    "bonds",
    "oki_inw",
    "oki_osk",
    "deposit",
    "crypto",
];
const WZ_WRAPPER_ACCOUNTS = ["ike", "ikze", "oipe"];
const WZ_VEHICLE_LABELS = {
    broker: "Maklerskie",
    fund: "Funduszowe",
    savings: "Oszczędnościowe",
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

const WZ_RANGE_PAIRS = [
    ["wzAgeRange", "wzAge"],
    ["wzEtatSalaryRange", "wzEtatSalary"],
    ["wzPpkBalanceRange", "wzPpkBalance"],
    ["wzPpeBalanceRange", "wzPpeBalance"],
    ["wzB2bCustomZusRange", "wzB2bCustomZus"],
    ["wzB2bSalaryRange", "wzB2bSalary"],
    ["wzB2bCostsRange", "wzB2bCosts"],
    ["wzZusBalanceRange", "wzZusBalance"],
    ["wzOfeBalanceRange", "wzOfeBalance"],
    ["wzSavingsRange", "wzSavings"],
    ["wzReValueRange", "wzReValue"],
    ["wzReRentRange", "wzReRent"],
    ["wzReLiqAgeRange", "wzReLiqAge"],
    ["wzTargetRange", "wzTarget"],
    ["wzSemiAgeRange", "wzSemiAge"],
    ["wzSemiNetRange", "wzSemiNet"],
    ["wzSemiSavingsRange", "wzSemiSavings"],
    ["wzReRange", "wzRe"],
    ["wzRetirementRange", "wzRetirement"],
    ["wzPlanEndRange", "wzPlanEnd"],
    ["wzBequestRange", "wzBequest"],
];

const WZ_PLAN_LOADER_TIPS = [
    // Cierpliwość, czas i oczekiwanie

    "Procent składany wynagradza cierpliwość. Ten pasek postępu sprawdza ją tylko przez chwilę.",
    "Plan FIRE to maraton, nie sprint. Szkoda tylko, że maraton nie ma opcji pominięcia pierwszych 30 kilometrów.",
    "Czas w rynku bije timing rynku. Przynajmniej w teorii, którą wyjątkowo łatwo zrozumieć na wykresie historycznym.",
    "Spokojnie. Twoja wolność finansowa nie przyjdzie szybciej tylko dlatego, że patrzysz na pasek postępu.",
    "Każdy chce efektów procentu składanego. Mało kto ma cierpliwość, żeby doczekać chwili, w której je widać.",
    "Symulacja trwa sekundy. Oszczędzanie — lata.",
    "Za chwilę zobaczysz wynik symulacji. Przyszłości niestety nie.",
    "Za chwilę zobaczysz trzy scenariusze. Żaden nie jest przepowiednią.",
    "Ten symulator działa znacznie szybciej niż procent składany.",
    "Wynik — za chwilę. Konsekwencje — za dwadzieścia lat.",
    "Ten pasek postępu nie ma nic wspólnego z postępem Twojego portfela.",

    // Pieniądze i życie

    "Możesz mieć wszystko, czego chcesz. Problem w tym, że wtedy nie będziesz mieć pieniędzy.",
    "Bogactwo jest przereklamowane. Wystarczy przestać udawać, że lubi się poniedziałki.",
    "Prawdziwy luksus to nie samochód. To możliwość powiedzenia szefowi, co się naprawdę myśli.",
    "Nie oszczędzasz po to, żeby umrzeć z największym portfelem. To byłaby dość kiepska strategia.",
    "Rynek potrafi zepsuć plan FIRE. Nowy samochód co trzy lata też.",

    // Czas i rynek

    "Inwestowanie długoterminowe jest trudne głównie dlatego, że jest długoterminowe.",
    "Każdy potrafi czytać wykres w lewo.",
    "Długi horyzont nie naprawi złej strategii. Da Ci tylko więcej czasu na obserwowanie jej porażki.",
    "Nikt nie wie, kiedy rynek spadnie. Ci, którzy twierdzą inaczej, zwykle sprzedają szkolenia.",
    "Rynek nie wie, że istniejesz. I całe szczęście, bo nie musisz mu niczego udowadniać.",
    "Kupowanie tanio i sprzedawanie drogo brzmi banalnie. Dlatego większość ludzi robi dokładnie odwrotnie.",
    "Giełda jest jedynym miejscem, w którym ludzie uciekają ze sklepu, gdy przeceny są największe.",
    "Trudno jest prognozować, szczególnie jeśli prognozy te dotyczą przyszłości.",
    "Tym razem jest inaczej. Najdroższe zdanie w historii inwestowania.",
    "Historyczna stopa zwrotu mówi, co się wydarzyło. Reklamy funduszy mówią, że to się powtórzy.",
    "Reguła 4% powstała na danych z USA. Polska giełda nic o tym nie wie.",
    "Średni zwrot 7% nie oznacza, że jakikolwiek rok przyniósł 7%.",
    "Spadek cen o 30% na wykresie to kreska. Na koncie to kilka lat oszczędności.",
    "Rynek może pozostać nieracjonalny dłużej, niż starczy Ci pieniędzy.",

    // Ryzyko i niepewność

    "Każdy plan opiera się na założeniach. Przyszłość ma jednak irytujący zwyczaj, żeby ich nie przestrzegać.",
    "ROI z symulacji nie jest obietnicą. Jest hipotezą, dopóki rynek nie powie: sprawdzam.",
    "Spadek cen o 50% wymaga wzrostu o 100%, żeby wrócić do punktu wyjścia.",
    "Jeśli Twój plan zakłada ROI 15% rocznie, to może zamiast symulować FIRE, zasymuluj jednorożca.",
    "Jeśli plan działa wyłącznie przy optymistycznych założeniach, to nie jest plan. To życzenie z Excela.",
    "Excel przyjmie każdą stopę zwrotu. Rynek — niekoniecznie.",
    "Ryzyko rynkowe możesz ograniczyć, trzymając gotówkę. Wtedy zaczynasz martwić się inflacją. Ryzyko nie lubi bezrobocia.",

    // Podatki, ZUS i polskie realia

    "IKE i IKZE nie zarabiają więcej. Po prostu mniej oddają.",
    "Podatek Belki ma jedną zaletę: płacisz go tylko od zysku. To w zasadzie cała lista zalet.",
    "Lokata na 6% przy inflacji 6% to bardzo bezpieczny sposób na stanie w miejscu. Po Belce — nawet nie w miejscu.",
    "Inflacja nie zabiera Ci banknotów. Zabiera to, co możesz za nie kupić.",
    "Gotówka nie straci 30% w miesiąc. Przy inflacji 2,5% zajmie jej to spokojnie 14 lat.",
    "Inflacja 3% brzmi niewinnie. Po 24 latach ceny są dwa razy wyższe.",
    "Opłata 1% rocznie brzmi skromnie. Przez 30 lat zjada mniej więcej co czwartą złotówkę.",
    "Podatki są pewne. Stopy zwrotu już niekoniecznie.",
    "W PPK pracodawca i państwo dopłacają za to, że zostajesz. Mimo to spora część ludzi się wypisuje.",
    "Emerytura z ZUS to kapitał podzielony przez długość dalszego życia. Matematyka jest prosta. Wynik — rzadko przyjemny.",
    "ZUS to nie skarbonka, tylko ubezpieczenie od długiego życia. Portfel może się skończyć. Dożywotnia emerytura — z definicji nie.",
    "Najgorszy scenariusz dla portfela to nie krach. To dożyć setki bez emerytury.",
    "Ani ten symulator, ani kalkulator ZUS nie wie, co Sejm uchwali w 2040 roku.",

    // Zachowanie i psychologia

    "Oglądanie portfela codziennie nie zwiększa stopy zwrotu.",
    "Jeśli strategia wymaga codziennego sprawdzania, czy nadal działa, to raczej hobby niż strategia.",
    "Zmiana strategii po każdym spadku to też strategia, tylko kosztowna.",
    "Wybór strategii jest łatwy. Trudniej jest jej nie zmieniać co tydzień.",
    "Czasem najlepszą decyzją inwestycyjną jest nie robić nic. Dla niektórych okazuje się to zadaniem ekstremalnie trudnym.",
    "Człowiek potrafi racjonalizować niemal każdą decyzję. Szczególnie tę, którą już podjął.",
    "Podnoszenie standardu życia wraz z pensją to inflacja na własne życzenie.",
    "Najłatwiej wydaje się pieniądze, których nie widzimy. Dlatego karta kredytowa jest tak doskonałym wynalazkiem.",
    "Twój portfel nie potrzebuje emocjonalnego wsparcia. Potrzebuje świętego spokoju.",

    // FIRE i niezależność finansowa

    "Wiek FIRE to wynik oszczędności, nie odwagi.",
    "Możesz pracować do siedemdziesiątki. To też jest strategia. Niekoniecznie dobra, ale matematycznie dopuszczalna.",
    "Nie musisz być Warrenem Buffettem, żeby przejść na FIRE. On sam zresztą nigdy nie przeszedł.",
    "Warren Buffett był milionerem przed 35. urodzinami, a pracował po dziewięćdziesiątkę. Najwyraźniej FI bez RE też się liczy.",
    "Możesz przejść na emeryturę w wieku 35 lat. Wystarczy, że odziedziczysz kilka milionów.",
    "Nie każda osoba z drogim zegarkiem jest bogata. Niektóre po prostu mają drogi zegarek.",

    // Wpłaty a procent składany

    "Na starcie wpłaty biją stopę zwrotu. Dołożenie 1 000 zł do 1 000 zł to +100%. Żaden uczciwy fundusz tyle nie obiecuje.",
    "Przy milionie w portfelu 8% zwrotu to 80 000 zł rocznie. Odkładając po 1 000 zł miesięcznie, zbierasz to prawie 7 lat.",
    "Przy małym kapitale liczy się każda wpłata. Przy dużym — każdy ułamek procenta.",
    "Pierwszy milion zbudują głównie Twoje wpłaty. Kolejne — w coraz większej części procent składany.",
];

let wzInitialized = false;
let wzCurrentStep = "cel";
let wzPlan = null;
let wzPlanSignature = "";
let wzPlanBodyCache = null;
let wzPlanSeq = 0;
let wzPlanLoading = false;
let wzSelectedScenario = "base";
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
let wzPayrollRatesTouched = false;
let wzLongevityGrowth = 1.5;
let wzPlanSurvival = 0.25;
// Domyślny horyzont {m: {wiek: wiek końca}, k: {...}} liczony w backendzie.
let wzPlanEndTable = null;
let wzEtatPeriodPrev = "month";
let wzFormVersion = 0;
let wzObligationRedirectSeq = 0;
let wzAccountConfig = null;
let wzAllocationMode = "auto";
let wzManualAllocations = null;
let wzManualVehicles = {};
let wzManualTouched = false;
let wzLastSeedProfile = "balanced";
let wzActiveSeedProfile = null;
let wzStateReady = false;
// Zapis z poprzedniej wizyty, do którego można wrócić z kroku 1.
let wzResumable = false;
let wzRestoring = false;
// Pochodzenie danych skopiowanych z poprzedniego planu (data źródła + czy wiek już zmieniono).
let wzCopiedFrom = null;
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

function wzRawNumber(id) {
    const el = wzEl(id);
    if (!el) return null;
    const raw = String(el.value ?? "").trim();
    if (!raw) return null;
    const value = parseFloat(raw);
    return Number.isFinite(value) ? value : null;
}

function wzCurrentPath() {
    return parseInt(wzRadio("wzPath", "1"), 10) || 1;
}

function wzEmployment() {
    return wzRadio("wzEmployment");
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
    const preferences = profile === "cautious"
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
        `<option value="${vehicle}" ${vehicle === current ? "selected" : ""}>${escapeHtml(wzVehicleLabel(vehicle))}</option>`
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

function wzSyncRangeState(range, input) {
    if (!range || !input) return;
    const empty = String(input.value ?? "").trim() === "";
    if (empty) {
        range.value = range.min || "0";
        range.classList.add("is-unset");
        range.setAttribute("aria-valuetext", "Nie ustawiono");
    } else {
        range.value = input.value;
        range.classList.remove("is-unset");
        range.removeAttribute("aria-valuetext");
    }
}

function wzSyncRange(rangeId, inputId) {
    const range = wzEl(rangeId);
    const input = wzEl(inputId);
    if (!range || !input) return;
    input.addEventListener("input", () => wzSyncRangeState(range, input));
    range.addEventListener("input", () => {
        input.value = range.value;
        wzSyncRangeState(range, input);
    });
    wzSyncRangeState(range, input);
}

function wzSyncAllRangeStates() {
    WZ_RANGE_PAIRS.forEach(([rangeId, inputId]) => {
        wzSyncRangeState(wzEl(rangeId), wzEl(inputId));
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
            const msg = apiErrorDetail(data.detail, "");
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
        const payload = JSON.parse(localStorage.getItem(WZ_CONFIG_KEY) || "null");
        return payload?.schema === CONFIG_SCHEMA ? payload.config || null : null;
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

function wzManualCapShare(account, poolAnnual) {
    const cap = wzManualAllocationCap(account);
    if (cap <= 0 || poolAnnual <= 0) return 100;
    return Math.max(0, Math.min(100, (cap / poolAnnual) * 100));
}

function wzManualShareDown(value) {
    const clamped = Math.max(0, Math.min(100, Number(value) || 0));
    return String(Math.floor((clamped + 1e-9) * 10) / 10);
}

function wzManualAllocationMaxShare(account, poolAnnual) {
    const share = wzManualCapShare(account, poolAnnual);
    if (share >= 100) return 100;
    return Math.max(0, Math.floor((share + 1e-9) * 10) / 10);
}

function wzClampManualShares(shares, poolAnnual) {
    const clamped = Object.fromEntries(
        WZ_ALLOCATABLE_ACCOUNTS.map((account) => {
            const raw = Math.max(
                0,
                Math.round((Number(shares?.[account]) || 0) * 10) / 10
            );
            const max = wzManualAllocationMaxShare(account, poolAnnual);
            return [account, Math.min(raw, max)];
        })
    );
    const total = Object.values(clamped).reduce((sum, value) => sum + value, 0);
    if (total > 100 + 1e-6) {
        return wzNormalizeManualShares(clamped, { exact: true });
    }
    return clamped;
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
        } else if (base === "crypto") {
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

// Ścieżki 1 i 3 znają pulę z góry — ręczny podział jest w złotych.
// Na ścieżce 2 pulę dopiero wyliczamy, więc zostają udziały procentowe.
function wzManualInPln() {
    return wzCurrentPath() !== 2;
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
    wzApplyPayrollRateDefaults();
    if (wzAllocationMode === "manual") wzUpdateManualAllocationAmounts();
    wzUpdateB2bZusLabels();
    wzApplyDefaultRetirement();
    wzSyncRetirementBounds({ clamp: true });
    wzSyncAgeBounds();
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
        const rate = Number(wzAccountConfig?.zus?.contribution_rate);
        const contributionLabel = wzEl("wzB2bZusContribution");
        if (contributionLabel && Number.isFinite(rate) && rate > 0) {
            contributionLabel.textContent = zl(base * rate);
        }
        const socialRate = Number(wzAccountConfig?.b2b?.social_rate_full);
        const socialTotalLabel = wzEl("wzB2bZusSocialTotal");
        if (socialTotalLabel && Number.isFinite(socialRate) && socialRate > 0) {
            socialTotalLabel.textContent = zl(base * socialRate);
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

function wzRetirementMinimum() {
    const gender = wzRadio("wzGender");
    const statutory = gender ? statutoryRetirementAge(wzAccountConfig, gender) : null;
    // Brak configu nie może zostawić emerytury równej wiekowi FIRE (55).
    return Number.isFinite(statutory) && statutory > 0 ? statutory : 65;
}

function wzSyncRetirementBounds({ clamp = false } = {}) {
    const input = wzEl("wzRetirement");
    const range = wzEl("wzRetirementRange");
    if (!input) return;
    const minimum = wzRetirementMinimum();
    input.min = String(minimum);
    if (range) range.min = String(minimum);
    if (clamp) {
        const current = wzRawNumber("wzRetirement");
        if (current != null && Math.round(current) < minimum) {
            input.value = String(minimum);
            if (range) range.value = String(minimum);
        }
    }
    if (range) wzSyncRangeState(range, input);
}

function wzApplyDefaultRetirement() {
    if (wzRetirementTouched) return;
    const gender = wzRadio("wzGender");
    if (!gender) return;
    const input = wzEl("wzRetirement");
    if (!input) return;
    const retirement = wzRetirementMinimum();
    wzSetValue("wzRetirement", retirement);
    wzSetValue("wzRetirementRange", retirement);
    wzSyncRangeState(wzEl("wzRetirementRange"), input);
}

function wzApplyPlanEndDefault() {
    if (wzPlanEndTouched) return;
    const planEnd = wzEl("wzPlanEnd");
    if (!planEnd) return;
    const gender = wzRadio("wzGender");
    const age = wzRawNumber("wzAge");
    if (!gender || age == null) return;
    const value = wzPlanEndDefault(gender, Math.round(age));
    if (value == null) return;
    planEnd.value = String(value);
    const range = wzEl("wzPlanEndRange");
    if (range) {
        range.value = String(value);
        wzSyncRangeState(range, planEnd);
    }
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

