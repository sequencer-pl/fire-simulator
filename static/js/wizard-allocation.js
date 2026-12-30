// Asystent — Propozycja podziału puli wpłat.
// Część wizard-*.js; wspólny stan w wizard-state.js, start w wizard.js.

// --- Propozycja podziału ----------------------------------------------------

function wzSeedManualFromSuggestion(data) {
    const seeded = Object.fromEntries(
        WZ_ALLOCATABLE_ACCOUNTS.map((account) => [
            account,
            Number(data.allocations?.[account]) || 0,
        ])
    );
    const profile = wzRiskProfile();
    wzManualVehicles = {};
    WZ_WRAPPER_ACCOUNTS.forEach((wrapper) => {
        const allowed = wzAllowedVehicles(wrapper);
        const vehicle = data.wrapper_vehicles?.[wrapper];
        const chosen = allowed.includes(vehicle)
            ? vehicle
            : wzDefaultVehicleFor(wrapper, profile);
        if (chosen) wzManualVehicles[wrapper] = chosen;
    });
    const pool = Number(data.pool_monthly) || wzManualAllocationPoolMonthly();
    wzManualAllocations = wzManualInPln() && pool > 0
        ? wzAmountsToShares(wzFoldTinyRemainder(wzSharesToAmounts(seeded, pool), pool), pool)
        : wzNormalizeManualShares(seeded);
    wzApplyVehiclesToCapitalRows();
}

function wzMaybeSeedManualFromSuggestion(data) {
    if (wzCurrentPath() === 1) return false;
    if (wzAllocationMode !== "manual") return false;
    if (wzManualTouched) return false;
    wzSeedManualFromSuggestion(data);
    return true;
}

function wzSyncSeedSelection() {
    const active = wzAllocationMode === "manual" ? wzActiveSeedProfile : null;
    document.querySelectorAll("#wzProfileSeeds [data-profile-seed]").forEach((button) => {
        const selected = button.dataset.profileSeed === active;
        button.classList.toggle("is-selected", selected);
        button.setAttribute("aria-pressed", String(selected));
    });
}

function wzSetActiveSeedProfile(profile) {
    wzActiveSeedProfile = profile || null;
    wzSyncSeedSelection();
}

function wzClearSeedSelection() {
    if (wzActiveSeedProfile !== null) {
        wzActiveSeedProfile = null;
        wzSyncSeedSelection();
    }
}

function wzMarkManualEdited() {
    wzManualTouched = true;
    wzClearSeedSelection();
}

function wzSetNoteLoading(text) {
    const note = wzEl("wzTaxTipNote");
    if (!note) return;
    note.innerHTML = text
        ? `<span class="spinner" aria-hidden="true"></span><span>${escapeHtml(text)}</span>`
        : "";
}

function wzSetSeedLoading(value, profile = null) {
    wzSeedLoading = value;
    const box = wzEl("wzProfileSeeds");
    if (box) {
        box.setAttribute("aria-busy", String(value));
        box.querySelectorAll("[data-profile-seed]").forEach((button) => {
            button.disabled = value;
            button.classList.toggle(
                "is-loading",
                value && button.dataset.profileSeed === profile
            );
        });
    }
    document.querySelectorAll('input[name="wzOptimizeMode"]').forEach((radio) => {
        radio.disabled = value;
    });
    const panel = wzEl("wzSuggestPreviewPanel");
    const content = wzEl("wzSuggestPreviewContent");
    const loader = wzEl("wzSeedLoader");
    if (panel) panel.setAttribute("aria-busy", String(value));
    if (content) {
        content.hidden = value;
        content.classList.toggle("hidden", value);
    }
    if (loader) {
        loader.hidden = !value;
        loader.classList.toggle("hidden", !value);
        loader.innerHTML = value
            ? '<span class="spinner" aria-hidden="true"></span><span>Przeliczam propozycję podziału…</span>'
            : "";
    }
    wzSetSuggestLoading(value);
    wzSyncSeedSelection();
}

async function wzApplyProfileSeed(profile) {
    if (wzSeedLoading) return;
    const path = wzCurrentPath();
    const answers = wzCollectAnswers({ withAllocations: false });
    answers.strategy = WZ_RISK_STRATEGY[profile] || "balanced";
    answers.risk_profile = profile;
    const body = { answers, path };
    if (path !== 1) body.target_monthly = wzNum("wzTarget", 0);
    const seq = ++wzSuggestSeq;
    wzLastSeedProfile = profile;
    wzSetSeedLoading(true, profile);
    try {
        const data = await wzPostJson(
            "/api/wizard/suggest",
            body,
            "Nie udało się wypełnić podziału propozycją."
        );
        if (seq !== wzSuggestSeq) {
            if (wzSeedLoading) wzSetSeedLoading(false);
            return;
        }
        wzSetSeedLoading(false);
        wzSuggested = {
            ...(wzSuggested || {}),
            allocations: data.allocations,
            wrapperVehicles: data.wrapper_vehicles || {},
            assetMix: data.asset_mix || {},
            pool_monthly: data.pool_monthly,
        };
        wzSeedManualFromSuggestion(data);
        wzManualTouched = false;
        wzAllocationMode = "manual";
        wzSuggestSignature = wzCanonicalJson(body);
        wzRenderManualAllocation();
        wzSetActiveSeedProfile(profile);
    } catch (err) {
        if (seq !== wzSuggestSeq) {
            if (wzSeedLoading) wzSetSeedLoading(false);
            return;
        }
        wzSetSeedLoading(false);
        wzRenderSeedError(err?.message || "Nie udało się wypełnić podziału propozycją.");
    }
}

