// Asystent — Zdarzenia i inicjalizacja (ładowany jako ostatni).
// Część wizard-*.js; wspólny stan w wizard-state.js, start w wizard.js.

// --- Zdarzenia --------------------------------------------------------------

function wzTouch() {
    wzClearValidationError();
    wzFormVersion += 1;
    wzPlan = null;
    wzPlanSignature = "";
    wzPlanBodyCache = null;
    wzInvalidateSuggestion();
    wzUpdateSavingsHint();
    if (wzCurrentStep === "strategia") wzScheduleSuggestion();
    wzScheduleStateSave();
}

function wzIsSalaryEvent(target) {
    if (!target) return false;
    if (WZ_SALARY_IDS.has(target.id)) return true;
    if (WZ_SALARY_NAMES.has(target.name)) return true;
    return false;
}

function wzIsEtatSalaryInput(target) {
    if (!target) return false;
    return ["wzEtatSalary", "wzEtatSalaryRange"].includes(target.id)
        || ["wzEtatSalaryMode", "wzEtatPeriod"].includes(target.name);
}

function wzSyncAllPanels() {
    wzSyncPathUI();
    wzSyncB2bRows();
    wzSyncZusBox();
    wzSyncOfeBox();
    wzSyncObligationsBox();
    wzSyncObligationRedirects();
    wzSyncPayrollPrograms();
    wzSyncRealEstateBox();
    wzSyncFireStyle();
    wzUpdateSalaryLabels();
}

