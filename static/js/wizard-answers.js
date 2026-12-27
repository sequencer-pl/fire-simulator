// Asystent — Kapitał, zbieranie odpowiedzi i walidacja.
// Część wizard-*.js; wspólny stan w wizard-state.js, start w wizard.js.

// --- Kapitał: pastylki i dynamiczne wiersze ---------------------------------

function wzBuildShelterPicker() {
    const picker = wzEl("wzSheltersPicker");
    if (!picker) return;
    picker.innerHTML = "";
    WZ_SHELTERS.forEach(({ account, label }) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pill-toggle wz-pill wz-cap-pill";
        btn.dataset.account = account;
        btn.innerHTML = `${wzAccountIcon(account)}<span>${escapeHtml(label)}</span>${wzPillMarkHtml()}`;
        btn.addEventListener("click", () => wzToggleShelter(account));
        picker.appendChild(btn);
    });
    wzRefreshShelterPicker();
}

function wzRefreshShelterPicker() {
    const selected = new Set(
        [...document.querySelectorAll("#wzSheltersList .wz-cap-row")].map((row) => row.dataset.account)
    );
    document.querySelectorAll("#wzSheltersPicker .wz-pill").forEach((btn) => {
        const active = selected.has(btn.dataset.account);
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
    });
}

function wzToggleShelter(account) {
    const existing = document.querySelector(
        `#wzSheltersList .wz-cap-row[data-account="${account}"]`
    );
    if (existing) {
        existing.remove();
    } else {
        wzEl("wzSheltersList")?.appendChild(wzBuildCapRow(account, { name: false, roi: true }));
    }
    wzRefreshShelterPicker();
    wzTouch();
}

function wzBuildCapRow(account, { name = true, roi = true } = {}) {
    const base = wzBaseKey(account);
    const defaultName = wzAccountLabel(account);
    const wrap = document.createElement("div");
    wrap.className = "wz-capital-item wz-cap-row";
    wrap.dataset.account = account;
    wrap.dataset.base = base;
    wrap.dataset.defaultName = defaultName;

    const fields = [];
    fields.push(`
        <div class="wz-field">
            <span class="wz-field-label">Saldo (zł)</span>
            ${numControlsHtml({
                value: "0",
                min: "0",
                step: "1000",
                fieldClass: "wz-cap-amount",
                aria: `Saldo ${wzAccountLabel(account)}`,
            })}
        </div>`);
    if (roi && base !== "cash") {
        const defaultRoi = wzDefaultAccountRoi(account);
        const roiValue = defaultRoi == null ? "" : wzFormatRoiInput(defaultRoi);
        fields.push(`
            <div class="wz-field">
                <div class="wz-field-label-row">
                    <span class="wz-field-label">Realne ROI (%/rok)</span>
                    <span class="tip" tabindex="0" aria-label="Wyjaśnienie">?<span class="tooltip"><span class="tt-p">ROI to średnioroczny zwrot w dzisiejszej sile nabywczej, przed podatkiem: 5% = średnio +5% rocznie. Zmiana dotyczy tylko tego planu.</span></span></span>
                    <button type="button" class="btn btn-ghost btn-icon btn-sm wz-cap-roi-reset hidden"
                            title="Przywróć domyślne ROI z Konfiguracji"
                            aria-label="Przywróć domyślne ROI dla ${escapeHtml(defaultName)}">${iconSvg("restore")}</button>
                </div>
                ${numControlsHtml({
                    value: roiValue,
                    min: "0",
                    max: "30",
                    step: "0.1",
                    fieldClass: "wz-cap-roi",
                    attrs: `data-default-roi="${roiValue}"`,
                    aria: `Realne ROI ${defaultName}`,
                })}
            </div>`);
    }

    wrap.innerHTML = `
        <div class="wz-capital-item-head">
            <span class="wz-instrument-name">${wzAccountIcon(account)}<span class="wz-cap-name-display">${escapeHtml(defaultName)}</span></span>
            ${name ? `<div class="wz-cap-name-edit hidden"><input type="text" class="acc-field wz-cap-name" maxlength="80" value="${escapeHtml(defaultName)}" aria-label="Nazwa własna ${escapeHtml(defaultName)}"><button type="button" class="btn btn-ghost btn-icon btn-sm wz-cap-name-save" aria-label="Zapisz nazwę">${iconSvg("check")}</button></div>` : ""}
            <div class="btn-row wz-cap-actions">
                ${name ? `<button type="button" class="btn btn-ghost btn-icon btn-sm wz-cap-name-edit-btn" aria-label="Zmień nazwę ${escapeHtml(defaultName)}" title="Zmień nazwę">${iconSvg("pencil")}</button>` : ""}
                <button type="button" class="btn btn-ghost btn-icon btn-sm wz-cap-remove" aria-label="Usuń ${escapeHtml(defaultName)}" title="Usuń">${iconSvg("x")}</button>
            </div>
        </div>
        <div class="wz-cap-fields">${fields.join("")}</div>`;
    return wrap;
}

