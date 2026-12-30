// Asystent — Drzewo kroków, widoczność paneli i podglądy pensji.
// Część wizard-*.js; wspólny stan w wizard-state.js, start w wizard.js.

// --- Drzewo kroków ----------------------------------------------------------

const WZ_RISK_STRATEGY = {
    cautious: "conservative",
    balanced: "balanced",
    dynamic: "aggressive",
};
function wzRiskProfile() {
    return wzRadio("wzRiskProfile", "balanced");
}

function wzStrategyForRisk() {
    return WZ_RISK_STRATEGY[wzRiskProfile()] || "balanced";
}

function wzOptimizeMode() {
    return wzRadio("wzOptimizeMode", "auto");
}

function wzIsAutoPlan() {
    return wzOptimizeMode() === "auto";
}

function wzStepOrder() {
    const employment = wzEmployment();
    const paidStep = employment === "not_working"
        ? []
        : [employment === "b2b" ? "b2b" : "employee"];
    return [
        "cel",
        "profil",
        ...paidStep,
        "zus",
        "oszczednosci",
        "kapital",
        "sabbatical",
        "strategia",
        "wynik",
    ];
}

// Nazwy ze słowniczka (DESIGN §7) są kanoniczne — UI normalizuje etykiety
// z odpowiedzi API, żeby nie wracały warianty „kryzysowy/bazowy/optymistyczny”.
const WZ_SCENARIO_LABELS = Object.fromEntries(
    window.ResultsView.SCENARIOS.map((item) => [item.key, item.label])
);

const WZ_STEP_LABELS = {
    cel: "Cel",
    profil: "Profil",
    employee: "Etat",
    b2b: "B2B",
    zus: "ZUS i OFE",
    oszczednosci: "Oszczędności",
    kapital: "Kapitał",
    sabbatical: "Horyzont",
    strategia: "Podział wpłat",
    wynik: "Wynik",
};

function wzRenderStepLabels(order, index) {
    const map = wzEl("wzStepLabels");
    if (!map) return;
    map.style.setProperty("--wz-steps", String(order.length));
    map.innerHTML = order.map((step, i) => {
        const label = WZ_STEP_LABELS[step] || step;
        const state = [
            i < index ? "is-done" : i === index ? "is-current" : "is-upcoming",
            i === index - 1 ? "is-prev" : "",
            i === index + 1 ? "is-next" : "",
        ].filter(Boolean).join(" ");
        const mark = i < index ? iconSvg("check") : "";
        return `<li class="${state}"><span class="wz-step-label">${mark}<span class="wz-step-label-text">${escapeHtml(label)}</span></span></li>`;
    }).join("");
}

function wzPlanStepId() {
    const order = wzStepOrder();
    return order.length > 1 ? order[order.length - 2] : "wynik";
}

function wzQuestionForPath(path = wzCurrentPath()) {
    if (path === 2) return "Ile muszę odkładać?";
    if (path === 3) return "Kiedy mogę przejść na FIRE?";
    return "Jaki budżet na życie?";
}

function wzShowStep(stepId, focus = false) {
    const order = wzStepOrder();
    const id = order.includes(stepId) ? stepId : order[0];
    wzCurrentStep = id;
    wzClearValidationError();
    ["wzResetConfirm", "wzSeedConfirm"].forEach((confirmId) => {
        wzEl(confirmId)?.classList.add("hidden");
    });

    document.querySelectorAll(".wz-step").forEach((el) => {
        el.classList.toggle("hidden", el.dataset.stepId !== id);
    });
    if (id !== "wynik") {
        window.ResultsCharts?.hideTips?.();
        window.ResultsPlanTime?.hideTips?.();
        if (typeof wzAssumptionsLeaveResult === "function") wzAssumptionsLeaveResult();
    }

    const index = order.indexOf(id);
    const progress = wzEl("wzProgressBar");
    if (progress) {
        progress.style.width = `${((index + 1) / order.length) * 100}%`;
        progress.setAttribute("aria-valuenow", String(index + 1));
        progress.setAttribute("aria-valuemax", String(order.length));
        progress.setAttribute("aria-valuetext", `${WZ_STEP_LABELS[id] || id} — krok ${index + 1} z ${order.length}`);
    }

    const count = wzEl("wzStepCount");
    if (count) count.textContent = `Krok ${index + 1} / ${order.length}`;
    wzRenderStepLabels(order, index);

    const back = wzEl("wzBackBtn");
    if (back) back.classList.toggle("hidden", index === 0);
    document.body.classList.toggle("wz-focus", id !== "wynik");
    if (typeof wzSyncResumePanel === "function") wzSyncResumePanel();
    if (typeof wzSyncCopiedNote === "function") wzSyncCopiedNote();

    if (id === "kapital" && wzAllocationMode === "manual") {
        wzSeedManualVehicles();
    }
    if (id === "strategia") {
        wzSyncModeUI();
        wzAllocationMode = wzIsAutoPlan() ? "auto" : "manual";
        wzSyncSeedSelection();
        if (!wzIsAutoPlan()) {
            wzUpdateAllocationModeControl();
            wzRefreshSuggestion();
        }
    }
    if (id === "wynik" && wzPlan) wzRenderResult(wzPlan);

    wzUpdateActions();

    if (typeof window.scrollTo === "function") {
        window.scrollTo({ top: 0, behavior: "smooth" });
    }
    if (focus) {
        const heading = document.querySelector(`.wz-step[data-step-id="${id}"] h2`);
        if (heading) {
            heading.setAttribute("tabindex", "-1");
            heading.focus({ preventScroll: true });
        }
    }
    wzSaveState();
}