function wzBindEvents() {
    const wizard = document.querySelector(".wizard");
    if (!wizard) return;

    wzEl("wzBackBtn")?.addEventListener("click", wzBack);
    wzEl("wzNextBtn")?.addEventListener("click", wzNext);
    wzEl("wzExportBtn")?.addEventListener("click", wzExportPlan);
    wzEl("wzObligationTypes")?.addEventListener("click", (event) => {
        const button = event.target.closest("[data-obligation-type]");
        if (!button) return;
        wzAddObligationType(button.dataset.obligationType);
        wzTouch();
    });
    wzEl("wzSuggestList")?.addEventListener("click", (event) => {
        const fill = event.target.closest(".wz-manual-fill");
        if (fill) wzFillManualAmount(fill.dataset.account);
    });
    wzEl("wzProfileSeeds")?.addEventListener("click", (event) => {
        const button = event.target.closest("[data-profile-seed]");
        if (button) wzApplyProfileSeed(button.dataset.profileSeed);
    });

    wizard.addEventListener("input", (event) => {
        const target = event.target;
        if (!target) return;
        if (target.name === "wzAllocationMode") return;
        if (target.matches?.(".wz-manual-share, .wz-manual-share-range, .wz-manual-amount, .wz-manual-amount-range")) {
            wzUpdateManualAllocationInput(target);
            return;
        }
        wzTouch();
        if (wzIsEtatSalaryInput(target)) wzSalaryTouched = true;
        if (["wzPpkEmployeePct", "wzPpkEmployerPct", "wzPpeEmployerPct"].includes(target.id)) {
            wzPayrollRatesTouched = true;
            wzUpdatePayrollRateSummaries();
        }
        if (target.id === "wzEtatSalary" || target.id === "wzEtatSalaryRange") {
            wzRememberMonthlySalary();
        }
        if (target.matches?.(".wz-cap-roi")) {
            const value = parseFloat(target.value);
            const defaultValue = parseFloat(target.dataset.defaultRoi);
            target.dataset.roiEdited = Number.isFinite(value)
                && (!Number.isFinite(defaultValue) || Math.abs(value - defaultValue) > 1e-9)
                ? "true"
                : "false";
            wzSyncRoiReset(target);
        }
        if (target.matches?.(".wz-cap-name")) {
            const row = target.closest(".wz-cap-row");
            const display = row?.querySelector(".wz-cap-name-display");
            if (display) display.textContent = target.value.trim() || row.dataset.defaultName;
        }
        if (wzIsSalaryEvent(target)) wzScheduleSalaryPreview();
        if (target.name === "wzOptimizeMode") {
            wzSyncModeUI();
            wzShowStep(wzCurrentStep, false);
        }
        if (target.name === "wzPath") {
            wzSyncPathUI();
            wzShowStep(wzCurrentStep, false);
        }
        if (target.name === "wzEmployment") {
            wzApplyDefaultSalary();
            wzUpdateSalaryLabels();
            wzSyncPayrollPrograms();
            wzApplyEtatPeriod(false);
            wzScheduleSalaryPreview();
        }
        if (target.name === "wzGender") {
            const gender = wzRadio("wzGender", "m");
            if (!wzRetirementTouched) {
                const retirement = WZ_RETIREMENT_DEFAULT[gender] || WZ_RETIREMENT_DEFAULT.m;
                wzSetValue("wzRetirement", retirement);
                wzSetValue("wzRetirementRange", retirement);
            }
            wzApplyPlanEndDefault();
        }
        if (target.id === "wzAge" || target.id === "wzAgeRange") {
            wzApplyPlanEndDefault();
            wzSyncAgeBounds();
        }
        if (target.name === "wzEtatSalaryMode") {
            wzUpdateSalaryLabels();
            wzScheduleSalaryPreview();
        }
        if (target.name === "wzEtatPeriod") {
            wzApplyEtatPeriod(true);
            wzScheduleSalaryPreview();
        }
        if (target.name === "wzB2bTaxForm") wzSyncB2bRows();
        if (target.name === "wzB2bZusMode") wzSyncB2bRows();
        if (target.name === "wzB2bSalaryMode") wzUpdateSalaryLabels();
        if (target.name === "wzHasZusCap") wzSyncZusBox();
        if (target.name === "wzHasOfe") wzSyncOfeBox();
        if (target.name === "wzHasObligations") wzSyncObligationsBox();
        if (
            target.matches?.(".obligation-end")
            || target.id === "wzRe"
            || target.id === "wzReRange"
            || target.id === "wzSemiAge"
            || target.id === "wzSemiAgeRange"
        ) {
            wzSyncObligationRedirects();
        }
        if (target.name === "wzPpkState" || target.name === "wzPpeState") {
            wzSyncPayrollPrograms();
        }
        if (target.name === "wzHasRealEstate") wzSyncRealEstateBox();
        if (target.name === "wzFireStyle") wzSyncFireStyle();
        if (target.id === "wzRetirement" || target.id === "wzRetirementRange") {
            wzRetirementTouched = true;
            wzSyncAgeBounds();
        }
        if (target.id === "wzPlanEnd" || target.id === "wzPlanEndRange") {
            wzPlanEndTouched = true;
        }
        if (target.id === "wzRe" || target.id === "wzReRange") wzSyncSemiBounds();
        if (target.id === "wzSavings" || target.id === "wzSavingsRange") {
            wzUpdateSavingsHint();
        }
    });

    wizard.addEventListener("change", (event) => {
        const target = event.target;
        if (!target) return;
        if (target.name === "wzAllocationMode") {
            wzSetAllocationMode(target.value);
            return;
        }
        if (target.matches?.(".wz-manual-share, .wz-manual-share-range, .wz-manual-amount, .wz-manual-amount-range")) {
            wzUpdateManualAllocationInput(target);
            return;
        }
        wzTouch();

        if (wzIsEtatSalaryInput(target)) wzSalaryTouched = true;
        if (target.name === "wzEtatSalaryMode" || target.name === "wzB2bSalaryMode") {
            wzApplySalaryModeConversion();
        }
        if (wzIsSalaryEvent(target)) {
            wzUpdateSalaryLabels();
            wzScheduleSalaryPreview();
        }
        if (target.name === "wzOptimizeMode") {
            wzSyncModeUI();
            wzShowStep(wzCurrentStep, false);
        }
        if (target.name === "wzEtatPeriod") {
            wzApplyEtatPeriod(true);
            wzScheduleSalaryPreview();
        }
        if (target.name === "wzPath") {
            wzSyncPathUI();
            wzSyncSemiBounds();
            wzShowStep(wzCurrentStep, false);
        }
        if (target.name === "wzB2bTaxForm" || target.name === "wzB2bZusMode") {
            wzSyncB2bRows();
        }
        if (target.name === "wzHasZusCap") wzSyncZusBox();
        if (target.name === "wzHasOfe") wzSyncOfeBox();
        if (target.name === "wzHasObligations") wzSyncObligationsBox();
        if (
            target.matches?.(".obligation-end")
            || target.id === "wzRe"
            || target.id === "wzReRange"
            || target.id === "wzSemiAge"
            || target.id === "wzSemiAgeRange"
        ) {
            wzSyncObligationRedirects();
        }
        if (target.name === "wzPpkState" || target.name === "wzPpeState") {
            wzSyncPayrollPrograms();
        }
        if (target.name === "wzHasRealEstate") wzSyncRealEstateBox();
        if (target.name === "wzEmployment") {
            wzApplyDefaultSalary();
            wzUpdateSalaryLabels();
            wzSyncPayrollPrograms();
            wzScheduleSalaryPreview();
            const order = wzStepOrder();
            if (!order.includes(wzCurrentStep)) {
                wzShowStep("profil");
            } else if (wzCurrentStep === "etat" || wzCurrentStep === "b2b") {
                wzShowStep(wzEmployment() === "b2b" ? "b2b" : "etat");
            }
        }
        if (target.name === "wzFireStyle") wzSyncFireStyle();
    });

    wizard.addEventListener("change", (event) => {
        const select = event.target.closest?.(".wz-vehicle-select");
        if (select) wzOnVehicleChange(select);
    });

    wizard.addEventListener("keydown", (event) => {
        const input = event.target.closest?.(".wz-cap-name");
        if (!input) return;
        if (event.key === "Enter") {
            event.preventDefault();
            input.closest(".wz-cap-row")?.querySelector(".wz-cap-name-save")?.click();
        } else if (event.key === "Escape") {
            const row = input.closest(".wz-cap-row");
            const display = row?.querySelector(".wz-cap-name-display");
            if (row && display) {
                input.value = display.textContent || row.dataset.defaultName;
                row.querySelector(".wz-cap-name-edit")?.classList.add("hidden");
                row.querySelector(".wz-cap-name-edit-btn")?.classList.remove("hidden");
                input.blur();
            }
        }
    });

    wizard.addEventListener("click", (event) => {
        const resetBtn = event.target.closest("#wzResetBtn");
        if (resetBtn) {
            wzEl("wzResetConfirm")?.classList.remove("hidden");
            return;
        }
        const resetConfirm = event.target.closest("#wzResetConfirmBtn");
        if (resetConfirm) {
            wzClearSavedState();
            window.location.assign(window.location.pathname);
            return;
        }
        const resetCancel = event.target.closest("#wzResetCancelBtn");
        if (resetCancel) {
            wzEl("wzResetConfirm")?.classList.add("hidden");
            return;
        }
        const resume = event.target.closest("#wzResumeBtn");
        if (resume) {
            window.location.assign(`${window.location.pathname}?restore=1`);
            return;
        }
        const editName = event.target.closest(".wz-cap-name-edit-btn");
        if (editName) {
            const row = editName.closest(".wz-cap-row");
            const nameEdit = row?.querySelector(".wz-cap-name-edit");
            const nameInput = nameEdit?.querySelector(".wz-cap-name");
            if (nameEdit && nameInput) {
                nameInput.value = row.dataset.defaultName === row.querySelector(".wz-cap-name-display")?.textContent
                    ? row.dataset.defaultName
                    : row.querySelector(".wz-cap-name-display")?.textContent || row.dataset.defaultName;
                nameEdit.classList.remove("hidden");
                editName.classList.add("hidden");
                nameInput.focus();
                nameInput.select();
            }
            return;
        }
        const saveName = event.target.closest(".wz-cap-name-save");
        if (saveName) {
            const row = saveName.closest(".wz-cap-row");
            row?.querySelector(".wz-cap-name-edit")?.classList.add("hidden");
            row?.querySelector(".wz-cap-name-edit-btn")?.classList.remove("hidden");
            wzTouch();
            return;
        }
        const roiReset = event.target.closest(".wz-cap-roi-reset");
        if (roiReset) {
            const input = roiReset.closest(".wz-field")?.querySelector(".wz-cap-roi");
            if (input) {
                const defaultValue = input.dataset.defaultRoi || "";
                input.value = defaultValue;
                input.dataset.roiEdited = "false";
                wzSyncRoiReset(input);
                wzTouch();
            }
            return;
        }
        const addMulti = event.target.closest(".wz-add-multi");
        if (addMulti) {
            wzAddMulti(addMulti.dataset.base);
            return;
        }
        const addSingle = event.target.closest(".wz-add-single");
        if (addSingle) {
            wzToggleSingle(addSingle.dataset.account);
            return;
        }
        const remove = event.target.closest(".wz-cap-remove");
        if (remove) {
            const row = remove.closest(".wz-cap-row");
            const account = row?.dataset.account;
            row?.remove();
            if (account && WZ_SHELTERS.some((shelter) => shelter.account === account)) {
                wzRefreshShelterPicker();
            }
            wzSyncSingleButtons();
            wzSyncMultiAddButtons();
            wzTouch();
            return;
        }
        const retryPlan = event.target.closest("[data-wz-retry-plan]");
        if (retryPlan) {
            wzRunPlan({ validated: true });
            return;
        }
        const retrySeed = event.target.closest("[data-wz-retry-seed]");
        if (retrySeed) {
            wzApplyProfileSeed(wzLastSeedProfile);
            return;
        }
        const retry = event.target.closest("[data-wz-retry-suggest]");
        if (retry) {
            wzRefreshSuggestion();
            return;
        }
        const crashChoice = event.target.closest("#wzScenariosBox [data-crash-mode]");
        if (crashChoice) {
            wzSetCrashMode(crashChoice.dataset.crashMode === "on");
            return;
        }
        const scenario = event.target.closest("#wzScenariosBox [data-scenario]");
        if (scenario && wzPlan) {
            wzSelectedScenario = scenario.dataset.scenario;
            wzRenderResult(wzPlan);
            wzSavePlanCache();
        }
    });
}