function wzSuggestBody() {
    const path = wzCurrentPath();
    const body = {
        answers: wzCollectAnswers({ withAllocations: wzAllocationMode === "manual" && path === 2 }),
        path,
        target_monthly: path !== 1 ? wzNum("wzTarget", 0) : null,
    };
    return body;
}

function wzSetSuggestLoading(value) {
    wzSuggestLoading = value;
    wzUpdateActions();
}

function wzInvalidateSuggestion() {
    wzSuggestSeq += 1;
    wzSuggested = null;
    wzSuggestSignature = "";
    if (wzSeedLoading) wzSetSeedLoading(false);
    wzSetSuggestLoading(false);
    wzUpdateAllocationModeControl();
}

function wzScheduleSuggestion() {
    clearTimeout(wzSuggestTimer);
    wzSuggestTimer = setTimeout(() => wzRefreshSuggestion(), 250);
}

function wzRefreshSuggestion() {
    clearTimeout(wzSuggestTimer);
    const body = wzSuggestBody();
    const signature = wzCanonicalJson(body);
    if (wzSuggested && signature === wzSuggestSignature) {
        wzRenderSuggestion();
        return;
    }

    const preserveManualRows = wzAllocationMode === "manual" && Boolean(wzSuggested);
    wzSetSuggestLoading(true);
    if (preserveManualRows) {
        wzUpdateAllocationModeControl();
        wzSetNoteLoading("Przeliczam pulę oszczędności dla ręcznego podziału…");
    } else {
        wzSuggested = null;
        wzRenderSuggestionLoading();
    }
    const seq = ++wzSuggestSeq;
    wzPostJson("/api/wizard/suggest", body, "Błąd sugestii podziału.")
        .then((data) => {
            if (seq !== wzSuggestSeq) return;
            wzSetSuggestLoading(false);
            wzSuggested = {
                allocations: data.allocations || {},
                wrapperVehicles: data.wrapper_vehicles || {},
                assetMix: data.asset_mix || {},
                pool_monthly: Number(data.pool_monthly) || 0,
                strategyPreviews: data.strategy_previews || {},
                strategyPriorities: data.strategy_priorities || {},
            };
            wzSuggestSignature = signature;
            wzMaybeSeedManualFromSuggestion(data);
            wzRenderSuggestion();
        })
        .catch((err) => {
            if (seq !== wzSuggestSeq) return;
            wzSuggested = null;
            wzSetSuggestLoading(false);
            wzRenderSuggestionError(err.message);
        });
}

function wzRenderSuggestionLoading() {
    const box = wzEl("wzSuggestList");
    const note = wzEl("wzTaxTipNote");
    const sumBox = wzEl("wzManualSum");
    if (sumBox) {
        sumBox.hidden = true;
        sumBox.classList.add("hidden");
        sumBox.innerHTML = "";
    }
    wzUpdateAllocationModeControl();
    if (box) {
        box.innerHTML = `
            <div class="wz-suggest-empty">
                <span class="spinner" aria-hidden="true"></span>
                <span>Wyliczam propozycję podziału oszczędności…</span>
            </div>`;
    }
    if (note) note.textContent = "";
}

function wzRenderSuggestionError(message) {
    const box = wzEl("wzSuggestList");
    const note = wzEl("wzTaxTipNote");
    wzSetSuggestLoading(false);
    if (box) {
        box.innerHTML = `
            <div class="banner banner-warn">
                ${iconSvg("warning")}
                <div class="banner-body">
                    ${escapeHtml(message || "Nie udało się wyliczyć podziału.")}
                    <button type="button" class="btn btn-secondary btn-sm wz-retry-suggest" data-wz-retry-suggest>Spróbuj ponownie</button>
                </div>
            </div>`;
    }
    if (note) note.textContent = "Możesz spróbować ponownie — bez propozycji podziału nie wyliczymy planu.";
    if (wzAllocationMode === "manual") wzAllocationMode = "auto";
    const sumBox = wzEl("wzManualSum");
    if (sumBox) {
        sumBox.hidden = true;
        sumBox.classList.add("hidden");
        sumBox.innerHTML = "";
    }
    wzUpdateAllocationModeControl();
}

function wzRenderSeedError(message) {
    const box = wzEl("wzSuggestList");
    const note = wzEl("wzTaxTipNote");
    if (box) {
        box.innerHTML = `
            <div class="banner banner-warn">
                ${iconSvg("warning")}
                <div class="banner-body">
                    ${escapeHtml(message || "Nie udało się wypełnić podziału propozycją.")}
                    <button type="button" class="btn btn-secondary btn-sm" data-wz-retry-seed>Spróbuj ponownie</button>
                </div>
            </div>`;
    }
    if (note) note.textContent = "Możesz spróbować ponownie — albo ustawić udziały ręcznie.";
}

