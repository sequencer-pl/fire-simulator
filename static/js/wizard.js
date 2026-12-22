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
    wzEl("wzOnboardingDismiss")?.addEventListener("click", wzDismissOnboarding);
    const saveBeforeHelp = (event) => {
        if (event.target.closest?.('a[href^="/help"]')) wzSaveState();
    };
    wizard.addEventListener("click", saveBeforeHelp);
    wizard.addEventListener("auxclick", saveBeforeHelp);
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
        if (target.id === "wzAge" || target.id === "wzAgeRange") {
            wzMarkCopiedAgeEdited();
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
            const retirement = statutoryRetirementAge(wzAccountConfig, gender);
            if (!wzRetirementTouched && retirement != null) {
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
        if (target.id === "wzAge" || target.id === "wzAgeRange") {
            wzMarkCopiedAgeEdited();
        }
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
            } else if (wzCurrentStep === "employee" || wzCurrentStep === "b2b") {
                wzShowStep(wzEmployment() === "b2b" ? "b2b" : "employee");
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
            wzHideConfirmPanels();
            wzEl("wzResetConfirm")?.classList.remove("hidden");
            return;
        }
        const startNew = event.target.closest("#wzStartNewBtn");
        if (startNew) {
            wzHideConfirmPanels();
            wzEl("wzResetConfirm")?.classList.remove("hidden");
            return;
        }
        const seedNew = event.target.closest("#wzSeedNewBtn");
        if (seedNew) {
            wzOpenSeedConfirm();
            return;
        }
        const seedConfirm = event.target.closest("#wzSeedConfirmBtn");
        if (seedConfirm) {
            wzHideConfirmPanels();
            wzSeedFromSavedData();
            return;
        }
        const seedCancel = event.target.closest("#wzSeedCancelBtn");
        if (seedCancel) {
            wzHideConfirmPanels();
            return;
        }
        const seedDownload = event.target.closest("#wzSeedDownloadBtn");
        if (seedDownload) {
            wzDownloadStoredPlan();
            return;
        }
        const clearData = event.target.closest("#wzClearDataBtn");
        if (clearData) {
            wzHideConfirmPanels();
            wzEl("wzClearAllConfirm")?.classList.remove("hidden");
            return;
        }
        const clearAllConfirm = event.target.closest("#wzClearAllConfirmBtn");
        if (clearAllConfirm) {
            if (typeof clearFireBrowserData === "function") clearFireBrowserData();
            window.location.assign(window.location.pathname);
            return;
        }
        const clearAllCancel = event.target.closest("#wzClearAllCancelBtn");
        if (clearAllCancel) {
            wzHideConfirmPanels();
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
            wzHideConfirmPanels();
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

function wzFormatSavedDate(iso) {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    return `${day}.${month}.${date.getFullYear()}`;
}

function wzHideConfirmPanels() {
    ["wzResetConfirm", "wzSeedConfirm", "wzClearAllConfirm"].forEach((id) => {
        wzEl(id)?.classList.add("hidden");
    });
}

function wzReadSavedState() {
    try {
        const raw = localStorage.getItem(WZ_STATE_KEY);
        if (!raw) return null;
        const state = JSON.parse(raw);
        if (!state || Number(state.version) !== WZ_STATE_VERSION) return null;
        return state;
    } catch {
        return null;
    }
}

function wzReadStoredPlan() {
    try {
        const raw = localStorage.getItem(WIZARD_PLAN_KEY);
        if (!raw) return null;
        const stored = JSON.parse(raw);
        if (!stored?.plan || Number(stored.version) !== WIZARD_PLAN_VERSION) return null;
        return stored;
    } catch {
        return null;
    }
}

function wzSyncCopiedNote() {
    const note = wzEl("wzSeedNote");
    if (note) {
        const visible = Boolean(wzCopiedFrom) && wzCurrentStep === "cel";
        note.classList.toggle("hidden", !visible);
        if (visible) {
            const date = wzFormatSavedDate(wzCopiedFrom.at);
            note.textContent = date
                ? `Ten plan zaczyna się od poprzednich danych początkowych (zapisano ${date}). Każdą wartość możesz zmienić.`
                : "Ten plan zaczyna się od poprzednich danych początkowych. Każdą wartość możesz zmienić.";
        }
    }
    const ageNote = wzEl("wzCopiedAgeNote");
    if (ageNote) {
        const visible = Boolean(wzCopiedFrom) && !wzCopiedFrom.ageEdited;
        ageNote.classList.toggle("hidden", !visible);
        if (visible) {
            const date = wzFormatSavedDate(wzCopiedFrom.at);
            ageNote.textContent = date
                ? `Wiek z zapisanych odpowiedzi (zapisano ${date}). Sprawdź, czy jest aktualny.`
                : "Wiek z zapisanych odpowiedzi. Sprawdź, czy jest aktualny.";
        }
    }
}

function wzMarkCopiedAgeEdited() {
    if (!wzCopiedFrom || wzCopiedFrom.ageEdited) return;
    wzCopiedFrom.ageEdited = true;
    wzSyncCopiedNote();
    wzScheduleStateSave();
}

function wzClearCopiedFrom() {
    if (!wzCopiedFrom) return;
    wzCopiedFrom = null;
    wzSyncCopiedNote();
    wzSaveState();
}

function wzMarkRestorableUrl() {
    try {
        const params = new URLSearchParams(window.location.search || "");
        params.delete("cel");
        params.set("restore", "1");
        const query = params.toString();
        window.history.replaceState(
            null,
            "",
            `${window.location.pathname}?${query}${window.location.hash || ""}`
        );
    } catch {
        // Bez History API odświeżenie wróci do panelu powrotu.
    }
}

function wzSetCheckedRadio(name, value) {
    document.querySelectorAll(`input[name="${name}"]`).forEach((el) => {
        if (el.value === value) el.checked = true;
    });
}

function wzSetPairValue(id, rangeId, value) {
    wzSetValue(id, value);
    wzSetValue(rangeId, value);
}

function wzResetScenarioDecisions() {
    wzSetCheckedRadio("wzPath", "1");
    wzSetCheckedRadio("wzFireStyle", "full");
    wzSetCheckedRadio("wzOptimizeMode", "auto");
    wzSetCheckedRadio("wzRiskProfile", "balanced");
    wzSetCheckedRadio("wzPriority", "payout");
    wzSetCheckedRadio("wzHasObligations", "no");

    wzSetPairValue("wzTarget", "wzTargetRange", 6000);
    wzSetPairValue("wzSemiAge", "wzSemiAgeRange", 48);
    wzSetPairValue("wzSemiNet", "wzSemiNetRange", 4500);
    wzSetPairValue("wzSemiSavings", "wzSemiSavingsRange", 0);
    wzSetPairValue("wzRe", "wzReRange", 55);
    wzSetPairValue("wzReLiqAge", "wzReLiqAgeRange", 0);
    wzSetPairValue("wzBequest", "wzBequestRange", 0);
    wzSetPairValue("wzPlanEnd", "wzPlanEndRange", 85);

    const gender = wzRadio("wzGender", "m");
    const retirement = statutoryRetirementAge(wzAccountConfig, gender);
    const retirementAge = Number.isFinite(retirement) && retirement > 0 ? retirement : 65;
    wzSetPairValue("wzRetirement", "wzRetirementRange", retirementAge);
    wzRetirementTouched = false;
    wzPlanEndTouched = false;

    wzAllocationMode = "auto";
    wzManualAllocations = null;
    wzManualVehicles = {};
    wzManualTouched = false;
    wzSuggested = null;
    wzSuggestSignature = "";
    wzSuggestLoading = false;
    wzLastSeedProfile = "balanced";
    wzSelectedScenario = "base";
    wzCrashMode = false;
    wzCrashPlan = null;
    wzCrashPlanSignature = "";
    wzCrashError = "";

    wzSyncPathUI();
    wzSyncFireStyle();
    wzSyncObligationsBox();
    wzSyncModeUI();
    wzApplyPlanEndDefault();
    wzSyncAgeBounds();
}

function wzOpenSeedConfirm() {
    const state = wzReadSavedState();
    if (!state) return;
    wzHideConfirmPanels();
    const storedPlan = wzReadStoredPlan();
    const date = wzFormatSavedDate(state.savedAt || storedPlan?.savedAt || "");
    const text = wzEl("wzSeedConfirmText");
    if (text) {
        text.textContent = `Skopiujemy fakty z poprzednich odpowiedzi${date ? ` (zapisano ${date})` : ""}. Cel, wiek emerytalny, horyzont i pozostałe decyzje wrócą do domyślnych. Zastąpi to dotychczasowy zapis Asystenta${storedPlan ? " i usunie zapisany wynik" : ""}.`;
    }
    wzEl("wzSeedDownloadBtn")?.classList.toggle("hidden", !storedPlan);
    wzEl("wzSeedConfirm")?.classList.remove("hidden");
}

function wzSeedFromSavedData() {
    const state = wzReadSavedState();
    if (!state) return false;
    const storedPlan = wzReadStoredPlan();
    const sourceAt = state.savedAt || storedPlan?.savedAt || null;

    wzRestoring = true;
    try {
        wzRestoreFormState(state.fields || []);
        wzRenderObligations([]);
        wzRestoreCapitalState(state.rows || []);
        document.querySelectorAll(".wz-cap-roi").forEach((input) => {
            input.value = "";
            input.dataset.defaultRoi = "";
            input.dataset.roiEdited = "false";
            wzSyncRoiReset(input);
        });
        wzResetScenarioDecisions();
        wzApplyDefaultAccountRois();
    } catch {
        wzRestoring = false;
        return false;
    }
    wzRestoring = false;

    wzPlan = null;
    wzPlanSignature = "";
    wzPlanBodyCache = null;
    wzCrashPlanSignature = "";
    wzSalaryPreview = null;
    wzSalaryPreviewCache = Object.create(null);
    wzSalaryTouched = Boolean(state.salaryTouched);
    wzPayrollRatesTouched = Boolean(state.payrollRatesTouched);
    wzCopiedFrom = { at: sourceAt || null, ageEdited: false };
    wzResumable = false;
    try {
        localStorage.removeItem(WIZARD_PLAN_KEY);
        localStorage.removeItem(WIZARD_DRAFT_KEY);
    } catch {
        // Brak dostępu do localStorage nie może zablokować nowego planu.
    }
    const resultBody = wzEl("wzResultBody");
    if (resultBody) resultBody.innerHTML = "";
    wzEl("wzResult")?.classList.add("hidden");
    wzEl("wzResultActions")?.classList.add("hidden");
    wzEl("wzOnboarding")?.classList.add("hidden");
    wzSyncAllPanels();
    const salaryInput = wzEl("wzEtatSalary");
    if (salaryInput) delete salaryInput.dataset.monthlyValue;
    wzApplyEtatPeriod(false);
    wzEtatPeriodPrev = wzEtatPeriod();
    wzUpdateSalaryLabels();
    wzUpdateSavingsHint();
    wzUpdateAllocationModeControl();
    wzSyncResumePanel();
    wzSyncCopiedNote();
    wzShowStep("cel", true);
    wzMarkRestorableUrl();
    wzScheduleSalaryPreview();
    return true;
}

function wzRefreshSaveControls(saved, { resumable = false } = {}) {
    wzEl("wzResetBtn")?.classList.toggle("hidden", !saved);
    wzResumable = resumable;
    wzSyncResumePanel();
}

// Czytelny panel powrotu stoi na pierwszym kroku tylko dopóki stary zapis
// nie został nadpisany nową odpowiedzią.
function wzSyncResumePanel() {
    const panel = wzEl("wzResumePanel");
    if (!panel) return;
    const visible = wzResumable && wzCurrentStep === "cel";
    panel.classList.toggle("hidden", !visible);
    if (visible) {
        const text = wzEl("wzResumeText");
        if (text) text.textContent = wzResumeLabel();
    }
}

function wzResumeLabel() {
    const state = wzReadSavedState();
    const hasPlan = Boolean(wzReadStoredPlan());
    const date = wzFormatSavedDate(state?.savedAt || wzReadStoredPlan()?.savedAt || "");
    const withDate = date ? ` z ${date}` : "";
    if (hasPlan && state?.step === "wynik") return `Masz zapisany plan${withDate}. Wróć do zapisanego wyniku.`;
    const step = state?.step === "wynik" ? "strategia" : state?.step;
    const label = WZ_STEP_LABELS[step];
    return label && step !== "cel"
        ? `Masz zapisany plan${withDate}. Wróć do kroku: ${label}.`
        : `Masz zapisany plan${withDate}. Wróć do zapisanych odpowiedzi.`;
}

function wzOnboardingDismissed() {
    try {
        return localStorage.getItem(WZ_ONBOARDING_KEY) === WZ_ONBOARDING_VERSION;
    } catch {
        return false;
    }
}

function wzShowOnboardingIfNeeded(savedState, restored) {
    const panel = wzEl("wzOnboarding");
    if (!panel) return;
    const show = !savedState && !restored && !wzOnboardingDismissed();
    panel.classList.toggle("hidden", !show);
}

function wzDismissOnboarding() {
    wzEl("wzOnboarding")?.classList.add("hidden");
    try {
        localStorage.setItem(WZ_ONBOARDING_KEY, WZ_ONBOARDING_VERSION);
    } catch {
        // Brak dostępu do localStorage nie może blokować kreatora.
    }
    const heading = document.querySelector('.wz-step[data-step-id="cel"] h2');
    if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
    }
}

function wzClearSavedState() {
    try {
        localStorage.removeItem(WZ_STATE_KEY);
        localStorage.removeItem(WIZARD_PLAN_KEY);
    } catch {
        // Brak dostępu do localStorage nie może blokować resetu.
    }
}

function wzSaveState() {
    if (!wzStateReady || wzRestoring) return;
    if (wzResumable) {
        wzResumable = false;
        wzSyncResumePanel();
    }
    clearTimeout(wzStateTimer);
    const state = {
        version: WZ_STATE_VERSION,
        savedAt: new Date().toISOString(),
        copiedFrom: wzCopiedFrom
            ? { at: wzCopiedFrom.at || null, ageEdited: Boolean(wzCopiedFrom.ageEdited) }
            : null,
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
        localStorage.setItem(WIZARD_PLAN_KEY, JSON.stringify({
            version: WIZARD_PLAN_VERSION,
            savedAt: new Date().toISOString(),
            plan: wzPlan,
            body,
            path: wzCurrentPath(),
            signature: wzPlanSignature || wzCanonicalJson(body),
            selectedScenario: wzSelectedScenario,
            // Plan z krachem wraca razem z planem (np. z Symulatora), bez przeliczania.
            crashPlan: wzCrashPlanSignature === wzPlanSignature ? wzCrashPlan : null,
            crashMode: wzCrashMode,
        }));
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

function wzReadCachedPlan() {
    let raw = null;
    try {
        raw = localStorage.getItem(WIZARD_PLAN_KEY);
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
    if (Number(stored.version) !== WIZARD_PLAN_VERSION) return null;

    const body = wzPlanBody();
    const signature = wzCanonicalJson(body);
    if (wzCanonicalJson(stored.body) !== signature) return null;
    return { stored, body, signature };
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
        const rawState = localStorage.getItem(WZ_STATE_KEY);
        if (rawState) state = JSON.parse(rawState);
    } catch {
        state = null;
    }
    if (state && Number(state.version) !== WZ_STATE_VERSION) state = null;

    wzRestoring = true;
    if (state) {
        try {
            wzRestoreFormState(state.fields || []);
            wzRenderObligations(state.obligations || []);
            wzRestoreCapitalState(state.rows || []);
            wzApplyDefaultAccountRois();
            wzAllocationMode = state.allocationMode === "manual" ? "manual" : "auto";
            wzManualAllocations = state.manualAllocations || null;
            wzManualVehicles = state.manualVehicles || {};
            wzManualTouched = Boolean(state.manualTouched);
            wzSuggested = state.suggested || null;
            wzSuggestSignature = state.suggestSignature || "";
            wzSelectedScenario = state.selectedScenario || "base";
            wzRetirementTouched = Boolean(state.retirementTouched);
            wzPlanEndTouched = Boolean(state.planEndTouched);
            wzSalaryTouched = Boolean(state.salaryTouched);
            wzPayrollRatesTouched = Boolean(state.payrollRatesTouched);
            wzCopiedFrom = state.copiedFrom && typeof state.copiedFrom === "object"
                ? { at: state.copiedFrom.at || null, ageEdited: Boolean(state.copiedFrom.ageEdited) }
                : null;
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

    const cached = wzReadCachedPlan();
    if (cached) {
        wzCopiedFrom = null;
        wzPlan = cached.stored.plan;
        wzPlanBodyCache = cached.body;
        wzPlanSignature = cached.signature;
        wzSelectedScenario = cached.stored.selectedScenario || wzSelectedScenario || "base";
        wzCrashPlan = cached.stored.crashPlan || null;
        wzCrashPlanSignature = wzCrashPlan ? cached.signature : "";
        wzCrashMode = Boolean(cached.stored.crashMode);
        if (!state) {
            // Brak zapisanego formularza: bierz odpowiedzi użytkownika z body, nie plan.input
            // (tam backend dokłada własne zobowiązania, np. składkę zdrowotną NFZ).
            wzRenderObligations(cached.stored.body?.answers?.obligations || []);
        }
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
        savedState = Boolean(localStorage.getItem(WZ_STATE_KEY));
    } catch {
        savedState = false;
    }
    const restored = wzRestoreIfRequested();
    if (!restored) wzApplyGoalFromUrl();
    wzStateReady = true;
    wzShowOnboardingIfNeeded(savedState, restored);
    wzRefreshSaveControls(savedState, { resumable: savedState && !restored });
    // Zwykłe wejście na /wizard nie może nadpisać zapisanego stanu; zapisujemy
    // dopiero po interakcji (wzTouch / zmiana kroku). Przy ?restore utrwalamy
    // odtworzony stan.
    if (restored) wzSaveState();
}

document.addEventListener("DOMContentLoaded", wzInit);
