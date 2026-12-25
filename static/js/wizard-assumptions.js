// Asystent — mini hero „Założenia” na ekranie wyniku i szybkie przeliczanie.
// Część wizard-*.js; wspólny stan w wizard-state.js, start w wizard.js.

const WZQ_PATHS = {
    1: ["savings", "age"],
    2: ["target", "age"],
    3: ["savings", "target"],
};

const WZQ_FIELDS = {
    savings: {
        key: "savings",
        label: "Teraz odkładasz",
        unit: "zł/mies.",
        icon: "cash",
        canonicalId: "wzSavings",
        rangeId: "wzSavingsRange",
        step: 100,
    },
    target: {
        key: "target",
        label: "Na FIRE potrzebujesz",
        unit: "zł/mies.",
        icon: "target",
        canonicalId: "wzTarget",
        rangeId: "wzTargetRange",
        step: 250,
    },
    age: {
        key: "age",
        label: "Wiek przejścia na FIRE",
        unit: "lat",
        icon: "calendar",
        canonicalId: "wzRe",
        rangeId: "wzReRange",
        step: 1,
    },
};

const WZQ_LOADER_OPENING_TIPS = [
    "Za chwilę zobaczysz wynik po zmianie założeń.",
    "Przeliczamy cały plan od nowa — wszystkie scenariusze, podatki i zobowiązania.",
];

let wzQuickRoot = null;
let wzQuickPath = null;
let wzQuickPanelOpen = false;
let wzQuickBusy = false;
let wzQuickCommitted = {};
let wzQuickSeq = 0;
let wzQuickDialogBound = false;

function wzQuickFields() {
    return (WZQ_PATHS[wzCurrentPath()] || []).map((key) => WZQ_FIELDS[key]);
}

function wzQuickCanonicalValue(key) {
    const field = WZQ_FIELDS[key];
    const input = field ? wzEl(field.canonicalId) : null;
    const value = parseFloat(input?.value);
    if (!Number.isFinite(value)) return key === "age" ? 55 : 0;
    return key === "age" ? Math.round(value) : value;
}

function wzQuickCanonicalValues() {
    return Object.fromEntries(
        wzQuickFields().map((field) => [field.key, wzQuickCanonicalValue(field.key)])
    );
}

function wzQuickFormatValue(field, value) {
    const number = Math.round(Number(value) || 0);
    if (field.key === "age") return `${number} lat`;
    return `${number.toLocaleString("pl-PL")} zł/mies.`;
}

function wzQuickSectionHtml() {
    return `
        <div class="wz-assumptions-head">
            <div class="wz-assumptions-copy">
                <div class="wz-assumptions-title-row">
                    <h3 class="wz-assumptions-title" id="wzAssumptionsTitle">Założenia</h3>
                    <div class="wz-assumptions-actions">
                        <button type="button" class="btn btn-secondary wz-quick-toggle"
                            id="wzQuickToggle" aria-expanded="false" aria-controls="wzQuickPanel">
                            <span class="wz-quick-toggle-icon" id="wzQuickToggleIcon" aria-hidden="true"></span>
                            <span id="wzQuickToggleLabel">Zmień założenia</span>
                        </button>
                    </div>
                </div>
                <p class="wz-assumptions-desc">
                    Na tych liczbach opiera się Twój wynik. Zmień je, a Asystent przeliczy cały plan od nowa.
                </p>
            </div>
            <span class="wz-assumptions-badge" id="wzAssumptionsBadge" aria-hidden="true"></span>
        </div>
        <ul class="wz-hero-stats wz-assumption-chips" id="wzAssumptionChips"></ul>
        <form class="wz-quick-panel card-inset" id="wzQuickPanel" hidden novalidate>
            <div class="wz-quick-fields">
                <div class="wz-quick-field" data-wzq-slot="0"></div>
                <div class="wz-quick-field" data-wzq-slot="1"></div>
            </div>
            <div class="wz-quick-error-slot" id="wzQuickError" hidden role="alert"></div>
            <div class="wz-quick-actions">
                <button type="submit" class="btn btn-primary" id="wzQuickSubmit" disabled>Przelicz plan</button>
                <button type="button" class="btn btn-ghost" id="wzQuickCancel">Anuluj</button>
            </div>
        </form>`;
}