function wzUpdateAllocationModeControl() {
    const auto = document.querySelector('input[name="wzAllocationMode"][value="auto"]');
    const manual = document.querySelector('input[name="wzAllocationMode"][value="manual"]');
    const title = wzEl("wzSuggestTitle");
    const manualMode = wzAllocationMode === "manual";

    if (auto) auto.checked = !manualMode;
    if (manual) {
        manual.checked = manualMode;
        manual.disabled = !wzSuggested || wzSuggestLoading;
    }
    if (title) title.textContent = manualMode
        ? "Ręczny podział miesięcznych wpłat"
        : "Proponowany podział oszczędności";
}

function wzFormatAllocationShare(value) {
    return Number(value).toLocaleString("pl-PL", { maximumFractionDigits: 2 });
}

function wzManualShareAttr(value) {
    const clamped = Math.max(0, Math.min(100, Number(value) || 0));
    return String(Math.round(clamped * 10) / 10);
}

function wzManualShareInput(account) {
    return document.querySelector(`.wz-manual-share[data-account="${account}"]`);
}

function wzManualShareRange(account) {
    return document.querySelector(`.wz-manual-share-range[data-account="${account}"]`);
}

function wzSetManualShare(account, value) {
    const input = wzManualShareInput(account);
    const range = wzManualShareRange(account);
    const formatted = wzManualShareAttr(value);
    if (input) input.value = formatted;
    if (range) range.value = formatted;
}

function wzNormalizeManualShares(shares, { exact = false } = {}) {
    const units = WZ_ALLOCATABLE_ACCOUNTS.map((account) => ({
        account,
        units: Math.max(0, Math.round((Number(shares[account]) || 0) * 10)),
    }));
    const total = units.reduce((sum, item) => sum + item.units, 0);
    if (total === 0) return Object.fromEntries(
        WZ_ALLOCATABLE_ACCOUNTS.map((account) => [account, 0])
    );
    const needsNormalize = total > 1000 || exact;
    if (!needsNormalize) {
        return Object.fromEntries(units.map(({ account, units: value }) => [account, value / 10]));
    }
    const scaled = units.map(({ account, units: value }) => ({
        account,
        units: Math.floor(value * 1000 / total),
    }));
    let residual = 1000 - scaled.reduce((sum, item) => sum + item.units, 0);
    while (residual > 0) {
        const largest = scaled.reduce(
            (best, item) => (item.units > best.units ? item : best),
            scaled[0]
        );
        largest.units += 1;
        residual -= 1;
    }
    const normalized = Object.fromEntries(
        scaled.map(({ account, units: value }) => {
            wzSetManualShare(account, value / 10);
            return [account, value / 10];
        })
    );
    return normalized;
}

// --- Podział w złotych (ścieżki 1 i 3) ---------------------------------------
// Na ścieżkach 1 i 3 pula jest znana, więc użytkownik wpisuje kwoty: nic nie
// ginie w zaokrągleniach procentów. Udziały wysyłane do API liczymy z kwot.

function wzManualCapMonthly(account) {
    const cap = wzManualAllocationCap(account);
    return cap > 0 ? Math.floor(cap / 12) : 0;
}

function wzSharesToAmounts(shares, poolMonthly) {
    const pool = Math.max(0, Math.round(poolMonthly));
    const items = WZ_ALLOCATABLE_ACCOUNTS.map((account) => {
        const cap = wzManualCapMonthly(account);
        const raw = pool * Math.max(0, Number(shares?.[account]) || 0) / 100;
        const exact = cap > 0 ? Math.min(raw, cap) : raw;
        return { account, cap, exact, amount: Math.floor(exact + 1e-9) };
    });
    // Metoda największych reszt: suma kwot równa sumie udziałów, bez
    // złotówek „zgubionych” w zaokrągleniach i bez przekroczenia limitów.
    const wanted = Math.min(pool, Math.round(items.reduce((sum, item) => sum + item.exact, 0)));
    let residual = wanted - items.reduce((sum, item) => sum + item.amount, 0);
    [...items]
        .sort((a, b) => (b.exact - b.amount) - (a.exact - a.amount))
        .forEach((item) => {
            if (residual <= 0) return;
            if (item.cap > 0 && item.amount >= item.cap) return;
            if (item.exact - item.amount <= 1e-9) return;
            item.amount += 1;
            residual -= 1;
        });
    return Object.fromEntries(items.map(({ account, amount }) => [account, amount]));
}

