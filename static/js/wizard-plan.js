// Asystent — Wyliczanie i renderowanie planu.
// Część wizard-*.js; wspólny stan w wizard-state.js, start w wizard.js.

// --- Wyliczanie i renderowanie planu ---------------------------------------

function wzShowLoader(showLoader) {
    const loader = wzEl("wzPlanLoader");
    loader?.classList.toggle("hidden", !showLoader);
    if (showLoader) {
        window.ResultsCharts?.hideTips?.();
        window.ResultsPlanTime?.hideTips?.();
        wzUpdateLoaderText();
        clearInterval(wzLoaderTimer);
        wzLoaderTimer = setInterval(wzUpdateLoaderText, 6000);
    } else {
        clearInterval(wzLoaderTimer);
        wzLoaderTimer = null;
    }
    const result = wzEl("wzResult");
    if (showLoader && result) result.classList.add("hidden");
}

const WZ_PLAN_LOADER_OPENING_TIPS = [
    "Za chwilę zobaczysz trzy scenariusze. Żaden nie jest przepowiednią.",
    "Symulacja trwa sekundy. Oszczędzanie — lata.",
    "Ten symulator działa znacznie szybciej niż procent składany.",
];

function wzShuffleLoaderTips() {
    const tips = WZ_PLAN_LOADER_TIPS.filter(
        (tip) => !WZ_PLAN_LOADER_OPENING_TIPS.includes(tip)
    );
    for (let i = tips.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [tips[i], tips[j]] = [tips[j], tips[i]];
    }
    // Kolejka jest opróżniana od końca, więc neutralne tipy trafiają na start.
    return [...tips, ...WZ_PLAN_LOADER_OPENING_TIPS];
}

function wzNextLoaderTip() {
    if (!wzLoaderTipBag.length) wzLoaderTipBag = wzShuffleLoaderTips();
    let tip = wzLoaderTipBag.pop();
    if (tip === wzLoaderLastTip && wzLoaderTipBag.length) {
        const swap = wzLoaderTipBag.pop();
        wzLoaderTipBag.push(tip);
        tip = swap;
    }
    wzLoaderLastTip = tip;
    return tip;
}

function wzUpdateLoaderText() {
    const tip = wzEl("wzLoaderTip");
    if (!tip) return;
    const text = wzNextLoaderTip();
    tip.innerHTML = `<span class="wz-loader-tip-icon">${iconSvg("sun")}</span>
        <span class="wz-loader-tip-body">
            <span class="wz-loader-tip-label">Warto wiedzieć</span>
            <span class="wz-loader-tip-text">${escapeHtml(text)}</span>
        </span>`;
}