function wzNextInstance(base, list) {
    const rows = [...list.querySelectorAll(".wz-cap-row")].filter(
        (row) => wzBaseKey(row.dataset.account) === base
    );
    if (!rows.length) return base;
    let max = 0;
    rows.forEach((row) => {
        if (row.dataset.account === base) {
            max = Math.max(max, 1);
            return;
        }
        const suffix = parseInt(String(row.dataset.account).split(":")[1], 10);
        if (Number.isFinite(suffix)) max = Math.max(max, suffix);
    });
    return `${base}:${max + 1}`;
}

function wzAddMulti(base) {
    const list = WZ_SAFE_BASES.includes(base)
        ? wzEl("wzSafeList")
        : wzEl("wzMarketList");
    if (!list) return;
    const account = wzNextInstance(base, list);
    const row = wzBuildCapRow(account, { name: true, roi: true });
    list.appendChild(row);
    wzSyncMultiAddButtons();
    const input = row.querySelector(".wz-cap-amount");
    if (input && typeof input.focus === "function") input.focus();
    wzTouch();
}

function wzToggleSingle(account) {
    const list = wzEl("wzMarketList");
    if (!list) return;
    const existing = list.querySelector(`.wz-cap-row[data-account="${account}"]`);
    if (existing) {
        existing.remove();
    } else {
        list.appendChild(wzBuildCapRow(account, { name: false, roi: true }));
    }
    wzSyncSingleButtons();
    wzTouch();
}

function wzSyncSingleButtons() {
    const list = wzEl("wzMarketList");
    document.querySelectorAll(".wz-add-single").forEach((btn) => {
        const account = btn.dataset.account;
        const label = btn.dataset.label || wzAccountLabel(account);
        const active = Boolean(list?.querySelector(`.wz-cap-row[data-account="${account}"]`));
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
        btn.setAttribute("aria-label", `${active ? "Usuń" : "Dodaj"} ${label}`);
    });
}

function wzCountBaseRows(base) {
    return [
        ...document.querySelectorAll(
            "#wzSafeList .wz-cap-row, #wzMarketList .wz-cap-row"
        ),
    ].filter((row) => wzBaseKey(row.dataset.account) === base).length;
}

function wzSyncMultiAddButtons() {
    document.querySelectorAll(".wz-add-multi").forEach((btn) => {
        const count = wzCountBaseRows(btn.dataset.base);
        const countEl = btn.querySelector(".wz-add-count");
        btn.classList.toggle("has-items", count > 0);
        if (countEl) {
            countEl.textContent = `×${count}`;
            countEl.classList.toggle("is-visible", count > 1);
        }
    });
}

// Znak na końcu kafla konta: „+” (dodaj), a po dodaniu ptaszek. Kafle
// wielokrotne zostają z plusem i licznikiem, bo kolejne kliknięcie dodaje.
function wzPillMarkHtml() {
    return `<span class="wz-pill-mark" aria-hidden="true">${iconSvg("plus")}${iconSvg("check")}</span>`;
}