// Propozycja nie zostawia drobnych złotówek w gotówce (ten sam próg co
// backend): resztę dostaje największe konto bez limitu.
function wzFoldTinyRemainder(amounts, poolMonthly) {
    const pool = Math.max(0, Math.round(poolMonthly));
    const free = pool - Object.values(amounts).reduce((sum, value) => sum + value, 0);
    if (free <= 0 || free * 12 > WZ_TINY_CASH_ANNUAL) return amounts;
    const uncapped = Object.keys(amounts)
        .filter((account) => wzManualCapMonthly(account) <= 0 && amounts[account] > 0);
    if (!uncapped.length) return amounts;
    const biggest = uncapped.reduce((best, account) => (
        amounts[account] > amounts[best] ? account : best
    ));
    return { ...amounts, [biggest]: amounts[biggest] + free };
}

function wzAmountsToShares(amounts, poolMonthly) {
    const pool = Math.max(0, Math.round(poolMonthly));
    return Object.fromEntries(
        WZ_ALLOCATABLE_ACCOUNTS.map((account) => [
            account,
            pool > 0 ? (Math.max(0, Number(amounts?.[account]) || 0) / pool) * 100 : 0,
        ])
    );
}

function wzManualAmountInput(account) {
    return document.querySelector(`.wz-manual-amount[data-account="${account}"]`);
}

function wzManualAmountRange(account) {
    return document.querySelector(`.wz-manual-amount-range[data-account="${account}"]`);
}

function wzManualAmounts() {
    const inputs = [...document.querySelectorAll(".wz-manual-amount")];
    if (inputs.length) {
        return Object.fromEntries(inputs.map((input) => [
            input.dataset.account,
            Math.max(0, Math.round(parseFloat(input.value) || 0)),
        ]));
    }
    return wzSharesToAmounts(wzManualAllocations || {}, wzManualAllocationPoolMonthly());
}

function wzManualRowHtml(account, control) {
    return `
        <div class="wz-manual-alloc-row" role="row" data-account="${account}">
            <span class="wz-manual-alloc-name" role="rowheader">
                ${wzAccountIcon(account)}${escapeHtml(wzAccountLabel(account))}
                ${WZ_WRAPPER_ACCOUNTS.includes(account) ? `
                    <span class="wz-manual-vehicle">
                        <select class="select wz-vehicle-select" data-account="${account}" aria-label="Rodzaj inwestycji w ${escapeHtml(wzAccountLabel(account))}">
                            ${wzVehicleOptionsHtml(account)}
                        </select>
                        <span class="wz-vehicle-roi">${escapeHtml(wzVehicleRoiNote(account))}</span>
                    </span>` : ""}
            </span>
            ${control}
            <span class="wz-manual-annual" role="cell" data-label="Rocznie">0 zł/rok</span>
            <span class="wz-manual-cap-note" hidden></span>
        </div>`;
}

function wzRenderManualAllocation() {
    const box = wzEl("wzSuggestList");
    if (!box || !wzSuggested) return;
    wzSeedManualAllocations();
    wzSeedManualVehicles();
    const pln = wzManualInPln();
    const amounts = pln
        ? wzSharesToAmounts(wzManualAllocations, wzManualAllocationPoolMonthly())
        : null;
    const rows = WZ_ALLOCATABLE_ACCOUNTS.map((account) => {
        const label = wzAccountLabel(account);
        const control = pln
            ? `
                <div class="wz-manual-share-field" role="cell">
                    <span class="wz-field-label wz-manual-share-mobile-label">Miesięcznie (zł)</span>
                    <span class="wz-manual-amount-wrap">
                        ${numControlsHtml({
                            value: String(amounts[account] || 0),
                            min: "0",
                            step: "50",
                            fieldClass: "wz-manual-amount",
                            attrs: ` data-account="${account}"`,
                            aria: `${label}, zł miesięcznie`,
                        })}
                        <button type="button" class="btn btn-ghost btn-sm wz-manual-fill" data-account="${account}" hidden></button>
                    </span>
                    <input type="range" class="range wz-manual-amount-range"
                           data-account="${account}" min="0" step="10"
                           value="${amounts[account] || 0}"
                           aria-label="${escapeHtml(label)}, suwak kwoty">
                </div>
                <span class="wz-manual-monthly wz-manual-pct" role="cell" data-label="Udział">0%</span>`
            : `
                <div class="wz-manual-share-field" role="cell">
                    <span class="wz-field-label wz-manual-share-mobile-label">Udział (%)</span>
                    ${numControlsHtml({
                        value: wzManualShareAttr(wzManualAllocations[account] || 0),
                        min: "0",
                        max: "100",
                        step: "0.1",
                        fieldClass: "wz-manual-share",
                        attrs: ` data-account="${account}"`,
                        aria: `Udział ${label} procent`,
                    })}
                    <input type="range" class="range wz-manual-share-range"
                           data-account="${account}" min="0" max="100" step="0.1"
                           value="${wzManualShareAttr(wzManualAllocations[account] || 0)}"
                           aria-label="Udział ${escapeHtml(label)} suwak">
                </div>
                <span class="wz-manual-monthly" role="cell" data-label="Miesięcznie">0 zł/mies.</span>`;
        return wzManualRowHtml(account, control);
    }).join("");
    const head = pln
        ? `<span role="columnheader">Produkt</span>
           <span role="columnheader">Miesięcznie</span>
           <span role="columnheader" class="amount">Udział</span>
           <span role="columnheader" class="amount">Rocznie</span>`
        : `<span role="columnheader">Produkt</span>
           <span role="columnheader">Udział</span>
           <span role="columnheader" class="amount">Miesięcznie</span>
           <span role="columnheader" class="amount">Rocznie</span>`;
    const cashFirst = pln
        ? `<span class="wz-manual-share-readonly wz-manual-cash-amount" role="cell" data-label="Miesięcznie">0 zł/mies.</span>
           <span class="wz-manual-monthly wz-manual-pct" role="cell" data-label="Udział">0%</span>`
        : `<span class="wz-manual-share-readonly" role="cell" data-label="Udział">—</span>
           <span class="wz-manual-monthly" role="cell" data-label="Miesięcznie">0 zł/mies.</span>`;
    box.innerHTML = `
        <div class="wz-manual-alloc-grid${pln ? " is-pln" : ""}" role="table" aria-label="Ręczny podział oszczędności">
            <div class="wz-manual-alloc-head" role="row">${head}</div>
            <div class="wz-manual-alloc-list" role="rowgroup">${rows}</div>
            <div class="wz-manual-alloc-foot" role="rowgroup">
                <div class="wz-manual-alloc-row wz-manual-cash-row" role="row" data-account="cash">
                    <span class="wz-manual-alloc-name" role="rowheader"><span class="wz-manual-cash-state" aria-hidden="true"></span>${pln ? "Nieprzydzielone — do gotówki" : "Reszta do gotówki"}</span>
                    ${cashFirst}
                    <span class="wz-manual-annual" role="cell" data-label="Rocznie">0 zł/rok</span>
                </div>
            </div>
        </div>`;
    wzUpdateManualAllocationAmounts();
}