function wzQuickSetToggle(open, section = wzQuickRoot) {
    if (!section) return;
    const toggle = section.querySelector("#wzQuickToggle");
    const label = section.querySelector("#wzQuickToggleLabel");
    const icon = section.querySelector("#wzQuickToggleIcon");
    if (toggle) toggle.setAttribute("aria-expanded", String(open));
    if (label) label.textContent = open ? "Zwiń" : "Zmień założenia";
    if (icon) icon.innerHTML = iconSvg(open ? "chevron" : "pencil");
}

function wzQuickCreateSection() {
    const card = document.createElement("section");
    card.className = "wz-result-card";
    card.dataset.resultsSection = "assumptions";
    const section = document.createElement("div");
    section.className = "wz-assumptions";
    section.id = "wzAssumptions";
    section.dataset.wzqRoot = "";
    section.setAttribute("aria-labelledby", "wzAssumptionsTitle");
    section.innerHTML = wzQuickSectionHtml();
    const badge = section.querySelector("#wzAssumptionsBadge");
    if (badge) badge.innerHTML = iconSvg("sliders");
    wzQuickSetToggle(false, section);
    wzQuickBind(section);
    card.appendChild(section);
    return card;
}

function wzQuickBind(section) {
    section.addEventListener("input", wzQuickOnInput);
    section.addEventListener("change", wzQuickOnInput);
    section.addEventListener("click", wzQuickOnClick);
    section.addEventListener("keydown", wzQuickOnKeydown);
    const form = section.querySelector("#wzQuickPanel");
    form?.addEventListener("submit", (event) => {
        event.preventDefault();
        event.stopPropagation();
        wzQuickSubmit();
    });
}

function wzQuickClearFieldError(key) {
    if (!wzQuickRoot) return;
    const input = wzQuickRoot.querySelector(`[data-wzq-number="${key}"]`);
    const field = input?.closest(".wz-quick-field");
    if (field) field.classList.remove("has-error");
    if (input) input.removeAttribute("aria-invalid");
    const error = wzQuickRoot.querySelector(`[data-wzq-error="${key}"]`);
    if (error) {
        error.textContent = "";
        error.hidden = true;
    }
}

function wzQuickClearBanner() {
    const slot = wzQuickRoot?.querySelector("#wzQuickError");
    if (!slot) return;
    slot.hidden = true;
    slot.innerHTML = "";
}

function wzQuickClearErrors() {
    wzQuickFields().forEach((field) => wzQuickClearFieldError(field.key));
    wzQuickClearBanner();
}

function wzQuickShowFieldError(key, message) {
    if (!wzQuickRoot) return;
    const input = wzQuickRoot.querySelector(`[data-wzq-number="${key}"]`);
    if (!input) return;
    const field = input.closest(".wz-quick-field");
    if (field) field.classList.add("has-error");
    input.setAttribute("aria-invalid", "true");
    const error = wzQuickRoot.querySelector(`[data-wzq-error="${key}"]`);
    if (error) {
        error.textContent = message;
        error.hidden = false;
    }
}

function wzQuickShowBanner(message) {
    const slot = wzQuickRoot?.querySelector("#wzQuickError");
    if (!slot) return;
    window.ResultsBanners.render(slot, [message], { variant: "danger" });
    slot.hidden = false;
}

function wzQuickClamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function wzQuickRangeBounds(field, value) {
    const current = Number.isFinite(Number(value)) ? Number(value) : 0;
    if (field.key === "age") {
        const age = wzInt("wzAge", 40);
        const retirement = wzInt("wzRetirement", 65);
        const planEnd = wzInt("wzPlanEnd", 85);
        const style = wzRadio("wzFireStyle", "full");
        let min = age + 1;
        if (style === "coast" || style === "barista") {
            min = Math.max(min, wzInt("wzSemiAge", 48) + 1);
        }
        let max = Math.min(95, retirement, planEnd - 1);
        if (current) {
            min = Math.min(min, Math.round(current));
            max = Math.max(max, Math.round(current));
        }
        if (max < min) max = min;
        return { min, max, step: 1 };
    }
    if (field.key === "target") {
        const min = WZ_MIN_TARGET_MONTHLY;
        const max = Math.max(30000, Math.ceil(Math.max(current, 0) / 1000) * 1000);
        return { min, max, step: field.step };
    }
    const min = 0;
    const max = Math.max(20000, Math.ceil(Math.max(current, 0) / 1000) * 1000);
    return { min, max, step: field.step };
}