function wzInitCapitalAddButtons() {
    // Rodzaje zobowiązań też dodają wiersz — ten sam znak „+” co konta.
    document.querySelectorAll("#wzObligationTypes [data-obligation-type]").forEach((button) => {
        if (button.querySelector(".wz-pill-mark")) return;
        button.classList.add("wz-cap-pill");
        button.insertAdjacentHTML("beforeend", wzPillMarkHtml());
    });
    document.querySelectorAll(".wz-add-multi").forEach((button) => {
        const base = button.dataset.base;
        const label = button.dataset.label || wzAccountLabel(base);
        button.classList.add("pill-toggle", "wz-cap-pill");
        button.innerHTML = `${wzAccountIcon(base)}<span>${escapeHtml(label)}</span><span class="wz-add-count" aria-hidden="true"></span>${wzPillMarkHtml()}`;
    });
    document.querySelectorAll(".wz-add-single").forEach((button) => {
        const account = button.dataset.account;
        const label = button.dataset.label || wzAccountLabel(account);
        button.classList.add("pill-toggle", "wz-cap-pill");
        button.setAttribute("aria-pressed", "false");
        button.innerHTML = `${wzAccountIcon(account)}<span>${escapeHtml(label)}</span>${wzPillMarkHtml()}`;
    });
}

// --- Zbieranie odpowiedzi ---------------------------------------------------

function wzRoundedOrNull(id) {
    const value = wzRawNumber(id);
    return value == null ? null : Math.round(value);
}

function wzCollectCapital() {
    const capital = {};
    const customNames = {};
    const roiOverrides = {};
    const rows = document.querySelectorAll(
        "#wzSheltersList .wz-cap-row, #wzSafeList .wz-cap-row, #wzMarketList .wz-cap-row"
    );
    rows.forEach((row) => {
        const account = row.dataset.account;
        const amount = parseFloat(row.querySelector(".wz-cap-amount")?.value) || 0;
        if (amount > 0) capital[account] = amount;
        const name = row.querySelector(".wz-cap-name")?.value.trim();
        if (name && name !== row.dataset.defaultName) customNames[account] = name;
        const roiInput = row.querySelector(".wz-cap-roi");
        const roi = parseFloat(roiInput?.value);
        const defaultRoi = parseFloat(roiInput?.dataset.defaultRoi);
        const differsFromDefault = !Number.isFinite(defaultRoi)
            || Math.abs(roi - defaultRoi) > 1e-9;
        if (roiInput?.dataset.roiEdited === "true" && Number.isFinite(roi) && differsFromDefault) {
            roiOverrides[account] = roi / 100;
        }
    });
    return { capital, customNames, roiOverrides };
}