function wzRetryAfterSeconds(value) {
    const parsed = parseInt(value || "", 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

async function wzRunPlan({ validated = false } = {}) {
    if (wzPlanLoading) return;
    if (!validated && !wzValidateForPlan()) return;

    const body = wzPlanBody();
    const seq = ++wzPlanSeq;
    const version = wzFormVersion;
    wzPlanLoading = true;
    wzShowLoader(true);
    wzUpdateActions();

    const errorBox = wzEl("wzResultError");
    if (errorBox) {
        errorBox.classList.add("hidden");
        errorBox.textContent = "";
    }

    try {
        const data = await wzPostJson("/api/wizard/plan", body, "Błąd planowania.");
        if (seq !== wzPlanSeq) return;
        wzPlan = data;
        wzPlanSignature = wzCanonicalJson(body);
        wzPlanBodyCache = body;
        wzSelectedScenario = "realne";
        wzCrashMode = false;
        if (version !== wzFormVersion) {
            // Odpowiedź dotyczy starszych odpowiedzi — nie pokazujemy jej.
            wzPlan = null;
            wzPlanSignature = "";
            wzPlanBodyCache = null;
            return;
        }
        wzEl("wzResult")?.classList.remove("hidden");
        wzEl("wzResultError")?.classList.add("hidden");
        wzRenderResult(data);
        wzSavePlanCache();
    } catch (err) {
        if (seq !== wzPlanSeq) return;
        wzPlan = null;
        wzPlanSignature = "";
        wzPlanBodyCache = null;
        const result = wzEl("wzResult");
        if (result) result.classList.remove("hidden");
        if (errorBox) {
            if (err?.status === 429) {
                const seconds = wzRetryAfterSeconds(err.retryAfter);
                const waitText = seconds ? ` Spróbuj ponownie za ${seconds} s.` : "";
                errorBox.innerHTML = `${iconSvg("danger")}<div class="banner-body">
                    <p>Zbyt wiele zapytań do planera.${waitText}</p>
                    <button type="button" class="btn btn-secondary btn-sm" data-wz-retry-plan>Ponów</button>
                </div>`;
            } else {
                errorBox.innerHTML = `${iconSvg("danger")}<div class="banner-body">${escapeHtml(err.message)}</div>`;
            }
            errorBox.classList.remove("hidden");
        }
    } finally {
        if (seq === wzPlanSeq) {
            wzPlanLoading = false;
            wzShowLoader(false);
            wzUpdateActions();
        }
    }
}

function wzActiveScenarioData(data) {
    const key = wzSelectedScenario;
    return {
        projection: data.scenario_projections?.[key] || data.projection || {},
        solved: data.scenario_solved?.[key] || data.solved || {},
        input: data.scenario_inputs?.[key] || data.input,
    };
}

function wzInputHorizonAge(input) {
    return window.ResultsModel.horizonAge(input);
}

function wzOptimizerMixLabel(candidate) {
    const entries = Object.entries(candidate?.allocations || {})
        .filter(([, value]) => Number(value) > 0.01)
        .sort((a, b) => Number(b[1]) - Number(a[1]));
    if (!entries.length) return "—";
    const visible = entries.slice(0, 3).map(([account, value]) => {
        const base = wzBaseKey(account);
        const vehicle = candidate?.vehicles?.[base];
        const suffix = vehicle ? ` (${wzVehicleLabel(vehicle).toLowerCase()})` : "";
        return `${wzAccountLabel(account)}${suffix} ${Math.round(Number(value))}%`;
    });
    if (entries.length > 3) visible.push(`+${entries.length - 3}`);
    return visible.join(" · ");
}

function wzAssetMixLabel(mix) {
    if (!mix || !Object.keys(mix).length) return "";
    const labels = { safe: "bezpieczne", market: "rynkowe", high: "krypto" };
    return Object.entries(labels)
        .filter(([key]) => Number(mix[key]) > 0.01)
        .map(([key, label]) => `${label} ${Math.round(Number(mix[key]))}%`)
        .join(" · ");
}

function wzRenderYearTableFromResult(result, input) {
    const box = wzEl("wzYearTable");
    if (!box || !window.ResultsTable) return;
    window.ResultsTable.render(box, {
        result,
        input,
        density: 5,
        embedded: true,
    });
}

let wzResultsRoot = null;

function wzMountResults() {
    const body = wzEl("wzResultBody");
    if (!body) return null;
    if (!wzResultsRoot || !body.contains(wzResultsRoot)) {
        wzResultsRoot = window.ResultsView.mount(body, { scenarios: true });
    }
    return wzResultsRoot;
}

function wzLoadFullResult(input, scenarioKey) {
    if (!input) return;
    const key = scenarioKey || wzSelectedScenario;
    if (wzPlanSignature !== wzFullResultsSignature) {
        wzFullResults.clear();
        wzFullResultsSignature = wzPlanSignature;
    }
    const planTimeBox = document.querySelector("[data-results-plan-time]");
    const tableBox = wzEl("wzYearTable");
    const cached = wzFullResults.get(key);
    if (cached) {
        // Unieważnij ewentualną odpowiedź w locie dla innego scenariusza.
        wzFullResultSeq += 1;
        window.ResultsPlanTime?.renderStages(planTimeBox, {
            input,
            projection: cached.projection,
            result: cached,
        });
        wzRenderYearTableFromResult(cached, input);
        return;
    }
    if (tableBox) {
        tableBox.innerHTML = '<p class="field-hint">Liczę tabelę rok po roku…</p>';
    }
    const seq = ++wzFullResultSeq;
    fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
    })
        .then((response) => {
            if (!response.ok) throw new Error("simulate");
            return response.json();
        })
        .then((result) => {
            if (seq !== wzFullResultSeq) return;
            wzFullResults.set(key, result);
            window.ResultsPlanTime?.renderStages(planTimeBox, {
                input,
                projection: result.projection,
                result,
            });
            wzRenderYearTableFromResult(result, input);
        })
        .catch(() => {
            if (seq !== wzFullResultSeq) return;
            const stageBox = planTimeBox?.querySelector("#wzStageSummary");
            if (stageBox) {
                stageBox.classList.remove("hidden");
                stageBox.innerHTML = '<p class="field-hint">Nie udało się wczytać etapów.</p>';
            }
            if (tableBox) {
                tableBox.innerHTML = '<p class="field-hint">Nie udało się wczytać tabeli rok po roku.</p>';
            }
        });
}