function wzUpdateActions() {
    const next = wzEl("wzNextBtn");
    if (!next) return;
    const planStep = wzPlanStepId();
    const suggestBusy = wzSuggestLoading
        && !wzIsAutoPlan()
        && (wzCurrentStep === planStep || wzCurrentStep === "wynik");
    next.disabled = wzPlanLoading || suggestBusy;
    next.setAttribute("aria-disabled", String(next.disabled));

    let label = "Dalej";
    let planReady = false;
    if (wzCurrentStep === planStep) {
        label = suggestBusy ? "Przeliczam podział…" : "Wylicz plan";
    } else if (wzCurrentStep === "wynik") {
        planReady = Boolean(wzPlan);
        label = wzPlanLoading ? "Wyliczam..." : planReady ? "Dostosuj w symulatorze" : "Wylicz plan";
    }
    if (label === "Dostosuj w symulatorze") {
        next.innerHTML = '<span class="btn-label-long">Dostosuj w symulatorze</span><span class="btn-label-short">Symulator</span>';
    } else {
        next.textContent = wzPlanLoading && wzCurrentStep === "wynik" ? "Wyliczam..." : label;
    }
    next.classList.toggle("btn-real", planReady && !wzPlanLoading);
    next.classList.toggle("btn-primary", !(planReady && !wzPlanLoading));
    const exportBtn = wzEl("wzExportBtn");
    if (exportBtn) {
        const exportVisible = wzCurrentStep === "wynik" && planReady && !wzPlanLoading;
        exportBtn.classList.toggle("hidden", !exportVisible);
        wzEl("wzFooter")?.classList.toggle("has-export", exportVisible);
    }
}

function wzNext() {
    if (wzPlanLoading) return;

    if (wzCurrentStep === "wynik") {
        if (wzPlan) {
            wzFinish();
        } else {
            wzRunPlan();
        }
        return;
    }

    if (!wzValidateStep(wzCurrentStep)) return;

    const planStep = wzPlanStepId();
    if (wzCurrentStep === "strategia" && planStep !== "strategia") {
        wzShowStep(planStep, true);
        return;
    }
    if (wzCurrentStep === planStep) {
        // Walidacja musi zakończyć się przed przejściem na krok wyniku —
        // inaczej użytkownik widzi pusty wynik i dopiero potem błąd.
        if (!wzValidateForPlan()) return;
        const body = wzPlanBody();
        if (wzPlan && wzPlanSignature === wzCanonicalJson(body)) {
            wzShowStep("wynik", true);
            return;
        }
        wzShowStep("wynik", true);
        wzRunPlan({ validated: true });
        return;
    }

    const order = wzStepOrder();
    const index = order.indexOf(wzCurrentStep);
    if (index >= 0 && index < order.length - 1) {
        wzShowStep(order[index + 1], true);
    }
}

function wzBack() {
    const order = wzStepOrder();
    const index = order.indexOf(wzCurrentStep);
    if (index > 0) wzShowStep(order[index - 1], true);
}

// --- Widoczność paneli zależna od ścieżki i sytuacji ------------------------

function wzSyncPathUI() {
    const path = wzCurrentPath();
    wzEl("wzTargetPanel")?.classList.toggle("hidden", path === 1);
    wzEl("wzSavingsPanel")?.classList.toggle("hidden", path === 2);
    wzEl("wzReGroup")?.classList.toggle("hidden", path === 3);
    wzSyncModeUI();
    wzSyncObligationRedirects();
}

function wzSyncModeUI() {
    const path = wzCurrentPath();
    const auto = wzIsAutoPlan();
    wzEl("wzAutoPlanningPanel")?.classList.toggle("hidden", !auto);
    wzEl("wzManualPlanningPanel")?.classList.toggle("hidden", auto);
    // Priorytet wybiera wariant wieku ZUS — optymalizator działa tylko
    // na ścieżce budżetu, gdzie to budżet jest wynikiem.
    wzEl("wzPriorityPanel")?.classList.toggle("hidden", path !== 1);
    const desc = wzEl("wzAutoModeDesc");
    if (desc) {
        desc.textContent = path === 1
            ? "Podział wpłat według profilu ryzyka i najlepszy wiek startu ZUS."
            : "Podział wpłat według Twojego profilu ryzyka.";
    }
}

