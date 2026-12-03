// sim-stages.js — Stage block management and drag-drop

let stageIndex = 0;
const startingBalanceValues = new Map();

function startingBalanceKey(input) {
    return `${input.dataset.account}:${input.dataset.key}`;
}

function startingBalanceValue(input) {
    return parseFloat(input.value) || 0;
}

function rememberStartingBalance(input) {
    startingBalanceValues.set(startingBalanceKey(input), {
        value: startingBalanceValue(input),
        owner: input,
    });
}

function resetStartingBalanceValues() {
    startingBalanceValues.clear();
}

function refreshStartingBalanceOwnership(container) {
    if (!container) return;
    const groups = new Map();

    getStageBlocks(container).forEach((block, order) => {
        const startAge = parseInt(block.querySelector(".start-age")?.value, 10) || 0;

        block.querySelectorAll('.account-card .acc-field[data-starting-balance="true"]').forEach((input) => {
            const fieldKey = input.dataset.key;
            const card = input.closest(".account-card");
            if (fieldKey === "starting_balance_ofe" && !card.querySelector('[data-key="ofe_member"]')?.checked) return;

            const key = startingBalanceKey(input);
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push({ input, order, startAge });
        });
    });

    const activeKeys = new Set(groups.keys());
    for (const key of startingBalanceValues.keys()) {
        if (!activeKeys.has(key)) startingBalanceValues.delete(key);
    }

    for (const [key, occurrences] of groups) {
        occurrences.sort((a, b) => a.startAge - b.startAge || a.order - b.order);
        const owner = occurrences[0];
        if (!startingBalanceValues.has(key)) {
            const firstInitialized = occurrences.find((entry) => startingBalanceValue(entry.input) > 0) || owner;
            startingBalanceValues.set(key, {
                value: startingBalanceValue(firstInitialized.input),
                owner: firstInitialized.input,
            });
        }

        const balanceState = startingBalanceValues.get(key);
        if (balanceState.owner !== owner.input) {
            owner.input.value = String(balanceState.value);
            balanceState.owner = owner.input;
        }

        occurrences.forEach((entry, index) => {
            const isOwner = index === 0;
            const field = entry.input.closest(".starting-balance-field");
            const note = field.querySelector(".starting-balance-note");
            const noteId = `starting-balance-note-${entry.order}-${entry.input.dataset.account}-${entry.input.dataset.key}`;

            entry.input.disabled = !isOwner;
            if (isOwner) {
                delete entry.input.dataset.skipSubmit;
                entry.input.removeAttribute("aria-describedby");
            } else {
                entry.input.dataset.skipSubmit = "true";
                note.id = noteId;
                const noteText = "Kontynuacja poprzedniego etapu";
                if (note.textContent !== noteText) note.textContent = noteText;
                note.hidden = false;
                entry.input.setAttribute("aria-describedby", noteId);
            }

            field.classList.toggle("is-balance-carried", !isOwner);
            if (isOwner) note.hidden = true;
            field.querySelectorAll(".num-control .stepper").forEach((button) => {
                button.disabled = !isOwner;
            });
        });
    }
}

function getActiveAccounts(stageBlock) {
    const accounts = [];
    stageBlock.querySelectorAll(".accounts-grid .account-card").forEach(card => {
        accounts.push(card.dataset.account);
    });
    return accounts;
}

function customNameOfAccount(container, accountKey) {
    if (!container) return "";
    const input = container.querySelector(
        `.account-card[data-account="${accountKey}"] .account-custom-name`
    );
    return input && input.value.trim() ? input.value.trim() : "";
}

function nextInstanceAccountKey(container, stageBlock, baseKey) {
    const used = new Set();
    const scope = container || stageBlock;
    if (scope) {
        scope.querySelectorAll(".account-card").forEach((card) => {
            used.add(card.dataset.account);
        });
    }
    if (!used.has(baseKey)) return baseKey;
    let idx = 2;
    while (used.has(`${baseKey}:${idx}`)) {
        idx += 1;
    }
    return `${baseKey}:${idx}`;
}

function addAnotherAccountInstance(stageBlock, baseKey, afterCard = null) {
    const stageType = stageTypeOf(stageBlock);
    const container = stageBlock.closest("#stages-container") || document.getElementById("stages-container");
    const newKey = nextInstanceAccountKey(container, stageBlock, baseKey);
    const defaultLabel = accountDisplayLabel(newKey);
    const card = createAccountCard(stageType, newKey, { custom_name: defaultLabel });
    if (!card) return;
    const grid = stageBlock.querySelector(".accounts-grid");
    if (afterCard && afterCard.parentElement === grid && afterCard.nextSibling) {
        grid.insertBefore(card, afterCard.nextSibling);
    } else {
        grid.appendChild(card);
    }
    const nameInput = card.querySelector(".account-custom-name");
    if (nameInput) nameInput.focus();
    updateStageName(stageBlock);
    syncIkzeRefundTargets(stageBlock);
    updateStageHints(container);
    if (stageType === "akumulacja") refreshRealizationToggles(container);
}

function updateStageName(stageBlock) {
    const stageType = stageTypeOf(stageBlock);
    const nameInput = stageBlock.querySelector(".stage-name");
    const accounts = getActiveAccounts(stageBlock);

    if (stageType === "akumulacja") {
        nameInput.value = "Akumulacja";
        return;
    }

    const container = stageBlock.closest("#stages-container") || document.getElementById("stages-container");
    const labels = accounts.map((a) => customNameOfAccount(container, a) || accountDisplayLabel(a));
    nameInput.value = labels.join("+") || "Realizacja";
}