function wzRenderResult(base) {
    const result = wzEl("wzResult");
    if (!result || !base) return;
    result.classList.remove("hidden");
    wzEl("wzResultError")?.classList.add("hidden");
    const root = wzMountResults();
    if (!root) return;
    if (wzCrashMode) wzLoadCrashPlan(base, wzSelectedScenario);
    const data = wzResultView(base);
    const active = wzActiveScenarioData(data);
    const planView = window.ResultsModel.fromWizard(data, wzSelectedScenario);
    const warnings = (active.projection?.warnings || []).filter(
        (warning) => !(
            active.projection?.early_return_total > 0
            && warning.startsWith("IKZE:")
            && warning.includes("wcześniejszy zwrot")
        )
    );
    const summary = data.scenario_summaries?.[wzSelectedScenario]
        || data.summary
        || active.projection?.summary
        || {};

    window.ResultsSummary.render(root, {
        hero: wzHeroData(data),
        warnings,
        metrics: window.ResultsSummary.metricsFor(planView),
        facts: wzFactsFor(active.projection, data, active.input, summary),
        why: wzPlanWhyHtml(data),
    });
    wzRenderScenarios(data);
    window.ResultsPlanTime.render(root.querySelector("[data-results-plan-time]"), {
        input: active.input,
        projection: active.projection,
        summary,
        result: null,
        loading: true,
    });
    const chartSection = root.querySelector('[data-results-section="charts"]');
    chartSection?.classList.toggle(
        "hidden",
        !(active.projection?.chart?.ages?.length)
    );
    window.ResultsCharts.render({
        input: active.input,
        projection: active.projection,
        summary,
        mode: "wizard",
    });
    wzLoadFullResult(active.input, `${wzSelectedScenario}${data.crash_mode ? ":krach" : ""}`);
}

function wzPlanWhyHtml(data) {
    const optimization = data.optimization;
    if (!optimization?.recommended) {
        const path = data.path || wzCurrentPath();
        if (path === 1) return "";
        const entries = Object.entries(wzCurrentAllocations())
            .filter(([, pct]) => Number(pct) > 0)
            .sort((a, b) => (Number(b[1]) || 0) - (Number(a[1]) || 0));
        if (!entries.length) return "";
        const mix = entries
            .map(([account, pct]) => `${wzAccountLabel(account)} ${wzFormatPercent(pct)}`)
            .join(" · ");
        const source = wzManualTouched ? "Twój ręczny podział" : "Propozycja Asystenta";
        const reason = path === 2
            ? "Tyle odkładamy, aby sfinansować docelowy budżet."
            : "Ten wiek wynika z przyjętych wpłat i horyzontu.";
        const tip = tipHtml(
            "Podział wpłat pochodzi z propozycji Asystenta albo z Twoich udziałów. "
            + "Silnik pilnuje rocznych limitów IKE, IKZE i OIPE; nadwyżka trafia do kolejnych kont, a reszta do gotówki."
        );
        return `<span class="wz-why-label">Dlaczego ten plan?</span> ${escapeHtml(reason)} ${escapeHtml(source)}: ${escapeHtml(mix)}.${tip}`;
    }
    const rec = optimization.recommended;
    const baseline = optimization.baseline;
    const totalObjective = optimization.objective === "total";
    const delta = totalObjective
        ? (rec.total_withdrawn || 0) - (baseline?.total_withdrawn || 0)
        : (rec.payout_monthly || 0) - (baseline?.payout_monthly || 0);
    const objectiveText = totalObjective
        ? "najwyższą sumę wypłat"
        : "najwyższy budżet na życie";
    const mix = wzOptimizerMixLabel(rec);
    const deltaText = delta > 1
        ? ` o ${Math.round(delta).toLocaleString("pl-PL")} zł więcej niż scenariusz Realne`
        : "";
    const summary = delta > 1
        ? `ZUS od ${rec.zus_start_age} r.ż., ${mix} — ${objectiveText}${deltaText}.`
        : `Nie znaleźliśmy lepszego wariantu niż Twój bazowy — zostaje ZUS od ${rec.zus_start_age} r.ż. i ${mix}.`;
    const tip = tipHtml(
        "Silnik porównał kilka wariantów wieku rozpoczęcia ZUS i podziału wpłat IKE/IKZE. "
        + "Wybrany wariant jest najlepszy według wybranego priorytetu. "
        + "Wiek ZUS i podział wpłat wybranego wariantu znajdziesz w podsumowaniu planu."
    );
    return `<span class="wz-why-label">Dlaczego ten plan?</span> ${escapeHtml(summary)}${tip}`;
}