function wzRenderManualCash(cashAnnual, poolAnnual) {
    const cashPositive = cashAnnual > 0.5;
    const cashShare = poolAnnual > 0 ? (cashAnnual / poolAnnual) * 100 : 0;
    const cashRow = document.querySelector('.wz-manual-alloc-row[data-account="cash"]');
    if (!cashRow) return cashPositive;
    cashRow.classList.toggle("is-clear", !cashPositive);
    cashRow.classList.toggle("is-warning", cashPositive);
    const amount = cashRow.querySelector(".wz-manual-cash-amount");
    if (amount) {
        amount.textContent = `${fmtMoney(cashAnnual / 12)}/mies.`;
        cashRow.querySelector(".wz-manual-pct").textContent = `${wzFormatAllocationShare(cashShare)}%`;
    } else {
        cashRow.querySelector(".wz-manual-share-readonly").textContent = `${wzFormatAllocationShare(cashShare)}%`;
        cashRow.querySelector(".wz-manual-monthly").textContent = `${fmtMoney(cashAnnual / 12)}/mies.`;
    }
    cashRow.querySelector(".wz-manual-annual").textContent = `${fmtMoney(cashAnnual)}/rok`;
    const state = cashRow.querySelector(".wz-manual-cash-state");
    if (state) state.innerHTML = cashPositive ? iconSvg("warning") : iconSvg("check");
    return cashPositive;
}

function wzUpdateManualAmountsPln() {
    const pool = Math.round(wzManualAllocationPoolMonthly());
    const amounts = wzManualAmounts();
    const total = Object.values(amounts).reduce((sum, value) => sum + value, 0);
    const free = Math.max(0, pool - total);
    wzManualAllocations = wzAmountsToShares(amounts, pool);

    WZ_ALLOCATABLE_ACCOUNTS.forEach((account) => {
        const row = document.querySelector(`.wz-manual-alloc-row[data-account="${account}"]`);
        if (!row) return;
        const amount = amounts[account] || 0;
        const cap = wzManualCapMonthly(account);
        const max = cap > 0 ? Math.min(cap, amount + free) : amount + free;
        const input = wzManualAmountInput(account);
        const range = wzManualAmountRange(account);
        if (input) input.max = String(max);
        if (range) {
            // Stała skala suwaka (pula albo limit konta); wartość ponad wolną
            // pulę i tak przytnie wzClampManualAmount.
            range.max = String(Math.max(1, cap > 0 ? Math.min(cap, pool) : pool));
            range.value = String(amount);
        }
        row.querySelector(".wz-manual-pct").textContent = `${wzFormatAllocationShare(
            pool > 0 ? (amount / pool) * 100 : 0
        )}%`;
        row.querySelector(".wz-manual-annual").textContent = `${fmtMoney(amount * 12)}/rok`;
        const add = Math.max(0, max - amount);
        const fill = row.querySelector(".wz-manual-fill");
        if (fill) {
            fill.hidden = add < 1;
            fill.textContent = `+${fmtMoney(add)}`;
            fill.setAttribute("aria-label", `Dodaj nieprzydzielone ${fmtMoney(add)} do ${wzAccountLabel(account)}`);
        }
        const capNote = row.querySelector(".wz-manual-cap-note");
        capNote.hidden = cap <= 0;
        capNote.classList.remove("is-warning");
        capNote.textContent = cap > 0
            ? `Limit: ${fmtMoney(cap)}/mies. (${fmtMoney(wzManualAllocationCap(account))}/rok)`
            : "";
    });

    const cashPositive = wzRenderManualCash(free * 12, pool * 12);
    const sumBox = wzEl("wzManualSum");
    if (sumBox) {
        sumBox.hidden = false;
        sumBox.classList.remove("hidden");
        const mix = wzAssetMixLabel(wzAssetMixForShares(wzManualAllocations));
        const status = cashPositive
            ? `<span class="chip chip-warn">Do przydzielenia: ${fmtMoney(free)} z ${fmtMoney(pool)}/mies.</span>`
            : `<span class="chip chip-success">${iconSvg("check")}Przydzielono całe ${fmtMoney(pool)}/mies.</span>`;
        sumBox.innerHTML = `${status}${mix ? `<span class="chip">${escapeHtml(mix)}</span>` : ""}`;
    }
    const note = wzEl("wzTaxTipNote");
    if (note) note.textContent = "";
}