function wzCollectAnswers({ withAllocations = true } = {}) {
    const employment = wzEmployment();
    const path = wzCurrentPath();
    const { capital, customNames, roiOverrides } = wzCollectCapital();

    const rows = [...document.querySelectorAll(
        "#wzSheltersList .wz-cap-row, #wzSafeList .wz-cap-row, #wzMarketList .wz-cap-row"
    )];
    const activeBases = new Set(rows.map((row) => wzBaseKey(row.dataset.account)));

    const etat = employment === "employee";
    // Na etacie „nigdy" zeruje saldo. Na ścieżce bez etatu liczą się widoczne
    // salda z byłej pracy, niezależnie od ukrytego radia z kroku etatu.
    const ppkStateRaw = wzPayrollState("wzPpkState");
    const ppeStateRaw = wzPayrollState("wzPpeState");
    const ppkState = etat ? ppkStateRaw : "paused";
    const ppeState = etat ? ppeStateRaw : "paused";
    const ppkBalance = etat && ppkStateRaw === "never" ? 0 : wzNum("wzPpkBalance", 0);
    const ppeBalance = etat && ppeStateRaw === "never" ? 0 : wzNum("wzPpeBalance", 0);
    if (ppkBalance > 0) capital.ppk = ppkBalance;
    if (ppeBalance > 0) capital.ppe = ppeBalance;

    const ppkContributions = etat && ppkState === "active";
    const ppeContributions = etat && ppeState === "active";
    const usePpk = ppkContributions || ppkBalance > 0;
    const usePpe = ppeContributions || ppeBalance > 0;
    const ppkEmployeePct = wzPayrollRateValue("wzPpkEmployeePct", 2.0) / 100;
    const ppkEmployerPct = wzPayrollRateValue("wzPpkEmployerPct", 1.5) / 100;
    const ppeEmployerPct = wzPayrollRateValue("wzPpeEmployerPct", 3.5) / 100;

    if (wzRadio("wzHasZusCap") === "yes") {
        const zus = wzNum("wzZusBalance", 0);
        if (zus > 0) capital.zus = zus;
    }
    const ofeMember = wzRadio("wzHasOfe") === "yes";
    if (ofeMember) {
        const ofe = wzNum("wzOfeBalance", 0);
        if (ofe > 0) capital["zus:ofe"] = ofe;
    }

    const hasRealEstate = wzRadio("wzHasRealEstate") === "yes";
    if (hasRealEstate) {
        const value = wzNum("wzReValue", 0);
        if (value > 0) capital.real_estate = value;
    }

    const fireStyle = wzRadio("wzFireStyle", "full");
    const semiEnabled = fireStyle === "coast" || fireStyle === "barista";

    const ageNow = wzRawNumber("wzAge");
    const answers = {
        gender: wzRadio("wzGender"),
        age_now: ageNow == null ? 0 : Math.round(ageNow),
        life_expectancy_growth_months_per_year: wzLongevityGrowth,
        employment,
        gross_monthly: wzMonthlySalaryValue(),
        salary_mode: employment === "not_working" ? "gross" : wzSalaryMode(),
        capital,
        custom_names: customNames,
        roi_overrides: roiOverrides,
        zus_capital_omitted: wzRadio("wzHasZusCap") === "no",
        use_zus: true,
        ofe_member: ofeMember,
        voluntary_health: wzRadio("wzFamilyHealth") !== "yes",
        use_ppk: usePpk,
        use_ppe: usePpe,
        ppk_contributions: ppkContributions,
        ppe_contributions: ppeContributions,
        ppk_employee_pct: ppkEmployeePct,
        ppk_employer_pct: ppkEmployerPct,
        ppe_employer_pct: ppeEmployerPct,
        use_ikze: activeBases.has("ikze"),
        use_ike: activeBases.has("ike"),
        use_oipe: activeBases.has("oipe"),
        use_oki_inw: activeBases.has("oki_inw"),
        use_oki_osk: activeBases.has("oki_osk"),
        use_crypto: activeBases.has("crypto"),
        use_deposit: activeBases.has("deposit"),
        use_bonds: activeBases.has("bonds"),
        use_broker: activeBases.has("broker"),
        use_real_estate: hasRealEstate,
        real_estate_rental_monthly: hasRealEstate ? wzNum("wzReRent", 0) : 0,
        real_estate_liquidation_age: hasRealEstate
            ? (wzInt("wzReLiqAge", 0) || null)
            : null,
        obligations: wzGatherObligations(),
        semi_fire_enabled: semiEnabled,
        semi_fire_mode: fireStyle === "barista" ? "barista" : "coast",
        semi_fire_age: semiEnabled ? wzInt("wzSemiAge", 48) : null,
        semi_fire_net_monthly: semiEnabled ? wzNum("wzSemiNet", 0) : 0,
        semi_fire_savings_monthly: semiEnabled && fireStyle === "coast"
            ? wzNum("wzSemiSavings", 0)
            : 0,
        retire_early_age: path === 3 ? null : wzRoundedOrNull("wzRe"),
        retirement_age: wzRoundedOrNull("wzRetirement"),
        plan_end_age: wzRoundedOrNull("wzPlanEnd"),
        bequest_target: wzNum("wzBequest", 0),
        optimization_objective: wzRadio("wzPriority", "payout"),
        risk_profile: wzRiskProfile(),
        savings: path === 2 ? 0 : wzNum("wzSavings", 0),
        strategy: wzStrategyForRisk(),
        assumptions: "base",
    };

    if (employment === "b2b") {
        const taxForm = wzRadio("wzB2bTaxForm");
        const zusMode = wzRadio("wzB2bZusMode");
        answers.b2b_tax_form = taxForm;
        if (taxForm === "lump_sum") {
            answers.b2b_lump_rate = parseFloat(wzRadio("wzB2bLumpRate"));
        }
        answers.b2b_zus_mode = zusMode;
        if (zusMode === "custom") {
            answers.b2b_custom_zus_base = wzRawNumber("wzB2bCustomZus") ?? 0;
        }
        answers.b2b_costs_monthly = wzB2bCostsValue();
        answers.b2b_sickness = wzB2bSicknessValue();
        answers.b2b_zus_months_left = wzB2bZusMonthsLeft();
    }

    const config = wzAnonymousConfig();
    if (config) answers.base_config = config;
    if (withAllocations && wzSuggested && !wzIsAutoPlan()) {
        answers.allocations = Object.fromEntries(
            Object.entries(wzCurrentAllocations())
                .filter(([, share]) => Number(share) > 0)
                .map(([account, share]) => [account, Number(share)])
        );
    }
    if (!wzIsAutoPlan()) {
        const vehicles = {};
        WZ_WRAPPER_ACCOUNTS.forEach((wrapper) => {
            const vehicle = wzManualVehicleFor(wrapper);
            if (vehicle) vehicles[wrapper] = vehicle;
        });
        answers.wrapper_vehicles = vehicles;
    }
    return answers;
}