function wzHeroData(data) {
    const hero = wzBaseHeroData(data);
    if (!data.crash_mode) return hero;
    const note = wzCrashHeroNote(data);
    return {
        ...hero,
        kicker: `${hero.kicker} · z krachem`,
        desc: note ? `${hero.desc} ${note}` : hero.desc,
    };
}

// Różnica względem planu bez krachu, w jednostce pytania ścieżki.
function wzCrashHeroNote(data) {
    const base = wzActiveScenarioData(data.crash_base);
    const crash = wzActiveScenarioData(data);
    const path = data.path || wzCurrentPath();
    const fmt = (value) => Math.round(value).toLocaleString("pl-PL");
    const signed = (value) => `${value > 0 ? "+" : "−"}${fmt(Math.abs(value))}`;
    if (path === 1) {
        const before = base.projection?.min_monthly;
        const after = crash.projection?.min_monthly;
        if (!(before > 0) || !(after > 0)) return "";
        return `Bez krachu: ${fmt(before)} zł/mies. (${signed(after - before)} zł).`;
    }
    if (path === 2) {
        const before = base.solved?.savings_monthly;
        const after = crash.solved?.savings_monthly;
        if (before == null || after == null) return "";
        return `Bez krachu: ${fmt(before)} zł/mies. (${signed(after - before)} zł).`;
    }
    const before = base.solved?.retire_early_age;
    const after = crash.solved?.retire_early_age;
    if (before == null || after == null) return "";
    if (after === before) return `Bez krachu: też ${before} lat — krach kosztuje mniej niż rok pracy.`;
    const diff = after - before;
    return `Bez krachu: ${before} lat (${signed(diff)} ${wzFormatYears(Math.abs(diff)).replace(/^\d+ /, "")}).`;
}