function wzSyncOfeBox() {
    const member = wzRadio("wzHasOfe") === "yes";
    wzEl("wzOfeCapBox")?.classList.toggle("hidden", !member);
}

function wzSyncB2bRows() {
    const form = wzRadio("wzB2bTaxForm");
    const zus = wzRadio("wzB2bZusMode");
    wzEl("wzB2bLumpRow")?.classList.toggle("hidden", form !== "lump_sum");
    wzEl("wzB2bCustomZusRow")?.classList.toggle("hidden", zus !== "custom");
    const showMonths = zus === "startup_relief" || zus === "preferential";
    wzEl("wzB2bZusMonthsRow")?.classList.toggle("hidden", !showMonths);
    const costsHint = wzEl("wzB2bCostsHint");
    if (costsHint) {
        costsHint.textContent = form === "lump_sum"
            ? "Na ryczałcie koszty nie zmniejszają podatku ani składki zdrowotnej, tylko kwotę na rękę."
            : "Koszty zmniejszają dochód, a razem z nim podatek i składkę zdrowotną.";
    }
}

function wzSyncZusBox() {
    const answer = wzRadio("wzHasZusCap");
    wzEl("wzZusCapBox")?.classList.toggle("hidden", answer !== "yes");
    wzEl("wzZusWarning")?.classList.toggle("hidden", answer !== "no");
}

function wzSyncObligationsBox() {
    wzEl("wzObligationsBox")?.classList.toggle("hidden", wzRadio("wzHasObligations") !== "yes");
}

function wzSyncObligationRedirects() {
    // W ścieżce 3 wiek FIRE jest wynikiem, a nie założeniem — nie ukrywamy
    // wtedy przełącznika na podstawie pola, które i tak jest nieaktywne.
    const path = wzCurrentPath();
    const style = wzRadio("wzFireStyle", "full");
    // Przekierowanie ma pokrycie tylko w akumulacji. W Baricie kończy się ona
    // w wieku części etatu; w Coast trwa do pełnego FIRE.
    const accumulationEnd = path === 3
        ? null
        : (style === "barista" ? wzInt("wzSemiAge", 48) : wzInt("wzRe", 55));
    document.querySelectorAll("#wzObligationsList .obligation-row").forEach((row) => {
        const endAge = parseInt(row.querySelector(".obligation-end")?.value, 10);
        const hasAccumulation = !Number.isFinite(endAge) || !Number.isFinite(accumulationEnd)
            || endAge < accumulationEnd;
        row.querySelector(".obligation-redirect")?.classList.toggle("hidden", !hasAccumulation);
        row.querySelector(".obligation-redirect-note")?.classList.toggle("hidden", hasAccumulation);
        const hint = row.querySelector(".obligation-redirect-hint");
        if (hint) {
            hint.textContent = path === 3
                ? "Przekierowanie zadziała tylko wtedy, gdy zobowiązanie skończy się, zanim przestaniesz odkładać. Bez przekierowania uwolniona kwota zostaje w budżecie na życie."
                : "Po przekierowaniu uwolniona kwota zwiększa wpłaty, zanim przestaniesz odkładać. Bez przekierowania zostaje w budżecie na życie.";
        }
    });
}

function wzObligationDefaultAges() {
    const age = wzRawNumber("wzAge");
    const start = age == null ? 0 : Math.round(age);
    return { start, end: Math.min(120, Math.max(start + 1, 55)) };
}

function wzCreateObligationRow(data = {}) {
    const ages = wzObligationDefaultAges();
    const row = document.createElement("div");
    const redirectName = `wzObligationRedirect${++wzObligationRedirectSeq}`;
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
            <button type="button" class="btn btn-ghost btn-icon btn-sm obligation-remove"
                    title="Usuń zobowiązanie" aria-label="Usuń zobowiązanie">${iconSvg("x")}</button>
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
                <span class="tip" tabindex="0" aria-label="Wyjaśnienie">?<span class="tooltip obligation-redirect-hint">Po przekierowaniu uwolniona kwota zwiększa wpłaty, zanim przestaniesz odkładać. Bez przekierowania zostaje w budżecie na życie.</span></span>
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
    row.querySelector(".obligation-remove").addEventListener("click", () => {
        row.remove();
        wzTouch();
    });
    row.addEventListener("input", wzTouch);
    row.addEventListener("change", wzTouch);
    return row;
}

function wzAddObligationRow(data = {}) {
    const list = wzEl("wzObligationsList");
    if (!list) return;
    list.appendChild(wzCreateObligationRow(data));
    wzSyncObligationRedirects();
}