function accumulatedAccounts(container) {
    const set = new Set();
    if (!container) return set;
    container.querySelectorAll('.stage-block[data-stage-type="akumulacja"] .account-card').forEach((card) => {
        set.add(card.dataset.account);
    });
    return set;
}

function refreshRealizationToggles(container) {
    if (!container) return;
    container.querySelectorAll('.stage-block[data-stage-type="realizacja"]').forEach((block) => {
        renderAccountToggles(block);
    });
}

function renderAccountToggles(stageBlock) {
    const stageType = stageTypeOf(stageBlock);
    const accountsContainer = stageBlock.querySelector(".accounts-grid");
    const togglesContainer = stageBlock.querySelector(".accounts-toggles");
    const available = getAvailableAccounts(stageType);
    const container = stageBlock.closest("#stages-container") || document.getElementById("stages-container");

    const activeAccounts = new Set();
    accountsContainer.querySelectorAll(".account-card").forEach(card => {
        activeAccounts.add(card.dataset.account);
    });

    const accumulated = stageType === "realizacja"
        ? accumulatedAccounts(container)
        : null;

    const entries = [...Object.entries(available)];
    if (stageType === "realizacja") {
        const extraKeys = new Set([...(accumulated || []), ...activeAccounts]);
        extraKeys.forEach((key) => {
            if (!available[key]) {
                const meta = getAccountMeta(stageType, key);
                if (meta) entries.push([key, meta]);
            }
        });
    }

    togglesContainer.innerHTML = "";
    for (const [key, meta] of entries) {
        if (stageType === "realizacja" && !activeAccounts.has(key) && !accumulated.has(key)) continue;
        const btn = document.createElement("button");
        btn.type = "button";
        const isActive = activeAccounts.has(key);
        btn.className = "pill-toggle account-toggle" + (isActive ? " active" : "");
        btn.dataset.account = key;
        btn.setAttribute("aria-pressed", String(isActive));
        const icon = accountIconFor(key) || iconSvg("info");
        const labelText =
            (stageType === "realizacja" && customNameOfAccount(container, key)) || meta.label;
        const tip = meta.description
            ? tipHtml(meta.description, meta.url, "?")
            : "";
        btn.innerHTML = `${icon}<span class="account-toggle-label">${escapeHtml(labelText)}</span>${tip}`;

        btn.addEventListener("click", (e) => {
            if (e.target.closest(".tip")) return;
            if (btn.classList.contains("active")) {
                clearIkzeTargetIfRemoved(stageBlock, key);
                btn.classList.remove("active");
                btn.setAttribute("aria-pressed", "false");
                const existing = accountsContainer.querySelector(`[data-account="${key}"]`);
                if (existing) accountsContainer.removeChild(existing);
            } else {
                btn.classList.add("active");
                btn.setAttribute("aria-pressed", "true");
                const inheritedName = stageType === "realizacja" ? customNameOfAccount(container, key) : "";
                const card = createAccountCard(
                    stageType,
                    key,
                    inheritedName ? { custom_name: inheritedName } : {}
                );
                if (card) accountsContainer.appendChild(card);
            }
            updateStageName(stageBlock);
            syncIkzeRefundTargets(stageBlock);
            updateStageHints(container);
            if (stageType === "akumulacja") refreshRealizationToggles(container);
        });

        togglesContainer.appendChild(btn);
    }
}

function stageKindClass(stageType) {
    const meta = STAGE_TYPES[stageType];
    return meta && meta.type === "withdrawal" ? "stage-realizacja" : "stage-akumulacja";
}