function wzUpdateManualAllocationAmounts() {
    if (wzAllocationMode !== "manual") return;
    if (document.querySelector(".wz-manual-amount")) {
        wzUpdateManualAmountsPln();
        return;
    }
    if (!document.querySelector(".wz-manual-share")) return;
    const pool = wzManualAllocationPoolMonthly();
    const poolAnnual = pool * 12;
    const rawShares = wzManualAllocationShares();
    const shares = wzClampManualShares(rawShares, poolAnnual);
    WZ_ALLOCATABLE_ACCOUNTS.forEach((account) => {
        if (Math.abs((Number(rawShares[account]) || 0) - shares[account]) > 1e-9) {
            wzSetManualShare(account, shares[account]);
        }
    });
    wzManualAllocations = { ...shares };
    const totalShare = Object.values(shares).reduce(
        (sum, share) => sum + (Number(share) || 0),
        0
    );

    const freeShare = Math.max(0, 100 - totalShare);
    const allocations = WZ_ALLOCATABLE_ACCOUNTS.map((account) => {
        const share = Math.max(0, Number(shares[account]) || 0);
        const accountCap = wzManualAllocationMaxShare(account, poolAnnual);
        const max = Math.min(accountCap, share + freeShare);
        const input = wzManualShareInput(account);
        const range = wzManualShareRange(account);
        if (input) input.max = wzManualShareDown(max);
        if (range) {
            range.max = wzManualShareDown(max);
            if (input) range.value = input.value;
        }
        const requestedAnnual = poolAnnual * share / 100;
        const cap = wzManualAllocationCap(account);
        const allocated = cap > 0 ? Math.min(requestedAnnual, cap) : requestedAnnual;
        return {
            account,
            requestedAnnual,
            cap,
            allocated,
            atMax: cap > 0 && share >= accountCap - 0.05,
            maxShare: max,
        };
    });

    let allocatedAnnual = allocations.reduce((sum, item) => sum + item.allocated, 0);
    let cashAnnual = Math.max(0, poolAnnual - allocatedAnnual);

    // Ten sam próg co backend (_resolve_allocation): drobna reszta po
    // zaokrągleniach/limitach nie ma udawać gotówki.
    if (cashAnnual > 0 && cashAnnual <= WZ_TINY_CASH_ANNUAL) {
        const uncapped = allocations.filter((item) => item.cap <= 0 && item.allocated > 0);
        if (uncapped.length) {
            const biggest = uncapped.reduce(
                (best, item) => (item.allocated > best.allocated ? item : best)
            );
            biggest.allocated += cashAnnual;
            allocatedAnnual += cashAnnual;
            cashAnnual = 0;
        }
    }

    allocations.forEach(({ account, cap, allocated, atMax }) => {
        const row = document.querySelector(`.wz-manual-alloc-row[data-account="${account}"]`);
        if (!row) return;
        row.querySelector(".wz-manual-monthly").textContent = `${fmtMoney(allocated / 12)}/mies.`;
        row.querySelector(".wz-manual-annual").textContent = `${fmtMoney(allocated)}/rok`;
        const capNote = row.querySelector(".wz-manual-cap-note");
        capNote.hidden = cap <= 0;
        capNote.classList.toggle("is-warning", atMax && cashAnnual > 0.5);
        if (cap > 0) {
            capNote.textContent = `Limit roczny: ${fmtMoney(cap)}`;
            if (atMax && cashAnnual > 0.5) {
                capNote.textContent += " — nadwyżka w gotówce";
            }
        } else {
            capNote.textContent = "";
        }
    });

    const cashPositive = wzRenderManualCash(cashAnnual, poolAnnual);

    const sumBox = wzEl("wzManualSum");
    if (sumBox) {
        const complete = Math.abs(totalShare - 100) <= 0.05;
        const extra = complete && cashPositive ? " · nadwyżka w gotówce" : "";
        const chipClass = complete
            ? (cashPositive ? "chip-warn" : "chip-success")
            : "";
        sumBox.hidden = false;
        sumBox.classList.remove("hidden");
        const mix = wzAssetMixLabel(wzAssetMixForShares(shares));
        sumBox.innerHTML = `<span class="chip ${chipClass}">${complete && !cashPositive ? iconSvg("check") : ""}Suma udziałów: ${wzFormatAllocationShare(totalShare)}%${extra}</span>${mix ? `<span class="chip">${escapeHtml(mix)}</span>` : ""}`;
    }
    const note = wzEl("wzTaxTipNote");
    if (note) note.textContent = "";
}

