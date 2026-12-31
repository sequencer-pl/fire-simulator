import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const readRel = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

const tpl = readRel("app/templates/wizard.html");
const bodyStart = tpl.indexOf("{% block content %}") + "{% block content %}".length;
const bodyEnd = tpl.indexOf("{% endblock %}", bodyStart);
const content = tpl
    .slice(bodyStart, bodyEnd)
    .replace(/\{\{ version \}\}/g, "0")
    .replace(/\{\{ stage_types \| tojson \}\}/g, "{}");

const dom = new JSDOM(`<!DOCTYPE html><html><body>${content}</body></html>`, {
    runScripts: "dangerously",
    pretendToBeVisual: true,
    url: "http://localhost/wizard",
});
const { window } = dom;
window.scrollTo = () => {};
window.alert = (message) => {
    throw new Error(`alert: ${message}`);
};
window.fetch = (url) => {
    if (String(url).includes("/api/simulate")) {
        window.__lastSimulateUrl = String(url);
        return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ years: [], summary: {}, projection: {} }),
        });
    }
    if (String(url).includes("/api/wizard/salary")) {
        return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ gross_monthly: 8_000, net_monthly: 5_789.53 }),
        });
    }
    if (String(url).includes("/api/wizard/suggest")) {
        return Promise.resolve({
            ok: true,
            json: () =>
                Promise.resolve({
                    allocations: { ikze: 40, ike: 20, broker: 40 },
                    wrapper_vehicles: { ike: "savings", ikze: "savings", oipe: "fund" },
                    asset_mix: { safe: 60, market: 40, high: 0 },
                    pool_monthly: 2_000,
                }),
        });
    }
    if (String(url).includes("/api/longevity/plan-end")) {
        const table = {};
        for (let age = 16; age <= 90; age += 1) table[age] = age + 50;
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ m: table, k: table }) });
    }
    return Promise.reject(new Error(`unexpected fetch ${url}`));
};