function wzPlanBody() {
    const path = wzCurrentPath();
    const body = { path, answers: wzCollectAnswers() };
    if (path !== 1) body.target_monthly = wzNum("wzTarget", 0);
    if (path === 1) {
        body.optimize = wzIsAutoPlan();
    }
    return body;
}

// --- Walidacja --------------------------------------------------------------

function wzClearValidationError() {
    const box = wzEl("wzValidationError");
    if (box) {
        box.classList.add("hidden");
        box.innerHTML = "";
    }
    document.querySelectorAll('[aria-invalid="true"]').forEach((el) => {
        el.removeAttribute("aria-invalid");
    });
}

function wzValidationError(message, fieldId = null, focusEl = null) {
    const field = focusEl || (fieldId ? wzEl(fieldId) : null);
    // Pole może być w ukrytym kroku (np. walidacja całego planu z „strategii”).
    // Najpierw pokaż właściwy krok, dopiero potem banner i fokus.
    if (field) {
        const stepId = field.closest(".wz-step")?.dataset.stepId;
        if (stepId && stepId !== wzCurrentStep) wzShowStep(stepId, true);
    }
    const box = wzEl("wzValidationError");
    if (box) {
        box.innerHTML = `${iconSvg("danger")}<div class="banner-body">${escapeHtml(message)}</div>`;
        box.classList.remove("hidden");
    }
    if (field) {
        field.setAttribute("aria-invalid", "true");
        field.focus({ preventScroll: false });
        field.scrollIntoView?.({ block: "center", behavior: "smooth" });
    } else if (box) {
        box.setAttribute("tabindex", "-1");
        box.focus({ preventScroll: true });
    }
    return false;
}

function wzValidationErrorGroup(message, name) {
    const first = document.querySelector(`input[name="${name}"]`);
    return wzValidationError(message, null, first);
}

// Reguły pojedynczych założeń współdzielone przez walidację kroków i panel
// „Zmień założenia” na wyniku. Zwracają null albo { message, fieldId }.
function wzSavingsError(value) {
    if (wzCurrentPath() === 2) return null;
    if (value == null || value === "" || !Number.isFinite(Number(value))) {
        return { message: "Podaj kwotę miesięcznych oszczędności.", fieldId: "wzSavings" };
    }
    if (value < 0) {
        return { message: "Kwota oszczędności nie może być ujemna.", fieldId: "wzSavings" };
    }
    return null;
}

function wzTargetError(value) {
    if (wzCurrentPath() === 1) return null;
    if (value == null || value === "" || !Number.isFinite(Number(value))) {
        return { message: "Podaj docelowy budżet na życie.", fieldId: "wzTarget" };
    }
    if (value < WZ_MIN_TARGET_MONTHLY) {
        return {
            message: `Cel budżetu musi wynosić co najmniej ${WZ_MIN_TARGET_MONTHLY} zł/mies.`,
            fieldId: "wzTarget",
        };
    }
    return null;
}

function wzFireAgeError(value) {
    if (wzCurrentPath() === 3) return null;
    if (value == null || value === "" || !Number.isFinite(Number(value))) {
        return { message: "Podaj wiek FIRE.", fieldId: "wzRe" };
    }
    const re = Math.round(Number(value));
    const ageRaw = wzRawNumber("wzAge");
    const age = ageRaw == null ? 0 : Math.round(ageRaw);
    if (re <= age) {
        return {
            message: `Wiek FIRE musi być większy niż obecny wiek (${age}).`,
            fieldId: "wzRe",
        };
    }
    const retirementRaw = wzRawNumber("wzRetirement");
    if (retirementRaw == null) {
        return { message: "Podaj wiek emerytury ZUS.", fieldId: "wzRetirement" };
    }
    const retirement = Math.round(retirementRaw);
    if (retirement < re) {
        return {
            message: "Wiek emerytury ZUS nie może być wcześniejszy niż wiek pełnego FIRE. Zwiększ wiek emerytury albo obniż wiek FIRE.",
            fieldId: "wzRetirement",
        };
    }
    const planEndRaw = wzRawNumber("wzPlanEnd");
    if (planEndRaw == null) {
        return { message: "Podaj horyzont planu.", fieldId: "wzPlanEnd" };
    }
    const planEnd = Math.round(planEndRaw);
    if (planEnd <= re) {
        return {
            message: "Horyzont planu musi być późniejszy niż wiek FIRE.",
            fieldId: "wzPlanEnd",
        };
    }
    return null;
}