function wzQuickNumberBounds(field, value) {
    if (field.key === "age") {
        const range = wzQuickRangeBounds(field, value);
        return { min: range.min, max: range.max };
    }
    if (field.key === "target") {
        return { min: WZ_MIN_TARGET_MONTHLY, max: 60000 };
    }
    return { min: 0, max: null };
}

function wzQuickRenderFields() {
    if (!wzQuickRoot) return;
    const fields = wzQuickFields();
    const slots = [...wzQuickRoot.querySelectorAll("[data-wzq-slot]")];
    slots.forEach((slot, index) => {
        const field = fields[index];
        if (!field) {
            slot.innerHTML = "";
            return;
        }
        const value = wzQuickCommitted[field.key];
        const bounds = wzQuickNumberBounds(field, value);
        const range = wzQuickRangeBounds(field, value);
        const esc = window.escapeHtml;
        const numberControl = numControlsHtml({
            type: "number",
            value: String(value),
            min: String(bounds.min),
            max: bounds.max == null ? "" : String(bounds.max),
            step: String(field.step),
            fieldClass: "wz-quick-number",
            aria: field.label,
            attrs: `id="wzQuickField-${field.key}" data-wzq-number="${field.key}" aria-describedby="wzQuickErr-${field.key}"`,
        });
        slot.dataset.key = field.key;
        slot.classList.remove("has-error");
        slot.innerHTML = `<label class="wz-quick-field-label" for="wzQuickField-${field.key}">${esc(field.label)}</label>
            <div class="wz-quick-field-controls">
                <div class="wz-quick-value">
                    ${numberControl}
                    <span class="wz-quick-unit">${esc(field.unit)}</span>
                </div>
                <input type="range" class="range wz-quick-range" id="wzQuickRange-${field.key}"
                    data-wzq-range="${field.key}" min="${range.min}" max="${range.max}"
                    step="${range.step}" value="${wzQuickClamp(Number(value) || 0, range.min, range.max)}"
                    aria-label="${esc(field.label)} (suwak)">
            </div>
            <span class="wz-quick-error" id="wzQuickErr-${field.key}"
                data-wzq-error="${field.key}" role="alert" hidden></span>`;
    });
}

function wzQuickRenderChips() {
    if (!wzQuickRoot) return;
    const chips = wzQuickRoot.querySelector("#wzAssumptionChips");
    if (!chips) return;
    chips.innerHTML = wzQuickFields()
        .map((field) => {
            const value = wzQuickCommitted[field.key];
            return `<li>
                <span class="icon-badge" aria-hidden="true">${iconSvg(field.icon)}</span>
                <span><span class="wz-hero-stat-label">${escapeHtml(field.label)}</span>
                <strong>${escapeHtml(wzQuickFormatValue(field, value))}</strong></span>
            </li>`;
        })
        .join("");
}

function wzQuickDraftValues() {
    const values = {};
    wzQuickFields().forEach((field) => {
        const input = wzQuickRoot?.querySelector(`[data-wzq-number="${field.key}"]`);
        values[field.key] = parseFloat(input?.value ?? "");
    });
    return values;
}

function wzQuickNormalize(key, value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return NaN;
    return key === "age" ? Math.round(number) : number;
}

function wzQuickIsDirty() {
    if (!wzQuickRoot || !wzQuickPanelOpen) return false;
    const draft = wzQuickDraftValues();
    return wzQuickFields().some((field) => {
        const value = wzQuickNormalize(field.key, draft[field.key]);
        const committed = wzQuickNormalize(field.key, wzQuickCommitted[field.key]);
        return !Number.isFinite(value) || value !== committed;
    });
}