function wzCollectFormState() {
    const fields = [];
    document.querySelectorAll(".wizard input, .wizard select, .wizard textarea").forEach((el) => {
        if (el.closest(".wz-cap-row")) return;
        if (el.type === "radio") {
            if (el.checked && el.name) {
                fields.push({ kind: "radio", name: el.name, value: el.value });
            }
            return;
        }
        if (!el.id) return;
        if (el.type === "checkbox") {
            fields.push({ kind: "checkbox", id: el.id, checked: Boolean(el.checked) });
        } else {
            fields.push({ kind: "value", id: el.id, value: el.value });
        }
    });
    return fields;
}

function wzCollectCapitalState() {
    return [...document.querySelectorAll(
        "#wzSheltersList .wz-cap-row, #wzSafeList .wz-cap-row, #wzMarketList .wz-cap-row"
    )].map((row) => {
        const roi = row.querySelector(".wz-cap-roi");
        return {
            account: row.dataset.account,
            amount: row.querySelector(".wz-cap-amount")?.value || "0",
            roi: roi?.value || "",
            roiEdited: roi?.dataset.roiEdited === "true",
            name: row.querySelector(".wz-cap-name")?.value || "",
            displayName: row.querySelector(".wz-cap-name-display")?.textContent || "",
        };
    });
}