function createStageBlock(defaults) {
    const stageType = defaults?.stage_type || "akumulacja";
    const cfg = STAGE_TYPES[stageType] || {};
    const accounts = defaults?.accounts || {};
    const idx = stageIndex++;

    const block = document.createElement("div");
    block.className = "stage-block " + stageKindClass(stageType);
    block.dataset.index = idx;
    block.dataset.stageType = stageType;
    block.dataset.originStageId = defaults?.origin_stage_id
        ? String(defaults.origin_stage_id)
        : `manual-${idx}`;
    if (defaults?.withdrawal_target_gross_monthly > 0) {
        block.dataset.withdrawalTargetGrossMonthly = String(defaults.withdrawal_target_gross_monthly);
    }
    if (defaults?.part_time_net_monthly > 0) {
        block.dataset.partTimeNetMonthly = String(defaults.part_time_net_monthly);
    }
    if (defaults?.part_time_gross_monthly > 0) {
        block.dataset.partTimeGrossMonthly = String(defaults.part_time_gross_monthly);
    }
    if (defaults?.part_time_zus_base > 0) {
        block.dataset.partTimeZusBase = String(defaults.part_time_zus_base);
    }

    const kindChip = stageKindClass(stageType) === "stage-realizacja" ? "chip-real" : "chip-accum";
    block.innerHTML = `
        <div class="stage-handle">
            <span class="stage-grip" title="Przeciągnij, aby zmienić kolejność">${iconSvg("grip")}</span>
            <span class="chip ${kindChip} stage-type-badge ${stageKindClass(stageType)}">${cfg.label || stageType}</span>
            <div class="stage-handle-actions btn-row">
                <button type="button" class="btn btn-ghost btn-icon btn-sm move-btn move-up" title="Przesuń w górę" aria-label="Przesuń w górę">${iconSvg("up")}</button>
                <button type="button" class="btn btn-ghost btn-icon btn-sm move-btn move-down" title="Przesuń w dół" aria-label="Przesuń w dół">${iconSvg("down")}</button>
                <button type="button" class="btn btn-ghost btn-icon btn-sm remove-btn" title="Usuń etap" aria-label="Usuń etap">${iconSvg("x")}</button>
            </div>
        </div>
        <div class="stage-header">
            <div class="field stage-name-field">
                <label>Nazwa</label>
                <input type="text" class="input stage-name" value="${escapeHtml(defaults?.name || cfg.label || "")}" />
            </div>
            <div class="field">
                <label>Wiek start</label>
                ${numControlsHtml({
                    value: defaults?.start_age ?? 40,
                    min: "0",
                    max: "120",
                    fieldClass: "start-age",
                    aria: "wiek start",
                })}
            </div>
            <div class="field">
                <label>${tipLabelHtml("Wiek koniec", "Wiek końca etapu (wyłączny) — etap obejmuje lata od wieku start do wieku koniec minus 1.")}</label>
                ${numControlsHtml({
                    value: defaults?.end_age ?? 60,
                    min: "0",
                    max: "120",
                    fieldClass: "end-age",
                    aria: "wiek koniec",
                })}
            </div>
        </div>
        <div class="field accounts-field">
            <label>Konta w tym etapie</label>
            <div class="accounts-toggles pill-grid"></div>
        </div>
        <div class="accounts-grid"></div>
        <div class="stage-hint banner hidden"></div>
    `;

    const handle = block.querySelector(".stage-handle");
    handle.draggable = true;

    block.querySelector(".move-up").addEventListener("click", () => moveStage(block, "up"));
    block.querySelector(".move-down").addEventListener("click", () => moveStage(block, "down"));
    block.querySelector(".remove-btn").addEventListener("click", () => {
        block.remove();
        const container = document.getElementById("stages-container");
        updateStageButtons(container);
        updateStageHints(container);
        refreshRealizationToggles(container);
    });

    const grid = block.querySelector(".accounts-grid");
    for (const [key, accData] of Object.entries(accounts)) {
        const card = createAccountCard(stageType, key, accData);
        if (card) grid.appendChild(card);
    }

    renderAccountToggles(block);
    syncIkzeRefundTargets(block);

    return block;
}

// --- IKZE: konto docelowe zwrotu podatku ------------------------------------

let _syncingIkzeRefund = false;

function ikzeRefundSelect(stageBlock) {
    return stageBlock?.querySelector(
        '.account-card[data-account="ikze"] [data-key="ikze_refund_target"]'
    );
}

function clearIkzeTargetIfRemoved(stageBlock, accountKey) {
    const select = ikzeRefundSelect(stageBlock);
    if (select && select.value === accountKey) select.value = "";
}

// Uzgadnia stan etapu z wyborem w selectcie: docelowe konto musi być aktywne,
// a w jego karcie pojawia się nota o wpłatach ze zwrotu IKZE.
function syncIkzeRefundTargets(stageBlock) {
    if (!stageBlock || _syncingIkzeRefund) return;
    _syncingIkzeRefund = true;
    try {
        stageBlock.querySelectorAll(".refund-source-note").forEach((n) => n.remove());
        const select = ikzeRefundSelect(stageBlock);
        const target = select ? select.value : "";
        if (!target || target === "none" || target === "auto") return;

        const toggle = stageBlock.querySelector(`.account-toggle[data-account="${target}"]`);
        if (toggle && !toggle.classList.contains("active")) toggle.click();

        const card = stageBlock.querySelector(`.account-card[data-account="${target}"]`);
        const header = card?.querySelector(".account-card-header");
        if (!header) return;
        const note = document.createElement("p");
        note.className = "field-hint refund-source-note";
        note.textContent = "Część wpływów na to konto pochodzi ze zwrotu ulgi IKZE.";
        header.insertAdjacentElement("afterend", note);
    } finally {
        _syncingIkzeRefund = false;
    }
}

// --- Subtelne ostrzeżenia o konfiguracji etapu ---

function renderStageHints(hintEl, hints) {
    if (!hintEl) return;
    hintEl.classList.remove("error", "banner-warn", "banner-danger", "banner-info");
    hintEl.innerHTML = "";
    if (!hints.length) {
        hintEl.classList.add("hidden");
        return;
    }
    const levels = hints.map((h) => h.level || "info");
    const top = levels.includes("error") ? "danger" : levels.includes("warning") ? "warn" : "info";
    hintEl.classList.add("banner-" + top);
    hintEl.insertAdjacentHTML("afterbegin", iconSvg(top === "warn" ? "warning" : top));
    const body = document.createElement("div");
    body.className = "banner-body";
    const list = document.createElement("ul");
    list.className = "stage-hint-list banner-list";
    hints.forEach((h) => {
        const li = document.createElement("li");
        li.className = "hint-" + (h.level || "info");
        li.textContent = h.text;
        list.appendChild(li);
    });
    body.appendChild(list);
    hintEl.appendChild(body);
    hintEl.classList.remove("hidden");
}