function wzQuickUpdateSubmitState() {
    if (!wzQuickRoot) return;
    const submit = wzQuickRoot.querySelector("#wzQuickSubmit");
    const cancel = wzQuickRoot.querySelector("#wzQuickCancel");
    const blocked = wzQuickBusy || wzPlanLoading;
    if (submit) submit.disabled = blocked || !wzQuickIsDirty();
    if (cancel) cancel.disabled = blocked;
}

function wzQuickFocusFirstField() {
    if (!wzQuickRoot) return;
    const first = wzQuickRoot.querySelector("[data-wzq-number]");
    first?.focus();
}

function wzQuickSetPanel(open, { focus = false, reset = true } = {}) {
    if (!wzQuickRoot) return;
    const form = wzQuickRoot.querySelector("#wzQuickPanel");
    if (!form) return;
    if (open === wzQuickPanelOpen) {
        if (open && focus) wzQuickFocusFirstField();
        return;
    }
    if (open) {
        wzQuickCommitted = wzQuickCanonicalValues();
        wzQuickRenderFields();
        wzQuickRenderChips();
        wzQuickClearErrors();
        wzQuickPanelOpen = true;
        form.hidden = false;
        wzQuickSetToggle(true);
        wzQuickUpdateSubmitState();
        if (focus) wzQuickFocusFirstField();
        return;
    }
    wzQuickPanelOpen = false;
    form.hidden = true;
    wzQuickSetToggle(false);
    if (reset) wzQuickClearErrors();
    wzQuickUpdateSubmitState();
    if (focus) wzQuickRoot.querySelector("#wzQuickToggle")?.focus({ preventScroll: true });
}

function wzQuickOnInput(event) {
    event.stopPropagation();
    if (event.type === "change" || !wzQuickRoot) return;
    const target = event.target;
    if (typeof target?.matches !== "function") return;
    if (target.matches("[data-wzq-number]")) {
        const key = target.dataset.wzqNumber;
        const range = wzQuickRoot.querySelector(`[data-wzq-range="${key}"]`);
        const value = parseFloat(target.value);
        if (range && Number.isFinite(value)) {
            const min = parseFloat(range.min);
            const max = parseFloat(range.max);
            range.value = String(wzQuickClamp(value, min, max));
        }
        wzQuickClearFieldError(key);
        wzQuickClearBanner();
        wzQuickUpdateSubmitState();
        return;
    }
    if (target.matches("[data-wzq-range]")) {
        const key = target.dataset.wzqRange;
        const input = wzQuickRoot.querySelector(`[data-wzq-number="${key}"]`);
        if (input) input.value = target.value;
        wzQuickClearFieldError(key);
        wzQuickClearBanner();
        wzQuickUpdateSubmitState();
    }
}

function wzQuickOnClick(event) {
    const toggle = event.target.closest?.("#wzQuickToggle");
    if (toggle) {
        if (wzQuickBusy) return;
        wzQuickSetPanel(!wzQuickPanelOpen, { focus: true });
        return;
    }
    const cancel = event.target.closest?.("#wzQuickCancel");
    if (cancel) {
        if (wzQuickBusy) return;
        wzQuickSetPanel(false, { focus: true });
    }
}

function wzQuickOnKeydown(event) {
    if (event.key !== "Escape" || !wzQuickPanelOpen || wzQuickBusy) return;
    event.preventDefault();
    wzQuickSetPanel(false, { focus: true });
}

function wzQuickValidateDraft() {
    const draft = wzQuickDraftValues();
    for (const field of wzQuickFields()) {
        const raw = draft[field.key];
        if (!Number.isFinite(raw)) {
            return { key: field.key, message: `Podaj wartość w polu „${field.label}”.` };
        }
        let error = null;
        if (field.key === "savings") error = wzSavingsError(raw);
        else if (field.key === "target") error = wzTargetError(raw);
        else if (field.key === "age") {
            error = wzFireAgeError(raw) || wzSemiAgeError(Math.round(raw));
        }
        if (error) return { key: field.key, message: error.message };
    }
    return null;
}