function wzOnVehicleChange(select) {
    const wrapper = select?.dataset?.account;
    if (!WZ_WRAPPER_ACCOUNTS.includes(wrapper)) return;
    wzMarkManualEdited();
    wzManualVehicles[wrapper] = select.value;
    const capitalRoi = wzWrapperCapitalRoiInput(wrapper);
    if (capitalRoi && capitalRoi.dataset.roiEdited !== "true") {
        const roi = wzVehicleRoi(select.value);
        if (roi != null) {
            capitalRoi.value = (roi * 100).toFixed(1);
            capitalRoi.dataset.defaultRoi = capitalRoi.value;
            wzSyncRoiReset(capitalRoi);
        }
    }
    const note = select.closest(".wz-manual-vehicle")?.querySelector(".wz-vehicle-roi");
    if (note) note.textContent = wzVehicleRoiNote(wrapper);
    wzTouch();
    wzFormVersion += 1;
    wzPlan = null;
    wzPlanSignature = "";
    wzPlanBodyCache = null;
    wzScheduleStateSave();
    if (wzCurrentPath() === 2) {
        wzScheduleSuggestion();
    } else {
        wzUpdateManualAllocationAmounts();
    }
}

function wzClampManualAmount(account, value) {
    const pool = Math.round(wzManualAllocationPoolMonthly());
    const amounts = wzManualAmounts();
    const others = Object.entries(amounts)
        .filter(([key]) => key !== account)
        .reduce((sum, [, amount]) => sum + amount, 0);
    const cap = wzManualCapMonthly(account);
    const free = Math.max(0, pool - others);
    const max = cap > 0 ? Math.min(cap, free) : free;
    return Math.max(0, Math.min(max, Math.round(Number(value) || 0)));
}

function wzSetManualAmount(account, value) {
    const amount = wzClampManualAmount(account, value);
    const input = wzManualAmountInput(account);
    const range = wzManualAmountRange(account);
    if (input) input.value = String(amount);
    if (range) range.value = String(amount);
}

function wzManualAllocationChanged() {
    wzFormVersion += 1;
    wzPlan = null;
    wzPlanSignature = "";
    wzPlanBodyCache = null;
    wzUpdateManualAllocationAmounts();
    wzRenderIkzeRefundNote(
        Object.entries(wzManualAllocations || {}).filter(
            ([, share]) => Number(share) > 0
        )
    );
    wzScheduleStateSave();
}

function wzFillManualAmount(account) {
    wzMarkManualEdited();
    wzSetManualAmount(account, Number.MAX_SAFE_INTEGER);
    wzManualAllocationChanged();
}

function wzUpdateManualAllocationInput(target) {
    if (target?.matches?.(".wz-manual-amount, .wz-manual-amount-range")) {
        wzMarkManualEdited();
        const account = target.dataset.account;
        // Puste pole zostawiamy — użytkownik właśnie kasuje kwotę. Każda
        // inna wartość jest przycinana do limitu konta i wolnej puli.
        if (target.value !== "") wzSetManualAmount(account, target.value);
        wzManualAllocationChanged();
        return;
    }
    wzMarkManualEdited();
    const range = target?.matches?.(".wz-manual-share-range") ? target : null;
    const account = range?.dataset.account || target?.dataset.account;
    const input = range
        ? wzManualShareInput(account)
        : (target?.matches?.(".wz-manual-share") ? target : null);
    if (input && range) input.value = range.value;
    if (input && account) {
        const shares = wzManualAllocationShares();
        const poolAnnual = wzManualAllocationPoolMonthly() * 12;
        const othersTotal = Object.entries(shares)
            .filter(([key]) => key !== account)
            .reduce((sum, [key, value]) => (
                sum + Math.min(
                    Number(value) || 0,
                    wzManualAllocationMaxShare(key, poolAnnual)
                )
            ), 0);
        const free = Math.max(0, 100 - othersTotal);
        const capShare = wzManualAllocationMaxShare(account, poolAnnual);
        const max = Math.min(capShare, free);
        const current = Math.max(
            0,
            Math.min(max, Math.floor(((parseFloat(input.value) || 0) + 1e-9) * 10) / 10)
        );
        input.value = wzManualShareAttr(current);
        const pairedRange = wzManualShareRange(account);
        if (pairedRange) pairedRange.value = input.value;
        wzManualAllocations = { ...shares, [account]: current };
    } else {
        wzManualAllocations = wzManualAllocationShares();
    }
    wzFormVersion += 1;
    wzPlan = null;
    wzPlanSignature = "";
    wzPlanBodyCache = null;
    wzUpdateManualAllocationAmounts();
    wzRenderIkzeRefundNote(
        Object.entries(wzManualAllocations || {}).filter(
            ([, share]) => Number(share) > 0
        )
    );
    wzScheduleStateSave();
    if (wzCurrentPath() === 2) {
        wzSetSuggestLoading(true);
        wzUpdateAllocationModeControl();
        wzSetNoteLoading("Przeliczam wymaganą pulę dla ręcznego podziału…");
        wzScheduleSuggestion();
    }
}