function wzBaseHeroData(data) {
    const fmt = (value) => (value == null ? "—" : Math.round(value).toLocaleString("pl-PL"));
    const path = data.path || wzCurrentPath();
    const { projection: proj, solved, input } = wzActiveScenarioData(data);
    const scenarioLabel = WZ_SCENARIO_LABELS[wzSelectedScenario]
        || data.scenarios?.[wzSelectedScenario]?.label
        || "";
    const kicker = `${wzQuestionForPath(path)}${scenarioLabel ? ` · ${scenarioLabel}` : ""}`;
    const warn = !solved.feasible || !proj.met;

    if (path === 1) {
        const payout = proj.min_monthly || 0;
        const reAge = solved.retire_early_age ?? input?.retire_early_age ?? wzInt("wzRe", 55);
        const endAge = wzInputHorizonAge(input) ?? wzInt("wzPlanEnd", 85);
        const totalObjective = data.optimization?.objective === "total";
        if (solved.feasible && proj.met && payout > 0) {
            if (totalObjective) {
                const baseScenario = !data.scenarios?.[wzSelectedScenario]
                    || wzSelectedScenario === "realne";
                const sourceNote = baseScenario
                    ? "Plan jest dobrany pod najwyższą sumę wypłat."
                    : "Podział i wiek ZUS pochodzą ze scenariusza Realne; ten scenariusz zmienia tylko założenia rynkowe.";
                return {
                    kicker: escapeHtml(kicker),
                    headline: `Budżet na życie: co najmniej ${fmt(payout)} zł/mies.`,
                    desc: `Wariant pod najwyższą sumę: łącznie <strong>${fmt(proj.total_withdrawn)} zł</strong> do ${endAge}. roku życia, średnio ${fmt(proj.mean_monthly)} zł/mies. budżetu. ${escapeHtml(sourceNote)}`,
                };
            }
            return {
                kicker: escapeHtml(kicker),
                headline: `Budżet na życie: ${fmt(payout)} zł/mies.`,
                desc: `Od ${reAge}. do ${endAge}. roku życia Twój budżet na życie po zobowiązaniach wyniesie co najmniej <strong>${fmt(payout)} zł/mies.</strong> — portfel, ZUS i ewentualna praca na część etatu.`,
            };
        }
        return {
            kicker: escapeHtml(kicker),
            warn: true,
            headline: "Plan wymaga korekty założeń",
            desc: escapeHtml(solved.note || proj.warnings?.[0] || "Zwiększ oszczędności, wydłuż horyzont lub obniż oczekiwania."),
        };
    }

    if (path === 2) {
        const target = proj.target_monthly || wzNum("wzTarget", 0);
        const savings = solved.savings_monthly;
        if (solved.feasible && savings != null) {
            const pct = solved.savings_pct != null
                ? ` (${solved.savings_pct.toLocaleString("pl-PL")}% pensji netto)`
                : "";
            return {
                kicker: escapeHtml(kicker),
                headline: `Odkładaj ${fmt(savings)} zł/mies.${pct}`,
                desc: `Tyle wystarczy odkładać, aby osiągnąć docelowy budżet na życie <strong>${fmt(target)} zł/mies.</strong> przez cały wybrany horyzont czasowy.`,
            };
        }
        return {
            kicker: escapeHtml(kicker),
            warn: true,
            headline: `Cel ${fmt(target)} zł/mies. budżetu wymaga korekty założeń`,
            desc: escapeHtml(solved.note || "Rozważ późniejszy wiek FIRE lub niższy cel budżetu."),
        };
    }

    const target = proj.target_monthly || wzNum("wzTarget", 0);
    const re = solved.retire_early_age;
    const ageNow = input?.age_now ?? wzInt("wzAge", 40);
    if (solved.feasible && re != null) {
        const yearsLeft = Math.max(0, re - ageNow);
        return {
            kicker: escapeHtml(kicker),
            headline: `W wieku ${re} lat (za ${wzFormatYears(yearsLeft)})`,
            desc: `To najwcześniejszy wiek przejścia na FIRE z gwarancją budżetu na życie co najmniej <strong>${fmt(target)} zł/mies.</strong> po zobowiązaniach.`,
        };
    }
    return {
        kicker: escapeHtml(kicker),
        warn: true,
        headline: `Cel ${fmt(target)} zł/mies. nieosiągalny przed emeryturą`,
        desc: escapeHtml(solved.note || "Rozważ wyższe miesięczne oszczędności lub niższy docelowy budżet."),
    };
}