function wzRefreshSaveControls(saved, { resumable = false } = {}) {
    wzEl("wzResetBtn")?.classList.toggle("hidden", !saved);
    wzResumable = resumable;
    wzSyncResumeBtn();
}

// Ikona powrotu stoi obok kosza tylko na pierwszym kroku i tylko dopóki
// stary zapis nie został nadpisany nową odpowiedzią.
function wzSyncResumeBtn() {
    const button = wzEl("wzResumeBtn");
    if (!button) return;
    const visible = wzResumable && wzCurrentStep === "cel";
    button.classList.toggle("hidden", !visible);
    if (visible) {
        const label = wzResumeLabel();
        button.title = label;
        button.setAttribute("aria-label", label);
    }
}

function wzResumeLabel() {
    let state = null;
    let hasPlan = false;
    try {
        state = JSON.parse(
            localStorage.getItem(WZ_STATE_KEY)
            || localStorage.getItem(WZ_LEGACY_STATE_KEY)
            || "null"
        );
        hasPlan = Boolean(
            localStorage.getItem(WZ_PLAN_KEY) || localStorage.getItem(WZ_LEGACY_PLAN_KEY)
        );
    } catch {
        state = null;
    }
    if (hasPlan && state?.step === "wynik") return "Wróć do zapisanego planu";
    const step = state?.step === "wynik" ? "strategia" : state?.step;
    const label = WZ_STEP_LABELS[step];
    return label && step !== "cel"
        ? `Wróć do zapisanych odpowiedzi (krok: ${label})`
        : "Wróć do zapisanych odpowiedzi";
}