function updateStageHints(container) {
    if (!container) return;
    refreshStartingBalanceOwnership(container);
    const blocks = getStageBlocks(container);
    const lastEnd = lastAkumulacjaEnd(blocks);

    if (CONFIG) {
        const accumulated = accumulatedAccounts(container);
        blocks.forEach((block) => {
        const hint = block.querySelector(".stage-hint");
        if (!hint) return;
        const stageType = stageTypeOf(block);
        const startAge = parseInt(block.querySelector(".start-age").value) || 0;
        const hints = [];

        if (stageType === "realizacja") {
            const cards = block.querySelectorAll(".account-card");
            cards.forEach((card) => {
                const acc = card.dataset.account;
                const baseAcc = baseAccountKey(acc);
                if (!accumulated.has(acc)) {
                    hints.push({
                        level: "warning",
                        text:
                            `${accountDisplayLabel(acc, customNameOfAccount(container, acc))} nie ma etapu akumulacji — ` +
                            `nie ma skąd wypłacać kapitału.`
                    });
                }
                if (baseAcc === "zus") {
                    const pensionInput = card.querySelector('[data-key="monthly_pension"]');
                    const pension = parseFloat(pensionInput?.value) || 0;
                    const em = pensionAge(CONFIG);
                    if (pension <= 0 && em !== null && startAge < em) {
                        hints.push({
                            level: "warning",
                            text:
                                `ZUS wyliczany z kapitału od ${startAge} r.ż. — przed powszechnym wiekiem ` +
                                `emerytalnym (${em} r.ż.). Realnie świadczenie nie przysługuje wcześniej.`
                        });
                    }
                    return;
                }
                if (baseAcc === "nieruchomosc") {
                    const rentM = parseFloat(card.querySelector('[data-key="rental_income_monthly"]')?.value) || 0;
                    const liqAge = parseInt(card.querySelector('[data-key="liquidation_age"]')?.value, 10) || 0;
                    if (rentM > 0) {
                        const grossY = rentM * 12;
                        const taxY = Math.min(grossY, 100000) * 0.085 + Math.max(0, grossY - 100000) * 0.125;
                        const netM = Math.round((grossY - taxY) / 12);
                        hints.push({
                            level: "info",
                            text: `Czynsz z najmu po ryczałcie ≈ ${netM.toLocaleString("pl-PL")} zł/mies. netto${liqAge > 0 ? `; sprzedaż w wieku ${liqAge} r.ż. (0% PIT)` : ""}.`
                        });
                    }
                    return;
                }
                const rules = CONFIG.accounts[acc] || CONFIG.accounts[baseAcc];
                if (!rules || !rules.min_withdrawal_age) return;
                const label = accountDisplayLabel(acc, customNameOfAccount(container, acc));
                if (acc === "ppk" && startAge < rules.min_withdrawal_age) {
                    hints.push({
                        level: "warning",
                        text:
                            `PPK wypłacane od ${startAge} r.ż. — przed ${rules.min_withdrawal_age} r.ż. ` +
                            `dopłaty państwa przepadają, a 30% środków z wpłat pracodawcy trafia do ZUS; podatek Belki od zysku.`
                    });
                }
                if (startAge < rules.min_withdrawal_age) {
                    if (rules.early_tax_model === "scale") {
                        const lower = Math.round(CONFIG.rate_lower * 100);
                        const upper = Math.round(CONFIG.rate_upper * 100);
                        const skala =
                            CONFIG.prog2 != null && CONFIG.rate_middle != null
                                ? `${lower}/${Math.round(CONFIG.rate_middle * 100)}/${upper}%`
                                : `${lower}/${upper}%`;
                        hints.push({
                            level: "warning",
                            text:
                                `${label} wypłacane od ${startAge} r.ż. — przed ${rules.min_withdrawal_age} r.ż. ` +
                                `jednorazowe opodatkowanie całości w pierwszym roku (podatek wg skali ${skala}); ` +
                                `netto jest reinwestowane w konto docelowe. Po ${rules.min_withdrawal_age} r.ż. ${normalTaxDescription(acc)}.`
                        });
                    } else {
                        hints.push({
                            level: "warning",
                            text:
                                `${label} wypłacane od ${startAge} r.ż. — przed ${rules.min_withdrawal_age} r.ż. ` +
                                `opodatkowanie ${earlyTaxDescription(acc)}. Po ${rules.min_withdrawal_age} r.ż. ${normalTaxDescription(acc)}.`
                        });
                    }
                }
            });
            if (!cards.length && accumulated.size === 0) {
                hints.push({
                    level: "info",
                    text:
                        "Najpierw dodaj etap akumulacji, aby wybrać konta do wypłaty."
                });
            }
        } else if (stageType === "akumulacja") {
            block.querySelectorAll(".account-card").forEach((card) => {
                const acc = card.dataset.account;
                const baseAcc = baseAccountKey(acc);
                if (baseAcc === "nieruchomosc") {
                    const rentM = parseFloat(card.querySelector('[data-key="rental_income_monthly"]')?.value) || 0;
                    const liqAge = parseInt(card.querySelector('[data-key="liquidation_age"]')?.value, 10) || 0;
                    if (rentM > 0) {
                        const grossY = rentM * 12;
                        const taxY = Math.min(grossY, 100000) * 0.085 + Math.max(0, grossY - 100000) * 0.125;
                        const netM = Math.round((grossY - taxY) / 12);
                        hints.push({
                            level: "info",
                            text: `Najem netto po ryczałcie ≈ ${netM.toLocaleString("pl-PL")} zł/mies. zasila płynny portfel${liqAge > 0 ? `; sprzedaż w wieku ${liqAge} r.ż. (0% PIT)` : ""}.`
                        });
                    }
                    return;
                }
                if (acc === "zus") {
                    const base = parseFloat(card.querySelector('[data-key="monthly_base"]')?.value) || 0;
                    if (CONFIG.zus && base > 0) {
                        const cap = CONFIG.zus.limit_base_annual;
                        const annual = Math.min(base * 12, cap && cap > 0 ? cap : Infinity);
                        const skladka = annual * CONFIG.zus.skladka_rate;
                        const walInput = card.querySelector('[data-key="waloryzacja_skladek"]');
                        const wal = parseFloat(walInput?.value) / 100;
                        hints.push({
                            level: "info",
                            text:
                                `Składka roczna ≈ ${skladka.toLocaleString("pl-PL")} zł ` +
                                `(19,52% podstawy), kapitał waloryzowany ` +
                                `${((Number.isFinite(wal) ? wal : CONFIG.zus.waloryzacja_skladek) * 100).toFixed(0)}% realnie.`
                        });
                        const ofeCb = card.querySelector('[data-key="ofe_member"]');
                        if (ofeCb && ofeCb.checked) {
                            hints.push({
                                level: "info",
                                text:
                                    `Członek OFE: ${(CONFIG.zus.ofe_rate * 100).toFixed(2)} pkt składki rośnie wg ROI w OFE, reszta waloryzowana w ZUS.`
                            });
                        }
                    }
                    return;
                }
                if (acc === "ppk") {
                    const base = parseFloat(card.querySelector('[data-key="monthly_base"]')?.value) || 0;
                    if (base > 0) {
                        const empPct = (parseFloat(card.querySelector('[data-key="employee_pct"]')?.value) || 0) / 100;
                        const emp = (parseFloat(card.querySelector('[data-key="employer_pct"]')?.value) || 0) / 100;
                        const totalPct = (empPct + emp) * 100;
                        const annual = base * 12 * (empPct + emp);
                        const stateCb = card.querySelector('[data-key="state_topups"]');
                        const state = CONFIG.ppk ? CONFIG.ppk.state_annual : 240;
                        const total = annual + (stateCb && stateCb.checked ? state : 0);
                        hints.push({
                            level: "info",
                            text:
                                `Wpłaty do PPK ≈ ${total.toLocaleString("pl-PL")} zł/rok ` +
                                `(pracownik + pracodawca = ${totalPct.toFixed(1)}% podstawy` +
                                `${stateCb && stateCb.checked ? ` + dopłata państwa ${state.toLocaleString("pl-PL")} zł` : ""}).`
                        });
                        if (totalPct > 8) {
                            hints.push({
                                level: "warning",
                                text: `Suma wpłat do PPK (${totalPct.toFixed(1)}%) przekracza ustawowy limit 8%.`
                            });
                        }
                    }
                    return;
                }
                if (acc === "ppe") {
                    const base = parseFloat(card.querySelector('[data-key="monthly_base"]')?.value) || 0;
                    const empPct = (parseFloat(card.querySelector('[data-key="employer_pct"]')?.value) || 0) / 100;
                    const add = parseFloat(card.querySelector('[data-key="annual_contribution"]')?.value) || 0;
                    const employer = base * 12 * empPct;
                    if (base > 0 || add > 0) {
                        hints.push({
                            level: "info",
                            text:
                                `Składki do PPE ≈ ${(employer + add).toLocaleString("pl-PL")} zł/rok ` +
                                `(podstawowa pracodawcy ${employer.toLocaleString("pl-PL")} zł, dodatkowa ${add.toLocaleString("pl-PL")} zł).`
                        });
                        if (empPct * 100 > 7) {
                            hints.push({
                                level: "warning",
                                text: `Składka podstawowa PPE (${(empPct * 100).toFixed(1)}%) przekracza ustawowy limit 7%.`
                            });
                        }
                        const addLimit = CONFIG.limits?.ppe_additional_annual;
                        if (addLimit && add > addLimit) {
                            hints.push({
                                level: "warning",
                                text:
                                    `Składka dodatkowa PPE (${add.toLocaleString("pl-PL")} zł/rok) przekracza roczny limit ${addLimit.toLocaleString("pl-PL")} zł.`
                            });
                        }
                    }
                    return;
                }
                if (acc === "gotowka") {
                    const roiInput = card.querySelector('[data-key="roi"]');
                    const roi = (parseFloat(roiInput?.value) || 0) / 100;
                    if (roi < 0) {
                        const bal = parseFloat(card.querySelector('[data-key="starting_balance"]')?.value) || 0;
                        const loss = bal > 0 ? ` (~${Math.round(bal * -roi).toLocaleString("pl-PL")} zł/rok od salda)` : "";
                        hints.push({
                            level: "info",
                            text: `Gotówka realnie traci ${(roi * 100).toFixed(1)}% wartości rocznie${loss}.`
                        });
                    }
                    return;
                }
                if (acc === "oki_inw" || acc === "oki_osk") {
                    const rules = CONFIG.accounts && CONFIG.accounts[acc];
                    if (rules && rules.tax_model === "assets") {
                        const exemption = rules.asset_exemption || 0;
                        const pct = (v) => (v * 100).toFixed(2).replace(".", ",");
                        const later = Math.max(CONFIG.oki_rate_floor || 0, (CONFIG.oki_nbp_tax_rate || 0) * (CONFIG.oki_nbp_reference_rate || 0));
                        const rate = `${pct(CONFIG.oki_rate_2027 || 0)}% w 2027, potem ${pct(later)}%`;
                        const groupLimit = (CONFIG.accounts.oki_inw && CONFIG.accounts.oki_inw.asset_exemption) || exemption;
                        const groupLimitText = groupLimit.toLocaleString("pl-PL");
                        const contrib = parseFloat(card.querySelector('[data-key="annual_contribution"]')?.value) || 0;
                        const bal = parseFloat(card.querySelector('[data-key="starting_balance"]')?.value) || 0;
                        const label = ACCOUNT_LABELS[acc] || acc;
                        const text =
                            acc === "oki_osk"
                                ? `${label}: w ramach wspólnego limitu OKI (${groupLimitText} zł) zwolnione do ${exemption.toLocaleString("pl-PL")} zł; nadwyżka — podatek od wartości aktywów (${rate}) rocznie od nadwyżki średniego stanu (niezależnie od zysku).`
                                : `${label}: bez Belki do wspólnego limitu OKI (${groupLimitText} zł); powyżej — podatek od wartości aktywów (${rate}) rocznie od nadwyżki średniego stanu (niezależnie od zysku).`;
                        const over = bal > exemption ? ` Obecne saldo przekracza próg ${exemption.toLocaleString("pl-PL")} zł.` : "";
                        hints.push({ level: "info", text: text + over });
                        if (contrib > exemption) {
                            hints.push({
                                level: "warning",
                                text: `Dopłata roczna (${contrib.toLocaleString("pl-PL")} zł) przekracza próg zwolnienia ${exemption.toLocaleString("pl-PL")} zł.`
                            });
                        }
                    }
                    return;
                }
                if (acc === "krypto") {
                    hints.push({
                        level: "info",
                        text:
                            "Krypto: 19% od zysku przy sprzedaży za złotówki (PIT-38, FIFO); " +
                            "zamiana krypto→krypto neutralna podatkowo (koszt nabycia przechodzi dalej)."
                    });
                    return;
                }
                const contribInput = card.querySelector('[data-key="annual_contribution"]');
                if (!contribInput) return;
                const contrib = parseFloat(contribInput.value) || 0;
                const limitKey =
                    acc === "ike"
                        ? "ike_annual"
                        : acc === "ikze"
                        ? ikzeLimitKey(card)
                        : acc === "oipe"
                        ? "oipe_annual"
                        : null;
                const limit = CONFIG.limits[limitKey];
                if (!limit || contrib <= limit) return;
                const label = ACCOUNT_LABELS[acc] || acc;
                hints.push({
                    level: "warning",
                    text:
                        `Dopłaty na ${label} (${contrib.toLocaleString("pl-PL")} zł/rok) przekraczają roczny limit ${limit.toLocaleString("pl-PL")} zł.`
                });
            });

            const ikzeCard = block.querySelector('.account-card[data-account="ikze"]');
            if (ikzeCard) {
                const ikzeContrib =
                    parseFloat(ikzeCard.querySelector('[data-key="annual_contribution"]')?.value) || 0;
                const refundSelect = ikzeCard.querySelector('[data-key="ikze_refund_target"]');
                if (ikzeContrib > 0 && refundSelect && !refundSelect.value) {
                    hints.push({
                        level: "warning",
                        text:
                            "Wybierz konto, na które ma trafiać zwrot IKZE (albo „Nie reinwestuj”)."
                    });
                }
            }
        }

        renderStageHints(hint, hints);
        });
    }
    const valid = validateStageOrder(container);
    updateSimulateButton(valid);
    // Kotwiczymy dymki dopiero, gdy bloki są w dokumencie (poprawne wymiary),
    // żeby ukryte podpowiedzi nie poszerzały strony.
    if (typeof _positionAllTips === "function") _positionAllTips();
}