function wzQuickBody(values) {
    const path = wzCurrentPath();
    const body = wzPlanBody();
    if (!body.answers) body.answers = {};
    if (path !== 2 && Object.prototype.hasOwnProperty.call(values, "savings")) {
        body.answers.savings = values.savings;
    }
    if (path !== 3 && Object.prototype.hasOwnProperty.call(values, "age")) {
        body.answers.retire_early_age = values.age;
    }
    if (path !== 1 && Object.prototype.hasOwnProperty.call(values, "target")) {
        body.target_monthly = values.target;
    }
    return body;
}

function wzQuickApplyCanonical(values) {
    const path = wzCurrentPath();
    const fields = wzQuickFields();
    const ageChanged = fields.some((field) => field.key === "age")
        && wzQuickNormalize("age", values.age) !== wzQuickNormalize("age", wzQuickCommitted.age);
    fields.forEach((field) => {
        const input = wzEl(field.canonicalId);
        if (input) input.value = String(values[field.key]);
        const range = wzEl(field.rangeId);
        if (range) range.value = String(values[field.key]);
    });
    if (fields.some((field) => field.key === "savings")) {
        wzUpdateSavingsHint();
        const input = wzEl("wzSavings");
        const range = wzEl("wzSavingsRange");
        if (input && range) range.value = input.value;
    }
    if (ageChanged) {
        wzSyncAgeBounds();
        wzSyncSemiBounds();
        wzSyncObligationRedirects();
        if (typeof wzMarkCopiedAgeEdited === "function") wzMarkCopiedAgeEdited();
    }
    if (wzAllocationMode === "manual" && wzSuggested) {
        // Ręczny podział trzyma udziały w wzSuggested/Manual; nie wolno go
        // skasować, bo kolejne przeliczenie zgubiłoby alokację. Wymuszamy tylko
        // ponowną propozycję przy następnym wejściu w krok „Podział wpłat”.
        if ((path === 1 || path === 3) && Object.prototype.hasOwnProperty.call(values, "savings")) {
            wzSuggested.pool_monthly = values.savings;
        }
        wzSuggestSignature = "";
    } else {
        wzInvalidateSuggestion();
    }
}

function wzQuickSubmit() {
    if (wzQuickBusy || wzPlanLoading || !wzQuickPanelOpen) return;
    if (!wzQuickIsDirty()) {
        wzQuickUpdateSubmitState();
        return;
    }
    const error = wzQuickValidateDraft();
    if (error) {
        wzQuickClearBanner();
        wzQuickShowFieldError(error.key, error.message);
        wzQuickUpdateSubmitState();
        wzQuickRoot?.querySelector(`[data-wzq-number="${error.key}"]`)?.focus();
        return;
    }
    wzQuickClearErrors();
    const draft = wzQuickDraftValues();
    const values = Object.fromEntries(
        wzQuickFields().map((field) => [field.key, wzQuickNormalize(field.key, draft[field.key])])
    );
    wzQuickRun(values, wzQuickBody(values));
}

function wzQuickOpenLoader() {
    const dialog = wzEl("wzQuickLoaderDialog");
    const slot = wzEl("wzQuickLoaderSlot");
    const panel = wzEl("wzQuickLoaderPanel");
    if (!dialog || !slot) return;
    slot.innerHTML = window.HintLoader.html("Przeliczam Twój plan…", "Trwa obliczanie planu");
    window.HintLoader.start(slot, WZ_PLAN_LOADER_TIPS, WZQ_LOADER_OPENING_TIPS);
    if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
    } else {
        dialog.setAttribute("open", "");
    }
    panel?.focus({ preventScroll: true });
    if (!wzQuickDialogBound) {
        wzQuickDialogBound = true;
        dialog.addEventListener("cancel", (event) => event.preventDefault());
    }
}

function wzQuickCloseLoader() {
    const dialog = wzEl("wzQuickLoaderDialog");
    const slot = wzEl("wzQuickLoaderSlot");
    if (slot) {
        window.HintLoader.stop(slot);
        slot.innerHTML = "";
    }
    if (!dialog) return;
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else dialog.removeAttribute("open");
}