function wzClearSavedState() {
    try {
        localStorage.removeItem(WZ_STATE_KEY);
        localStorage.removeItem(WZ_LEGACY_STATE_KEY);
        localStorage.removeItem(WZ_PLAN_KEY);
        localStorage.removeItem(WZ_LEGACY_PLAN_KEY);
    } catch {
        // Brak dostępu do localStorage nie może blokować resetu.
    }
}

function wzSaveState() {
    if (!wzStateReady || wzRestoring) return;
    if (wzResumable) {
        wzResumable = false;
        wzSyncResumeBtn();
    }
    clearTimeout(wzStateTimer);
    const state = {
        version: WZ_STATE_VERSION,
        step: wzCurrentStep,
        fields: wzCollectFormState(),
        rows: wzCollectCapitalState(),
        obligations: wzGatherObligations(),
        allocationMode: wzAllocationMode,
        manualAllocations: wzManualAllocations,
        manualVehicles: wzManualVehicles,
        manualTouched: wzManualTouched,
        suggested: wzSuggested,
        suggestSignature: wzSuggestSignature,
        selectedScenario: wzSelectedScenario,
        retirementTouched: wzRetirementTouched,
        planEndTouched: wzPlanEndTouched,
        salaryTouched: wzSalaryTouched,
        payrollRatesTouched: wzPayrollRatesTouched,
        longevityGrowth: wzLongevityGrowth,
        salaryPreview: wzSalaryPreview,
        etatPeriodPrev: wzEtatPeriodPrev,
    };
    try {
        localStorage.setItem(WZ_STATE_KEY, JSON.stringify(state));
        localStorage.removeItem(WZ_LEGACY_STATE_KEY);
        wzRefreshSaveControls(true);
    } catch {
        // Brak miejsca w localStorage nie może blokować kreatora.
    }
}

function wzScheduleStateSave() {
    if (!wzStateReady || wzRestoring) return;
    clearTimeout(wzStateTimer);
    wzStateTimer = setTimeout(wzSaveState, WZ_STATE_SAVE_MS);
}

