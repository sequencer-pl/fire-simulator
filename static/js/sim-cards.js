// sim-cards.js — Account card creation and field rendering

function fieldLabelHtml(fieldDef) {
    const suffix = fieldDef.percent ? (fieldDef.noNetto ? " (%)" : " (realne, %)") : "";
    return tipLabelHtml(fieldDef.label + suffix, fieldDef.hint);
}

function limitButtonsHtml(accountKey, fieldKey) {
    if (fieldKey !== "annual_contribution") return "";
    const defs = {
        ike: [{ key: "ike_annual", label: "MAX", title: "Limit roczny IKE" }],
        ikze: [
            { key: "ikze_annual", label: "MAX etat", title: "Limit roczny IKZE (etat)" },
            {
                key: "ikze_annual_self_employed",
                label: "MAX przeds.",
                title: "Limit roczny IKZE (przedsiębiorca)",
            },
        ],
        oipe: [{ key: "oipe_annual", label: "MAX", title: "Limit roczny OIPE" }],
        ppe: [
            {
                key: "ppe_additional_annual",
                label: "MAX dodatk.",
                title: "Limit roczny składki dodatkowej PPE",
            },
        ],
    };
    const btns = defs[accountKey];
    if (!btns) return "";
    return btns
        .map((b) => `<button type="button" class="max-btn" data-limit="${b.key}" title="${b.title}">${b.label}</button>`)
        .join("");
}

const FIELD_DEFAULTS = {
    zus: {
        contribution_indexation: () => CONFIG?.zus?.contribution_indexation ?? 0,
        pension_indexation: () => CONFIG?.zus?.pension_indexation ?? 0,
        roi: () => CONFIG?.accounts?.zus?.default_roi ?? 0.04,
    },
    ppk: {
        employee_pct: () => CONFIG?.ppk?.employee_pct ?? 0,
        employer_pct: () => CONFIG?.ppk?.employer_pct ?? 0,
        roi: () => CONFIG?.accounts?.ppk?.default_roi ?? 0.04,
    },
    ppe: {
        employer_pct: 0.035,
        roi: () => CONFIG?.accounts?.ppe?.default_roi ?? 0.04,
    },
    deposit: {
        deposit_term_months: 12,
        roi: () => CONFIG?.accounts?.deposit?.default_roi ?? 0.018,
    },
    real_estate: {
        rental_income_monthly: 0,
        liquidation_age: 0,
        roi: () => CONFIG?.accounts?.real_estate?.default_roi ?? 0.015,
    },
    ike: {
        vehicle: "broker",
    },
    ikze: {
        vehicle: "broker",
        ikze_refund_target: "",
        ikze_tax_regime: "scale",
        ikze_lump_sum_rate: 0.12,
    },
};

let _genderCardSeq = 0;

function fieldDefault(accountKey, key) {
    const baseKey = baseAccountKey(accountKey);
    const table = FIELD_DEFAULTS[accountKey] || FIELD_DEFAULTS[baseKey];
    if (table && table[key] !== undefined) {
        const val = table[key];
        return typeof val === "function" ? val() : val;
    }
    if (key === "roi") {
        return (
            CONFIG?.accounts?.[accountKey]?.default_roi ??
            CONFIG?.accounts?.[baseKey]?.default_roi ??
            0.04
        );
    }
    return 0;
}

function applyZusWaloryzacjaDefaults() {
    if (!CONFIG || !CONFIG.zus) return;
    document.querySelectorAll('.account-card[data-account="zus"]').forEach((card) => {
        ["contribution_indexation", "pension_indexation"].forEach((key) => {
            const input = card.querySelector(`[data-key="${key}"]`);
            if (input && !parseFloat(input.value)) {
                input.value = (CONFIG.zus[key] ?? 0) * 100;
            }
        });
    });
}

function applyFieldVisibility(card) {
    // visible_when: "klucz" (checkbox zaznaczony) albo "klucz=wartość" (select).
    card.querySelectorAll("[data-visible-when]").forEach((el) => {
        const [key, value] = el.dataset.visibleWhen.split("=");
        const trigger = card.querySelector(`[data-key="${key}"]`);
        const visible = value === undefined
            ? Boolean(trigger?.checked)
            : trigger?.value === value;
        el.style.display = visible ? "" : "none";
    });
}

function ikzeLimitKey(card) {
    const active = card.querySelector(".max-btn.active");
    return active && active.dataset.limit === "ikze_annual_self_employed"
        ? "ikze_annual_self_employed"
        : "ikze_annual";
}