// Miękka blokada: wiek końca musi być większy niż start, a realizacja nie może
// zaczynać się przed końcem akumulacji.
function appendStageError(block, msg) {
    const hint = block.querySelector(".stage-hint");
    if (!hint) return;
    let list = hint.querySelector(".stage-hint-list");
    if (!list) {
        hint.innerHTML = "";
        hint.insertAdjacentHTML("afterbegin", iconSvg("danger"));
        const body = document.createElement("div");
        body.className = "banner-body";
        list = document.createElement("ul");
        list.className = "stage-hint-list banner-list";
        body.appendChild(list);
        hint.appendChild(body);
    }
    const li = document.createElement("li");
    li.className = "hint-error";
    li.textContent = msg;
    list.appendChild(li);
    hint.classList.remove("banner-info", "banner-warn");
    hint.classList.add("banner-danger");
    hint.classList.remove("hidden");
}

function validateStageOrder(container) {
    let valid = true;
    const blocks = getStageBlocks(container);
    const lastEnd = lastAkumulacjaEnd(blocks);

    blocks.forEach((block) => {
        const startInput = block.querySelector(".start-age");
        const endInput = block.querySelector(".end-age");
        const startControl = startInput ? startInput.closest(".num-control") : null;
        const endControl = endInput ? endInput.closest(".num-control") : null;

        [startInput, endInput].forEach((input) => input?.classList.remove("input-error"));
        [startControl, endControl].forEach((control) => control?.classList.remove("input-error"));

        const startAge = parseInt(startInput?.value, 10) || 0;
        const endAge = parseInt(endInput?.value, 10) || 0;
        if (endAge <= startAge) {
            valid = false;
            startInput?.classList.add("input-error");
            endInput?.classList.add("input-error");
            startControl?.classList.add("input-error");
            endControl?.classList.add("input-error");
            appendStageError(block, "Wiek końca musi być większy niż wiek start.");
            return;
        }

        if (stageTypeOf(block) !== "realizacja") return;
        const bad = lastEnd !== null && startAge < lastEnd;
        if (!bad) return;

        valid = false;
        if (startInput) startInput.classList.add("input-error");
        if (startControl) startControl.classList.add("input-error");
        appendStageError(
            block,
            `Etap realizacji musi zaczynać się ≥ ${lastEnd} r.ż. (koniec akumulacji).`,
        );
    });

    if (!orderIsValid(blocks)) valid = false;

    const ikzeTargetsMissing = blocks.some((block) => {
        const card = block.querySelector('.account-card[data-account="ikze"]');
        if (!card) return false;
        const contrib =
            parseFloat(card.querySelector('[data-key="annual_contribution"]')?.value) || 0;
        const select = card.querySelector('[data-key="ikze_refund_target"]');
        return contrib > 0 && select && !select.value;
    });
    if (ikzeTargetsMissing) valid = false;

    return valid;
}