function wzSetAllocationMode(mode) {
    if (mode === "manual" && !wzSuggested) {
        wzUpdateAllocationModeControl();
        return;
    }
    const nextMode = mode === "manual" ? "manual" : "auto";
    if (nextMode === wzAllocationMode) return;
    wzAllocationMode = nextMode;
    if (wzAllocationMode === "auto") wzClearSeedSelection();
    if (wzAllocationMode === "manual") wzSeedManualAllocations();
    wzSyncSeedSelection();
    wzFormVersion += 1;
    wzPlan = null;
    wzPlanSignature = "";
    wzPlanBodyCache = null;
    wzScheduleStateSave();
    if (wzCurrentPath() === 2) {
        wzSuggestSeq += 1;
        wzSuggestSignature = "";
        wzSetSuggestLoading(true);
        wzUpdateAllocationModeControl();
        wzRenderSuggestion();
        wzSetNoteLoading("Przeliczam pulę oszczędności dla tego podziału…");
        wzScheduleSuggestion();
        return;
    }
    wzUpdateAllocationModeControl();
    wzRenderSuggestion();
}

function wzRenderIkzeRefundNote(entries) {
    const note = wzEl("wzIkzeRefundNote");
    if (!note) return;
    const hasIkze = (entries || []).some(
        ([account]) => wzBaseKey(account) === "ikze"
    );
    note.classList.toggle("hidden", !hasIkze);
    note.hidden = !hasIkze;
    if (!hasIkze) {
        note.innerHTML = "";
        return;
    }
    const order = [
        "IKE",
        "OIPE",
        "Obligacje",
        "Lokata",
        "OKI oszczędnościowe",
        "Broker",
        "Gotówka",
    ].join(" → ");
    note.innerHTML = `${iconSvg("info")}<span>Zwrot podatku z IKZE wraca co roku i jest inwestowany.${tipHtml(
        "Zwrot podatku z wpłat na IKZE to dodatkowy kapitał, ponad miesięczną pulę.\n\n"
        + `Kolejność kont, na które trafia: ${order}. IKE i OIPE przyjmą go tylko do rocznego limitu.\n\n`
        + "Bez takiego konta w planie zwrot tylko obniża podatek."
    )}</span>`;
}

function wzRenderSuggestion() {
    const box = wzEl("wzSuggestList");
    const note = wzEl("wzTaxTipNote");
    if (!box || !wzSuggested) {
        wzRenderIkzeRefundNote([]);
        return;
    }

    wzUpdateAllocationModeControl();
    if (wzAllocationMode === "manual") {
        wzRenderManualAllocation();
        wzRenderIkzeRefundNote(
            Object.entries(wzManualAllocations || {}).filter(
                ([, share]) => Number(share) > 0
            )
        );
        return;
    }
    const sumBox = wzEl("wzManualSum");
    if (sumBox) {
        sumBox.hidden = true;
        sumBox.classList.add("hidden");
        sumBox.innerHTML = "";
    }

    const pool = Number(wzSuggested.pool_monthly) || 0;
    const entries = Object.entries(wzSuggested.allocations || {})
        .filter(([, pct]) => pct > 0)
        .sort((a, b) => b[1] - a[1]);

    if (!entries.length) {
        box.innerHTML = `
            <div class="wz-suggest-empty">
                <span>Brak nowych wpłat do podziału — plan obejmie tylko posiadany kapitał.</span>
            </div>`;
        wzRenderIkzeRefundNote([]);
        if (note) note.textContent = "Możesz zwiększyć miesięczne oszczędności, aby zobaczyć propozycję podziału.";
        return;
    }

    wzRenderIkzeRefundNote(entries);

    box.innerHTML = entries.map(([account, pct]) => {
        const monthly = (pool * pct) / 100;
        const base = wzBaseKey(account);
        const vehicle = wzSuggested.wrapperVehicles?.[base];
        const suffix = vehicle ? ` · ${wzVehicleLabel(vehicle)}` : "";
        return `
            <div class="wz-suggest-row">
                <span class="wz-suggest-icon">${wzAccountIcon(account)}</span>
                <span class="wz-suggest-name">${escapeHtml(wzAccountLabel(account))}${escapeHtml(suffix)}</span>
                <span class="wz-suggest-pct">${escapeHtml(wzFormatPercent(pct))}</span>
                <span class="wz-suggest-amount">${fmtMoney(monthly)}<span class="wz-suggest-unit">/mies.</span></span>
            </div>`;
    }).join("");

    if (note) note.textContent = pool > 0 ? `Pula: ${fmtMoney(pool)}/mies.` : "";
}