function createAccountCard(stageType, accountKey, accountData) {
    const meta = getAccountMeta(stageType, accountKey);
    if (!meta) return null;

    const card = document.createElement("div");
    card.className = "account-card";
    card.dataset.account = accountKey;

    let fieldsHtml = "";
    for (const [key, fieldDef] of orderedFields(meta.fields)) {
        const visibleWhen = fieldDef.visible_when
            ? `data-visible-when="${fieldDef.visible_when}"`
            : "";
        let rawVal = accountData?.[key];
        if (rawVal === undefined) {
            if (fieldDef.type === "checkbox") {
                rawVal = accountKey === "ppk" && key === "state_topups";
            } else {
                rawVal = fieldDefault(accountKey, key);
            }
        }
        const displayVal = fieldDef.percent ? Math.round(rawVal * 100 * 100) / 100 : rawVal;
        const maxBtns = limitButtonsHtml(accountKey, key);
        const chipsHtml = maxBtns ? `<div class="max-chips">${maxBtns}</div>` : "";
        const isStartingBalance = key === "starting_balance" || key === "starting_balance_ofe";

        if (fieldDef.type === "gender") {
            const uid = "gender-" + accountKey + "-" + (++_genderCardSeq);
            fieldsHtml += `
                <div class="field" ${visibleWhen}>
                    <label>${fieldLabelHtml(fieldDef)}</label>
                    <div class="segmented">
                        <label class="seg-option gender-option"><input type="radio" name="${uid}" value="f" /> Kobieta</label>
                        <label class="seg-option gender-option"><input type="radio" name="${uid}" value="m" checked /> Mężczyzna</label>
                    </div>
                </div>
            `;
            continue;
        }

        if (fieldDef.type === "checkbox") {
            fieldsHtml += `
                <div class="field field-checkbox" ${visibleWhen}>
                    <label>${fieldLabelHtml(fieldDef)}</label>
                    <input type="checkbox"
                           class="acc-field switch"
                           data-account="${accountKey}"
                           data-key="${key}"
                           ${rawVal ? "checked" : ""} />
                </div>
            `;
            continue;
        }

        if (fieldDef.type === "select") {
            const selected = String(rawVal);
            const options = (fieldDef.options || [])
                .map((o) => `<option value="${o.value}" ${String(o.value) === selected ? "selected" : ""}>${o.label}</option>`)
                .join("");
            fieldsHtml += `
                <div class="field" ${visibleWhen}>
                    <label>${fieldLabelHtml(fieldDef)}</label>
                    <select class="acc-field select"
                            data-account="${accountKey}"
                            data-key="${key}">${options}</select>
                </div>
            `;
            continue;
        }

        fieldsHtml += `
            <div class="field${isStartingBalance ? " starting-balance-field" : ""}" ${visibleWhen}>
                <label>${fieldLabelHtml(fieldDef)}</label>
                ${numControlsHtml({
                    type: fieldDef.type || "number",
                    value: displayVal,
                    min: fieldDef.percent ? "-99" : "0",
                    step: fieldDef.step || "any",
                    aria: fieldDef.label || key,
                    attrs: ` data-account="${accountKey}" data-key="${key}"${fieldDef.percent ? ' data-percent="true"' : ""}${isStartingBalance ? ' data-starting-balance="true"' : ""}`,
                })}
                ${isStartingBalance ? '<div class="starting-balance-note" role="status" hidden></div>' : ""}
                ${chipsHtml}
            </div>
        `;
    }

    const baseKey = baseAccountKey(accountKey);
    const isMulti = MULTI_INSTANCE_ACCOUNTS.has(baseKey);
    const initialCustomName = accountData?.custom_name || "";
    const displayTitle = initialCustomName.trim() || meta.label;
    const headerTip = tipLabelHtml(displayTitle, meta.description, meta.url);
    const addInstanceBtnHtml =
        isMulti && stageType === "accumulation"
            ? `<button type="button" class="btn btn-ghost btn-sm add-instance-btn" title="Dodaj kolejne niezależne konto tego typu (np. drugą lokatę w innym banku lub drugiego brokera o innym ROI)" aria-label="Dodaj kolejne konto ${escapeHtml(meta.label)}">${iconSvg("plus")}<span>Kolejne</span></button>`
            : "";
    const customNameFieldHtml = isMulti
        ? `<div class="field account-custom-name-field">
               <label>${tipLabelHtml("Nazwa własna", "Własna nazwa konta, np. „Lokata w banku A” albo „ETF świat”. Zobaczysz ją w tabeli wyników i na wykresach.")}</label>
               <input type="text" class="acc-field input account-custom-name" data-account="${accountKey}" data-key="custom_name" maxlength="80" placeholder="${escapeHtml(meta.label)} (np. własna nazwa)" value="${escapeHtml(initialCustomName)}" />
           </div>`
        : "";

    card.innerHTML = `
        <div class="account-card-header">
            <span class="account-card-icon icon-badge" style="--accent: var(--acct-${String(accountKey).split(":")[0].replace(/_/g, "-")}, var(--primary))" aria-hidden="true">${accountIconFor(accountKey)}</span>
            <h4>${headerTip}</h4>
            ${addInstanceBtnHtml}
            <button type="button" class="btn btn-ghost btn-icon btn-sm remove-account-btn" title="Usuń konto" aria-label="Usuń konto ${escapeHtml(meta.label)}">${iconSvg("x")}</button>
        </div>
        <div class="fields-row">${customNameFieldHtml}${fieldsHtml}</div>
    `;

    const customNameInput = card.querySelector(".account-custom-name");
    if (customNameInput) {
        customNameInput.addEventListener("input", () => {
            const newTitle = customNameInput.value.trim() || meta.label;
            const titleSpan = card.querySelector(".account-card-header h4 .tip-label-text");
            if (titleSpan) titleSpan.textContent = newTitle;
            const stageBlock = card.closest(".stage-block");
            if (stageBlock) updateStageName(stageBlock);
            const container = document.getElementById("stages-container");
            if (stageType === "accumulation") refreshRealizationToggles(container);
        });
    }

    const addInstBtn = card.querySelector(".add-instance-btn");
    if (addInstBtn) {
        addInstBtn.addEventListener("click", () => {
            const stageBlock = card.closest(".stage-block");
            if (stageBlock && typeof addAnotherAccountInstance === "function") {
                addAnotherAccountInstance(stageBlock, baseKey, card);
            }
        });
    }

    card.querySelectorAll("[data-key]").forEach((el) => {
        if (el.type !== "checkbox" && el.tagName !== "SELECT") return;
        el.addEventListener("change", () => {
            applyFieldVisibility(card);
            updateStageHints(document.getElementById("stages-container"));
        });
    });
    applyFieldVisibility(card);

    card.querySelectorAll(".max-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            if (!CONFIG || !CONFIG.limits) return;
            const limit = CONFIG.limits[btn.dataset.limit];
            if (!limit) return;
            const chips = btn.closest(".max-chips");
            if (chips) chips.querySelectorAll(".max-btn").forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            const input = card.querySelector('[data-key="annual_contribution"]');
            if (input) {
                input.value = limit;
                updateStageHints(document.getElementById("stages-container"));
            }
        });
    });

    // Limit IKZE (etat / działalność) zapisany w planie zaznacza właściwy chip.
    if (accountData?.ikze_limit === "self_employed") {
        card.querySelector('.max-btn[data-limit="ikze_annual_self_employed"]')?.classList.add("active");
    }

    card.querySelector(".remove-account-btn").addEventListener("click", () => {
        const stageBlock = card.closest(".stage-block");
        const accountKey = card.dataset.account;
        clearIkzeTargetIfRemoved(stageBlock, accountKey);
        card.closest(".accounts-grid").removeChild(card);
        const toggle = stageBlock.querySelector(
            `.accounts-toggles .account-toggle[data-account="${accountKey}"]`
        );
        if (toggle) {
            toggle.classList.remove("active");
            toggle.setAttribute("aria-pressed", "false");
        }
        updateStageName(stageBlock);
        syncIkzeRefundTargets(stageBlock);
        const container = document.getElementById("stages-container");
        updateStageHints(container);
        if (stageTypeOf(stageBlock) === "accumulation") refreshRealizationToggles(container);
    });

    // Dochód do ulgi IKZE wylicza Asystent (np. dochód z B2B na skali).
    // Przechodzi bez zmian, dopóki użytkownik nie zmieni formy ani podstawy.
    if (accountData?.ikze_income_annual != null) {
        card.dataset.ikzeIncomeAnnual = String(accountData.ikze_income_annual);
        card.querySelectorAll('[data-key="ikze_tax_regime"], [data-key="monthly_base"]').forEach((el) => {
            el.addEventListener("change", () => delete card.dataset.ikzeIncomeAnnual);
        });
    }

    const refundSelect = card.querySelector('[data-key="ikze_refund_target"]');
    if (refundSelect) {
        refundSelect.addEventListener("change", () => {
            const stageBlock = card.closest(".stage-block");
            syncIkzeRefundTargets(stageBlock);
            updateStageHints(document.getElementById("stages-container"));
        });
    }

    if (typeof _positionAllTips === "function") queueMicrotask(_positionAllTips);
    return card;
}