function wzRenderScenarios(data) {
    const box = wzEl("wzScenariosBox");
    if (!box) return;
    const scenarios = data.scenarios || {};
    const keys = ["konserwatywne", "realne", "optymistyczne"].filter((key) => scenarios[key]);
    const section = box.closest('[data-results-section="scenarios"]');
    section?.classList.toggle("hidden", !keys.length);
    if (!keys.length) {
        box.innerHTML = "";
        return;
    }
    const fmt = (value) => (value == null ? "—" : Math.round(value).toLocaleString("pl-PL"));
    const icons = {
        konserwatywne: iconSvg("rain"),
        realne: iconSvg("cloud"),
        optymistyczne: iconSvg("sun"),
    };
    const path = data.path || wzCurrentPath();

    let html = `<h3 class="wz-section-title">${tipLabelHtml("Scenariusze rynkowe", "Bessa: wyższa inflacja, niższe ROI — na krypto nawet ujemne — i słabsza waloryzacja ZUS. Realne: Twoja konfiguracja bazowa. Hossa: niższa inflacja, wyższe ROI i mocniejsza waloryzacja. Kliknij kartę, aby ustawić scenariusz główny.")}</h3>
        <div class="wz-scenarios-grid">`;
    keys.forEach((key) => {
        const scenario = scenarios[key];
        const selected = key === wzSelectedScenario;
        const scenarioLabel = WZ_SCENARIO_LABELS[key] || scenario.label;
        let mainText = "";
        let subText = `Szczyt majątku: ${fmt(scenario.peak_wealth)} zł`;
        if (path === 1) {
            mainText = scenario.feasible
                ? `${fmt(scenario.payout_monthly)} zł/mies.`
                : "Nieosiągalne";
            subText = data.optimization?.objective === "total"
                ? `Budżet na życie · Łącznie ${fmt(scenario.total_withdrawn)} zł`
                : `Budżet na życie · Szczyt: ${fmt(scenario.peak_wealth)} zł`;
        } else if (path === 2) {
            mainText = scenario.feasible ? `${fmt(scenario.savings_monthly)} zł/mies.` : "Nieosiągalne";
            if (scenario.savings_pct != null && scenario.feasible) {
                subText = `${scenario.savings_pct.toLocaleString("pl-PL")}% pensji netto · Szczyt: ${fmt(scenario.peak_wealth)} zł`;
            }
        } else {
            mainText = scenario.feasible && scenario.retire_early_age != null
                ? `FIRE w wieku ${scenario.retire_early_age} lat`
                : "Po wieku emerytalnym";
        }
        const infeasible = path === 1 || path === 2
            ? !scenario.feasible
            : !(scenario.feasible && scenario.retire_early_age != null);
        html += `
            <div class="wz-scenario-item">
                <button type="button" class="wz-scenario-card${selected ? " is-selected" : ""}" data-scenario="${key}" aria-pressed="${selected}" title="Kliknij, aby wybrać scenariusz ${escapeHtml(scenarioLabel)}">
                    <span class="wz-scenario-title">
                        <span class="wz-scenario-name">${icons[key] || ""}<span>${escapeHtml(scenarioLabel)}</span></span>
                        ${selected ? `<span class="chip chip-primary">${iconSvg("check")}Wybrany</span>` : ""}
                    </span>
                    <span class="wz-scenario-main">${mainText}</span>
                    <span class="wz-scenario-sub">${subText}</span>
                </button>
                ${infeasible ? `<button type="button" class="wz-scenario-fix" data-scenario-fix="${key}" aria-label="Co poprawić w scenariuszu ${escapeHtml(scenarioLabel)}?">Co poprawić?</button>` : ""}
            </div>`;
    });
    html += "</div>";
    box.innerHTML = html;
    wzRenderCrashTest(box, data.crash_base || data);
}

// Co się stanie z planem bez krachu, gdy krach jednak przyjdzie.
function wzCrashTestMessage(test) {
    if (test.holds) {
        return {
            variant: "success",
            text: `Plan bez zmian ma zapas na krach — budżet nie spada poniżej ${fmtMoney(test.min_budget_monthly)}/mies.`,
        };
    }
    if (test.depletion_age != null) {
        const after = test.budget_after_depletion_monthly != null
            ? `, potem budżet ok. ${fmtMoney(test.budget_after_depletion_monthly)}/mies.`
            : ".";
        return {
            variant: "warn",
            text: `Gdyby nic nie zmieniać w planie, portfel skończy się w wieku ${test.depletion_age} lat${after}`,
        };
    }
    return {
        variant: "warn",
        text: `Gdyby nic nie zmieniać w planie, budżet spada miejscami do ${fmtMoney(test.min_budget_monthly)}/mies.`,
    };
}

// Widok wyniku: plan bazowy albo plan z krachem dla wybranego scenariusza.
// Karty scenariuszy zawsze pochodzą z planu bazowego.
function wzResultView(base) {
    if (!wzCrashMode || wzCrashPlansSignature !== wzPlanSignature) return base;
    const crash = wzCrashPlans.get(wzSelectedScenario);
    if (!crash) return base;
    return {
        ...crash,
        scenarios: base.scenarios,
        optimization: base.optimization,
        crash_test: base.scenarios?.[wzSelectedScenario]?.crash_test || base.crash_test,
        crash_base: base,
        crash_mode: true,
    };
}