function wzAddObligationType(type) {
    const name = WZ_OBLIGATION_TYPES[type] || "Zobowiązanie";
    wzAddObligationRow({ name });
    wzEl("wzObligationsList")?.lastElementChild?.scrollIntoView?.({
        block: "nearest",
        behavior: "smooth",
    });
}

function wzRenderObligations(items = [], { syncRadio = true } = {}) {
    const list = wzEl("wzObligationsList");
    if (!list) return;
    if (syncRadio) {
        const hasItems = (items || []).length > 0;
        const radio = document.querySelector(
            `input[name="wzHasObligations"][value="${hasItems ? "yes" : "no"}"]`
        );
        if (radio) radio.checked = true;
    }
    wzSyncObligationsBox();
    list.innerHTML = "";
    (items || []).forEach((item) => wzAddObligationRow(item));
}

function wzGatherObligations() {
    if (wzRadio("wzHasObligations") !== "yes") return [];
    return [...document.querySelectorAll("#wzObligationsList .obligation-row")]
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

function wzSyncRealEstateBox() {
    wzEl("wzRealEstateBox")?.classList.toggle("hidden", wzRadio("wzHasRealEstate") !== "yes");
}

function wzSyncFireStyle() {
    const style = wzRadio("wzFireStyle", "full");
    const semi = style !== "full";
    wzEl("wzSemiFireBox")?.classList.toggle("hidden", !semi);
    wzEl("wzSemiSavingsGroup")?.classList.toggle("hidden", style === "barista");
    if (semi) wzSyncSemiBounds();
    wzSyncObligationRedirects();
}

function wzSyncAgeBounds() {
    const ageRaw = wzRawNumber("wzAge");
    if (ageRaw == null) return;
    const age = Math.round(ageRaw);
    const reInput = wzEl("wzRe");
    const reRange = wzEl("wzReRange");
    const reInitial = wzRawNumber("wzRe");
    if (reInput && reInitial != null && Math.round(reInitial) <= age) {
        const next = Math.min(95, age + 5);
        reInput.value = String(next);
        if (reRange) {
            reRange.value = String(next);
            wzSyncRangeState(reRange, reInput);
        }
    }

    const path = wzCurrentPath();
    const reRaw = wzRawNumber("wzRe");
    const re = path === 3 ? 0 : (reRaw == null ? age + 1 : Math.round(reRaw));
    const retirement = wzEl("wzRetirement");
    const retirementRange = wzEl("wzRetirementRange");
    const retirementRaw = wzRawNumber("wzRetirement");
    if (retirement && retirementRaw != null) {
        const current = Math.round(retirementRaw);
        if (current <= age || (path !== 3 && current < re)) {
            const next = Math.min(95, Math.max(age + 1, re));
            retirement.value = String(next);
            if (retirementRange) {
                retirementRange.value = String(next);
                wzSyncRangeState(retirementRange, retirement);
            }
        }
    }

    const planEnd = wzEl("wzPlanEnd");
    const planEndRange = wzEl("wzPlanEndRange");
    const planEndRaw = wzRawNumber("wzPlanEnd");
    if (planEnd && planEndRaw != null) {
        const current = Math.round(planEndRaw);
        const retirementAge = retirementRaw == null ? 0 : Math.round(retirementRaw);
        const horizon = Math.max(age + 10, re + 1, retirementAge + 1);
        if (current <= age || (path !== 3 && current <= re) || current <= retirementAge) {
            const next = Math.min(120, horizon);
            planEnd.value = String(next);
            if (planEndRange) {
                planEndRange.value = String(next);
                wzSyncRangeState(planEndRange, planEnd);
            }
        }
    }
    wzSyncSemiBounds();
}

function wzSyncSemiBounds() {
    const style = wzRadio("wzFireStyle", "full");
    if (style === "full") return;
    const ageRaw = wzRawNumber("wzAge");
    if (ageRaw == null) return;
    const age = Math.round(ageRaw);
    const path = wzCurrentPath();
    // Na ścieżce 3 wiek FIRE dopiero wyliczamy, ale etap części etatu musi
    // zmieścić się przed wiekiem emerytury ZUS — inaczej planner go pominie.
    const re = path === 3 ? wzInt("wzRetirement", 65) : wzInt("wzRe", 55);
    const lo = age + 1;
    const hi = Math.max(lo, Math.min(110, re - 1));
    const input = wzEl("wzSemiAge");
    const range = wzEl("wzSemiAgeRange");
    if (input) {
        input.min = String(lo);
        input.max = String(hi);
        const current = parseInt(input.value, 10) || 0;
        if (current < lo || current > hi) {
            input.value = String(Math.min(hi, Math.max(lo, age + 10)));
        }
    }
    if (range) {
        range.min = String(lo);
        range.max = String(hi);
        if (input) range.value = input.value;
    }
}

// --- Etykiety i podglądy pensji --------------------------------------------

function wzEtatPeriod() {
    return wzRadio("wzEtatPeriod", "month");
}

function wzRememberMonthlySalary() {
    const input = wzEl("wzEtatSalary");
    if (!input) return;
    if (String(input.value ?? "").trim() === "") {
        delete input.dataset.monthlyValue;
        return;
    }
    const value = parseFloat(input.value) || 0;
    input.dataset.monthlyValue = String(
        wzEtatPeriod() === "year" ? value / 12 : value
    );
}

function wzApplyEtatPeriod(convert) {
    const period = wzEtatPeriod();
    const annual = period === "year";
    const input = wzEl("wzEtatSalary");
    const range = wzEl("wzEtatSalaryRange");
    if (!input) return;

    if (convert && period !== wzEtatPeriodPrev) {
        if (String(input.value ?? "").trim() !== "") {
            const current = parseFloat(input.value) || 0;
            const stored = parseFloat(input.dataset.monthlyValue);
            const monthly = Number.isFinite(stored) && stored > 0
                ? stored
                : (wzEtatPeriodPrev === "year" ? current / 12 : current);
            const next = Math.max(0, Math.round(annual ? monthly * 12 : monthly));
            input.value = String(next);
            input.dataset.monthlyValue = String(monthly);
            if (range) range.value = String(next);
        }
    } else if (!input.dataset.monthlyValue) {
        wzRememberMonthlySalary();
    }
    wzEtatPeriodPrev = period;

    // Suwak pokazuje realistyczny zakres; ręcznie można wpisać więcej.
    const rangeMax = annual ? 600_000 : 50_000;
    const inputMax = annual ? 2_000_000 : 166_667;
    const step = annual ? 1_000 : 250;
    input.max = String(inputMax);
    input.step = String(step);
    if (range) {
        range.max = String(rangeMax);
        range.step = String(step);
    }
    wzUpdateSalaryLabels();
}

function wzUpdateSalaryLabels() {
    const employment = wzEmployment();
    const etatLabel = wzEl("wzEtatSalaryLabel");
    if (etatLabel) {
        const net = wzRadio("wzEtatSalaryMode", "gross") === "net";
        const period = wzEtatPeriod() === "year" ? "rok" : "mies.";
        etatLabel.textContent = net
            ? `Twoja pensja netto (zł/${period})`
            : `Twoja pensja brutto (zł/${period})`;
    }
    const b2bLabel = wzEl("wzB2bSalaryLabel");
    if (b2bLabel) {
        b2bLabel.textContent = wzRadio("wzB2bSalaryMode", "gross") === "net"
            ? "Kwota na rękę po ZUS i podatku (zł/mies.)"
            : "Przychód z faktur (bez VAT, zł/mies.)";
    }
    if (employment !== "employee") wzHideSalaryPreview(wzEl("wzEtatSalaryPreview"));
    if (employment !== "b2b") wzHideSalaryPreview(wzEl("wzB2bSalaryPreview"));
}

function wzInitPayrollRateControls() {
    const controls = [
        ["wzPpkEmployeePctControl", "wzPpkEmployeePct", "2.0", "0", "4", "0.1", "Składka pracownika PPK (%)"],
        ["wzPpkEmployerPctControl", "wzPpkEmployerPct", "1.5", "0", "4", "0.1", "Składka pracodawcy PPK (%)"],
        ["wzPpeEmployerPctControl", "wzPpeEmployerPct", "3.5", "0", "7", "0.1", "Składka pracodawcy PPE (%)"],
    ];
    controls.forEach(([containerId, inputId, value, min, max, step, aria]) => {
        const container = wzEl(containerId);
        if (!container || container.querySelector("input")) return;
        container.innerHTML = numControlsHtml({
            value,
            min,
            max,
            step,
            fieldClass: "wz-payroll-rate-input",
            attrs: `id="${inputId}"`,
            aria,
        });
    });
    wzUpdatePayrollRateSummaries();
}

function wzPayrollRateValue(inputId, fallback) {
    const value = wzNum(inputId, fallback);
    return Number.isFinite(value) ? value : fallback;
}

function wzFormatPayrollRate(value) {
    return Number(value).toLocaleString("pl-PL", { maximumFractionDigits: 1 });
}

function wzUpdatePayrollRateSummaries() {
    const ppkEmployee = wzPayrollRateValue("wzPpkEmployeePct", 2.0);
    const ppkEmployer = wzPayrollRateValue("wzPpkEmployerPct", 1.5);
    const ppeEmployer = wzPayrollRateValue("wzPpeEmployerPct", 3.5);
    const ppkSummary = wzEl("wzPpkRateSummary");
    const ppeSummary = wzEl("wzPpeRateSummary");
    if (ppkSummary) {
        ppkSummary.textContent = `${wzFormatPayrollRate(ppkEmployee)}% pracownika · ${wzFormatPayrollRate(ppkEmployer)}% pracodawcy`;
    }
    if (ppeSummary) {
        ppeSummary.textContent = `${wzFormatPayrollRate(ppeEmployer)}% pracodawcy`;
    }
}

function wzApplyPayrollRateDefaults() {
    if (wzPayrollRatesTouched) return;
    const ppkEmployee = Number(wzAccountConfig?.ppk?.employee_pct);
    const ppkEmployer = Number(wzAccountConfig?.ppk?.employer_pct);
    const ppeEmployer = Number(wzAccountConfig?.ppe?.employer_pct);
    wzSetValue("wzPpkEmployeePct", Number.isFinite(ppkEmployee) ? ppkEmployee * 100 : 2.0);
    wzSetValue("wzPpkEmployerPct", Number.isFinite(ppkEmployer) ? ppkEmployer * 100 : 1.5);
    wzSetValue("wzPpeEmployerPct", Number.isFinite(ppeEmployer) ? ppeEmployer * 100 : 3.5);
    wzUpdatePayrollRateSummaries();
    wzScheduleSalaryPreview();
}

function wzPayrollState(name) {
    return wzRadio(name);
}

function wzSyncPayrollPrograms() {
    const employment = wzEmployment();
    const ppkState = wzPayrollState("wzPpkState");
    const ppeState = wzPayrollState("wzPpeState");
    wzEl("wzPpkRates")?.classList.toggle("hidden", ppkState !== "active");
    wzEl("wzPpeRates")?.classList.toggle("hidden", ppeState !== "active");
    if (wzEl("wzPpkRates")) wzEl("wzPpkRates").hidden = ppkState !== "active";
    if (wzEl("wzPpeRates")) wzEl("wzPpeRates").hidden = ppeState !== "active";

    const etat = employment === "employee";
    const showPpk = !etat || (ppkState != null && ppkState !== "never");
    const showPpe = !etat || (ppeState != null && ppeState !== "never");
    wzEl("wzPpkBalanceField")?.classList.toggle("hidden", !showPpk);
    wzEl("wzPpeBalanceField")?.classList.toggle("hidden", !showPpe);
    wzEl("wzPayrollCapitalPanel")?.classList.toggle("hidden", etat && !showPpk && !showPpe);
    wzUpdatePayrollRateSummaries();
}

function wzMonthlySalaryValue() {
    const employment = wzEmployment();
    if (employment === "employee") {
        const amount = wzNum("wzEtatSalary", 0);
        return wzEtatPeriod() === "year" ? amount / 12 : amount;
    }
    if (employment === "b2b") return wzNum("wzB2bSalary", 0);
    return 0;
}

function wzSalaryMode() {
    const employment = wzEmployment();
    if (employment === "employee") return wzRadio("wzEtatSalaryMode", "gross");
    if (employment === "b2b") return wzRadio("wzB2bSalaryMode", "gross");
    return "gross";
}

function wzB2bCostsValue() {
    return Math.max(0, wzNum("wzB2bCosts", 0));
}

function wzB2bSicknessValue() {
    return wzRadio("wzB2bSickness") === "yes";
}

function wzB2bZusMonthsLeft() {
    const mode = wzRadio("wzB2bZusMode");
    if (mode !== "startup_relief" && mode !== "preferential") return 0;
    const value = parseInt(wzEl("wzB2bZusMonths")?.value, 10);
    return Number.isFinite(value) ? Math.max(0, Math.min(36, value)) : 0;
}

function wzScheduleSalaryPreview() {
    clearTimeout(wzSalaryTimer);
    clearTimeout(wzSalaryRetryTimer);
    wzSalaryRetries = 0;
    wzSalaryTimer = setTimeout(wzRunSalaryPreview, 350);
}

function wzSalaryRequestBody() {
    const employment = wzEmployment();
    const amount = wzMonthlySalaryValue();
    if (employment === "not_working" || amount <= 0) return null;
    const body = {
        salary_mode: wzSalaryMode(),
        amount,
        employment,
        use_ppk: employment === "employee" && wzPayrollState("wzPpkState") === "active",
        ppk_employee_pct: wzPayrollRateValue("wzPpkEmployeePct", 2.0) / 100,
    };
    if (employment === "b2b") {
        const taxForm = wzRadio("wzB2bTaxForm");
        const zusMode = wzRadio("wzB2bZusMode");
        const sickness = wzRadio("wzB2bSickness");
        const costs = wzRawNumber("wzB2bCosts");
        if (!taxForm || !zusMode || !sickness || costs == null) return null;
        body.b2b_tax_form = taxForm;
        body.b2b_zus_mode = zusMode;
        body.b2b_sickness = sickness === "yes";
        body.b2b_costs_monthly = costs;
        if (taxForm === "lump_sum") {
            const lumpRate = wzRadio("wzB2bLumpRate");
            if (!lumpRate) return null;
            body.b2b_lump_rate = parseFloat(lumpRate);
        }
        if (zusMode === "custom") {
            const base = wzRawNumber("wzB2bCustomZus");
            if (base == null || base <= 0) return null;
            body.b2b_custom_zus_base = base;
        }
        if (zusMode === "startup_relief" || zusMode === "preferential") {
            const months = wzRawNumber("wzB2bZusMonths");
            if (months == null) return null;
        }
        body.b2b_zus_months_left = wzB2bZusMonthsLeft();
    }
    const config = wzAnonymousConfig();
    if (config) body.base_config = config;
    return body;
}

function wzSalaryPreviewKey(body) {
    if (!body) return "";
    const { base_config, ...rest } = body;
    return wzCanonicalJson(rest);
}

function wzSalaryBaseKey(body) {
    if (!body) return "";
    const { base_config, salary_mode, ...rest } = body;
    return wzCanonicalJson(rest);
}

function wzCurrentSalaryPreviewKey() {
    return wzSalaryPreviewKey(wzSalaryRequestBody());
}

function wzHideSalaryPreview(box) {
    if (!box) return;
    box.hidden = true;
    box.innerHTML = "";
}

async function wzRunSalaryPreview() {
    clearTimeout(wzSalaryRetryTimer);
    const body = wzSalaryRequestBody();
    const seq = ++wzSalarySeq;
    if (!body) {
        wzSalaryPreview = null;
        wzHideSalaryPreview(wzEl("wzEtatSalaryPreview"));
        wzHideSalaryPreview(wzEl("wzB2bSalaryPreview"));
        wzUpdateSavingsHint();
        return;
    }

    const key = wzSalaryPreviewKey(body);
    if (wzSalaryPreviewCache[key]) {
        wzSalaryPreview = {
            ...wzSalaryPreviewCache[key],
            key,
            baseKey: wzSalaryBaseKey(body),
            mode: body.salary_mode,
        };
        wzRenderSalaryHint();
        wzUpdateSavingsHint();
        return;
    }

    try {
        const data = await wzPostJson("/api/wizard/salary", body, "Błąd podglądu pensji.");
        if (seq !== wzSalarySeq) return;
        wzSalaryPreview = {
            key,
            baseKey: wzSalaryBaseKey(body),
            mode: body.salary_mode,
            gross: data.gross_monthly,
            net: data.net_monthly,
        };
        wzSalaryPreviewCache[key] = { gross: wzSalaryPreview.gross, net: wzSalaryPreview.net };
        wzSalaryRetries = 0;
        wzRenderSalaryHint();
    } catch (err) {
        if (seq !== wzSalarySeq) return;
        if (err?.status === 429) {
            // Limit zapytań to nie błąd obliczeń — zostaw ostatnią dobrą
            // wartość i ponów po Retry-After, zamiast straszyć użytkownika.
            if (wzSalaryPreview) wzRenderSalaryHint();
            if (wzSalaryRetries < 2) {
                const parsed = parseInt(err.retryAfter || "", 10);
                const seconds = Number.isFinite(parsed) && parsed > 0 ? Math.min(10, parsed) : 2;
                wzSalaryRetries += 1;
                clearTimeout(wzSalaryRetryTimer);
                wzSalaryRetryTimer = setTimeout(wzRunSalaryPreview, seconds * 1000);
            }
            return;
        }
        // Podgląd jest tylko pomocniczy — zostawiamy ostatnią dobrą wartość.
    } finally {
        if (seq === wzSalarySeq) wzUpdateSavingsHint();
    }
}

function wzSalaryLabel(mode, employment) {
    if (employment === "b2b") {
        return mode === "gross" ? "Przychód" : "Na rękę";
    }
    return mode === "gross" ? "Brutto" : "Netto";
}

function wzSalaryInputPeriod() {
    return wzEmployment() === "employee" ? wzEtatPeriod() : "month";
}

function wzSalaryPreviewBlock(monthly, label, approximate, inputPeriod) {
    const annual = Math.round((Number(monthly) || 0) * 12);
    const showAnnual = inputPeriod === "month";
    const mainValue = showAnnual ? annual : monthly;
    const mainUnit = showAnnual ? "rok" : "mies.";
    const subValue = showAnnual ? monthly : annual;
    const subUnit = showAnnual ? "mies." : "rok";
    return `
        <div class="wz-salary-preview-item">
            <span class="wz-salary-preview-label">${approximate ? "≈ " : ""}${escapeHtml(label)}</span>
            <span class="wz-salary-preview-value is-result">${fmtMoney(mainValue)} <span class="wz-suggest-unit">/${mainUnit}</span></span>
            <span class="wz-salary-preview-sub">${fmtMoney(subValue)}/${subUnit}</span>
        </div>`;
}

function wzRenderSalaryHint() {
    const employment = wzEmployment();
    const etatBox = wzEl("wzEtatSalaryPreview");
    const b2bBox = wzEl("wzB2bSalaryPreview");
    if (employment !== "employee") wzHideSalaryPreview(etatBox);
    if (employment !== "b2b") wzHideSalaryPreview(b2bBox);
    const box = employment === "employee" ? etatBox : employment === "b2b" ? b2bBox : null;
    if (!box) return;
    if (!wzSalaryPreview || wzSalaryPreview.key !== wzCurrentSalaryPreviewKey()) {
        wzHideSalaryPreview(box);
        return;
    }
    const mode = wzSalaryMode();
    const gross = Number(wzSalaryPreview.gross);
    const net = Number(wzSalaryPreview.net);
    if (!Number.isFinite(gross) || !Number.isFinite(net)) {
        wzHideSalaryPreview(box);
        return;
    }
    const otherMode = mode === "gross" ? "net" : "gross";
    const activeMonthly = mode === "gross" ? gross : net;
    const otherMonthly = mode === "gross" ? net : gross;
    const inputPeriod = wzSalaryInputPeriod();
    box.innerHTML = `
        ${wzSalaryPreviewBlock(activeMonthly, wzSalaryLabel(mode, employment), false, inputPeriod)}
        <span class="wz-salary-preview-arrow" aria-hidden="true">${iconSvg("arrows")}</span>
        ${wzSalaryPreviewBlock(otherMonthly, wzSalaryLabel(otherMode, employment), true, inputPeriod)}`;
    box.hidden = false;
}

function wzApplySalaryModeConversion() {
    const preview = wzSalaryPreview;
    if (!preview) return;
    const body = wzSalaryRequestBody();
    if (!body) return;
    if (preview.baseKey !== wzSalaryBaseKey(body)) return;
    const mode = body.salary_mode;
    const monthly = mode === "gross" ? Number(preview.gross) : Number(preview.net);
    if (!Number.isFinite(monthly) || monthly <= 0) return;
    const annual = wzEmployment() === "employee" && wzEtatPeriod() === "year";
    const input = wzEmployment() === "employee" ? wzEl("wzEtatSalary") : wzEl("wzB2bSalary");
    const range = wzEmployment() === "employee" ? wzEl("wzEtatSalaryRange") : wzEl("wzB2bSalaryRange");
    if (!input) return;
    const value = Math.max(0, Math.round(annual ? monthly * 12 : monthly));
    const displayedMonthly = annual ? value / 12 : value;
    input.value = String(value);
    input.dataset.monthlyValue = String(displayedMonthly);
    if (range) range.value = String(value);
    const nextBody = { ...body, amount: displayedMonthly, salary_mode: mode };
    wzSalaryPreview = {
        ...preview,
        key: wzSalaryPreviewKey(nextBody),
        baseKey: wzSalaryBaseKey(nextBody),
        mode,
    };
    wzSalaryPreviewCache[wzSalaryPreview.key] = {
        gross: preview.gross,
        net: preview.net,
    };
    wzRenderSalaryHint();
    wzUpdateSavingsHint();
}

function wzUpdateSavingsMax() {
    const range = wzEl("wzSavingsRange");
    if (!range) return;
    const previewMatches = wzSalaryPreview
        && wzSalaryPreview.key === wzCurrentSalaryPreviewKey();
    const net = previewMatches ? wzSalaryPreview.net : null;
    const cap = net && net > 0 ? net : 20000;
    const max = Math.max(100, Math.min(20000, Math.floor(cap / 100) * 100));
    range.max = String(max);
    if ((parseFloat(range.value) || 0) > max) range.value = String(max);
}

function wzUpdateSavingsHint() {
    const hint = wzEl("wzSavingsHint");
    const warn = wzEl("wzSavingsWarn");
    const savings = wzNum("wzSavings", 0);
    const employment = wzEmployment();
    const previewMatches = wzSalaryPreview
        && wzSalaryPreview.key === wzCurrentSalaryPreviewKey();
    const net = previewMatches ? wzSalaryPreview.net : null;
    const gross = wzMonthlySalaryValue();
    wzUpdateSavingsMax();
    if (hint) {
        if (net && net > 0 && savings > 0) {
            hint.textContent = `${fmtMoney(savings)} = ${wzFormatPercent((savings / net) * 100)} pensji netto`;
        } else {
            hint.textContent = "";
        }
    }
    let msg = "";
    if (employment === "not_working" && savings > 0) {
        msg = "Nie pracujesz — upewnij się, że masz inne źródło finansowania tych wpłat.";
    } else if (employment === "b2b" && gross > 0 && savings > gross) {
        msg = `Odkładasz więcej, niż wynosi miesięczny przychód (${fmtMoney(gross)} zł/mies.).`;
    } else if (net && net > 0 && savings > net) {
        msg = "Oszczędności przewyższają pensję netto — sprawdź kwoty lub źródło oszczędności.";
    }
    if (warn) {
        warn.hidden = !msg;
        warn.textContent = msg;
    }
}