function wzSemiAgeError(upper, path = wzCurrentPath()) {
    const style = wzRadio("wzFireStyle", "full");
    if (style !== "coast" && style !== "barista") return null;
    const semiAge = wzInt("wzSemiAge", 48);
    if (semiAge >= upper) {
        return {
            message: path === 3
                ? "Wiek przejścia na część etatu musi być wcześniejszy niż wiek emerytury ZUS."
                : "Wiek przejścia na część etatu musi być wcześniejszy niż wiek pełnego FIRE.",
            fieldId: "wzSemiAge",
        };
    }
    return null;
}

function wzValidateStep(stepId) {
    const path = wzCurrentPath();
    const ageRaw = wzRawNumber("wzAge");
    const age = ageRaw == null ? 0 : Math.round(ageRaw);

    if (stepId === "profil") {
        if (!wzRadio("wzGender")) {
            return wzValidationErrorGroup("Wybierz płeć.", "wzGender");
        }
        if (ageRaw == null) return wzValidationError("Podaj wiek.", "wzAge");
        if (age < 16 || age > 90) {
            return wzValidationError("Podaj wiek z zakresu 16–90 lat.", "wzAge");
        }
        if (!wzRadio("wzEmployment")) {
            return wzValidationErrorGroup("Wybierz, jak dziś zarabiasz.", "wzEmployment");
        }
    }

    if (stepId === "employee") {
        if (wzMonthlySalaryValue() <= 0) {
            return wzValidationError("Podaj kwotę pensji większą od zera.", "wzEtatSalary");
        }
        if (!wzRadio("wzPpkState")) {
            return wzValidationErrorGroup("Wybierz, czy wpłacasz do PPK.", "wzPpkState");
        }
        if (!wzRadio("wzPpeState")) {
            return wzValidationErrorGroup("Wybierz, czy wpłacasz do PPE.", "wzPpeState");
        }
    }

    if (stepId === "b2b") {
        const form = wzRadio("wzB2bTaxForm");
        if (!form) {
            return wzValidationErrorGroup("Wybierz formę opodatkowania.", "wzB2bTaxForm");
        }
        if (form === "lump_sum" && !wzRadio("wzB2bLumpRate")) {
            return wzValidationErrorGroup("Wybierz stawkę ryczałtu.", "wzB2bLumpRate");
        }
        const zusMode = wzRadio("wzB2bZusMode");
        if (!zusMode) {
            return wzValidationErrorGroup("Wybierz składkę ZUS.", "wzB2bZusMode");
        }
        if (zusMode === "custom") {
            const base = wzRawNumber("wzB2bCustomZus");
            if (base == null) {
                return wzValidationError("Podaj własną podstawę ZUS.", "wzB2bCustomZus");
            }
            if (base <= 0) {
                return wzValidationError("Podstawa ZUS musi być większa od zera.", "wzB2bCustomZus");
            }
        }
        if (zusMode === "startup_relief" || zusMode === "preferential") {
            const months = wzRawNumber("wzB2bZusMonths");
            if (months == null) {
                return wzValidationError(
                    "Podaj, ile miesięcy zostało do końca ulgi lub preferencyjnego ZUS.",
                    "wzB2bZusMonths"
                );
            }
            if (months < 0 || months > 36) {
                return wzValidationError("Liczba miesięcy musi być z zakresu 0–36.", "wzB2bZusMonths");
            }
        }
        if (!wzRadio("wzB2bSickness")) {
            return wzValidationErrorGroup("Wybierz, czy płacisz dobrowolne chorobowe.", "wzB2bSickness");
        }
        if (wzMonthlySalaryValue() <= 0) {
            return wzValidationError(
                "Podaj miesięczny przychód z działalności większy od zera.",
                "wzB2bSalary"
            );
        }
        const costs = wzRawNumber("wzB2bCosts");
        if (costs == null) {
            return wzValidationError(
                "Podaj miesięczne koszty działalności (możesz wpisać 0).",
                "wzB2bCosts"
            );
        }
        if (costs < 0) {
            return wzValidationError("Koszty nie mogą być ujemne.", "wzB2bCosts");
        }
    }

    if (stepId === "zus") {
        const hasZusCap = wzRadio("wzHasZusCap");
        if (!hasZusCap) {
            return wzValidationErrorGroup("Wybierz, czy znasz kapitał ZUS.", "wzHasZusCap");
        }
        if (hasZusCap === "yes") {
            const zus = wzRawNumber("wzZusBalance");
            if (zus == null) return wzValidationError("Podaj kapitał w ZUS.", "wzZusBalance");
            if (zus <= 0) {
                return wzValidationError("Kapitał w ZUS musi być większy od zera.", "wzZusBalance");
            }
        }
        const hasOfe = wzRadio("wzHasOfe");
        if (!hasOfe) {
            return wzValidationErrorGroup("Wybierz, czy należysz do OFE.", "wzHasOfe");
        }
        if (hasOfe === "yes") {
            const ofe = wzRawNumber("wzOfeBalance");
            if (ofe == null) return wzValidationError("Podaj kapitał w OFE.", "wzOfeBalance");
            if (ofe <= 0) {
                return wzValidationError("Kapitał w OFE musi być większy od zera.", "wzOfeBalance");
            }
        }
        const retirementRaw = wzRawNumber("wzRetirement");
        if (retirementRaw == null) {
            return wzValidationError("Podaj wiek emerytury ZUS.", "wzRetirement");
        }
        const retirement = Math.round(retirementRaw);
        const minimum = wzRetirementMinimum();
        if (retirement < minimum) {
            return wzValidationError(
                `Powszechna emerytura ZUS nie przysługuje przed ustawowym wiekiem emerytalnym (${minimum} lat).`,
                "wzRetirement"
            );
        }
        if (retirement <= age) {
            return wzValidationError(
                `Wiek emerytury ZUS musi być późniejszy niż obecny wiek (${age} lat).`,
                "wzRetirement"
            );
        }
        if (!wzRadio("wzFamilyHealth")) {
            return wzValidationErrorGroup(
                "Wybierz, czy po FIRE będziesz w NFZ jako członek rodziny.",
                "wzFamilyHealth"
            );
        }
    }

    if (stepId === "oszczednosci") {
        const savingsError = wzSavingsError(wzRawNumber("wzSavings"));
        if (savingsError) {
            return wzValidationError(savingsError.message, savingsError.fieldId);
        }
        const hasObligations = wzRadio("wzHasObligations");
        if (!hasObligations) {
            return wzValidationErrorGroup("Wybierz, czy spłacasz zobowiązania.", "wzHasObligations");
        }
        if (hasObligations === "yes") {
            const rows = [...document.querySelectorAll(
                "#wzObligationsList .obligation-row"
            )];
            if (!rows.length) {
                return wzValidationError(
                    "Dodaj przynajmniej jedno zobowiązanie albo zaznacz „Nie”."
                );
            }
            const invalid = rows.find((row) => {
                const monthly = parseFloat(row.querySelector(".obligation-monthly")?.value) || 0;
                const start = parseInt(row.querySelector(".obligation-start")?.value, 10);
                const end = parseInt(row.querySelector(".obligation-end")?.value, 10);
                return monthly > 0 && (
                    !Number.isFinite(start)
                    || !Number.isFinite(end)
                    || end <= start
                    || end <= age
                );
            });
            if (invalid) {
                return wzValidationError(
                    "Uzupełnij zobowiązania: wiek zakończenia musi być późniejszy niż wiek rozpoczęcia i obecny wiek.",
                    null
                );
            }
        }
    }

    if (stepId === "kapital") {
        const hasRealEstate = wzRadio("wzHasRealEstate");
        if (!hasRealEstate) {
            return wzValidationErrorGroup(
                "Wybierz, czy masz nieruchomość inwestycyjną.",
                "wzHasRealEstate"
            );
        }
        if (hasRealEstate === "yes") {
            const value = wzRawNumber("wzReValue");
            if (value == null || value <= 0) {
                return wzValidationError(
                    "Podaj wartość rynkową nieruchomości inwestycyjnej.",
                    "wzReValue"
                );
            }
            const rent = wzRawNumber("wzReRent");
            if (rent == null) {
                return wzValidationError(
                    "Podaj przychód z najmu miesięcznie (możesz wpisać 0).",
                    "wzReRent"
                );
            }
            if (rent < 0) {
                return wzValidationError("Przychód z najmu nie może być ujemny.", "wzReRent");
            }
            const liq = wzInt("wzReLiqAge", 0);
            if (liq > 0 && liq <= age) {
                return wzValidationError(
                    "Wiek sprzedaży nieruchomości musi być późniejszy niż obecny wiek (albo 0 = nie sprzedawaj).",
                    "wzReLiqAge"
                );
            }
        }
    }

    if (stepId === "sabbatical") {
        const targetError = wzTargetError(wzRawNumber("wzTarget"));
        if (targetError) {
            return wzValidationError(targetError.message, targetError.fieldId);
        }

        const retirementRaw = wzRawNumber("wzRetirement");
        if (retirementRaw == null) {
            return wzValidationError("Podaj wiek emerytury ZUS.", "wzRetirement");
        }
        const planEndRaw = wzRawNumber("wzPlanEnd");
        if (planEndRaw == null) {
            return wzValidationError("Podaj horyzont planu.", "wzPlanEnd");
        }
        const retirement = Math.round(retirementRaw);
        const planEnd = Math.round(planEndRaw);
        if (planEnd <= retirement) {
            return wzValidationError(
                "Horyzont planu musi być późniejszy niż wiek rozpoczęcia emerytury ZUS.",
                "wzPlanEnd"
            );
        }

        let reValue = null;
        if (path !== 3) {
            const reRaw = wzRawNumber("wzRe");
            const ageError = wzFireAgeError(reRaw);
            if (ageError) return wzValidationError(ageError.message, ageError.fieldId);
            reValue = Math.round(reRaw);
        }

        const style = wzRadio("wzFireStyle", "full");
        if (style === "coast" || style === "barista") {
            const semiAge = wzInt("wzSemiAge", 48);
            if (semiAge <= age) {
                return wzValidationError(
                    "Wiek przejścia na część etatu musi być późniejszy niż obecny wiek.",
                    "wzSemiAge"
                );
            }
            const semiUpper = path === 3 ? retirement : reValue;
            const semiError = wzSemiAgeError(semiUpper, path);
            if (semiError) return wzValidationError(semiError.message, semiError.fieldId);
            if (wzNum("wzSemiNet", 0) <= 0) {
                return wzValidationError(
                    "Podaj miesięczne zarobki netto na części etatu.",
                    "wzSemiNet"
                );
            }
        }
    }

    if (stepId === "strategia") {
        if (wzIsAutoPlan()) return true;
        if (!wzSuggested || wzSuggestLoading) {
            return wzValidationError(
                "Poczekaj na wyliczenie propozycji podziału oszczędności, a potem przejdź dalej."
            );
        }
        const allocations = wzCurrentAllocations();
        const total = Object.values(allocations).reduce((sum, value) => sum + (value || 0), 0);
        if (total > 100 + 1e-6) {
            return wzValidationError(
                "Suma udziałów nie może przekraczać 100%. Zmniejsz wybrane wartości."
            );
        }
        if (total <= 0 && wzManualAllocationPoolMonthly() > 0) {
            return wzValidationError(
                "Rozdziel wpłaty: nie przydzieliłeś ich do żadnego konta. Kliknij kartę propozycji profilu nad panelem podziału albo wpisz kwoty w wierszach poniżej — bez przydziału nie wyliczymy planu."
            );
        }
    }

    return true;
}

function wzValidateForPlan() {
    // Walidujemy wszystkie kroki przed wynikiem, nie tylko dwa ostatnie:
    // użytkownik może wrócić i zmienić wcześniejsze pola, a „Wylicz plan”
    // nie może wtedy pominąć błędów.
    for (const step of wzStepOrder()) {
        if (step === "wynik") break;
        if (!wzValidateStep(step)) return false;
    }
    return true;
}