function wzQuickHandleSuccess(data, values) {
    wzQuickApplyCanonical(values);
    if (
        wzAllocationMode === "manual"
        && wzSuggested
        && wzCurrentPath() === 2
    ) {
        const solved = Number(data?.solved?.savings_monthly);
        if (Number.isFinite(solved)) wzSuggested.pool_monthly = solved;
    }
    wzQuickCommitted = wzQuickCanonicalValues();
    wzQuickSetPanel(false, { focus: false, reset: false });
    wzQuickClearErrors();
    wzQuickRenderChips();

    wzFormVersion += 1;
    wzPlan = data;
    wzPlanBodyCache = wzPlanBody();
    wzPlanSignature = wzCanonicalJson(wzPlanBodyCache);

    // Stary plan z krachem jest nieaktualny — dociągniemy nowy dla nowej sygnatury.
    wzCrashSeq += 1;
    wzCrashPending = false;
    wzCrashPlan = null;
    wzCrashError = "";
    wzCrashPlanSignature = "";

    wzEl("wzResultError")?.classList.add("hidden");
    wzEl("wzResult")?.classList.remove("hidden");
    wzRenderResult(data);
    wzSavePlanCache();
    wzSaveState();
    wzUpdateActions();
    wzQuickRoot?.querySelector("#wzQuickToggle")?.focus({ preventScroll: true });
}

function wzQuickHandleError(err) {
    let message = err?.message || "Nie udało się przeliczyć planu.";
    if (err?.status === 429) {
        const seconds = typeof wzRetryAfterSeconds === "function"
            ? wzRetryAfterSeconds(err.retryAfter)
            : null;
        message = `Asystent ma limit zapytań.${seconds ? ` Spróbuj ponownie za ${seconds} s.` : " Spróbuj ponownie za chwilę."}`;
    }
    wzQuickShowBanner(message);
    wzQuickRoot?.querySelector("#wzQuickSubmit")?.focus({ preventScroll: true });
}

async function wzQuickRun(values, body) {
    const seq = ++wzQuickSeq;
    const version = wzFormVersion;
    wzQuickBusy = true;
    wzQuickUpdateSubmitState();
    wzQuickOpenLoader();
    try {
        const data = await wzPostJson("/api/wizard/plan", body, "Błąd planowania.");
        if (seq !== wzQuickSeq) return;
        if (version !== wzFormVersion) return;
        wzQuickCloseLoader();
        wzQuickHandleSuccess(data, values);
    } catch (err) {
        if (seq !== wzQuickSeq) return;
        wzQuickCloseLoader();
        wzQuickHandleError(err);
    } finally {
        if (seq === wzQuickSeq) {
            wzQuickBusy = false;
            wzQuickCloseLoader();
            wzQuickUpdateSubmitState();
        }
    }
}

function wzAssumptionsEnsure(root) {
    if (!root) return;
    const hero = root.querySelector('[data-results-section="hero"]');
    if (!hero) return;
    let section = root.querySelector(".wz-assumptions");
    if (!section || !section.isConnected) {
        wzQuickSeq += 1;
        wzQuickBusy = false;
        wzQuickPanelOpen = false;
        wzQuickCommitted = {};
        wzQuickPath = null;
        const card = wzQuickCreateSection();
        hero.after(card);
        section = card.querySelector(".wz-assumptions");
        wzQuickRoot = section;
        wzQuickCloseLoader();
    } else {
        wzQuickRoot = section;
    }
    const path = wzCurrentPath();
    if (wzQuickPath !== path) {
        wzQuickPath = path;
        wzQuickCommitted = wzQuickCanonicalValues();
        wzQuickRenderChips();
        wzQuickPanelOpen = false;
        const form = section.querySelector("#wzQuickPanel");
        if (form) form.hidden = true;
        wzQuickSetToggle(false);
        wzQuickClearErrors();
    } else if (!wzQuickPanelOpen) {
        wzQuickCommitted = wzQuickCanonicalValues();
        wzQuickRenderChips();
    }
    wzQuickUpdateSubmitState();
}

function wzAssumptionsLeaveResult() {
    if (!wzQuickRoot || wzQuickBusy) return;
    if (wzQuickPanelOpen) wzQuickSetPanel(false, { focus: false });
}