function updateSimulateButton(valid) {
    const btn = document.getElementById("simulateBtn");
    if (btn) btn.disabled = !valid;
}

// --- Reordering etapów ---

function stageTypeOf(block) {
    return block.dataset.stageType || "akumulacja";
}

function getStageBlocks(container) {
    return Array.from(container.querySelectorAll(".stage-block"));
}

// Realizacja musi być ciągłym sufiksem listy (żaden kafelek akumulacji pod realizacją).
function orderIsValid(blocks) {
    let seenRealizacja = false;
    for (const block of blocks) {
        if (stageTypeOf(block) === "realizacja") {
            seenRealizacja = true;
        } else if (seenRealizacja) {
            return false;
        }
    }
    return true;
}

// Najpóźniejszy wiek końca etapów akumulacji (null, gdy brak akumulacji).
function lastAkumulacjaEnd(blocks) {
    let maxEnd = null;
    for (const block of blocks) {
        if (stageTypeOf(block) !== "akumulacja") continue;
        const end = parseInt(block.querySelector(".end-age").value, 10) || 0;
        if (maxEnd === null || end > maxEnd) maxEnd = end;
    }
    return maxEnd;
}

function moveStage(block, direction) {
    const container = document.getElementById("stages-container");
    const blocks = getStageBlocks(container);
    const index = blocks.indexOf(block);
    const target = direction === "up" ? blocks[index - 1] : blocks[index + 1];
    if (!target) return;

    const simulated = blocks.slice();
    const [moved] = simulated.splice(index, 1);
    simulated.splice(direction === "up" ? index - 1 : index + 1, 0, moved);
    if (!orderIsValid(simulated)) return;

    if (direction === "up") {
        container.insertBefore(block, target);
    } else {
        container.insertBefore(target, block);
    }
    updateStageButtons(container);
    updateStageHints(container);
}