function wzActiveInput() {
    if (!wzPlan) return null;
    const view = wzResultView(wzPlan);
    return wzActiveScenarioData(view).input;
}

function wzCrashPlanBody(base, key) {
    const body = JSON.parse(JSON.stringify(wzPlanBodyCache || wzPlanBody()));
    body.answers.assumptions = key;
    body.answers.crash_at_fire = true;
    body.scenarios = false;
    // Plan z optymalizatora: krach liczymy na jego rekomendacji, bez ponownego szukania.
    const rec = base.optimization?.recommended;
    if (body.optimize && rec) {
        body.answers.zus_start_age = rec.zus_start_age;
        body.answers.allocations = rec.allocations;
        body.answers.wrapper_vehicles = rec.vehicles;
    }
    body.optimize = false;
    return body;
}

async function wzLoadCrashPlan(base, key) {
    if (wzCrashPlansSignature !== wzPlanSignature) {
        wzCrashPlans.clear();
        wzCrashPlansSignature = wzPlanSignature;
    }
    if (wzCrashPlans.has(key) || wzCrashPending === key) return;
    const seq = ++wzCrashSeq;
    wzCrashPending = key;
    wzCrashError = "";
    try {
        const data = await wzPostJson("/api/wizard/plan", wzCrashPlanBody(base, key), "Błąd planowania.");
        if (seq !== wzCrashSeq || wzCrashPlansSignature !== wzPlanSignature) return;
        wzCrashPlans.set(key, data);
    } catch (err) {
        if (seq !== wzCrashSeq) return;
        wzCrashError = err?.status === 429
            ? "Zbyt wiele zapytań do planera. Spróbuj za chwilę."
            : (err?.message || "Nie udało się przeliczyć planu z krachem.");
    } finally {
        if (seq === wzCrashSeq) {
            wzCrashPending = null;
            if (wzPlan === base && wzSelectedScenario === key) wzRenderResult(base);
        }
    }
}

function wzSetCrashMode(on) {
    if (wzCrashMode === on || !wzPlan) return;
    wzCrashMode = on;
    wzCrashError = "";
    wzRenderResult(wzPlan);
}

function wzRenderCrashTest(box, base) {
    if (!box) return;
    const crash = base.input?.config?.crash || {};
    const depth = `${Math.round((crash.depth ?? 0) * 100)}%`;
    const tip = `Ten sam plan policzony od nowa, gdy w pierwszym roku FIRE akcje i fundusze tracą ${depth} `
        + `(krypto więcej), a przez kolejne ${crash.recovery_years ?? "—"} lat odrabiają stratę. `
        + "Średni zwrot się nie zmienia — zmienia się kolejność: wypłaty w dołku sprzedają tanio. "
        + "Lokaty, obligacje, warianty oszczędnościowe i ZUS nie spadają. "
        + "Wynik odpowiada na to samo pytanie co plan, ale z zapasem na taki krach. "
        + "Głębokość i czas odrabiania zmienisz w Konfiguracji.";
    const wrap = document.createElement("div");
    wrap.className = "wz-crash-test";
    wrap.innerHTML = `
        <h3 class="wz-section-title">${tipLabelHtml("Test krachu", tip)}</h3>
        <div class="segmented is-auto" role="radiogroup" aria-label="Test krachu">
            <label class="seg-option"><input type="radio" name="wzCrashMode" value="off" ${wzCrashMode ? "" : "checked"} /> Bez krachu</label>
            <label class="seg-option"><input type="radio" name="wzCrashMode" value="on" ${wzCrashMode ? "checked" : ""} /> Krach −${depth} na starcie FIRE</label>
        </div>`;
    wrap.querySelectorAll('input[name="wzCrashMode"]').forEach((input) => {
        input.addEventListener("change", () => wzSetCrashMode(input.value === "on" && input.checked));
    });
    if (wzCrashMode) {
        const view = wzResultView(base);
        if (wzCrashError) {
            wrap.appendChild(window.ResultsBanners.bannerElement([wzCrashError], "danger"));
        } else if (!view.crash_mode) {
            wrap.insertAdjacentHTML("beforeend", '<p class="field-hint">Przeliczam plan z krachem…</p>');
        } else if (view.crash_test) {
            const message = wzCrashTestMessage(view.crash_test);
            wrap.appendChild(window.ResultsBanners.bannerElement([message.text], message.variant));
        }
    }
    box.appendChild(wrap);
}