function wzSavePlanCache() {
    if (!wzPlan) return;
    const body = wzPlanBodyCache || wzPlanBody();
    try {
        localStorage.setItem(WZ_PLAN_KEY, JSON.stringify({
            version: WZ_PLAN_VERSION,
            plan: wzPlan,
            body,
            path: wzCurrentPath(),
            signature: wzPlanSignature || wzCanonicalJson(body),
            selectedScenario: wzSelectedScenario,
            // Plan z krachem wraca razem z planem (np. z Symulatora), bez przeliczania.
            crashPlan: wzCrashPlanSignature === wzPlanSignature ? wzCrashPlan : null,
            crashMode: wzCrashMode,
        }));
        localStorage.removeItem(WZ_LEGACY_PLAN_KEY);
        wzRefreshSaveControls(true);
    } catch {
        // Gdy localStorage jest pełny, powrót po prostu pominie cache planu.
    }
}

function wzRestoreFormState(fields) {
    fields.forEach((field) => {
        if (field.kind === "radio") {
            document.querySelectorAll(`input[name="${field.name}"]`).forEach((el) => {
                if (el.value === field.value) el.checked = true;
            });
            return;
        }
        const el = document.getElementById(field.id);
        if (!el) return;
        if (field.kind === "checkbox") {
            el.checked = Boolean(field.checked);
        } else {
            el.value = field.value;
        }
    });
}

function wzCapitalListId(account) {
    if (WZ_SHELTERS.some((shelter) => shelter.account === account)) return "wzSheltersList";
    if (WZ_SAFE_BASES.includes(wzBaseKey(account))) return "wzSafeList";
    return "wzMarketList";
}

function wzCapitalRowAllowsName(account) {
    return !WZ_SHELTERS.some((shelter) => shelter.account === account)
        && account !== "oki_inw"
        && account !== "oki_osk";
}

function wzRestoreCapitalState(rows) {
    ["wzSheltersList", "wzSafeList", "wzMarketList"].forEach((id) => {
        const list = wzEl(id);
        if (list) list.innerHTML = "";
    });
    rows.forEach((saved) => {
        const account = saved.account;
        if (!account) return;
        const row = wzBuildCapRow(account, {
            name: wzCapitalRowAllowsName(account),
            roi: true,
        });
        const amount = row.querySelector(".wz-cap-amount");
        if (amount) amount.value = saved.amount ?? "0";
        const roi = row.querySelector(".wz-cap-roi");
        if (roi) {
            roi.value = saved.roi ?? "";
            roi.dataset.roiEdited = saved.roiEdited ? "true" : "false";
            wzSyncRoiReset(roi);
        }
        const name = saved.name || saved.displayName || row.dataset.defaultName;
        const nameInput = row.querySelector(".wz-cap-name");
        const nameDisplay = row.querySelector(".wz-cap-name-display");
        if (nameInput) nameInput.value = name;
        if (nameDisplay) nameDisplay.textContent = name;
        wzEl(wzCapitalListId(account))?.appendChild(row);
    });
    wzRefreshShelterPicker();
    wzSyncSingleButtons();
    wzSyncMultiAddButtons();
}

function wzReadCachedPlan(allowLegacy = true) {
    let raw = null;
    try {
        raw = localStorage.getItem(WZ_PLAN_KEY)
            || localStorage.getItem(WZ_LEGACY_PLAN_KEY);
    } catch {
        return null;
    }
    if (!raw) return null;
    let stored = null;
    try {
        stored = JSON.parse(raw);
    } catch {
        return null;
    }
    if (!stored || !stored.plan) return null;
    if (Number(stored.version) !== WZ_PLAN_VERSION) return null;
    // Starsze cache'e nie mają serii do wykresów — wymuś świeże wyliczenie.
    if (!stored.plan?.projection?.chart?.ages?.length) return null;

    const body = wzPlanBody();
    const signature = wzCanonicalJson(body);
    if (stored.body) {
        if (wzCanonicalJson(stored.body) !== signature) return null;
    } else if (!allowLegacy || Number(stored.path || 1) !== wzCurrentPath()) {
        return null;
    }
    return { stored, body, signature };
}