function updateStageButtons(container) {
    // Karty zdarzeń (sim-events.js) stoją na osi czasu według wieku.
    if (typeof simPlaceEvents === "function") {
        simPlaceEvents(container);
        simUpdateEventButtons(container);
    }
    const blocks = getStageBlocks(container);
    blocks.forEach((block, i) => {
        const upBtn = block.querySelector(".move-up");
        const downBtn = block.querySelector(".move-down");
        const above = blocks[i - 1];
        const below = blocks[i + 1];
        const isRealizacja = stageTypeOf(block) === "realizacja";

        let upDisabled = i === 0;
        if (isRealizacja && above && stageTypeOf(above) === "akumulacja") upDisabled = true;
        if (upBtn) upBtn.disabled = upDisabled;

        let downDisabled = i === blocks.length - 1;
        if (!isRealizacja && below && stageTypeOf(below) === "realizacja") downDisabled = true;
        if (downBtn) downBtn.disabled = downDisabled;
    });
    updateDivider(container);
}

// Separator między fazami akumulacji i realizacji (linia wizualna).
function updateDivider(container) {
    container.querySelectorAll(".phase-divider").forEach((d) => d.remove());

    const blocks = getStageBlocks(container);
    const firstRealIndex = blocks.map(stageTypeOf).indexOf("realizacja");
    if (firstRealIndex === -1) return;

    const lastEnd = lastAkumulacjaEnd(blocks);
    const ageHtml = lastEnd === null
        ? ""
        : `<span class="phase-divider-age">wiek: <strong>${lastEnd}</strong> lat</span>`;

    const divider = document.createElement("div");
    divider.className = "phase-divider";
    divider.innerHTML = `
        <span class="phase-divider-label">Akumulacja <span class="phase-divider-arrow">&rarr;</span> Realizacja</span>
        ${ageHtml}
    `;
    container.insertBefore(divider, blocks[firstRealIndex]);
}

function logicalStageCount(container) {
    const keys = new Set();
    getStageBlocks(container).forEach((block) => {
        keys.add(block.dataset.originStageId || `stage-${block.dataset.index}`);
    });
    return keys.size;
}

function stageLimitReached(container) {
    if (logicalStageCount(container) < 20) return false;
    alert("Plan może mieć maksymalnie 20 etapów logicznych.");
    return true;
}

function addAccumulationStage(container) {
    if (stageLimitReached(container)) return;
    const block = createStageBlock(null);
    const firstRealizacja = getStageBlocks(container).find((b) => stageTypeOf(b) === "realizacja");
    if (firstRealizacja) {
        container.insertBefore(block, firstRealizacja);
    } else {
        container.appendChild(block);
    }
    updateStageButtons(container);
    updateStageHints(container);
}

// --- Drag & drop etapów ---

let dragSource = null;

function clearDragMarkers(container) {
    container.querySelectorAll(".dragging, .drag-before, .drag-after, .drag-invalid").forEach((el) => {
        el.classList.remove("dragging", "drag-before", "drag-after", "drag-invalid");
    });
}