function wzFactsFor(projection, plan = null, input = null, summary = null) {
    const facts = [];
    const mixText = wzAssetMixLabel(plan?.asset_mix);
    if (mixText) {
        const vehicleParts = Object.entries(plan?.wrapper_vehicles || {})
            .map(([wrapper, vehicle]) => `${wzAccountLabel(wrapper)}: ${wzVehicleLabel(vehicle)}`);
        const tip = vehicleParts.length
            ? `Rodzaje inwestycji — ${vehicleParts.join(", ")}.`
            : "Rodzaje inwestycji wynikają z profilu i limitów.";
        facts.push(
            `<span class="chip wz-fact">Nowe wpłaty: ${escapeHtml(mixText)}${tipHtml(tip)}</span>`
        );
    }
    const budget = window.ResultsSummary.budgetFact(input, summary);
    if (budget) facts.push(budget);
    return facts
        .concat(window.ResultsSummary.ikzeFacts(projection))
        .concat(window.ResultsSummary.obligationFacts(input));
}

function wzSimulationFileName(name) {
    const slug = String(name || "plan-fire")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "plan-fire";
    return `${slug}.sim.json`;
}

function wzExportPlan() {
    if (!wzPlan) return;
    const activeInput = wzActiveInput();
    if (!activeInput) return;
    const target = wzCurrentPath() !== 1 ? wzNum("wzTarget", 0) : 0;
    const name = target > 0
        ? `Plan FIRE — ${Math.round(target)} zł/mies.`
        : `Plan FIRE ${new Date().toISOString().slice(0, 10)}`;
    const payload = {
        schema: "fire-simulation/v1",
        name,
        exported_at: new Date().toISOString(),
        source: "wizard",
        scenario: wzSelectedScenario,
        meta: {
            path: wzCurrentPath(),
            target_monthly: wzCurrentPath() !== 1 ? wzNum("wzTarget", 0) : null,
            strategy: wzStrategyForRisk(),
            risk_profile: wzRiskProfile(),
            allocation_mode: wzAllocationMode,
            allocations: wzCurrentAllocations(),
            wrapper_vehicles: wzCurrentVehicles(),
            pool_monthly: Number(wzSuggested?.pool_monthly) || 0,
            optimized: Boolean(wzPlan.optimization),
            recommended_allocations: wzPlan.optimization?.recommended?.allocations || null,
            recommended_wrapper_vehicles: wzPlan.optimization?.recommended?.vehicles || null,
            recommended_zus_start_age: wzPlan.optimization?.recommended?.zus_start_age ?? null,
        },
        input: activeInput,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = wzSimulationFileName(name);
    a.click();
    URL.revokeObjectURL(a.href);
}

function wzBuildDraft(activeInput) {
    const input = activeInput || {};
    return {
        version: WZ_DRAFT_VERSION,
        // Pełny input jest źródłem prawdy dla Symulatora; stare pola zostają
        // dla zgodności z wcześniejszymi wersjami frontu.
        input,
        gender: input.gender,
        config: input.config,
        stages: input.stages,
        obligations: input.obligations || [],
        withdrawal_policy: input.withdrawal_policy || "defer_tier",
        max_age: input.max_age,
        mortgage_monthly: input.mortgage_monthly,
        mortgage_end_age: input.mortgage_end_age,
        monthly_gross: input.monthly_gross,
        start_year: input.start_year,
        inflation: input.inflation,
        source: "wizard",
    };
}

function wzFinish() {
    if (!wzPlan) return;
    wzSaveState();
    wzSavePlanCache();
    const draft = wzBuildDraft(wzActiveInput());
    try {
        localStorage.setItem("fire.wizardDraft", JSON.stringify(draft));
    } catch {
        // Gdy localStorage jest pełny, przejście do symulatora nadal działa.
    }
    window.location.href = "/sim?wizard=1";
}