// Load scripts in the same order as the page: base.html, then wizard.html.
const scripts = ["app/templates/base.html", "app/templates/wizard.html"]
    .flatMap((template) =>
        [...readRel(template).matchAll(/<script src="\/(static\/js\/[\w.-]+\.js)/g)].map((m) => m[1])
    )
    .map(readRel)
    .join("\n;\n");

const harness = `
(() => {
    const results = [];
    const check = (name, fn) => {
        try {
            results.push({ name, ok: Boolean(fn()), err: null });
        } catch (e) {
            results.push({ name, ok: false, err: String((e && e.message) || e) });
        }
    };

    wzInit();

    check("init: wejście bez ?restore nie zapisuje stanu", () => {
        return localStorage.getItem("fire.wizardState") == null;
    });
    check("draft: niesie pełny input planu", () => {
        const input = { stages: [], withdrawal_policy: "auto" };
        wzSelectedScenario = "optimistic";
        const draft = wzBuildDraft(input);
        wzSelectedScenario = "base";
        return draft.input === input
            && draft.version === WIZARD_DRAFT_VERSION
            && draft.scenario === "optimistic"
            && draft.source === "wizard";
    });
    check("rok po roku: wynik liczy się dla wybranego scenariusza", () => {
        window.__lastSimulateUrl = null;
        wzLoadFullResult({ stages: [] }, "optimistic");
        return String(window.__lastSimulateUrl).includes("/api/simulate?scenario=optimistic");
    });
    check("start: krok cel, 9 kroków", () => {
        const cel = document.querySelector('.wz-step[data-step-id="cel"]');
        return !cel.classList.contains("hidden")
            && document.getElementById("wzStepCount").textContent === "Krok 1 / 9"
            && document.getElementById("wzBackBtn").classList.contains("hidden");
    });
    check("postęp: mapa kroków pokazuje aktualny krok", () => {
        wzShowStep("profil", false);
        const items = [...document.querySelectorAll("#wzStepLabels li")];
        const ok = items.length === 9
            && items[0].classList.contains("is-done")
            && items[1].classList.contains("is-current")
            // Sąsiedzi bieżącego kroku (na mobile widoczni po bokach).
            && items[0].classList.contains("is-prev")
            && items[2].classList.contains("is-next")
            && document.querySelectorAll("#wzStepLabels li.is-prev, #wzStepLabels li.is-next").length === 2
            && document.getElementById("wzProgressBar").getAttribute("aria-valuemax") === "9";
        wzShowStep("cel", false);
        return ok;
    });
    check("start: fakty bez domyślnych odpowiedzi i suwaki w stanie nieustawionym", () => {
        const radioNames = [
            "wzGender", "wzEmployment", "wzPpkState", "wzPpeState",
            "wzB2bTaxForm", "wzB2bLumpRate", "wzB2bZusMode", "wzB2bSickness",
            "wzHasZusCap", "wzHasOfe", "wzFamilyHealth", "wzHasObligations", "wzHasRealEstate",
        ];
        const radiosClear = radioNames.every((name) =>
            !document.querySelector('input[name="' + name + '"]:checked')
        );
        const numberIds = [
            "wzAge", "wzEtatSalary", "wzB2bSalary", "wzB2bCosts", "wzB2bCustomZus",
            "wzB2bZusMonths", "wzZusBalance", "wzOfeBalance", "wzSavings", "wzReValue",
            "wzReRent", "wzPpkBalance", "wzPpeBalance", "wzTarget",
        ];
        const numbersClear = numberIds.every((id) => document.getElementById(id).value === "");
        const rangesUnset = [
            "wzAgeRange", "wzEtatSalaryRange", "wzB2bSalaryRange", "wzB2bCostsRange",
            "wzZusBalanceRange", "wzOfeBalanceRange", "wzSavingsRange", "wzReValueRange",
            "wzReRentRange", "wzPpkBalanceRange", "wzPpeBalanceRange", "wzTargetRange",
        ].every((id) => {
            const range = document.getElementById(id);
            return !range.disabled
                && range.classList.contains("is-unset")
                && range.getAttribute("aria-valuetext") === "Nie ustawiono"
                && range.value === range.min;
        });
        return radiosClear && numbersClear && rangesUnset
            && document.getElementById("wzZusWarning").classList.contains("hidden")
            && document.getElementById("wzObligationsBox").classList.contains("hidden")
            && document.getElementById("wzRealEstateBox").classList.contains("hidden");
    });
    check("start: walidacja odróżnia brak wartości od jawnego zera", () => {
        const path3 = document.querySelector('input[name="wzPath"][value="3"]');
        const path1 = document.querySelector('input[name="wzPath"][value="1"]');
        path3.checked = true;
        wzSyncPathUI();
        const targetMissing = wzTargetError(wzRawNumber("wzTarget"));
        const targetZero = wzTargetError(0);
        path1.checked = true;
        wzSyncPathUI();
        const savingsMissing = wzSavingsError(wzRawNumber("wzSavings"));
        const savingsZero = wzSavingsError(0);
        return targetMissing?.message === "Podaj docelowy budżet na życie."
            && targetZero?.message.includes("co najmniej")
            && savingsMissing?.message === "Podaj kwotę miesięcznych oszczędności."
            && savingsZero === null;
    });
    check("onboarding: widoczny na starcie, Rozumiem ukrywa i zapamiętuje", () => {
        const panel = document.getElementById("wzOnboarding");
        const wasVisible = Boolean(panel) && !panel.classList.contains("hidden");
        document.getElementById("wzOnboardingDismiss")?.click();
        const hiddenAfter = Boolean(panel) && panel.classList.contains("hidden");
        const stored = localStorage.getItem(WZ_ONBOARDING_KEY) === WZ_ONBOARDING_VERSION;
        return wasVisible && hiddenAfter && stored;
    });
    check("nawigacja: focus mode w krokach, tabbar wraca na wyniku", () => {
        wzShowStep("cel");
        const focusOn = document.body.classList.contains("wz-focus");
        wzShowStep("wynik");
        const focusOff = !document.body.classList.contains("wz-focus");
        wzShowStep("cel");
        return focusOn && focusOff && document.body.classList.contains("wz-focus");
    });
    check("tryb auto vs manual przełącza panele planowania", () => {
        const autoRadio = document.querySelector('input[name="wzOptimizeMode"][value="auto"]');
        const manualRadio = document.querySelector('input[name="wzOptimizeMode"][value="manual"]');
        if (!autoRadio || !manualRadio) return false;
        autoRadio.checked = true;
        wzSyncModeUI();
        const autoOk = !document.getElementById("wzAutoPlanningPanel").classList.contains("hidden")
            && document.getElementById("wzManualPlanningPanel").classList.contains("hidden");
        manualRadio.checked = true;
        wzSyncModeUI();
        const manualOk = document.getElementById("wzAutoPlanningPanel").classList.contains("hidden")
            && !document.getElementById("wzManualPlanningPanel").classList.contains("hidden");
        autoRadio.checked = true;
        wzSyncModeUI();
        return autoOk && manualOk;
    });
    check("planowanie: priorytet i seed używają dużych kafli", () => {
        return document.querySelectorAll("#wzPriorityPanel .wz-path").length === 2
            && document.querySelectorAll("#wzProfileSeeds button.wz-path").length === 3;
    });
    check("wynagrodzenie: puste pole, domyślnie brutto miesięcznie", () => {
        const range = document.getElementById("wzEtatSalaryRange");
        return document.getElementById("wzEtatSalary").value === ""
            && !range.disabled
            && range.classList.contains("is-unset")
            && wzRadio("wzEtatPeriod", "month") === "month"
            && wzRadio("wzEtatSalaryMode", "gross") === "gross";
    });
    check("nawigacja: cel -> profil", () => {
        document.getElementById("wzNextBtn").click();
        return !document.querySelector('.wz-step[data-step-id="profil"]').classList.contains("hidden");
    });
    check("profil: płeć, wiek i forma pracy wymagane przed dalej", () => {
        const next = document.getElementById("wzNextBtn");
        const profil = document.querySelector('.wz-step[data-step-id="profil"]');
        const err = document.getElementById("wzValidationError");
        next.click();
        const blockedGender = !profil.classList.contains("hidden")
            && !err.classList.contains("hidden")
            && err.textContent.includes("płeć");
        const female = document.querySelector('input[name="wzGender"][value="f"]');
        female.checked = true;
        female.dispatchEvent(new Event("input", { bubbles: true }));
        next.click();
        const blockedAge = !profil.classList.contains("hidden") && err.textContent.includes("wiek");
        const age = document.getElementById("wzAge");
        age.value = "33";
        age.dispatchEvent(new Event("input", { bubbles: true }));
        next.click();
        const blockedWork = !profil.classList.contains("hidden") && err.textContent.includes("zarabiasz");
        return blockedGender && blockedAge && blockedWork;
    });
    check("B2B: krok etat znika, pojawia się b2b", () => {
        const radio = document.querySelector('input[name="wzEmployment"][value="b2b"]');
        radio.checked = true;
        radio.dispatchEvent(new Event("change", { bubbles: true }));
        document.getElementById("wzNextBtn").click();
        const b2b = document.querySelector('.wz-step[data-step-id="b2b"]');
        return !b2b.classList.contains("hidden")
            && document.querySelector('.wz-step[data-step-id="employee"]').classList.contains("hidden");
    });
    check("B2B: ryczałt pokazuje stawkę, liniowy chowa", () => {
        const linear = document.querySelector('input[name="wzB2bTaxForm"][value="flat"]');
        linear.checked = true;
        linear.dispatchEvent(new Event("change", { bubbles: true }));
        return document.getElementById("wzB2bLumpRow").classList.contains("hidden");
    });
    check("B2B: mały ZUS chowa pole własnej podstawy", () => {
        const maly = document.querySelector('input[name="wzB2bZusMode"][value="preferential"]');
        maly.checked = true;
        maly.dispatchEvent(new Event("change", { bubbles: true }));
        return document.getElementById("wzB2bCustomZusRow").classList.contains("hidden");
    });
    check("IKZE: kolejność reinwestycji bez krypto", () => {
        wzRenderIkzeRefundNote([["ikze", 40]]);
        const note = document.getElementById("wzIkzeRefundNote");
        const text = note.textContent.replace(/\\s+/g, " ");
        return !note.classList.contains("hidden")
            && !/krypto/i.test(text)
            && text.includes("IKE → OIPE → Obligacje → Lokata → OKI oszczędnościowe → Broker → Gotówka");
    });
    check("copy: 'nie pracuję' opisuje inne źródło utrzymania", () => {
        const radio = document.querySelector('input[name="wzEmployment"][value="not_working"]');
        const card = radio?.closest(".wz-path");
        const text = (card?.textContent || "").replace(/\\s+/g, " ");
        return text.includes("inne źródło utrzymania")
            && text.includes("Odkładam z niego, a nie z pensji");
    });
    check("błąd API: komunikaty walidacji są po polsku", () => {
        const tooLong = apiErrorDetail([{ type: "string_too_long", ctx: { max_length: 200 }, msg: "String should have at most 200 characters" }]);
        const custom = apiErrorDetail([{ type: "value_error", msg: "Value error, Plan może mieć maksymalnie 20 etapów." }]);
        return tooLong.includes("maks. 200") && custom === "Plan może mieć maksymalnie 20 etapów.";
    });
    check("PPK/PPE: etat pozwala zaznaczyć oba i wpisać salda", () => {
        const etat = document.querySelector('input[name="wzEmployment"][value="employee"]');
        etat.checked = true;
        etat.dispatchEvent(new Event("change", { bubbles: true }));
        wzShowStep("employee");
        const ppkActive = document.querySelector('input[name="wzPpkState"][value="active"]');
        const ppeActive = document.querySelector('input[name="wzPpeState"][value="active"]');
        ppkActive.checked = true;
        ppeActive.checked = true;
        ppkActive.dispatchEvent(new Event("change", { bubbles: true }));
        ppeActive.dispatchEvent(new Event("change", { bubbles: true }));
        document.getElementById("wzPpkBalance").value = "10000";
        document.getElementById("wzPpeBalance").value = "20000";
        const answers = wzCollectAnswers({ withAllocations: false });
        return answers.use_ppk === true
            && answers.use_ppe === true
            && answers.ppk_contributions === true
            && answers.ppe_contributions === true
            && answers.ppk_employee_pct === 0.02
            && answers.ppe_employer_pct === 0.035
            && answers.capital.ppk === 10000
            && answers.capital.ppe === 20000;
    });
    check("PPK/PPE: stan 'nigdy' chowa pole salda", () => {
        const ppkNever = document.querySelector('input[name="wzPpkState"][value="never"]');
        ppkNever.checked = true;
        ppkNever.dispatchEvent(new Event("change", { bubbles: true }));
        wzShowStep("kapital");
        return document.getElementById("wzPpkBalanceField").classList.contains("hidden");
    });
    check("OFE: członkostwo niezależne od kapitału ZUS", () => {
        wzShowStep("zus");
        const noZus = document.querySelector('input[name="wzHasZusCap"][value="no"]');
        noZus.checked = true;
        noZus.dispatchEvent(new Event("change", { bubbles: true }));
        const hasOfe = document.querySelector('input[name="wzHasOfe"][value="yes"]');
        hasOfe.checked = true;
        hasOfe.dispatchEvent(new Event("change", { bubbles: true }));
        document.getElementById("wzOfeBalance").value = "30000";
        const answers = wzCollectAnswers({ withAllocations: false });
        return !document.getElementById("wzOfeCapBox").classList.contains("hidden")
            && answers.ofe_member === true
            && answers.capital["zus:ofe"] === 30000;
    });
    check("ZUS: 'Nie znam' oznacza pominięty kapitał, świadome 0 nie", () => {
        wzShowStep("zus");
        const no = document.querySelector('input[name="wzHasZusCap"][value="no"]');
        no.checked = true;
        no.dispatchEvent(new Event("change", { bubbles: true }));
        const omitted = wzCollectAnswers({ withAllocations: false }).zus_capital_omitted === true;
        const yes = document.querySelector('input[name="wzHasZusCap"][value="yes"]');
        yes.checked = true;
        yes.dispatchEvent(new Event("change", { bubbles: true }));
        document.getElementById("wzZusBalance").value = "0";
        const knownZero = wzCollectAnswers({ withAllocations: false }).zus_capital_omitted === false;
        no.checked = true;
        no.dispatchEvent(new Event("change", { bubbles: true }));
        return omitted && knownZero;
    });
    check("test krachu: komunikat zależy od wyniku", () => {
        const base = { depth: 0.3, crash_age: 45, recovery_years: 5, target_monthly: 5000, min_budget_monthly: 2800 };
        const holds = wzCrashTestMessage({ ...base, holds: true, min_budget_monthly: 5000 });
        const depleted = wzCrashTestMessage({ ...base, holds: false, depletion_age: 81, budget_after_depletion_monthly: 2800 });
        const dip = wzCrashTestMessage({ ...base, holds: false, depletion_age: null });
        return holds.variant === "success"
            && depleted.variant === "warn" && depleted.text.includes("81 lat")
            && dip.variant === "warn" && dip.text.includes("spada miejscami");
    });
    check("horyzont: domyślny plan end wynika z tabeli backendu", () => {
        const table = {};
        for (let age = 16; age <= 90; age += 1) table[age] = age + 50;
        wzPlanEndTable = { m: table, k: table };
        wzApplyPlanEndDefault();
        const age = Math.round(wzRawNumber("wzAge"));
        const gender = wzRadio("wzGender");
        const expected = String(wzPlanEndDefault(gender, age));
        return document.getElementById("wzPlanEnd").value === expected;
    });
    check("stan: zapis i odtworzenie wieku po ?restore=1", () => {
        localStorage.removeItem("fire.wizardPlan");
        const age = document.getElementById("wzAge");
        age.value = "47";
        age.dispatchEvent(new Event("input", { bubbles: true }));
        wzSaveState();
        age.value = "40";
        window.history.replaceState({}, "", "/wizard?restore=1");
        const restored = wzRestoreIfRequested();
        return restored && document.getElementById("wzAge").value === "47";
    });
    check("landing: ?cel=3 zaznacza pytanie o wiek FIRE, zły cel nic nie zmienia", () => {
        const before = document.querySelector('input[name="wzPath"]:checked')?.value;
        window.history.replaceState({}, "", "/wizard?cel=9");
        wzApplyGoalFromUrl();
        const unchanged = document.querySelector('input[name="wzPath"]:checked')?.value === before;
        window.history.replaceState({}, "", "/wizard?cel=3");
        wzApplyGoalFromUrl();
        const picked = document.querySelector('input[name="wzPath"]:checked')?.value === "3";
        document.querySelector('input[name="wzPath"][value="' + (before || "1") + '"]').checked = true;
        wzSyncPathUI();
        window.history.replaceState({}, "", "/wizard");
        return unchanged && picked;
    });
    check("kapitał: pastylki IKE/IKZE/OIPE i wiersz z saldem", () => {
        document.querySelector('.wz-step[data-step-id="kapital"]');
        wzShowStep("kapital");
        const pill = document.querySelector('#wzSheltersPicker .wz-pill[data-account="ikze"]');
        pill.click();
        const row = document.querySelector('#wzSheltersList .wz-cap-row[data-account="ikze"]');
        row.querySelector(".wz-cap-amount").value = "20000";
        const answers = wzCollectAnswers({ withAllocations: false });
        return !!row && answers.capital.ikze === 20000 && answers.use_ikze === true;
    });
    check("kapitał: wiele lokat dostaje numerowane instancje", () => {
        const add = document.querySelector('.wz-add-multi[data-base="deposit"]');
        add.click();
        add.click();
        const rows = [...document.querySelectorAll('#wzSafeList .wz-cap-row')];
        return rows.length === 2
            && rows[0].dataset.account === "deposit"
            && rows[1].dataset.account === "deposit:2";
    });
    check("podział ręczny: zaokrąglenia sumują się dokładnie do 100", () => {
        const out = wzNormalizeManualShares({
            ikze: 9.42, ike: 23.55, oipe: 23.55, broker: 19.57,
            bonds: 10.87, oki_inw: 6.52, deposit: 4.35, crypto: 2.17,
        }, { exact: true });
        const sum = Object.values(out).reduce((a, b) => a + b, 0);
        return Math.abs(sum - 100) < 1e-9;
    });
    check("podział ręczny: suma powyżej 100 jest normalizowana", () => {
        const out = wzNormalizeManualShares({
            broker: 80, deposit: 50, bonds: 10,
        });
        const sum = Object.values(out).reduce((a, b) => a + b, 0);
        return Math.abs(sum - 100) < 1e-9;
    });
    check("podział ręczny: wrapper ma wybór rodzaju inwestycji", () => {
        wzSuggested = {
            allocations: { ikze: 40, ike: 20, broker: 40 },
            wrapperVehicles: { ike: "savings", ikze: "savings", oipe: "fund" },
            pool_monthly: 2_000,
        };
        wzManualAllocations = Object.fromEntries(
            WZ_ALLOCATABLE_ACCOUNTS.map((account) => [account, 0])
        );
        wzManualVehicles = {};
        wzAllocationMode = "manual";
        wzRenderManualAllocation();
        const selects = [...document.querySelectorAll(".wz-vehicle-select")];
        const oipe = document.querySelector('.wz-vehicle-select[data-account="oipe"]');
        const ike = document.querySelector('.wz-vehicle-select[data-account="ike"]');
        return selects.length === 3
            && Boolean(oipe) && oipe.options.length === 1 && oipe.value === "fund"
            && Boolean(ike) && ike.value === "savings";
    });
    check("podział ręczny: start to 100% gotówki", () => {
        wzManualAllocations = null;
        wzSeedManualAllocations();
        return Object.values(wzManualAllocationShares()).every((value) => value === 0);
    });
    check("podział ręczny: ścieżka 2 przejmuje propozycję bez klikania kafla", () => {
        const path2 = document.querySelector('input[name="wzPath"][value="2"]');
        if (!path2) return false;
        path2.checked = true;
        wzAllocationMode = "manual";
        wzManualTouched = false;
        wzManualAllocations = null;
        const seeded = wzMaybeSeedManualFromSuggestion({
            allocations: { ikze: 40, ike: 20, broker: 40 },
            wrapper_vehicles: { ike: "savings", ikze: "savings", oipe: "fund" },
        });
        const ok = seeded
            && wzManualAllocations.ikze === 40
            && wzManualAllocations.ike === 20
            && wzManualAllocations.broker === 40;
        const path1 = document.querySelector('input[name="wzPath"][value="1"]');
        if (path1) path1.checked = true;
        WZ_ALLOCATABLE_ACCOUNTS.forEach((account) => wzSetManualShare(account, 0));
        wzManualAllocations = null;
        wzManualTouched = false;
        return ok;
    });
    check("podział ręczny: ręczne udziały nie są nadpisywane sugestią", () => {
        const path2 = document.querySelector('input[name="wzPath"][value="2"]');
        if (!path2) return false;
        path2.checked = true;
        wzAllocationMode = "manual";
        wzManualTouched = true;
        wzManualAllocations = { ikze: 100, ike: 0, broker: 0 };
        const seeded = wzMaybeSeedManualFromSuggestion({
            allocations: { ikze: 40, ike: 20, broker: 40 },
            wrapper_vehicles: {},
        });
        const ok = !seeded && wzManualAllocations.ikze === 100;
        const path1 = document.querySelector('input[name="wzPath"][value="1"]');
        if (path1) path1.checked = true;
        WZ_ALLOCATABLE_ACCOUNTS.forEach((account) => wzSetManualShare(account, 0));
        wzManualAllocations = null;
        wzManualTouched = false;
        return ok;
    });
    check("podział ręczny: plan zablokowany przy 0% udziałów", () => {
        const manual = document.querySelector('input[name="wzOptimizeMode"][value="manual"]');
        if (!manual) return false;
        manual.checked = true;
        wzSyncModeUI();
        wzSuggested = { allocations: {}, pool_monthly: 2000 };
        wzManualAllocations = Object.fromEntries(
            WZ_ALLOCATABLE_ACCOUNTS.map((account) => [account, 0])
        );
        try {
            return !wzValidateStep("strategia");
        } catch (error) {
            return /Rozdziel wpłaty/.test(error.message);
        }
    });
    check("zapis: reset i panel powrotu pojawiają się po zapisie", () => {
        wzRefreshSaveControls(true);
        const reset = document.getElementById("wzResetBtn");
        const okReset = !reset.classList.contains("hidden");
        const step = wzCurrentStep;
        wzCurrentStep = "cel";
        wzRefreshSaveControls(true, { resumable: true });
        const resume = document.getElementById("wzResumePanel");
        const okResume = !resume.classList.contains("hidden");
        const text = document.getElementById("wzResumeText")?.textContent || "";
        wzCurrentStep = "profil";
        wzSyncResumePanel();
        const hiddenLater = resume.classList.contains("hidden");
        wzCurrentStep = step;
        wzRefreshSaveControls(false);
        return okReset && okResume && hiddenLater
            && text.includes("Masz zapisany plan")
            && reset.classList.contains("hidden")
            && resume.classList.contains("hidden");
    });
    check("zapis: reset czyści stan, cache planu i szkic", () => {
        localStorage.setItem(WZ_STATE_KEY, "{}");
        localStorage.setItem(WIZARD_PLAN_KEY, "{}");
        localStorage.setItem(WIZARD_DRAFT_KEY, "{}");
        wzClearSavedState();
        return localStorage.getItem(WZ_STATE_KEY) === null
            && localStorage.getItem(WIZARD_PLAN_KEY) === null
            && localStorage.getItem(WIZARD_DRAFT_KEY) === null;
    });
    check("zapis: nieaktualny stan nie udaje zapisanego planu", () => {
        localStorage.setItem(WZ_STATE_KEY, JSON.stringify({ version: WZ_STATE_VERSION - 1, fields: [] }));
        localStorage.setItem(WIZARD_PLAN_KEY, JSON.stringify({
            version: WIZARD_PLAN_VERSION,
            plan: { input: {} },
            body: { path: 1, answers: {} },
        }));
        const saved = wzHasSavedState();
        return saved === false
            && localStorage.getItem(WZ_STATE_KEY) === null
            && localStorage.getItem(WIZARD_PLAN_KEY) === null;
    });
    check("pasek akcji: wtórne przyciski są ikonami z etykietą dla czytnika", () => {
        const ids = ["wzBackBtn", "wzResetBtn", "wzExportBtn"];
        const tools = document.getElementById("wzFooterTools");
        return Boolean(tools)
            && ["wzResetBtn", "wzExportBtn"].every((id) => tools.contains(document.getElementById(id)))
            && !tools.contains(document.getElementById("wzBackBtn"))
            && ids.every((id) => {
                const btn = document.getElementById(id);
                return btn?.classList.contains("btn-icon")
                    && Boolean(btn.getAttribute("aria-label"))
                    && Boolean(btn.querySelector("svg.icon"));
            });
    });
    check("propozycja: loader zastępuje sekcję i blokuje kafle oraz Wylicz plan", () => {
        const path1 = document.querySelector('input[name="wzPath"][value="1"]');
        const manual = document.querySelector('input[name="wzOptimizeMode"][value="manual"]');
        path1.checked = true;
        manual.checked = true;
        wzCurrentStep = "strategia";
        wzAllocationMode = "manual";
        wzSetSeedLoading(true, "balanced");
        const loader = document.getElementById("wzSeedLoader");
        const content = document.getElementById("wzSuggestPreviewContent");
        const seed = document.querySelector('[data-profile-seed="balanced"]');
        const next = document.getElementById("wzNextBtn");
        const ok = !loader.hidden
            && loader.getAttribute("aria-live") === "polite"
            && loader.querySelector(".spinner")
            && loader.textContent.includes("Przeliczam propozycję")
            && content.hidden
            && seed.disabled
            && document.getElementById("wzSuggestPreviewPanel").getAttribute("aria-busy") === "true"
            && next.disabled;
        wzSetSeedLoading(false);
        const cleared = loader.hidden
            && !content.hidden
            && loader.textContent === ""
            && !seed.disabled;
        wzCurrentStep = "cel";
        const auto = document.querySelector('input[name="wzOptimizeMode"][value="auto"]');
        auto.checked = true;
        wzUpdateActions();
        return ok && cleared;
    });
    check("propozycja: wybrany profil jest zaznaczony do ręcznej zmiany", () => {
        const path1 = document.querySelector('input[name="wzPath"][value="1"]');
        const manual = document.querySelector('input[name="wzOptimizeMode"][value="manual"]');
        path1.checked = true;
        manual.checked = true;
        wzAllocationMode = "manual";
        wzSetActiveSeedProfile("balanced");
        const active = document.querySelector('[data-profile-seed="balanced"]');
        const selected = active.classList.contains("is-selected")
            && active.getAttribute("aria-pressed") === "true"
            && !document.querySelector('[data-profile-seed="dynamic"]').classList.contains("is-selected");
        wzMarkManualEdited();
        const cleared = !active.classList.contains("is-selected")
            && active.getAttribute("aria-pressed") === "false";
        wzManualTouched = false;
        return selected && cleared;
    });
    check("strategia: Wylicz plan jest zablokowany podczas liczenia podziału", () => {
        const path2 = document.querySelector('input[name="wzPath"][value="2"]');
        if (!path2) return false;
        path2.checked = true;
        document.querySelector('input[name="wzOptimizeMode"][value="manual"]').checked = true;
        wzCurrentStep = "strategia";
        wzAllocationMode = "manual";
        wzSetSuggestLoading(true);
        const next = document.getElementById("wzNextBtn");
        const ok = next.disabled && next.textContent.includes("Przeliczam");
        wzSetSuggestLoading(false);
        wzCurrentStep = "cel";
        document.querySelector('input[name="wzOptimizeMode"][value="auto"]').checked = true;
        const path1 = document.querySelector('input[name="wzPath"][value="1"]');
        if (path1) path1.checked = true;
        wzUpdateActions();
        return ok;
    });
    const withLimits = (fn) => () => {
        const saved = wzAccountConfig;
        wzAccountConfig = {
            ...(saved || {}),
            limits: { ike_annual: 28_260, oipe_annual: 28_260, ikze_annual: 11_304 },
        };
        try {
            return fn();
        } finally {
            wzAccountConfig = saved;
        }
    };
    check("podział w złotych: propozycja bez reszty w gotówce i w limitach", withLimits(() => {
        const path3 = document.querySelector('input[name="wzPath"][value="3"]');
        path3.checked = true;
        // 39,25% z 6000 zł to dokładnie limit IKE; procenty z dokładnością
        // do 0,1% zostawiały tu kilka złotych w gotówce.
        const amounts = wzSharesToAmounts(
            { ike: 39.25, oipe: 39.25, ikze: 15.7, broker: 5.8 },
            6000
        );
        const total = Object.values(amounts).reduce((sum, value) => sum + value, 0);
        const ok = total === 6000
            && amounts.ike <= wzManualCapMonthly("ike")
            && amounts.ikze <= wzManualCapMonthly("ikze")
            && Object.values(amounts).every((value) => Number.isInteger(value));
        document.querySelector('input[name="wzPath"][value="1"]').checked = true;
        return ok;
    }));
    check("podział w złotych: kwota przycięta do limitu i wolnej puli, „+reszta” dopełnia", withLimits(() => {
        const path3 = document.querySelector('input[name="wzPath"][value="3"]');
        path3.checked = true;
        wzSuggested = { allocations: {}, wrapperVehicles: {}, pool_monthly: 3000 };
        document.querySelector('input[name="wzOptimizeMode"][value="manual"]').checked = true;
        wzAllocationMode = "manual";
        wzManualAllocations = Object.fromEntries(
            WZ_ALLOCATABLE_ACCOUNTS.map((account) => [account, 0])
        );
        wzRenderManualAllocation();
        const ike = document.querySelector('.wz-manual-amount[data-account="ike"]');
        ike.value = "5000";
        wzUpdateManualAllocationInput(ike);
        const cappedIke = Number(ike.value) === wzManualCapMonthly("ike");
        wzFillManualAmount("broker");
        const broker = document.querySelector('.wz-manual-amount[data-account="broker"]');
        const filled = Number(broker.value) === 3000 - Number(ike.value);
        const shares = wzCollectAnswers().allocations || {};
        const shareSum = Object.values(shares).reduce((sum, value) => sum + value, 0);
        const fillHidden = document.querySelector('.wz-manual-fill[data-account="deposit"]').hidden;
        wzManualAllocations = null;
        wzAllocationMode = "auto";
        document.querySelector('input[name="wzOptimizeMode"][value="auto"]').checked = true;
        document.querySelector('input[name="wzPath"][value="1"]').checked = true;
        return cappedIke && filled && Math.abs(shareSum - 100) < 1e-9 && fillHidden;
    }));
    check("podział procentowy: seed z gotówką zachowuje nieprzydzieloną część", withLimits(() => {
        const path2 = document.querySelector('input[name="wzPath"][value="2"]');
        const path1 = document.querySelector('input[name="wzPath"][value="1"]');
        path2.checked = true;
        wzAllocationMode = "manual";
        wzManualTouched = false;
        wzManualAllocations = null;
        wzSuggested = { allocations: {}, wrapperVehicles: {}, pool_monthly: 30_000 };
        wzSeedManualFromSuggestion({
            allocations: {
                ikze: 2.4, ike: 6.2, oipe: 6.2, broker: 50, oki_inw: 21.9, cash: 13.3,
            },
            wrapper_vehicles: {},
            pool_monthly: 30_000,
        });
        wzRenderManualAllocation();
        const shares = wzManualAllocationShares();
        const total = Object.values(shares).reduce((sum, value) => sum + value, 0);
        const broker = document.querySelector('.wz-manual-share[data-account="broker"]');
        const ok = Math.abs(shares.broker - 50) < 0.05
            && Math.abs(total - 86.7) < 0.2
            && Number(broker.max) > 50;
        path1.checked = true;
        wzManualAllocations = null;
        wzSuggested = null;
        document.getElementById("wzSuggestList").innerHTML = "";
        return ok;
    }));
    check("podział procentowy: nadwyżka z limitów jest wolna dla suwaka bez limitu", withLimits(() => {
        const path2 = document.querySelector('input[name="wzPath"][value="2"]');
        const path1 = document.querySelector('input[name="wzPath"][value="1"]');
        path2.checked = true;
        wzAllocationMode = "manual";
        wzManualTouched = false;
        wzManualAllocations = null;
        wzSuggested = { allocations: {}, wrapperVehicles: {}, pool_monthly: 30_000 };
        wzSeedManualFromSuggestion({
            allocations: {
                ikze: 5, ike: 10, oipe: 10, broker: 50, oki_inw: 25,
            },
            wrapper_vehicles: {},
            pool_monthly: 30_000,
        });
        wzRenderManualAllocation();
        const broker = document.querySelector('.wz-manual-share[data-account="broker"]');
        const maxBefore = Number(broker.max);
        broker.value = String(maxBefore);
        wzUpdateManualAllocationInput(broker);
        const shares = wzManualAllocationShares();
        const total = Object.values(shares).reduce((sum, value) => sum + value, 0);
        const cashRow = document.querySelector('.wz-manual-alloc-row[data-account="cash"]');
        const ok = maxBefore > 50.1
            && Math.abs(shares.ikze - 3.1) < 0.05
            && Math.abs(total - 100) < 0.1
            && !cashRow.classList.contains("is-warning");
        clearTimeout(wzSuggestTimer);
        wzSuggestLoading = false;
        path1.checked = true;
        wzAllocationMode = "auto";
        wzManualAllocations = null;
        wzManualTouched = false;
        wzSuggested = null;
        document.getElementById("wzSuggestList").innerHTML = "";
        wzUpdateActions();
        return ok;
    }));
    check("podział procentowy: przeliczanie puli pokazuje spinner w nocie", withLimits(() => {
        const path2 = document.querySelector('input[name="wzPath"][value="2"]');
        const path1 = document.querySelector('input[name="wzPath"][value="1"]');
        path2.checked = true;
        wzCurrentStep = "strategia";
        wzAllocationMode = "manual";
        wzManualAllocations = Object.fromEntries(
            WZ_ALLOCATABLE_ACCOUNTS.map((account) => [account, account === "broker" ? 100 : 0])
        );
        wzSuggested = { allocations: { broker: 100 }, wrapperVehicles: {}, pool_monthly: 30_000 };
        wzRenderManualAllocation();
        const broker = document.querySelector('.wz-manual-share[data-account="broker"]');
        broker.value = "50";
        wzUpdateManualAllocationInput(broker);
        const note = document.getElementById("wzTaxTipNote");
        const ok = Boolean(note.querySelector(".spinner"))
            && note.textContent.includes("Przeliczam");
        clearTimeout(wzSuggestTimer);
        wzSuggestLoading = false;
        wzCurrentStep = "cel";
        path1.checked = true;
        wzAllocationMode = "auto";
        wzManualAllocations = null;
        wzSuggested = null;
        document.getElementById("wzSuggestList").innerHTML = "";
        document.getElementById("wzTaxTipNote").textContent = "";
        wzUpdateActions();
        return ok;
    }));
    check("tryb auto: dostępny na ścieżce 3, bez wyboru priorytetu", () => {
        const path3 = document.querySelector('input[name="wzPath"][value="3"]');
        path3.checked = true;
        const auto = document.querySelector('input[name="wzOptimizeMode"][value="auto"]');
        auto.checked = true;
        wzSyncModeUI();
        const answers = wzCollectAnswers();
        const ok = wzIsAutoPlan()
            && !document.getElementById("wzAutoPlanningPanel").classList.contains("hidden")
            && document.getElementById("wzPriorityPanel").classList.contains("hidden")
            && !answers.allocations
            && answers.retirement_age === wzInt("wzRetirement", 65);
        document.querySelector('input[name="wzPath"][value="1"]').checked = true;
        wzSyncModeUI();
        return ok;
    });
    check("wiek ZUS: pole jest w kroku ZUS i OFE", () => {
        const field = document.getElementById("wzRetirement");
        return field?.closest(".wz-step")?.dataset.stepId === "zus";
    });
    check("ROI: brak powtarzanej notatki o domyślnej wartości", () => {
        wzShowStep("kapital");
        const row = document.querySelector('#wzSafeList .wz-cap-row[data-account="deposit"]');
        return Boolean(row)
            && !row.querySelector(".wz-cap-roi-note")
            && Boolean(row.querySelector(".wz-cap-roi-reset"));
    });
    check("ROI: podpowiedź w .tip definiuje pojęcie, bez natywnego title", () => {
        const row = document.querySelector('#wzSafeList .wz-cap-row[data-account="deposit"]');
        const input = row?.querySelector(".wz-cap-roi");
        const tip = row?.querySelector(".wz-field-label-row .tip .tooltip");
        return Boolean(input) && !input.title
            && /średnioroczny zwrot/.test(tip?.textContent || "");
    });
    check("loader: modal bez spinnera, z paskiem postępu", () => {
        wzShowLoader(true);
        const dialog = document.querySelector("#hintLoaderDialog[open]");
        const loader = dialog?.querySelector("[data-hint-loader]");
        const ok = Boolean(loader)
            && !loader.querySelector(".spinner")
            && Boolean(loader.querySelector(".progress"));
        wzShowLoader(false);
        document.getElementById("wzResult")?.classList.remove("hidden");
        return ok && !document.querySelector("#hintLoaderDialog[open]");
    });
    check("loader: pierwszy tip jest neutralny", () => {
        HintLoader.reset(HintLoader.TIPS);
        const first = HintLoader.nextTip(HintLoader.TIPS, WZ_PLAN_LOADER_OPENING_TIPS);
        return WZ_PLAN_LOADER_OPENING_TIPS.includes(first);
    });
    check("wynik: odpowiedź, plan i szczegóły renderują się", () => {
        wzPlan = {
            path: 1,
            input: {
                gender: "m",
                stages: [
                    { stage_type: "accumulation", name: "Akumulacja", start_age: 35, end_age: 55, accounts: { broker: {} } },
                    { stage_type: "withdrawal", name: "Brydż", start_age: 55, end_age: 65, accounts: { broker: {} } },
                    { stage_type: "withdrawal", name: "Emerytura ZUS", start_age: 65, end_age: 100, accounts: { zus: {} } },
                ],
            },
            summary: {
                min_monthly: 5000,
                avg_monthly: 5500,
                max_monthly: 6000,
                min_monthly_portfolio: 4100,
                avg_monthly_portfolio: 4700,
                total_withdrawn: 600000,
                total_withdrawn_private: 600000,
                payout_years: 11,
                peak_wealth: 1000000,
                final_wealth_net: 12,
                initial_capital: 0,
                total_user_contributions: 480000,
                private_multiple: 1.5,
                tax_efficiency: 98,
                total_tax: 10000,
                end_age: 65,
            },
            projection: {
                met: true,
                min_monthly: 5000,
                mean_monthly: 5500,
                peak_wealth: 1200000,
                final_wealth: 0,
                final_wealth_net: 0,
                target_monthly: null,
                total_withdrawn: 600000,
                ikze_refund_total: 5000,
                ikze_refund_allocations: { broker: 5000 },
                early_return_total: 0,
                withdrawal_policy: "defer_tier",
                stage_metrics: [
                    { name: "Akumulacja", start_age: 35, end_age: 55, monthly: 2000 },
                    { name: "Brydż", start_age: 55, end_age: 65, monthly: 5000 },
                ],
                phase_metrics: [
                    { name: "Akumulacja", cashflow: "contribution", start_age: 35, end_age: 55, monthly: 2000, portfolio_monthly: 0, zus_monthly: 0 },
                    { name: "Brydż", cashflow: "payout", start_age: 55, end_age: 65, monthly: 5000, portfolio_monthly: 5000, zus_monthly: 0 },
                ],
                accumulation_phases: [{
                    account: "broker",
                    start_age: 35,
                    end_age: 55,
                    stage_name: "Akumulacja",
                    monthly_contribution: 2000,
                    annual_contribution: 24000,
                    total_contributions: 480000,
                    starting_balance: 0,
                    ending_balance: 1000000,
                    growth: 520000,
                }],
                capital_transfers: [{
                    age: 55,
                    from_account: "ikze",
                    to_account: "broker",
                    amount: 50000,
                    kind: "early_ikze_return",
                }],
                account_phases: [{
                    account: "broker",
                    accumulation_start_age: 35,
                    start_age: 55,
                    last_age: 65,
                    years: 11,
                    months: 132,
                    starting_balance: 1000000,
                    ending_balance: 0,
                    total_net: 600000,
                    avg_monthly_net: 5000,
                    min_monthly_net: 5000,
                    max_monthly_net: 5000,
                    total_tax: 10000,
                    total_health: 0,
                    lump_tax: 0,
                }],
                chart: (() => {
                    const ages = Array.from({ length: 31 }, (_, index) => 35 + index);
                    return {
                        ages,
                        withdrawals_net: {
                            broker: ages.map((age) => (age >= 55 ? 50000 : 0)),
                        },
                        balances: {
                            broker: ages.map((age) => Math.max(0, 1000000 - Math.max(0, age - 55) * 100000)),
                        },
                    };
                })(),
                warnings: [],
            },
            solved: { feasible: true, retire_early_age: 55 },
            scenarios: {},
            scenario_inputs: {},
            scenario_projections: {},
            scenario_solved: {},
        };
        wzSelectedScenario = "base";
        wzRenderResult(wzPlan);
        return document.getElementById("wzHeroAnswer").textContent.includes("5")
            && document.querySelectorAll("#wzMetrics .ig-grid .ig-tile").length === 4
            && document.querySelectorAll("#wzTimeline .wz-timeline-segment").length === 2
            && document.querySelectorAll("#wzFlowsGantt .wz-gantt-row").length >= 3
            && Boolean(document.querySelector("#wzFlowsGantt .wz-gantt-transfer"))
            && document.getElementById("wzPolicyTipText").textContent.includes("najpierw konta dostępne");
    });
    check("założenia: mini hero i chipy za odpowiedzią", () => {
        const path3 = document.querySelector('input[name="wzPath"][value="3"]');
        const path1 = document.querySelector('input[name="wzPath"][value="1"]');
        path3.checked = true;
        document.getElementById("wzSavings").value = "2000";
        document.getElementById("wzTarget").value = "6000";
        wzPlan = { ...wzPlan, path: 3 };
        wzRenderResult(wzPlan);
        const root = document.querySelector("[data-results-root]");
        const card = root.querySelector('[data-results-section="assumptions"]');
        const section = card?.querySelector(".wz-assumptions");
        const hero = root.querySelector('[data-results-section="hero"]');
        const metrics = root.querySelector('[data-results-section="metrics"]');
        const chips = section ? [...section.querySelectorAll(".wz-assumption-chips li")]
            .map((el) => el.textContent) : [];
        const ok = card?.classList.contains("wz-result-card")
            && hero.nextElementSibling === card
            && card.nextElementSibling === metrics
            && section.getAttribute("aria-labelledby") === "wzAssumptionsTitle"
            && Boolean(section.querySelector(".wz-assumptions-meta > .wz-assumptions-actions #wzQuickToggle"))
            && !section.querySelector(".wz-assumptions-title-row")
            && chips.length === 2
            && chips.some((text) => text.includes("Teraz odkładasz") && text.includes("2000"))
            && chips.some((text) => text.includes("Na FIRE potrzebujesz") && text.includes("6000"))
            && section.querySelector("#wzQuickPanel").hidden
            && section.querySelector("#wzQuickToggle").getAttribute("aria-expanded") === "false";
        path1.checked = true;
        return ok;
    });
    check("założenia: panel, suwak, walidacja i brak pól w stanie", () => {
        const path3 = document.querySelector('input[name="wzPath"][value="3"]');
        path3.checked = true;
        document.getElementById("wzSavings").value = "2000";
        document.getElementById("wzTarget").value = "6000";
        wzPlan = { ...wzPlan, path: 3 };
        wzRenderResult(wzPlan);
        const section = document.querySelector(".wz-assumptions");
        const toggle = section.querySelector("#wzQuickToggle");
        toggle.click();
        const panel = section.querySelector("#wzQuickPanel");
        const targetNumber = section.querySelector('[data-wzq-number="target"]');
        const targetRange = section.querySelector('[data-wzq-range="target"]');
        const submit = section.querySelector("#wzQuickSubmit");
        const opened = !panel.hidden
            && toggle.getAttribute("aria-expanded") === "true"
            && document.activeElement === section.querySelector('[data-wzq-number="savings"]')
            && submit.disabled;
        targetRange.value = "5000";
        targetRange.dispatchEvent(new window.Event("input", { bubbles: true }));
        const synced = targetNumber.value === "5000" && !submit.disabled;
        targetNumber.value = "300";
        targetNumber.dispatchEvent(new window.Event("input", { bubbles: true }));
        panel.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
        const errorText = section.querySelector('[data-wzq-error="target"]').textContent;
        const canonicalTarget = document.getElementById("wzTarget").value;
        const collected = wzCollectFormState();
        const noQuickFields = !collected.some((f) => String(f.id || "").startsWith("wzQuick"));
        section.querySelector("#wzQuickCancel").click();
        const closed = panel.hidden
            && toggle.getAttribute("aria-expanded") === "false"
            && document.activeElement === toggle;
        document.querySelector('input[name="wzPath"][value="1"]').checked = true;
        return opened && synced && errorText.includes("co najmniej 500")
            && canonicalTarget === "6000" && noQuickFields && closed;
    });
    check("założenia: ręczny podział przeżywa szybkie przeliczenie", () => {
        const path1 = document.querySelector('input[name="wzPath"][value="1"]');
        path1.checked = true;
        const manualMode = document.querySelector('input[name="wzOptimizeMode"][value="manual"]');
        const autoMode = document.querySelector('input[name="wzOptimizeMode"][value="auto"]');
        manualMode.checked = true;
        wzAllocationMode = "manual";
        wzSuggested = { pool_monthly: 2000, allocations: { broker: 100 } };
        wzManualAllocations = { broker: 100 };
        document.getElementById("wzSavings").value = "2000";
        document.getElementById("wzRe").value = "55";
        const body = wzQuickBody({ savings: 3000, age: 55 });
        const bodyOk = body.path === 1
            && body.answers.savings === 3000
            && body.answers.allocations?.broker === 100;
        wzQuickCommitted = { savings: 2000, age: 55 };
        wzQuickApplyCanonical({ savings: 3000, age: 55 });
        const preserved = Boolean(wzSuggested)
            && wzSuggested.pool_monthly === 3000
            && document.getElementById("wzSavings").value === "3000";
        document.getElementById("wzSavings").value = "2000";
        document.getElementById("wzRe").value = "55";
        wzSuggested = null;
        wzManualAllocations = null;
        wzAllocationMode = "auto";
        autoMode.checked = true;
        wzSyncModeUI();
        return bodyOk && preserved;
    });
    check("test krachu: plan z krachem dociągany w tle, wybór w trakcie pokazuje loader", () => {
        const basePlan = wzPlan;
        const scenario = { label: "Realne", feasible: true, payout_monthly: 5000, peak_wealth: 1, crash_test: null };
        wzPlan = { ...basePlan, path: 1, scenarios: { base: scenario } };
        wzPlanSignature = "sig-crash";
        // Dociąganie z wcześniejszych sprawdzeń wciąż „w locie” (harness jest synchroniczny).
        wzCrashSeq += 1;
        wzCrashPending = false;
        wzCrashError = "";
        wzPlanBodyCache = { path: 1, optimize: false, answers: { age_now: 35 } };
        const calls = [];
        const originalFetch = window.fetch;
        window.fetch = (url, options) => {
            calls.push({ url: String(url), body: options?.body ? JSON.parse(options.body) : null });
            return new Promise(() => {});
        };
        let ok = false;
        try {
            wzRenderResult(wzPlan);
            const root = document.querySelector("[data-results-root]");
            const crashCalls = () => calls.filter((call) => call.body?.answers?.crash_at_fire);
            const background = crashCalls().length === 1
                && crashCalls()[0].body.scenarios === true
                && !root.classList.contains("is-waiting")
                && !document.querySelector("[data-results-waiting]");
            document.querySelector('#wzScenariosBox [data-crash-mode="on"]')
                .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
            const on = document.querySelector('#wzScenariosBox [data-crash-mode="on"]');
            const waiting = wzCrashMode
                && on.getAttribute("aria-pressed") === "true"
                && root.classList.contains("is-waiting")
                && !document.querySelector("[data-results-waiting]")
                && Boolean(document.querySelector(
                    "#hintLoaderDialog[open] [data-hint-loader] .wz-loader-tip-text"
                ))
                && crashCalls().length === 1;
            // Wynik z tła bez krachu na ekranie: tylko ikona w kafelku, bez przerysowania paska.
            document.querySelector('#wzScenariosBox [data-crash-mode="off"]')
                .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
            const offButton = document.querySelector('#wzScenariosBox [data-crash-mode="off"]');
            wzCrashPlan = { ...wzPlan, scenarios: { base: { ...scenario, feasible: false } } };
            wzSyncCrashWarn(wzPlan);
            const synced = offButton.isConnected
                && Boolean(document.querySelector('#wzScenariosBox [data-crash-mode="on"] .wz-pick-warn'))
                && !root.classList.contains("is-waiting")
                && !document.querySelector("#hintLoaderDialog[open]");
            ok = Boolean(wzPlan) && background && waiting && synced;
        } finally {
            window.fetch = originalFetch;
            wzCrashMode = false;
            wzCrashPending = false;
            wzCrashPlan = null;
            wzCrashSeq += 1;
            wzPlan = basePlan;
        }
        return ok;
    });
    check("kluczowe liczby: infografika z gotowych wartości summary i wykresu", () => {
        wzRenderResult(wzPlan);
        const tile = (kind) => document.querySelector("#wzMetrics .ig-tile.is-" + kind)?.textContent || "";
        const budget = tile("budget");
        const columns = document.querySelectorAll("#wzMetrics .ig-tile.is-budget .ig-col").length;
        return budget.includes("5500")
            && budget.includes("od 5000")
            && budget.includes("6000")
            && columns === 11
            && tile("balance").includes("×1,5")
            // Kilkanaście złotych na koniec to szum, nie zapas.
            && tile("wealth").includes("≈ 0 zł")
            && tile("tax").includes("98%")
            // Bez wypłat z ZUS nie ma kafla źródeł wypłat.
            && !document.querySelector("#wzMetrics .ig-tile.is-sources");
    });
    check("nagłówek: źródła budżetu tylko te, które są w planie", () => {
        const real = (start, accounts, extra = {}) => ({ stage_type: "withdrawal", start_age: start, accounts, ...extra });
        const full = ResultsSummary.incomeSourcesText({ stages: [real(55, { broker: {} })] });
        const withZus = ResultsSummary.incomeSourcesText({ stages: [real(55, { broker: {} }), real(65, { zus: {} })] });
        const barista = ResultsSummary.incomeSourcesText({
            stages: [real(50, { broker: {} }, { part_time_net_monthly: 2000 }), real(65, { zus: {} })],
        });
        return full === "z portfela"
            && withZus === "z portfela i ZUS"
            && barista === "z portfela, ZUS i pracy na część etatu";
    });
    check("kluczowe liczby: zobowiązania na osi wieku i wcześniejszy zwrot IKZE", () => {
        const host = document.createElement("div");
        host.innerHTML = ResultsMetrics.infographicHtml({
            input: {
                obligations: [
                    { name: "Alimenty", monthly: 1200, start_age: 40, end_age: 50, redirect_to_savings: true },
                    { name: "Kredyt", monthly: 300, start_age: 40, end_age: 55, redirect_to_savings: false },
                ],
                stages: [
                    { stage_type: "withdrawal", start_age: 48, end_age: 100, accounts: { broker: {} } },
                ],
            },
            projection: {
                early_return_total: 11304,
                early_return_tax_total: 1000,
                early_return_age: 45,
                early_return_allocations: { ike: 11304 },
            },
            summary: { start_age: 35, end_age: 75 },
        });
        const obligations = host.querySelector(".ig-tile.is-obligations");
        const early = host.querySelector(".ig-tile.is-early-ikze");
        const earlyText = (early?.textContent || "").replace(/\\s/g, "");
        const bars = [...(obligations?.querySelectorAll(".ig-oblig-bar") || [])];
        return Boolean(obligations && early)
            && obligations.textContent.includes("1500")
            && obligations.textContent.includes("Alimenty")
            && obligations.textContent.includes("Kredyt")
            && obligations.textContent.includes("od 40 do 50 r.ż.")
            && obligations.textContent.includes("35 lat")
            && obligations.textContent.includes("75 lat")
            && obligations.querySelectorAll(".ig-oblig-row").length === 2
            && bars.length === 2
            && parseFloat(bars[0].style.left) === 12.5
            && parseFloat(bars[0].style.width) === 25
            && early.querySelector(".ig-transfer")
            && early.querySelectorAll(".ig-transfer .ig-node").length === 2
            && earlyText.includes("11304")
            && earlyText.includes("IKZE")
            && earlyText.includes("IKE");
    });
    check("rok po roku: wiersz po horyzoncie pokazuje sam ZUS", () => {
        const row = ResultsTable.postHorizonFor(
            {
                max_age: 80,
                stages: [
                    { stage_type: "withdrawal", start_age: 65, end_age: 100, accounts: { zus: {} } },
                ],
            },
            {
                summary: {
                    has_pension: true,
                    end_age: 80,
                    zus_monthly: 1841.69,
                },
            }
        );
        const beyond = ResultsTable.postHorizonFor(
            {
                max_age: 100,
                stages: [
                    { stage_type: "withdrawal", start_age: 65, end_age: 100, accounts: { zus: {} } },
                ],
            },
            {
                summary: {
                    has_pension: true,
                    end_age: 100,
                    zus_monthly: 1841.69,
                },
            }
        );
        return Boolean(row)
            && row.ageLabel === "81+"
            && row.stageName.includes("Tylko ZUS")
            && Math.round(row.monthly) === 1842
            && Math.round(row.annual) === 22100
            && beyond == null;
    });
    check("rok po roku: po horyzoncie z aktywnym zobowiązaniem budżet to —", () => {
        const host = document.createElement("div");
        document.body.appendChild(host);
        window.ResultsTable.render(host, {
            input: {
                obligations: [{ monthly: 1000, start_age: 42, end_age: 50 }],
                stages: [
                    { stage_type: "withdrawal", start_age: 65, end_age: 100, accounts: { zus: {} } },
                ],
            },
            result: {
                summary: { end_age: 41, has_pension: true, zus_monthly: 1900 },
                accounts: ["zus"],
                account_labels: { zus: "ZUS" },
                years: [
                    {
                        age: 41,
                        stage_name: "Realizacja",
                        balances: {},
                        ending_balances: {},
                        private_wealth: 0,
                        annual_withdrawal: 24000,
                        monthly_withdrawal: 2000,
                        lifestyle_monthly: 2000,
                        tax_paid: 0,
                    },
                ],
            },
            embedded: true,
            postHorizon: {
                ageLabel: "42+",
                stageName: "Tylko ZUS",
                monthly: 1900,
                annual: 22800,
                title: "test",
            },
        });
        const post = host.querySelector("tr.post-horizon");
        const cell = post?.querySelector('td[data-col="lifestyle"]');
        return Boolean(post && cell) && cell.textContent.trim() === "—";
    });
    check("rok po roku: kluczowe kolumny są pierwsze i miesięczna wypłata jest wyróżniona", () => {
        const host = document.createElement("div");
        document.body.appendChild(host);
        window.ResultsTable.render(host, {
            result: {
                accounts: ["ike"],
                account_labels: { ike: "IKE" },
                years: [
                    {
                        age: 40,
                        stage_name: "Akumulacja",
                        balances: { ike: 1000, zus: 200 },
                        ending_balances: { ike: 1100, zus: 300, "zus:ofe": 150 },
                        private_wealth: 1100,
                        annual_withdrawal: 0,
                        monthly_withdrawal: 0,
                        tax_paid: 0,
                    },
                    {
                        age: 41,
                        stage_name: "Realizacja",
                        balances: { ike: 900, zus: 200 },
                        ending_balances: { ike: 800, zus: 250 },
                        private_wealth: 800,
                        annual_withdrawal: 60000,
                        monthly_withdrawal: 5000,
                        tax_paid: 100,
                    },
                ],
            },
            embedded: true,
            postHorizon: {
                ageLabel: "42+",
                stageName: "Tylko ZUS",
                monthly: 2000,
                annual: 24000,
                title: "test",
            },
        });
        const headers = [...host.querySelectorAll("thead th")].map((th) => th.textContent.trim());
        const rows = [...host.querySelectorAll("tbody tr")];
        const firstRow = rows[0];
        const secondRow = rows[1];
        const monthlyCell = firstRow?.querySelector("td.col-monthly");
        const monthlyHeader = host.querySelector("th.col-monthly");
        const post = host.querySelector("tr.post-horizon");
        const text = (row, col) => (row?.querySelector('td[data-col="' + col + '"]')?.textContent || "")
            .replace(/\\s+/g, " ")
            .trim();
        const ok = headers.slice(0, 6).join("|")
                === "Wiek|Etap|Wypłata mies.|Majątek|Wypłata roczna|Podatek"
            && Boolean(monthlyCell)
            && Boolean(monthlyHeader)
            && firstRow.querySelectorAll("td")[2] === monthlyCell
            && Boolean(post?.querySelector("td.col-monthly"))
            && post?.dataset.keep === "true"
            && !firstRow.querySelector("strong")
            // Salda z ending_balances; majątek z private_wealth (API, bez ZUS).
            && text(firstRow, "ike").startsWith("1100")
            && text(secondRow, "ike").startsWith("800")
            && text(firstRow, "wealth").startsWith("1100")
            && text(secondRow, "wealth").startsWith("800")
            && headers.includes("ZUS (kapitał)")
            && text(firstRow, "zus").startsWith("450")
            && text(post, "wealth") === "—"
            && !host.textContent.includes("prywatnego majątku plan dalej nie liczy")
            && document.getElementById("wzYearTable")?.previousElementSibling
                ?.querySelector(".tooltip")?.textContent
                .includes("prywatnego majątku plan dalej nie liczy");
        host.remove();
        return ok;
    });
    check("wynik: hero nie dubluje liczby lat do FIRE", () => {
        const hero = wzHeroData({
            path: 3,
            input: { age_now: 40 },
            projection: { met: true, target_monthly: 6000 },
            solved: { feasible: true, retire_early_age: 61 },
            scenarios: {},
        });
        return hero.headline.includes("W wieku 61 lat")
            && hero.headline.includes("za 21 lat")
            && !hero.headline.includes("21 21");
    });
    check("wynik: scenariusze są osobną sekcją pod hero", () => {
        const hero = document.getElementById("wzHeroAnswer");
        const scenarios = document.getElementById("wzScenariosSection");
        const warnings = document.getElementById("wzWarnings");
        const heroCard = hero?.closest(".wz-result-card");
        const scenarioCard = scenarios?.closest(".wz-result-card");
        return Boolean(heroCard && scenarioCard)
            && heroCard !== scenarioCard
            && warnings?.closest(".wz-result-card") === heroCard
            && Boolean(scenarios.querySelector("#wzScenariosBox"));
    });
    check("scenariusze: przyciski bez liczb, nieosiągalny ma ikonę ostrzeżenia", () => {
        wzRenderScenarios({
            path: 1,
            scenarios: {
                conservative: { feasible: false, label: "Kryzys / bessa", payout_monthly: 3000 },
                base: { feasible: true, label: "Realne / bazowe", payout_monthly: 5000 },
                optimistic: { feasible: true, label: "Hossa / optymistyczne", payout_monthly: 8000 },
            },
        });
        const buttons = [...document.querySelectorAll("#wzScenariosBox [data-scenario]")];
        const ok = buttons.length === 3
            && buttons[0].textContent.includes("Bessa")
            && Boolean(buttons[0].querySelector(".wz-pick-warn"))
            && !buttons[1].querySelector(".wz-pick-warn")
            && !document.querySelector("#wzScenariosBox").textContent.includes("5000")
            && document.querySelectorAll("#wzScenariosBox [data-crash-mode]").length === 2;
        if (wzPlan) wzRenderScenarios(wzPlan);
        return ok;
    });
    check("wynik: tabela przepływów pod ganttem i domyślnie zwinięta", () => {
        const details = document.getElementById("wzFlowsTableDetails");
        return Boolean(details)
            && details.tagName === "DETAILS"
            && !details.open
            && Boolean(details.closest("#wzFlowsWrap"))
            && Boolean(details.querySelector("#wzAccountFlows"))
            && details.querySelectorAll(".wz-phase-badge").length > 0
            && document.querySelectorAll("#wzAccumulationFlows tbody tr").length > 0
            && document.querySelectorAll("#wzTransferFlows tbody tr").length > 0;
    });
    check("wynik: kamienie milowe domyślnie widoczne", () => {
        const toggle = document.getElementById("wzChartMilestonesToggle");
        const labels = document.querySelectorAll(".wz-chart-milestone");
        const lines = document.querySelectorAll(".wz-chart-milestone-line");
        return Boolean(toggle)
            && !toggle.classList.contains("hidden")
            && toggle.getAttribute("aria-pressed") === "true"
            && toggle.textContent.includes("Ukryj kamienie milowe")
            && labels.length > 0
            && lines.length === labels.length;
    });
    check("wynik: wyłączenie chowa adnotacje", () => {
        const toggle = document.getElementById("wzChartMilestonesToggle");
        toggle.click();
        return toggle.getAttribute("aria-pressed") === "false"
            && toggle.textContent.includes("Pokaż kamienie milowe")
            && document.querySelectorAll(".wz-chart-milestone").length === 0
            && document.querySelectorAll(".wz-chart-milestone-line").length === 0
            && document.getElementById("wzChartMilestoneTip").classList.contains("hidden");
    });
    check("wynik: ponowne włączenie pokazuje adnotacje na obu wykresach", () => {
        const toggle = document.getElementById("wzChartMilestonesToggle");
        toggle.click();
        const labels = document.querySelectorAll(".wz-chart-milestone");
        const lines = document.querySelectorAll(".wz-chart-milestone-line");
        return toggle.getAttribute("aria-pressed") === "true"
            && toggle.textContent.includes("Ukryj kamienie milowe")
            && labels.length > 0
            && lines.length === labels.length
            && document.querySelectorAll(".wz-chart-milestone-line.is-active").length === 0;
    });
    check("wynik: kliknięcie kamienia pokazuje opis w popoverze", () => {
        const labels = [...document.querySelectorAll(".wz-chart-milestone")];
        const tip = document.getElementById("wzChartMilestoneTip");
        const body = document.getElementById("wzChartMilestoneTipBody");
        if (labels.length < 2 || !tip || !body) return false;
        labels[0].click();
        const first = !tip.classList.contains("hidden")
            && body.textContent.trim().length > 0
            && labels[0].getAttribute("aria-expanded") === "true"
            && document.querySelectorAll(".wz-chart-milestone.is-active").length === 2;
        labels[1].click();
        const second = !tip.classList.contains("hidden")
            && labels[1].getAttribute("aria-expanded") === "true"
            && labels[0].getAttribute("aria-expanded") === "false"
            && document.querySelectorAll(".wz-chart-milestone.is-active").length === 2;
        labels[1].click();
        const off = tip.classList.contains("hidden")
            && document.querySelectorAll(".wz-chart-milestone.is-active").length === 0;
        return first && second && off;
    });
    check("adnotacja ZUS bierze etap realizacji, nie akumulacji", () => {
        const input = {
            gender: "m",
            max_age: 99,
            stages: [
                { stage_type: "accumulation", start_age: 40, end_age: 55, accounts: { zus: {} } },
                { stage_type: "withdrawal", start_age: 65, end_age: 100, accounts: { zus: {} } },
            ],
        };
        const projection = {
            chart: { ages: Array.from({ length: 61 }, (_, index) => 40 + index) },
            early_return_total: 0,
        };
        const zus = ResultsCharts.annotationsFor(input, projection)
            .find((annotation) => annotation.kind === "zus");
        return Boolean(zus)
            && zus.age === 65
            && zus.text.includes("65")
            && !zus.text.includes("40 r.ż.");
    });
    check("adnotacja zobowiązania po FIRE zależy od trybu", () => {
        const input = {
            stages: [
                { stage_type: "withdrawal", start_age: 55, end_age: 65, accounts: { broker: {} } },
            ],
            obligations: [
                { name: "Kredyt", monthly: 2000, start_age: 55, end_age: 60, redirect_to_savings: true },
            ],
        };
        const projection = {
            chart: { ages: Array.from({ length: 61 }, (_, index) => 40 + index) },
            early_return_total: 0,
        };
        const wizard = ResultsCharts.annotationsFor(input, projection, "wizard")
            .find((item) => item.kind === "obligation");
        const simulator = ResultsCharts.annotationsFor(input, projection, "simulator")
            .find((item) => item.kind === "obligation");
        return Boolean(wizard && simulator)
            && wizard.text.includes("wraca do poziomu budżetu")
            && !wizard.text.includes("Uwalnia")
            && simulator.text.includes("nie spada sama")
            && !simulator.text.includes("pozostaje na poziomie celu");
    });
    check("adnotacja zobowiązania na FIRE nie obiecuje spadku wypłaty", () => {
        const input = {
            stages: [
                { stage_type: "withdrawal", start_age: 55, end_age: 65, accounts: { broker: {} } },
            ],
            obligations: [
                { name: "Kredyt", monthly: 2000, start_age: 55, end_age: 55, redirect_to_savings: true },
            ],
        };
        const projection = {
            chart: { ages: Array.from({ length: 61 }, (_, index) => 40 + index) },
            early_return_total: 0,
        };
        const annotation = ResultsCharts.annotationsFor(input, projection, "wizard")
            .find((item) => item.kind === "obligation");
        return Boolean(annotation)
            && annotation.text.includes("To wiek FIRE")
            && !annotation.text.includes("Uwalnia");
    });
    check("adnotacja FIRE w Baricie używa pełnego FIRE, nie części etatu", () => {
        const input = {
            stages: [
                { stage_type: "withdrawal", start_age: 45, end_age: 48, part_time_net_monthly: 5000, accounts: { broker: {} } },
                { stage_type: "withdrawal", start_age: 48, end_age: 50, part_time_net_monthly: 5000, accounts: { broker: {} } },
                { stage_type: "withdrawal", start_age: 55, end_age: 65, accounts: { broker: {} } },
            ],
            obligations: [
                { name: "Przed FIRE", monthly: 1000, start_age: 45, end_age: 50, redirect_to_savings: false },
                { name: "Na FIRE", monthly: 1000, start_age: 50, end_age: 55, redirect_to_savings: false },
            ],
        };
        const projection = {
            chart: { ages: Array.from({ length: 61 }, (_, index) => 40 + index) },
            early_return_total: 0,
        };
        const annotations = ResultsCharts.annotationsFor(input, projection, "wizard")
            .filter((item) => item.kind === "obligation");
        const before = annotations.find((item) => item.age === 50);
        const atFire = annotations.find((item) => item.age === 55);
        return Boolean(before && atFire)
            && before.text.includes("Uwalnia")
            && atFire.text.includes("To wiek FIRE");
    });
    check("wykres: zdarzenia jako kamienie milowe z krótką etykietą", () => {
        const input = {
            stages: [{ stage_type: "withdrawal", start_age: 45, end_age: 90, accounts: { broker: {} } }],
            events: [
                { kind: "market", name: "Krach", age: 45, change: -0.3, recovery_years: 5 },
                { kind: "cash", name: "Leczenie za granicą i rehabilitacja", age: 60, amount: -100000 },
            ],
        };
        const projection = { chart: { ages: Array.from({ length: 46 }, (_, index) => 45 + index) } };
        const events = ResultsCharts.annotationsFor(input, projection, "simulator")
            .filter((item) => item.kind === "event");
        return events.length === 2
            && events[0].short === "Krach −30%"
            && events[0].text.includes("5 lat")
            && events[1].short.startsWith("Leczenie za g…")
            && events[1].short.includes("−100 tys.")
            && events[1].label === "Leczenie za granicą i rehabilitacja"
            && events[0].id !== events[1].id;
    });
    check("wynik: wykresy wypłat i kapitału renderują się", () => {
        return Boolean(document.querySelector("#wzWithdrawalsChart svg"))
            && Boolean(document.querySelector("#wzCapitalChart svg"))
            && document.querySelectorAll("#wzWithdrawalsLegend .wz-chart-legend-item").length > 0
            && document.querySelectorAll("#wzCapitalLegend .wz-chart-legend-item").length > 0;
    });
    check("wynik: wykresy mają czytelne etykiety osi Y", () => {
        const axisLabels = (id) => [...document.querySelectorAll("#" + id + " .wz-chart-axis-y")]
            .map((el) => el.textContent);
        const withdrawals = axisLabels("wzWithdrawalsChart");
        const capital = axisLabels("wzCapitalChart");
        return withdrawals.length > 0
            && new Set(withdrawals).size === withdrawals.length
            && !withdrawals.some((label) => label.includes("tys."))
            && capital.length > 0
            && new Set(capital).size === capital.length
            && document.querySelector("#wzCapitalChart .wz-chart-unit")
                ?.textContent.includes("tys. zł");
    });
    check("wynik: wykresy pokazują kluczowe wartości", () => {
        const capitalLabel = document.querySelector("#wzCapitalChart .wz-chart-reference-label");
        const peakDot = document.querySelector("#wzCapitalChart .wz-chart-reference-dot");
        const refs = ResultsCharts.references({
            kind: "withdrawals",
            ages: [40, 41],
            totals: [5000, 6000],
            references: { avgMonthly: 5500, minMonthly: 5000 },
        });
        return Boolean(capitalLabel)
            && capitalLabel.textContent.includes("szczyt")
            && Boolean(peakDot)
            && refs.some((ref) => ref.key === "avg")
            && refs.some((ref) => ref.key === "min");
    });
    check("wykres: prawdziwe zero portfela nie jest traktowane jak brak danych", () => {
        const values = ResultsCharts.referenceValues(
            { avg_monthly_portfolio: 0, min_monthly_portfolio: 0 },
            { peak_wealth: 0 }
        );
        const refs = ResultsCharts.references({
            kind: "withdrawals",
            ages: [40, 41],
            totals: [0, 0],
            references: values,
        });
        return values.minMonthly === 0
            && values.avgMonthly === 0
            && refs.some((ref) => ref.key === "min" && ref.value === 0);
    });
    check("wynik: rekomendacja optymalizatora tylko przy poprawie", () => {
        const optimization = {
            objective: "payout",
            baseline: { zus_start_age: 65, allocations: { ike: 100 }, payout_monthly: 4000 },
            recommended: { zus_start_age: 67, allocations: { ike: 60, ikze: 40 }, payout_monthly: 4210 },
        };
        const better = wzPlanWhyHtml({ optimization });
        const same = wzPlanWhyHtml({
            optimization: { ...optimization, recommended: { ...optimization.baseline } },
        });
        return better.includes("ZUS od 67 zamiast 65")
            && better.includes("+210 zł/mies.")
            && same === ""
            && wzPlanWhyHtml({ path: 2 }) === "";
    });
    check("cel: UI odrzuca 499 zł i akceptuje 500 zł", () => {
        const path2 = document.querySelector('input[name="wzPath"][value="2"]');
        const target = document.getElementById("wzTarget");
        path2.checked = true;
        target.value = "499";
        const rejected = wzValidateStep("sabbatical") === false;
        target.value = "500";
        const accepted = wzValidateStep("sabbatical") === true;
        document.querySelector('input[name="wzPath"][value="1"]').checked = true;
        return rejected && accepted;
    });
    check("przekierowanie: Coast liczy akumulację do pełnego FIRE, Barista do części etatu", () => {
        const list = document.getElementById("wzObligationsList");
        const row = document.createElement("div");
        row.className = "obligation-row";
        row.innerHTML = '<input class="obligation-end" value="50">'
            + '<div class="obligation-redirect"><p class="obligation-redirect-hint"></p></div>'
            + '<p class="obligation-redirect-note hidden"></p>';
        list.appendChild(row);
        document.getElementById("wzSemiAge").value = "45";
        document.getElementById("wzRe").value = "55";
        const style = (value) => {
            const input = document.querySelector('input[name="wzFireStyle"][value="' + value + '"]');
            input.checked = true;
            wzSyncObligationRedirects();
            return !row.querySelector(".obligation-redirect").classList.contains("hidden");
        };
        const coastVisible = style("coast");
        const baristaVisible = style("barista");
        document.querySelector('input[name="wzFireStyle"][value="full"]').checked = true;
        row.remove();
        return coastVisible && !baristaVisible;
    });
    check("cache: stara wersja planu jest odrzucana", () => {
        localStorage.removeItem("fire.wizardState");
        localStorage.setItem("fire.wizardPlan", JSON.stringify({
            version: WIZARD_PLAN_VERSION - 1,
            plan: wzPlan,
            path: 1,
            selectedScenario: "base",
        }));
        window.history.replaceState({}, "", "/wizard?restore=1");
        return wzRestoreIfRequested() === false;
    });
    check("restore: ?restore=1 odtwarza krok wyniku z zapisanego planu", () => {
        localStorage.removeItem("fire.wizardState");
        localStorage.setItem("fire.wizardPlan", JSON.stringify({
            version: WIZARD_PLAN_VERSION,
            plan: wzPlan,
            body: wzPlanBody(),
            selectedScenario: "base",
        }));
        window.history.replaceState({}, "", "/wizard?restore=1");
        const restored = wzRestoreIfRequested();
        return restored
            && !document.querySelector('.wz-step[data-step-id="wynik"]').classList.contains("hidden")
            && !document.getElementById("wzResult").classList.contains("hidden")
            && document.getElementById("wzHeroAnswer").textContent.length > 0;
    });

    check("ZUS: ostrzeżenie o pominięciu kapitału znika przy wyborze 'Znam' i wraca przy 'Nie znam'", () => {
        const warn = wzEl("wzZusWarning");
        const box = wzEl("wzZusCapBox");
        const setCap = (val) => {
            document.querySelectorAll('input[name="wzHasZusCap"]').forEach((el) => {
                el.checked = el.value === val;
            });
            wzSyncZusBox();
        };
        setCap("no");
        const visibleOnNo = !warn.classList.contains("hidden") && box.classList.contains("hidden");
        setCap("yes");
        const hiddenOnYes = warn.classList.contains("hidden") && !box.classList.contains("hidden");
        setCap("no");
        const backOnNo = !warn.classList.contains("hidden");
        setCap("no");
        return visibleOnNo && hiddenOnYes && backOnNo;
    });
    check("restore: ?restore=1 z zapisaną odpowiedzią nie wciąga NFZ z plan.input do zobowiązań", () => {
        localStorage.clear();
        document.querySelectorAll('input[name="wzHasObligations"]').forEach((el) => { el.checked = el.value === "yes"; });
        wzRenderObligations([{ name: "Kredyt", monthly: 1000, start_age: 45, end_age: 55, redirect_to_savings: false }]);
        const body = wzPlanBody();
        const nfz = { name: "Składka zdrowotna (dobrowolna)", monthly: 844.77, start_age: 50, end_age: 65, redirect_to_savings: false };
        const planObj = { path: 1, input: { stages: [], obligations: [nfz] } };
        wzStateReady = true;
        wzSaveState();
        localStorage.setItem("fire.wizardPlan", JSON.stringify({
            version: WIZARD_PLAN_VERSION, plan: planObj, body, selectedScenario: "base",
        }));
        window.history.replaceState({}, "", "/wizard?restore=1");
        const restored = wzRestoreIfRequested();
        const ob = wzGatherObligations();
        return restored && ob.length === 1 && ob[0].name === "Kredyt" && ob[0].monthly === 1000;
    });
    check("restore: bez zapisanego stanu bierze zobowiązania z body.answers, nie z plan.input", () => {
        localStorage.removeItem("fire.wizardState");
        window.history.replaceState({}, "", "/wizard?restore=1");
        const restored = wzRestoreIfRequested();
        const ob = wzGatherObligations();
        return restored && ob.length === 1 && ob[0].name === "Kredyt" && ob[0].monthly === 1000;
    });
    check("pomoc: kliknięcie linku zapisuje stan od razu", () => {
        const age = document.getElementById("wzAge");
        const previous = age.value;
        age.value = "46";
        age.dispatchEvent(new Event("input", { bubbles: true }));
        localStorage.removeItem("fire.wizardState");
        const prevent = (event) => event.preventDefault();
        document.addEventListener("click", prevent, { once: true });
        const link = document.getElementById("wzHelpBtn");
        link?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
        clearTimeout(wzStateTimer);
        const saved = JSON.parse(localStorage.getItem("fire.wizardState") || "null");
        age.value = previous;
        return Boolean(link)
            && link.getAttribute("href") === "/help?from=wizard"
            && (saved?.fields || []).some((field) => field.id === "wzAge" && field.value === "46");
    });
    check("onboarding: nie pokazuje się przy zapisanym planie", () => {
        const panel = document.getElementById("wzOnboarding");
        localStorage.removeItem(WZ_ONBOARDING_KEY);
        panel?.classList.remove("hidden");
        wzShowOnboardingIfNeeded(true, false);
        const hiddenForSaved = panel?.classList.contains("hidden") === true;
        panel?.classList.remove("hidden");
        wzShowOnboardingIfNeeded(false, false);
        const shownForNew = panel?.classList.contains("hidden") === false;
        return hiddenForSaved && shownForNew;
    });
    check("nowy plan z danymi: fakty zostają, decyzje wracają do domyślnych", () => {
        const setRadio = (name, value) => {
            document.querySelectorAll('input[name="' + name + '"]').forEach((el) => {
                if (el.value === value) el.checked = true;
            });
        };
        const setVal = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.value = String(value);
        };
        setRadio("wzGender", "f");
        setVal("wzAge", 33);
        setVal("wzAgeRange", 33);
        setVal("wzEtatSalary", 12345);
        setVal("wzEtatSalaryRange", 12345);
        setRadio("wzEtatPeriod", "month");
        setRadio("wzEtatSalaryMode", "gross");
        setRadio("wzHasZusCap", "yes");
        setVal("wzZusBalance", 100000);
        setRadio("wzHasOfe", "yes");
        setVal("wzOfeBalance", 20000);
        setVal("wzSavings", 1234);
        setVal("wzSavingsRange", 1234);
        setRadio("wzHasRealEstate", "yes");
        setVal("wzReValue", 400000);
        setVal("wzReRent", 2000);
        setVal("wzReLiqAge", 70);
        setRadio("wzFamilyHealth", "yes");
        setRadio("wzPath", "2");
        setVal("wzTarget", 9000);
        setRadio("wzFireStyle", "barista");
        setVal("wzSemiAge", 45);
        setVal("wzSemiNet", 3000);
        setVal("wzSemiSavings", 500);
        setVal("wzRe", 50);
        setVal("wzRetirement", 70);
        setVal("wzPlanEnd", 95);
        setVal("wzBequest", 50000);
        setRadio("wzRiskProfile", "dynamic");
        setRadio("wzPriority", "total");
        setRadio("wzOptimizeMode", "manual");
        setRadio("wzHasObligations", "yes");
        wzAllocationMode = "manual";
        wzManualAllocations = { broker: 100 };
        const savedState = {
            version: WZ_STATE_VERSION,
            savedAt: "2026-01-15T10:00:00.000Z",
            step: "wynik",
            fields: wzCollectFormState(),
            rows: [{
                account: "deposit", amount: "50000", roi: "9.9", roiEdited: true,
                name: "Moja lokata", displayName: "Moja lokata",
            }],
            obligations: [{ name: "Kredyt", monthly: 1000, start_age: 33, end_age: 40 }],
            salaryTouched: true,
            payrollRatesTouched: true,
        };
        localStorage.setItem(WZ_STATE_KEY, JSON.stringify(savedState));
        localStorage.setItem(WIZARD_PLAN_KEY, JSON.stringify({
            version: WIZARD_PLAN_VERSION,
            savedAt: "2026-01-15T10:00:00.000Z",
            plan: { input: {} },
            body: {},
            selectedScenario: "base",
        }));
        wzCopiedFrom = null;
        const previousConfig = wzAccountConfig;
        wzAccountConfig = { zus: { retirement_age_f: 60, retirement_age_m: 65 } };
        const ok = wzSeedFromSavedData();
        const expectedPlanEnd = wzPlanEndDefault("f", 33);
        const seededAnswers = wzCollectAnswers({ withAllocations: false });
        wzAccountConfig = previousConfig;
        const ageNote = document.getElementById("wzCopiedAgeNote");
        const seedNote = document.getElementById("wzSeedNote");
        const stored = JSON.parse(localStorage.getItem(WZ_STATE_KEY) || "null");
        const row = document.querySelector('#wzSafeList .wz-cap-row[data-account="deposit"]');
        const roi = row?.querySelector(".wz-cap-roi");
        const facts = wzRadio("wzGender") === "f"
            && wzInt("wzAge") === 33
            && wzNum("wzEtatSalary") === 12345
            && wzNum("wzSavings") === 1234
            && wzRadio("wzHasZusCap") === "yes"
            && wzNum("wzZusBalance") === 100000
            && wzRadio("wzHasOfe") === "yes"
            && wzNum("wzOfeBalance") === 20000
            && wzRadio("wzFamilyHealth") === "yes"
            && wzRadio("wzHasRealEstate") === "yes"
            && wzNum("wzReValue") === 400000
            && wzNum("wzReRent") === 2000;
        const decisions = wzCurrentPath() === 1
            && wzRawNumber("wzTarget") === null
            && !document.getElementById("wzTargetRange").disabled
            && document.getElementById("wzTargetRange").classList.contains("is-unset")
            && wzRadio("wzFireStyle") === "full"
            && wzNum("wzBequest") === 0
            && wzRadio("wzRiskProfile") === "balanced"
            && wzRadio("wzPriority") === "payout"
            && wzIsAutoPlan()
            && wzRadio("wzHasObligations") === "yes"
            && document.querySelectorAll("#wzObligationsList .obligation-row").length === 1
            && wzInt("wzReLiqAge") === 0
            && wzInt("wzRe") === 55
            && wzInt("wzSemiAge") === 48
            && wzNum("wzSemiNet") === 4500
            && wzNum("wzSemiSavings") === 0
            && !wzRetirementTouched
            && !wzPlanEndTouched
            && expectedPlanEnd != null
            && wzInt("wzPlanEnd") === expectedPlanEnd
            && wzAllocationMode === "auto"
            && wzManualAllocations === null
            && wzInt("wzRetirement") === 60
            && seededAnswers.retirement_age === 60
            && seededAnswers.plan_end_age === expectedPlanEnd;
        const copy = Boolean(row)
            && Number(row.querySelector(".wz-cap-amount").value) === 50000
            && row.querySelector(".wz-cap-name-display").textContent === "Moja lokata"
            && roi?.dataset.roiEdited === "false"
            && roi?.value !== "9.9";
        const meta = ok
            && seedNote && !seedNote.classList.contains("hidden")
            && seedNote.textContent.includes("15.01.2026")
            && ageNote && !ageNote.classList.contains("hidden")
            && ageNote.textContent.includes("15.01.2026")
            && stored?.copiedFrom?.at === "2026-01-15T10:00:00.000Z"
            && Boolean(stored?.savedAt)
            && localStorage.getItem(WIZARD_PLAN_KEY) === null
            && wzCurrentStep === "cel";
        const ageInput = document.getElementById("wzAge");
        ageInput.value = "34";
        ageInput.dispatchEvent(new Event("input", { bubbles: true }));
        const ageHidden = ageNote.classList.contains("hidden")
            && wzCopiedFrom?.ageEdited === true;
        return facts && decisions && copy && meta && ageHidden;
    });
    check("nowy plan z danymi: B2B oraz PPK/PPE zostają faktami", () => {
        const setRadio = (name, value) => {
            document.querySelectorAll('input[name="' + name + '"]').forEach((el) => {
                if (el.value === value) el.checked = true;
            });
        };
        const setVal = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.value = String(value);
        };
        setRadio("wzEmployment", "b2b");
        setRadio("wzB2bTaxForm", "flat");
        setRadio("wzB2bZusMode", "preferential");
        setRadio("wzB2bSickness", "yes");
        setRadio("wzB2bSalaryMode", "net");
        setVal("wzB2bSalary", 22000);
        setVal("wzB2bSalaryRange", 22000);
        setVal("wzB2bCosts", 1500);
        setVal("wzB2bCostsRange", 1500);
        setVal("wzB2bZusMonths", 12);
        setRadio("wzPpkState", "active");
        setVal("wzPpkBalance", 15000);
        setRadio("wzPpeState", "paused");
        setVal("wzPpeBalance", 8000);
        setVal("wzPpkEmployeePct", 3.5);
        localStorage.setItem(WZ_STATE_KEY, JSON.stringify({
            version: WZ_STATE_VERSION,
            savedAt: "2026-01-15T10:00:00.000Z",
            step: "b2b",
            fields: wzCollectFormState(),
            rows: [],
            obligations: [],
            salaryTouched: true,
            payrollRatesTouched: true,
        }));
        localStorage.removeItem(WIZARD_PLAN_KEY);
        wzCopiedFrom = null;
        const ok = wzSeedFromSavedData();
        const stored = JSON.parse(localStorage.getItem(WZ_STATE_KEY) || "null");
        return ok
            && wzEmployment() === "b2b"
            && wzRadio("wzB2bTaxForm") === "flat"
            && wzRadio("wzB2bZusMode") === "preferential"
            && wzRadio("wzB2bSickness") === "yes"
            && wzRadio("wzB2bSalaryMode") === "net"
            && wzNum("wzB2bSalary") === 22000
            && wzNum("wzB2bCosts") === 1500
            && wzInt("wzB2bZusMonths") === 12
            && wzRadio("wzPpkState") === "active"
            && wzNum("wzPpkBalance") === 15000
            && wzRadio("wzPpeState") === "paused"
            && wzNum("wzPpeBalance") === 8000
            && wzNum("wzPpkEmployeePct") === 3.5
            && !("salaryTouched" in (stored || {}))
            && stored?.payrollRatesTouched === true;
    });
    check("nowy plan z danymi: potwierdzenie pozwala pobrać poprzedni plan", () => {
        localStorage.setItem(WZ_STATE_KEY, JSON.stringify({
            version: WZ_STATE_VERSION,
            savedAt: "2026-01-15T10:00:00.000Z",
            step: "wynik",
            fields: wzCollectFormState(),
            rows: [],
            obligations: [],
        }));
        const input = { stages: [{ stage_type: "withdrawal", name: "Wypłaty", start_age: 60, end_age: 85, accounts: {} }], max_age: 85 };
        const stored = {
            version: WIZARD_PLAN_VERSION,
            savedAt: "2026-01-15T10:00:00.000Z",
            plan: {
                input: { stages: [] },
                scenario_inputs: { conservative: input },
                optimization: { recommended: { allocations: { broker: 100 } } },
            },
            path: 2,
            body: {
                path: 2,
                target_monthly: 8500,
                answers: { strategy: "conservative", risk_profile: "cautious", allocations: { broker: 100 } },
            },
            selectedScenario: "conservative",
        };
        localStorage.setItem(WIZARD_PLAN_KEY, JSON.stringify(stored));
        wzHideConfirmPanels();
        wzOpenSeedConfirm();
        const confirm = document.getElementById("wzSeedConfirm");
        const download = document.getElementById("wzSeedDownloadBtn");
        const text = document.getElementById("wzSeedConfirmText").textContent;
        const visible = !confirm.classList.contains("hidden")
            && !download.classList.contains("hidden")
            && text.includes("15.01.2026")
            && text.includes("usunie zapisany wynik");
        const built = wzStoredPlanPayload(stored);
        const payloadOk = Boolean(built)
            && built.payload.schema === SIM_SCHEMA
            && built.payload.source === "wizard"
            && built.payload.scenario === "conservative"
            && built.payload.meta.path === 2
            && built.payload.meta.target_monthly === 8500
            && built.payload.meta.strategy === "conservative"
            && built.payload.meta.allocation_mode === "manual"
            && built.payload.input.stages.length === 1
            && wzStoredPlanPayload({ plan: { input: null } }) === null;
        wzHideConfirmPanels();
        return visible && payloadOk;
    });
    check("nowy plan z danymi: po odświeżeniu notatki wracają, a edycja wieku je wyłącza", () => {
        const fields = wzCollectFormState();
        wzCopiedFrom = null;
        localStorage.removeItem(WIZARD_PLAN_KEY);
        localStorage.setItem(WZ_STATE_KEY, JSON.stringify({
            version: WZ_STATE_VERSION,
            savedAt: "2026-01-15T10:00:00.000Z",
            copiedFrom: { at: "2026-01-15T10:00:00.000Z", ageEdited: false },
            step: "cel",
            fields,
            rows: [],
            obligations: [],
        }));
        window.history.replaceState({}, "", "/wizard?restore=1");
        const restored = wzRestoreIfRequested();
        const seedNote = document.getElementById("wzSeedNote");
        const ageNote = document.getElementById("wzCopiedAgeNote");
        const notesOnRestore = restored
            && wzCurrentStep === "cel"
            && !seedNote.classList.contains("hidden")
            && seedNote.textContent.includes("15.01.2026")
            && !ageNote.classList.contains("hidden")
            && ageNote.textContent.includes("15.01.2026");
        wzShowStep("profil", false);
        const onProfile = !ageNote.classList.contains("hidden")
            && seedNote.classList.contains("hidden");
        const age = document.getElementById("wzAge");
        age.value = "34";
        age.dispatchEvent(new Event("input", { bubbles: true }));
        clearTimeout(wzStateTimer);
        wzSaveState();
        const stored = JSON.parse(localStorage.getItem(WZ_STATE_KEY) || "null");
        const ageEdited = ageNote.classList.contains("hidden")
            && stored?.copiedFrom?.ageEdited === true;
        wzMarkCopiedAgeEdited();
        wzClearCopiedFrom();
        clearTimeout(wzStateTimer);
        const cleared = JSON.parse(localStorage.getItem(WZ_STATE_KEY) || "null");
        const clearedOk = seedNote.classList.contains("hidden")
            && cleared?.copiedFrom === null;
        window.history.replaceState({}, "", "/wizard");
        return notesOnRestore && onProfile && ageEdited && clearedOk;
    });
    check("nowy plan z danymi: stary zapis bez daty działa bez daty w notatce", () => {
        localStorage.setItem(WZ_STATE_KEY, JSON.stringify({
            version: WZ_STATE_VERSION,
            step: "cel",
            fields: wzCollectFormState(),
            rows: [],
            obligations: [],
        }));
        localStorage.removeItem(WIZARD_PLAN_KEY);
        wzCopiedFrom = null;
        wzCurrentStep = "cel";
        const label = wzResumeLabel();
        const ok = wzSeedFromSavedData();
        const seedNote = document.getElementById("wzSeedNote");
        const ageNote = document.getElementById("wzCopiedAgeNote");
        const stored = JSON.parse(localStorage.getItem(WZ_STATE_KEY) || "null");
        return ok
            && label.includes("Masz zapisany plan")
            && !/\d{2}\.\d{2}\.\d{4}/.test(label)
            && !seedNote.classList.contains("hidden")
            && seedNote.textContent.includes("Każdą wartość możesz zmienić.")
            && !/\d{2}\.\d{2}\.\d{4}/.test(seedNote.textContent)
            && !ageNote.classList.contains("hidden")
            && !/\d{2}\.\d{2}\.\d{4}/.test(ageNote.textContent)
            && stored?.copiedFrom?.at === null;
    });
    check("dane: globalne czyszczenie usuwa tylko klucze aplikacji", () => {
        localStorage.setItem("fire.config", "{}");
        localStorage.setItem("fire.presets", "{}");
        localStorage.setItem("fire.compare", "{}");
        localStorage.setItem("fire.wizardDraft", "{}");
        localStorage.setItem("fire.simLast", "{}");
        localStorage.setItem("fire.asystentOnboarding", "1");
        localStorage.setItem("fire.tipHintSeen", "1");
        localStorage.setItem("other.app", "keep");
        const ok = clearFireBrowserData();
        return ok
            && localStorage.getItem("fire.config") === null
            && localStorage.getItem("fire.presets") === null
            && localStorage.getItem("fire.compare") === null
            && localStorage.getItem("fire.wizardDraft") === null
            && localStorage.getItem("fire.simLast") === null
            && localStorage.getItem("fire.asystentOnboarding") === null
            && localStorage.getItem("fire.tipHintSeen") === null
            && localStorage.getItem("other.app") === "keep";
    });
    check("dymek: tekst jest escapowany", () => {
        const html = tipRich("<script>x</script> & <b>");
        return !html.includes("<script>") && html.includes("&lt;script&gt;") && !html.includes("<b>");
    });
    check("dymek: akapity, lista i pogrubienie", () => {
        const LF = String.fromCharCode(10);
        const html = tipRich("Co to jest **IKE**." + LF + LF + "Kolejność:" + LF + "- gotówka" + LF + "- IKE");
        const box = document.createElement("span");
        box.innerHTML = html;
        return box.querySelectorAll(".tt-p").length === 2
            && box.querySelectorAll(".tt-li").length === 2
            && box.querySelector("strong")?.textContent === "IKE";
    });
    check("dymek: jeden akapit bez dodatkowego opakowania", () => {
        return tipRich("Krótko.") === "Krótko.";
    });
    check("dymek: liczby z configu i odświeżenie po zmianie", () => {
        const previous = _tipConfigSource;
        const cfg = { accounts: { ike: { min_withdrawal_age: 60, early_tax_rate: 0.19 } }, limits: { ike_annual: 28260 } };
        setTipConfig(() => cfg);
        const box = document.createElement("span");
        box.innerHTML = tipRich("Po {cfg:accounts.ike.min_withdrawal_age}. r.ż., wcześniej {cfg:accounts.ike.early_tax_rate|pct}, limit {cfg:limits.ike_annual|zl}.");
        document.body.appendChild(box);
        const first = box.textContent;
        cfg.accounts.ike.min_withdrawal_age = 55;
        fillConfigRefs(document);
        const second = box.textContent;
        box.remove();
        setTipConfig(previous);
        const NBSP = String.fromCharCode(160);
        return first.replaceAll(NBSP, " ") === "Po 60. r.ż., wcześniej 19%, limit 28 260 zł."
            && second.startsWith("Po 55.");
    });
    check("nagłówek: przedział od bessy do hossy w jednostce ścieżki", () => {
        const scenario = (min_monthly, savings_monthly, retire_early_age, feasible = true) => ({
            projection: { met: true, min_monthly },
            solved: { feasible, savings_monthly, retire_early_age },
        });
        const data = (items) => ({
            scenario_projections: Object.fromEntries(Object.entries(items).map(([k, v]) => [k, v.projection])),
            scenario_solved: Object.fromEntries(Object.entries(items).map(([k, v]) => [k, v.solved])),
        });
        const all = data({
            conservative: scenario(1433.4, 3100, 58),
            base: scenario(2152, 2400, 55),
            optimistic: scenario(3154, 1900, 52),
        });
        const failed = data({
            conservative: scenario(0, null, null, false),
            base: scenario(2152, 2400, 55),
            optimistic: scenario(3154, 1900, 52),
        });
        return wzScenarioRangeStat(all, 1).value === "1433–3154 zł/mies."
            && wzScenarioRangeStat(all, 2).value === "1900–3100 zł/mies."
            && wzScenarioRangeStat(all, 3).value === "52–58 lat"
            && wzScenarioRangeStat(failed, 1) === null;
    });
    check("dymek: brak configu nie wstawia pustej liczby", () => {
        const previous = _tipConfigSource;
        setTipConfig(null);
        const html = tipRich("Wiek {cfg:zus.retirement_age_f}.");
        setTipConfig(previous);
        return html.includes('data-cfg="zus.retirement_age_f"') && html.includes("…");
    });

    const setFactRadio = (name, value) => {
        document.querySelectorAll('input[name="' + name + '"]').forEach((el) => {
            el.checked = el.value === value;
        });
    };
    const clearFactRadio = (name) => {
        document.querySelectorAll('input[name="' + name + '"]').forEach((el) => {
            el.checked = false;
        });
    };
    const setFactValue = (id, value) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.value = String(value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    check("walidacja: każdy fakt wymaga jawnej odpowiedzi", () => {
        setFactRadio("wzPath", "1");
        wzSyncPathUI();
        setFactRadio("wzGender", "m");
        setFactValue("wzAge", 40);
        setFactRadio("wzEmployment", "employee");
        setFactValue("wzEtatSalary", 8000);
        setFactRadio("wzPpkState", "never");
        setFactRadio("wzPpeState", "never");
        setFactRadio("wzHasZusCap", "no");
        setFactRadio("wzHasOfe", "no");
        setFactRadio("wzFamilyHealth", "no");
        setFactValue("wzSavings", 2000);
        setFactRadio("wzHasObligations", "no");
        setFactRadio("wzHasRealEstate", "no");
        setFactValue("wzRe", 55);
        setFactValue("wzRetirement", 65);
        setFactValue("wzPlanEnd", 85);
        setFactRadio("wzFireStyle", "full");
        const baseline = ["profil", "employee", "zus", "oszczednosci", "kapital", "sabbatical"]
            .every((step) => wzValidateStep(step) === true);
        const missingRadios = [
            ["profil", "wzGender", "m"],
            ["profil", "wzEmployment", "employee"],
            ["employee", "wzPpkState", "never"],
            ["employee", "wzPpeState", "never"],
            ["zus", "wzHasZusCap", "no"],
            ["zus", "wzHasOfe", "no"],
            ["zus", "wzFamilyHealth", "no"],
            ["oszczednosci", "wzHasObligations", "no"],
            ["kapital", "wzHasRealEstate", "no"],
        ].every(([step, name, restore]) => {
            clearFactRadio(name);
            const blocked = wzValidateStep(step) === false;
            setFactRadio(name, restore);
            return blocked;
        });
        const missingNumbers = [
            ["profil", "wzAge", "40"],
            ["employee", "wzEtatSalary", "8000"],
            ["oszczednosci", "wzSavings", "2000"],
        ].every(([step, id, restore]) => {
            const el = document.getElementById(id);
            el.value = "";
            const blocked = wzValidateStep(step) === false;
            el.value = restore;
            return blocked;
        });
        return baseline && missingRadios && missingNumbers;
    });
    check("walidacja: jawne zero przechodzi, puste pole blokuje", () => {
        setFactRadio("wzPath", "1");
        wzSyncPathUI();
        setFactValue("wzSavings", 0);
        const savingsZero = wzValidateStep("oszczednosci") === true;
        setFactValue("wzSavings", "");
        const savingsEmpty = wzValidateStep("oszczednosci") === false;
        setFactValue("wzSavings", 2000);

        setFactRadio("wzB2bTaxForm", "lump_sum");
        setFactRadio("wzB2bLumpRate", "0.12");
        setFactRadio("wzB2bZusMode", "full");
        setFactRadio("wzB2bSickness", "no");
        setFactValue("wzB2bSalary", 18000);
        setFactValue("wzB2bCosts", 0);
        const costsZero = wzValidateStep("b2b") === true;
        setFactValue("wzB2bCosts", "");
        const costsEmpty = wzValidateStep("b2b") === false;
        setFactValue("wzB2bCosts", 0);

        setFactRadio("wzHasRealEstate", "yes");
        setFactValue("wzReValue", 500000);
        setFactValue("wzReRent", 0);
        const rentZero = wzValidateStep("kapital") === true;
        setFactValue("wzReRent", "");
        const rentEmpty = wzValidateStep("kapital") === false;
        setFactValue("wzReRent", 0);
        setFactRadio("wzHasRealEstate", "no");

        setFactRadio("wzHasZusCap", "yes");
        setFactValue("wzZusBalance", "");
        const zusEmpty = wzValidateStep("zus") === false;
        setFactValue("wzZusBalance", 0);
        const zusZero = wzValidateStep("zus") === false;
        setFactValue("wzZusBalance", 1000);
        const zusPositive = wzValidateStep("zus") === true;
        setFactRadio("wzHasZusCap", "no");
        return savingsZero && savingsEmpty && costsZero && costsEmpty
            && rentZero && rentEmpty && zusEmpty && zusZero && zusPositive;
    });
    check("walidacja: B2B wymaga trybu, własnej podstawy i miesięcy ulgi", () => {
        setFactRadio("wzB2bTaxForm", "flat");
        setFactRadio("wzB2bZusMode", "custom");
        setFactValue("wzB2bCustomZus", "");
        const customEmpty = wzValidateStep("b2b") === false;
        setFactValue("wzB2bCustomZus", 5000);
        const customOk = wzValidateStep("b2b") === true;
        setFactRadio("wzB2bZusMode", "preferential");
        setFactValue("wzB2bZusMonths", "");
        const monthsEmpty = wzValidateStep("b2b") === false;
        setFactValue("wzB2bZusMonths", 0);
        const monthsZero = wzValidateStep("b2b") === true;
        setFactRadio("wzB2bZusMode", "full");
        return customEmpty && customOk && monthsEmpty && monthsZero;
    });
    check("odpowiedzi: B2B liniowy nie wysyła nieużywanej stawki ryczałtu", () => {
        setFactRadio("wzEmployment", "b2b");
        setFactRadio("wzB2bTaxForm", "flat");
        setFactRadio("wzB2bZusMode", "full");
        setFactRadio("wzB2bSickness", "no");
        setFactValue("wzB2bSalary", 18000);
        setFactValue("wzB2bCosts", 0);
        const answers = wzCollectAnswers({ withAllocations: false });
        const ok = answers.b2b_tax_form === "flat"
            && !("b2b_lump_rate" in answers)
            && !("b2b_custom_zus_base" in answers)
            && answers.b2b_costs_monthly === 0;
        setFactRadio("wzEmployment", "employee");
        return ok;
    });
    check("B2B: podgląd pensji pomija nieużywane pola i czeka na wymagane", () => {
        setFactRadio("wzEmployment", "b2b");
        setFactRadio("wzB2bTaxForm", "flat");
        setFactRadio("wzB2bZusMode", "full");
        setFactRadio("wzB2bSickness", "no");
        setFactValue("wzB2bSalary", 18000);
        setFactValue("wzB2bCosts", 0);
        const flatBody = wzSalaryRequestBody();
        const flatOk = Boolean(flatBody)
            && flatBody.b2b_tax_form === "flat"
            && !("b2b_lump_rate" in flatBody)
            && !("b2b_custom_zus_base" in flatBody)
            && flatBody.b2b_costs_monthly === 0;

        setFactRadio("wzB2bZusMode", "custom");
        setFactValue("wzB2bCustomZus", "");
        const customMissing = wzSalaryRequestBody() === null;
        setFactValue("wzB2bCustomZus", 5000);
        const customBody = wzSalaryRequestBody();
        const customOk = Boolean(customBody) && customBody.b2b_custom_zus_base === 5000;

        setFactRadio("wzB2bZusMode", "preferential");
        setFactValue("wzB2bZusMonths", "");
        const monthsMissing = wzSalaryRequestBody() === null;
        setFactValue("wzB2bZusMonths", 6);
        const monthsBody = wzSalaryRequestBody();
        const monthsOk = Boolean(monthsBody) && monthsBody.b2b_zus_months_left === 6;

        setFactRadio("wzB2bTaxForm", "lump_sum");
        clearFactRadio("wzB2bLumpRate");
        const rateMissing = wzSalaryRequestBody() === null;
        setFactRadio("wzB2bLumpRate", "0.12");
        const lumpBody = wzSalaryRequestBody();
        const lumpOk = Boolean(lumpBody) && lumpBody.b2b_lump_rate === 0.12;

        setFactRadio("wzEmployment", "employee");
        setFactRadio("wzB2bTaxForm", "lump_sum");
        setFactRadio("wzB2bZusMode", "full");
        return flatOk && customMissing && customOk
            && monthsMissing && monthsOk && rateMissing && lumpOk;
    });
    check("zobowiązania: render bez sync nie nadpisuje odpowiedzi", () => {
        setFactRadio("wzHasObligations", "yes");
        wzRenderObligations([], { syncRadio: false });
        const kept = wzRadio("wzHasObligations") === "yes";
        setFactRadio("wzHasObligations", "no");
        return kept;
    });

    check("walidacja: wyczyszczone pola emerytury, horyzontu i FIRE blokują plan", () => {
        setFactRadio("wzPath", "1");
        wzSyncPathUI();
        setFactRadio("wzGender", "m");
        setFactValue("wzAge", 40);
        setFactRadio("wzEmployment", "employee");
        setFactRadio("wzHasZusCap", "no");
        setFactRadio("wzHasOfe", "no");
        setFactRadio("wzFamilyHealth", "no");
        setFactRadio("wzHasObligations", "no");
        setFactRadio("wzHasRealEstate", "no");
        setFactRadio("wzFireStyle", "full");
        setFactValue("wzSavings", 2000);
        setFactValue("wzRetirement", 65);
        setFactValue("wzPlanEnd", 85);
        setFactValue("wzRe", 55);
        const retirement = document.getElementById("wzRetirement");
        retirement.value = "";
        retirement.dispatchEvent(new Event("input", { bubbles: true }));
        const retirementBlocked = wzValidateStep("zus") === false;
        retirement.value = "65";
        const planEnd = document.getElementById("wzPlanEnd");
        planEnd.value = "";
        planEnd.dispatchEvent(new Event("input", { bubbles: true }));
        const planEndBlocked = wzValidateStep("sabbatical") === false;
        planEnd.value = "85";
        const re = document.getElementById("wzRe");
        re.value = "";
        re.dispatchEvent(new Event("input", { bubbles: true }));
        const reBlocked = wzValidateStep("sabbatical") === false;
        re.value = "55";
        const restored = wzValidateStep("sabbatical") === true;
        return retirementBlocked && planEndBlocked && reBlocked && restored;
    });
    check("B2B: salda PPK/PPE z byłej pracy nie są zerowane przez ukryte never", () => {
        setFactRadio("wzEmployment", "b2b");
        setFactRadio("wzPpkState", "never");
        setFactRadio("wzPpeState", "never");
        setFactValue("wzPpkBalance", 15000);
        setFactValue("wzPpeBalance", 8000);
        const answers = wzCollectAnswers({ withAllocations: false });
        const ok = answers.capital.ppk === 15000
            && answers.capital.ppe === 8000
            && answers.use_ppk === true
            && answers.use_ppe === true;
        setFactRadio("wzEmployment", "employee");
        return ok;
    });
    check("płeć: wybór po wpisaniu wieku pilnuje granicy emerytury", () => {
        const previousConfig = wzAccountConfig;
        wzAccountConfig = { zus: { retirement_age_f: 60, retirement_age_m: 65 } };
        setFactRadio("wzPath", "1");
        wzSyncPathUI();
        const age = document.getElementById("wzAge");
        age.value = "70";
        age.dispatchEvent(new Event("input", { bubbles: true }));
        const male = document.querySelector('input[name="wzGender"][value="m"]');
        male.checked = true;
        male.dispatchEvent(new Event("input", { bubbles: true }));
        const retirement = wzInt("wzRetirement");
        const re = wzInt("wzRe");
        const ok = retirement >= re && retirement > 70;
        wzAccountConfig = previousConfig;
        return ok;
    });
    check("emerytura: brak configu daje fallback 65, a nie wiek FIRE", () => {
        const previousConfig = wzAccountConfig;
        wzAccountConfig = null;
        setFactRadio("wzGender", "f");
        setFactValue("wzAge", 33);
        setFactValue("wzRe", 55);
        setFactValue("wzRetirement", "");
        wzRetirementTouched = false;
        wzApplyDefaultRetirement();
        wzSyncAgeBounds();
        const ok = wzInt("wzRetirement") === 65;
        wzAccountConfig = previousConfig;
        return ok;
    });
    check("suwak: działa bez wpisanej wartości i ustawia pole", () => {
        const age = document.getElementById("wzAge");
        const range = document.getElementById("wzAgeRange");
        age.value = "";
        age.dispatchEvent(new Event("input", { bubbles: true }));
        const unset = !range.disabled
            && range.classList.contains("is-unset")
            && range.getAttribute("aria-valuetext") === "Nie ustawiono"
            && range.value === range.min;
        range.value = "42";
        range.dispatchEvent(new Event("input", { bubbles: true }));
        const setOk = age.value === "42"
            && !range.classList.contains("is-unset")
            && range.getAttribute("aria-valuetext") === null;
        age.value = "";
        age.dispatchEvent(new Event("input", { bubbles: true }));
        const backUnset = !range.disabled
            && range.classList.contains("is-unset")
            && range.value === range.min;
        return unset && setOk && backUnset;
    });

    check("emerytura ZUS: minimum wynika z płci i blokuje wcześniejszy start", () => {
        const previousConfig = wzAccountConfig;
        wzAccountConfig = {
            zus: {
                retirement_age_f: 60,
                retirement_age_m: 65,
                b2b_base_monthly: 6000,
                contribution_rate: 0.1952,
            },
        };
        setFactRadio("wzPath", "1");
        wzSyncPathUI();
        setFactRadio("wzGender", "m");
        setFactValue("wzAge", 40);
        setFactRadio("wzEmployment", "employee");
        setFactRadio("wzHasZusCap", "no");
        setFactRadio("wzHasOfe", "no");
        setFactRadio("wzFamilyHealth", "no");
        setFactValue("wzRe", 55);
        setFactValue("wzPlanEnd", 85);
        wzRetirementTouched = false;
        wzApplyDefaultRetirement();
        wzSyncRetirementBounds({ clamp: true });
        const maleInput = document.getElementById("wzRetirement");
        const maleMin = maleInput.min === "65" && maleInput.value === "65";
        setFactValue("wzRetirement", 55);
        const maleBlocked = wzValidateStep("zus") === false;

        const female = document.querySelector('input[name="wzGender"][value="f"]');
        female.checked = true;
        female.dispatchEvent(new Event("input", { bubbles: true }));
        const femaleMin = maleInput.min === "60";
        const femaleClamped = maleInput.value === "60";
        const femaleValid = wzValidateStep("zus") === true;
        maleInput.value = "65";
        const maleValid65 = (() => {
            wzRetirementTouched = false;
            const male = document.querySelector('input[name="wzGender"][value="m"]');
            male.checked = true;
            male.dispatchEvent(new Event("input", { bubbles: true }));
            return wzValidateStep("zus") === true;
        })();
        wzAccountConfig = previousConfig;
        return maleMin && maleBlocked && femaleMin && femaleClamped
            && femaleValid && maleValid65;
    });

    // Renders into detached hosts but writes shared ids too — keep these last.
    check("etapy: wiersze z API, ZUS jako osobny typ", () => {
        const host = document.createElement("div");
        const input = { stages: [{ start_age: 40, end_age: 100 }] };
        window.ResultsPlanTime.render(host, { input, projection: {
            stage_lines: [
                { kind: "accumulation", start_age: 40, end_age: 55, accounts: ["broker", "cash"], monthly: 2000 },
                { kind: "zus", start_age: 65, end_age: 100, accounts: ["zus"], monthly: 3000 },
            ],
        } });
        const rows = host.querySelectorAll("#wzStageSummary .stage-line");
        return rows.length === 2
            && rows[0].classList.contains("is-accum")
            && rows[0].querySelectorAll(".chip").length === 2
            && rows[0].textContent.includes("/mies.")
            && rows[1].classList.contains("is-zus");
    });
    check("etapy: brak wierszy ukrywa sekcję", () => {
        const host = document.createElement("div");
        const input = { stages: [{ start_age: 40, end_age: 100 }] };
        window.ResultsPlanTime.render(host, { input, projection: { stage_lines: [] } });
        const box = host.querySelector("#wzStageSummary");
        return box.classList.contains("hidden") && box.innerHTML === "";
    });

    const failed = results.filter((r) => !r.ok);
    const NL = String.fromCharCode(10);
    console.log(NL + "=== FIRE wizard.js — harness jsdom ===");
    for (const r of results) {
        console.log((r.ok ? "PASS" : "FAIL") + "  " + r.name + (r.err ? "  (" + r.err + ")" : ""));
    }
    console.log(NL + (failed.length === 0 ? "ALL CHECKS PASSED" : "FAILURES: " + failed.length));
    window.__fireFailed = failed.length;
})();
`;

try {
    window.eval(scripts + "\n;\n" + harness);
} catch (err) {
    console.error(err);
    process.exit(1);
}

setTimeout(() => {
    process.exit(window.__fireFailed ? 1 : 0);
}, 700);