function wzMigratePayrollState(state) {
    const fields = state?.fields || [];
    const hasPpkState = fields.some((field) => field.name === "wzPpkState");
    const hasPpeState = fields.some((field) => field.name === "wzPpeState");
    const fieldValue = (id) => fields.find((field) => field.id === id)?.value;
    const fieldChecked = (id) => Boolean(fields.find((field) => field.id === id)?.checked);
    if (!hasPpkState) {
        const balance = parseFloat(fieldValue("wzPpkBalance")) || 0;
        const next = fieldChecked("wzUsePpk") ? "active" : (balance > 0 ? "paused" : "never");
        const radio = document.querySelector(`input[name="wzPpkState"][value="${next}"]`);
        if (radio) radio.checked = true;
    }
    if (!hasPpeState) {
        const balance = parseFloat(fieldValue("wzPpeBalance")) || 0;
        const next = fieldChecked("wzUsePpe") ? "active" : (balance > 0 ? "paused" : "never");
        const radio = document.querySelector(`input[name="wzPpeState"][value="${next}"]`);
        if (radio) radio.checked = true;
    }
}

// ?cel=1|2|3 z landingu zaznacza pytanie przewodnie bez zapisu stanu —
// stary zapis zostaje do przywrócenia, dopóki użytkownik czegoś nie zmieni.
function wzApplyGoalFromUrl() {
    const goal = new URLSearchParams(window.location.search || "").get("cel");
    if (!["1", "2", "3"].includes(goal)) return;
    const radio = document.querySelector(`input[name="wzPath"][value="${goal}"]`);
    if (!radio) return;
    radio.checked = true;
    wzSyncPathUI();
    wzSyncSemiBounds();
    wzShowStep(wzCurrentStep, false);
}

function wzRestoreIfRequested() {
    const params = new URLSearchParams(window.location.search || "");
    if (!params.get("restore")) return false;

    let state = null;
    try {
        const rawState = localStorage.getItem(WZ_STATE_KEY)
            || localStorage.getItem(WZ_LEGACY_STATE_KEY);
        if (rawState) state = JSON.parse(rawState);
    } catch {
        state = null;
    }
    if (state && Number(state.version) !== WZ_STATE_VERSION) state = null;

    wzRestoring = true;
    if (state) {
        try {
            wzRestoreFormState(state.fields || []);
            wzMigratePayrollState(state);
            wzRenderObligations(
                state.obligations || wzLegacyObligationsFromFields(state.fields || [])
            );
            wzRestoreCapitalState(state.rows || []);
            wzApplyDefaultAccountRois();
            wzAllocationMode = state.allocationMode === "manual" ? "manual" : "auto";
            wzManualAllocations = state.manualAllocations || null;
            wzManualVehicles = state.manualVehicles || {};
            wzManualTouched = state.manualTouched == null
                ? Boolean(state.manualAllocations)
                : Boolean(state.manualTouched);
            wzSuggested = state.suggested || null;
            wzSuggestSignature = state.suggestSignature || "";
            wzSelectedScenario = state.selectedScenario || "realne";
            wzRetirementTouched = Boolean(state.retirementTouched);
            wzPlanEndTouched = Boolean(state.planEndTouched);
            wzSalaryTouched = state.salaryTouched == null
                ? true
                : Boolean(state.salaryTouched);
            wzPayrollRatesTouched = Boolean(state.payrollRatesTouched);
            if (Number.isFinite(Number(state.longevityGrowth))) {
                wzLongevityGrowth = Number(state.longevityGrowth);
            }
            wzSalaryPreview = state.salaryPreview || null;
            wzEtatPeriodPrev = state.etatPeriodPrev || wzEtatPeriod();
            wzSyncAllPanels();
            wzApplyEtatPeriod(false);
            wzEtatPeriodPrev = wzEtatPeriod();
            wzUpdateSalaryLabels();
            wzUpdateSavingsHint();
            wzUpdateAllocationModeControl();
        } catch {
            state = null;
        }
    }
    wzRestoring = false;

    const cached = wzReadCachedPlan(!state);
    if (cached) {
        wzPlan = cached.stored.plan;
        wzPlanBodyCache = cached.body;
        wzPlanSignature = cached.signature;
        wzSelectedScenario = cached.stored.selectedScenario || wzSelectedScenario || "realne";
        wzCrashPlan = cached.stored.crashPlan || null;
        wzCrashPlanSignature = wzCrashPlan ? cached.signature : "";
        wzCrashMode = Boolean(cached.stored.crashMode);
        wzRenderObligations(cached.stored.plan.input?.obligations || []);
        wzShowStep("wynik", true);
        return true;
    }

    if (state) {
        const step = state.step === "wynik" ? "strategia" : state.step;
        wzShowStep(step || "cel", true);
        return true;
    }
    return false;
}