function dropWouldBreakOrder(dragSource, target, after) {
    const container = document.getElementById("stages-container");
    const blocks = getStageBlocks(container);
    const srcIdx = blocks.indexOf(dragSource);
    const tgtIdx = blocks.indexOf(target);
    const simulated = blocks.slice();
    const [moved] = simulated.splice(srcIdx, 1);
    let insertAt = tgtIdx + (after ? 1 : 0);
    if (insertAt > simulated.length) insertAt = simulated.length;
    simulated.splice(insertAt, 0, moved);
    return !orderIsValid(simulated);
}

function initDragDrop(container) {
    // Etap przesuwa się między etapami (karty zdarzeń są przezroczyste);
    // zdarzenie może stanąć wszędzie — jego wiek wynika z nowego miejsca.
    const targetOf = (e) => e.target.closest(
        dragSource?.matches(".event-block") ? ".stage-block, .event-block" : ".stage-block"
    );
    const breaksOrder = (target, after) => !dragSource.matches(".event-block")
        && dropWouldBreakOrder(dragSource, target, after);

    container.addEventListener("dragstart", (e) => {
        const block = e.target.closest(".stage-block, .event-block");
        if (!block) return;
        dragSource = block;
        block.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", "");
    });

    container.addEventListener("dragover", (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        clearDragMarkers(container);
        if (dragSource) dragSource.classList.add("dragging");
        if (!dragSource) return;
        const block = targetOf(e);
        if (!block || block === dragSource) return;
        const rect = block.getBoundingClientRect();
        const after = e.clientY - rect.top > rect.height / 2;
        if (breaksOrder(block, after)) {
            e.dataTransfer.dropEffect = "none";
            block.classList.add("drag-invalid");
            return;
        }
        block.classList.toggle("drag-after", after);
        block.classList.toggle("drag-before", !after);
    });

    container.addEventListener("drop", (e) => {
        e.preventDefault();
        if (!dragSource) return;
        const block = targetOf(e);
        clearDragMarkers(container);
        if (!block || block === dragSource) return;
        const rect = block.getBoundingClientRect();
        const after = e.clientY - rect.top > rect.height / 2;
        if (breaksOrder(block, after)) return;
        if (after) {
            container.insertBefore(dragSource, block.nextSibling);
        } else {
            container.insertBefore(dragSource, block);
        }
        if (dragSource.matches(".event-block")) {
            simDropEvent(dragSource);
            return;
        }
        updateStageButtons(container);
        updateStageHints(container);
    });

    container.addEventListener("dragend", () => {
        clearDragMarkers(container);
        dragSource = null;
    });
}

function initStageEventHandlers(container) {
    document.getElementById("addAccumulationBtn").addEventListener("click", () => addAccumulationStage(container));
    document.getElementById("emptyAddAccumulationBtn")?.addEventListener("click", () => addAccumulationStage(container));

    document.getElementById("addRealizationBtn").addEventListener("click", () => {
        if (stageLimitReached(container)) return;
        const blocks = getStageBlocks(container);
        const last = blocks[blocks.length - 1];
        const prevEnd = last ? parseInt(last.querySelector(".end-age").value, 10) : NaN;
        const start = Number.isFinite(prevEnd) ? prevEnd : 40;
        const block = createStageBlock({
            stage_type: "realizacja",
            name: "Realizacja",
            start_age: start,
            end_age: start + 5,
        });
        container.appendChild(block);
        updateStageButtons(container);
        updateStageHints(container);
    });

    document.getElementById("clearStagesBtn").addEventListener("click", () => {
        if (!confirm("Na pewno wyczyścić wszystkie etapy i zdarzenia?")) return;
        container.querySelectorAll(".stage-block, .event-block").forEach((b) => b.remove());
        if (typeof loadedMaxAge !== "undefined") loadedMaxAge = null;
        if (typeof loadedStartYear !== "undefined") loadedStartYear = null;
        if (typeof loadedInflation !== "undefined") loadedInflation = null;
        if (typeof loadedMonthlyGross !== "undefined") loadedMonthlyGross = null;
        if (typeof loadedRedirectsApplied !== "undefined") loadedRedirectsApplied = false;
        document.getElementById("simRedirectsBakedHint")?.classList.add("hidden");
        if (typeof switchToConfig === "function") switchToConfig();
        if (typeof clearWizardDraft === "function") clearWizardDraft();
        updateStageButtons(container);
        updateStageHints(container);
    });

    initDragDrop(container);
    updateStageButtons(container);
    updateStageHints(container);

    // Odświeżanie subtelnych podpowiedzi przy edycji pól
    container.addEventListener("input", (event) => {
        const input = event.target;
        if (input?.matches?.('.acc-field[data-starting-balance="true"]') && !input.disabled) {
            rememberStartingBalance(input);
        }
        updateStageHints(container);
        updateDivider(container);
    });

    // Steppery −/+ we wszystkich kontrolkach numerycznych (pola kont i wiek etapów)
    initNumControls(container);

    const simForm = document.getElementById("simForm");
    document.getElementById("simulateBtn").addEventListener("click", () => {
        simForm.requestSubmit();
    });

    simForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!validateStageOrder(container)) {
            alert("Uzupełnij brakujące ustawienia etapów (wiek, kolejność lub cel zwrotu IKZE).");
            return;
        }
        const data = gatherFormData();

        try {
            const res = await fetch("/api/simulate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data),
            });
            const result = await res.json();
            if (result.error) {
                alert("Błąd: " + result.error);
            } else {
                lastInput = data;
                lastResult = result;
                renderResults(result);
            }
        } catch (err) {
            alert("Błąd połączenia: " + err.message);
        }
    });
}