function wzInitActionIcons() {
    document.querySelectorAll("#wzFooter [data-icon]").forEach((el) => {
        el.innerHTML = iconSvg(el.dataset.icon);
    });
}

// Odznaki ikon: przy tytule kroku i w kafelkach wyboru (data-icon w HTML).
function wzInitBadges() {
    document.querySelectorAll(".wz-step[data-icon] > h2").forEach((title) => {
        if (title.querySelector(".icon-badge")) return;
        title.classList.add("title-with-badge");
        const icon = title.closest(".wz-step").dataset.icon;
        title.insertAdjacentHTML("afterbegin", `<span class="icon-badge is-lg" aria-hidden="true">${iconSvg(icon)}</span>`);
    });
    document.querySelectorAll(".wz-path[data-icon]").forEach((card) => {
        if (card.querySelector(".wz-path-icon")) return;
        card.insertAdjacentHTML("beforeend", `<span class="icon-badge wz-path-icon" aria-hidden="true">${iconSvg(card.dataset.icon)}</span>`);
    });
}

function wzInit() {
    if (wzInitialized) return;
    wzInitialized = true;
    wzInitActionIcons();
    wzInitBadges();

    const scope = document.querySelector(".wizard") || document;
    if (typeof initTipAnchoring === "function") initTipAnchoring();
    wzInitPayrollRateControls();
    initNumControls(scope);

    const ranges = [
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
    ranges.forEach(([rangeId, inputId]) => wzSyncRange(rangeId, inputId));

    wzBuildShelterPicker();
    wzInitCapitalAddButtons();
    wzSyncSingleButtons();
    wzSyncMultiAddButtons();
    wzBindEvents();
    wzUpdateAllocationModeControl();
    wzLoadAccountConfig();
    wzSyncAllPanels();
    wzApplyEtatPeriod(false);
    wzApplyPlanEndDefault();
    wzApplyDefaultSalary();
    wzEtatPeriodPrev = wzEtatPeriod();
    wzUpdateSavingsHint();
    wzShowStep("cel");

    // Pierwszy podgląd pensji jest opóźniony, żeby nie konkurować z renderingiem.
    setTimeout(wzScheduleSalaryPreview, 150);

    let savedState = false;
    try {
        savedState = Boolean(
            localStorage.getItem(WZ_STATE_KEY)
            || localStorage.getItem(WZ_LEGACY_STATE_KEY)
        );
    } catch {
        savedState = false;
    }
    const restored = wzRestoreIfRequested();
    if (!restored) wzApplyGoalFromUrl();
    wzStateReady = true;
    wzRefreshSaveControls(savedState, { resumable: savedState && !restored });
    // Zwykłe wejście na /wizard nie może nadpisać zapisanego stanu; zapisujemy
    // dopiero po interakcji (wzTouch / zmiana kroku). Przy ?restore utrwalamy
    // odtworzony stan.
    if (restored) wzSaveState();
}

document.addEventListener("DOMContentLoaded", wzInit);
