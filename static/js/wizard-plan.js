// Asystent — Wyliczanie i renderowanie planu.
// Część wizard-*.js; wspólny stan w wizard-state.js, start w wizard.js.

// --- Wyliczanie i renderowanie planu ---------------------------------------

function wzShowLoader(showLoader) {
    const loader = wzEl("wzPlanLoader");
    loader?.classList.toggle("hidden", !showLoader);
    if (showLoader) {
        window.ResultsCharts?.hideTips?.();
        window.ResultsPlanTime?.hideTips?.();
        window.HintLoader.start(loader, WZ_PLAN_LOADER_TIPS, WZ_PLAN_LOADER_OPENING_TIPS);
    } else {
        window.HintLoader.stop(loader);
    }
    const result = wzEl("wzResult");
    if (showLoader && result) result.classList.add("hidden");
}

const WZ_PLAN_LOADER_OPENING_TIPS = [
    "Za chwilę zobaczysz trzy scenariusze. Żaden nie jest przepowiednią.",
    "Symulacja trwa sekundy. Oszczędzanie — lata.",
    "Ten symulator działa znacznie szybciej niż procent składany.",
];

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
    const data = wzResultView(base);
    // Krach wybrany, a wariant jeszcze się liczy: zamiast wyniku bez krachu
    // pokazujemy loader, żeby liczby nie udawały wariantu z krachem.
    const waiting = wzCrashMode && !data.crash_mode;
    wzRenderScenarios(data);
    wzRenderWaiting(root, waiting);
    if (waiting) {
        wzLoadCrashPlan(base);
        return;
    }
    const active = wzActiveScenarioData(data);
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
        facts: wzFactsFor(active.projection, data, active.input, summary),
        why: wzPlanWhyHtml(data),
    });
    wzRenderNumbers(data);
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
    wzPrefetchCrashPlan(base);
}

// Optymalizator: pokazujemy tylko realną poprawę względem Twojego podziału.
function wzPlanWhyHtml(data) {
    const optimization = data.optimization;
    const rec = optimization?.recommended;
    if (!rec) return "";
    const baseline = optimization.baseline;
    const totalObjective = optimization.objective === "total";
    const delta = totalObjective
        ? (rec.total_withdrawn || 0) - (baseline?.total_withdrawn || 0)
        : (rec.payout_monthly || 0) - (baseline?.payout_monthly || 0);
    if (!(delta > 1)) return "";
    const changes = [];
    if (baseline?.zus_start_age != null && rec.zus_start_age !== baseline.zus_start_age) {
        changes.push(`ZUS od ${rec.zus_start_age} zamiast ${baseline.zus_start_age} r.ż.`);
    }
    const mix = wzOptimizerMixLabel(rec);
    if (mix && mix !== wzOptimizerMixLabel(baseline)) changes.push(`podział ${mix}`);
    const gain = totalObjective
        ? `+${Math.round(delta).toLocaleString("pl-PL")} zł łącznie`
        : `+${Math.round(delta).toLocaleString("pl-PL")} zł/mies.`;
    const what = changes.length ? changes.join(", ") : "inny wariant wypłat";
    return `Rekomendacja: ${escapeHtml(what)} → ${gain} względem Twojego podziału.`;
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

const WZ_SCENARIO_KEYS = ["konserwatywne", "realne", "optymistyczne"];
const WZ_SCENARIO_ICONS = { konserwatywne: "rain", realne: "cloudSun", optymistyczne: "sun" };

function wzScenarioInfeasible(scenario, path) {
    if (!scenario) return false;
    return path === 3
        ? !(scenario.feasible && scenario.retire_early_age != null)
        : !scenario.feasible;
}

function wzChoiceHtml(attrs, icon, label, selected, extra = "") {
    return `<button type="button" class="wz-pick${selected ? " is-selected" : ""}" ${attrs} aria-pressed="${selected}">
        ${iconSvg(icon)}<span class="wz-pick-label">${escapeHtml(label)}</span>${extra}
    </button>`;
}

// Pasek wyboru: scenariusz rynkowy i test krachu. Bez liczb — te są w tabeli.
function wzRenderScenarios(data) {
    const box = wzEl("wzScenariosBox");
    if (!box) return;
    const scenarios = data.scenarios || {};
    const keys = WZ_SCENARIO_KEYS.filter((key) => scenarios[key]);
    const section = box.closest('[data-results-section="scenarios"]');
    section?.classList.toggle("hidden", !keys.length);
    if (!keys.length) {
        box.innerHTML = "";
        return;
    }
    const path = data.path || wzCurrentPath();
    const scenarioButtons = keys.map((key) => {
        const label = WZ_SCENARIO_LABELS[key] || scenarios[key].label;
        const warn = wzScenarioInfeasible(scenarios[key], path)
            ? `<span class="wz-pick-warn" title="Plan nieosiągalny w tym scenariuszu">${iconSvg("warning")}</span>`
            : "";
        return wzChoiceHtml(`data-scenario="${key}"`, WZ_SCENARIO_ICONS[key], label, key === wzSelectedScenario, warn);
    }).join("");
    const base = data.crash_base || data;
    const crash = base.input?.config?.crash || {};
    const depth = Math.round((crash.depth ?? 0) * 100);
    // Ikona ostrzeżenia jest przypięta do rogu kafla: wynik dociągnięty
    // w tle dokłada ją bez przesuwania układu.
    const crashPlan = wzCrashPlanSignature === wzPlanSignature ? wzCrashPlan : null;
    const crashWarn = wzScenarioInfeasible(crashPlan?.scenarios?.[wzSelectedScenario], path)
        ? `<span class="wz-pick-warn" title="Plan nieosiągalny z krachem">${iconSvg("warning")}</span>`
        : "";
    const crashButtons = wzChoiceHtml('data-crash-mode="off"', "steady", "Bez krachu", !wzCrashMode)
        + wzChoiceHtml('data-crash-mode="on"', "crash", `Krach −${depth}%`, wzCrashMode, crashWarn);
    const scenarioTip = "Bessa: wyższa inflacja, niższe ROI — na krypto nawet ujemne — i słabsza waloryzacja ZUS. "
        + "Realne: Twoja konfiguracja bazowa. Hossa: niższa inflacja, wyższe ROI i mocniejsza waloryzacja. "
        + "Wybrany scenariusz pokazujemy w całych wynikach poniżej.";
    const crashTip = `Ten sam plan policzony od nowa, gdy w pierwszym roku FIRE akcje i fundusze tracą ${depth}% `
        + `(krypto więcej), a przez kolejne ${crash.recovery_years ?? "—"} lat odrabiają stratę. `
        + "Średni zwrot się nie zmienia — zmienia się kolejność: wypłaty w dołku sprzedają tanio. "
        + "Lokaty, obligacje, warianty oszczędnościowe i ZUS nie spadają. "
        + "Głębokość i czas odrabiania zmienisz w Konfiguracji.";
    box.innerHTML = `<div class="wz-picks">
        <div class="wz-pick-group" role="group" aria-label="Scenariusz rynkowy">
            <span class="wz-pick-title">${tipLabelHtml("Scenariusz rynkowy", scenarioTip)}</span>
            <div class="wz-pick-row">${scenarioButtons}</div>
        </div>
        <div class="wz-pick-group wz-crash-test" role="group" aria-label="Test krachu">
            <span class="wz-pick-title">${tipLabelHtml("Test krachu", crashTip)}</span>
            <div class="wz-pick-row">${crashButtons}</div>
        </div>
    </div>`;
    wzRenderCrashStatus(box, data);
}

// Ocena planu bez zmian po krachu, pod paskiem wyboru.
function wzRenderCrashStatus(box, data) {
    if (!wzCrashMode || !data.crash_mode || !data.crash_test) return;
    const message = wzCrashTestMessage(data.crash_test);
    const node = window.ResultsBanners.bannerElement([message.text], message.variant);
    node.classList.add("wz-crash-status");
    box.appendChild(node);
}

// Podpowiedzi loadera krachu: te same co przy planie, bez zapowiedzi scenariuszy.
const WZ_CRASH_LOADER_TIPS = WZ_PLAN_LOADER_TIPS.filter((tip) => !tip.includes("trzy scenariusze"));

// Miejsce wyniku, gdy wybrany wariant z krachem jeszcze się liczy
// (albo się nie udał): loader z podpowiedziami lub błąd.
function wzRenderWaiting(root, waiting) {
    root.classList.toggle("is-waiting", waiting);
    let box = root.querySelector("[data-results-waiting]");
    if (!waiting) {
        if (box) {
            window.HintLoader.stop(box);
            box.remove();
        }
        return;
    }
    if (!box) {
        box = document.createElement("section");
        box.className = "wz-result-card";
        box.dataset.resultsWaiting = "";
        root.querySelector('[data-results-section="scenarios"]')?.after(box);
    }
    if (wzCrashError) {
        window.HintLoader.stop(box);
        box.innerHTML = "";
        box.appendChild(window.ResultsBanners.bannerElement([wzCrashError], "danger"));
        return;
    }
    if (box.querySelector("[data-hint-loader]")) return;
    box.innerHTML = window.HintLoader.html("Przeliczam plan z krachem…", "Trwa obliczanie planu z krachem");
    window.HintLoader.start(box, WZ_CRASH_LOADER_TIPS);
}

// Wiersz pytania ścieżki: budżet, oszczędności albo wiek FIRE.
function wzAnswerRow(data, path) {
    const fmt = (value) => `${Math.round(value).toLocaleString("pl-PL")} zł/mies.`;
    const values = {};
    [wzSelectedScenario].forEach((key) => {
        const scenario = data.scenarios?.[key];
        if (!scenario) return;
        if (wzScenarioInfeasible(scenario, path)) {
            values[key] = { formatted: path === 3 ? "po emeryturze" : "nieosiągalne", tone: "muted" };
        } else if (path === 1) {
            values[key] = { formatted: fmt(scenario.payout_monthly) };
        } else if (path === 2) {
            values[key] = { formatted: fmt(scenario.savings_monthly) };
        } else {
            values[key] = { formatted: `${scenario.retire_early_age} lat` };
        }
    });
    const labels = {
        1: ["Budżet na życie", "Najniższy miesięczny budżet na życie po zobowiązaniach od startu FIRE do końca horyzontu."],
        2: ["Odkładaj", "Miesięczne oszczędności potrzebne, aby utrzymać docelowy budżet na życie."],
        3: ["Wiek FIRE", "Najwcześniejszy wiek, od którego plan utrzymuje docelowy budżet na życie."],
    };
    const [label, tip] = labels[path] || labels[1];
    return { label, tip, values, answer: true };
}

// Kluczowe liczby wybranego wariantu — tego samego, co wykresy i tabele
// poniżej. Porównanie wariantów jest w porównywarce.
function wzRenderNumbers(data) {
    const box = document.querySelector("[data-results-compare]");
    if (!box) return;
    const keys = [wzSelectedScenario];
    const path = data.path || wzCurrentPath();
    const views = Object.fromEntries(keys.map((key) => [key, window.ResultsModel.fromWizard(data, key)]));
    const metricKeys = ["avgMonthly", "portfolioMinMonthly", "totalWithdrawnPrivate", "peakWealth", "finalWealthNet", "taxAndHealth"];
    const hasAnswer = Boolean(data.scenarios?.[keys[0]]);
    if (path !== 1 || !hasAnswer) metricKeys.splice(1, 0, "minMonthly");
    if (keys.some((key) => (views[key].summary?.zus_monthly ?? 0) > 0)) metricKeys.push("zusMonthly");
    const overrides = {
        portfolioMinMonthly: { label: "Minimalna wypłata z portfela" },
        peakWealth: { label: "Majątek szczytowy" },
        taxAndHealth: { label: "Podatki i składki" },
    };
    const rows = [];
    if (hasAnswer) rows.push(wzAnswerRow(data, path));
    metricKeys.forEach((metricKey) => {
        const values = {};
        let label = "";
        let tip = "";
        keys.forEach((key) => {
            const metric = window.ResultsModel.metric(views[key], metricKey, overrides[metricKey] || {});
            label = metric.label;
            tip = metric.tip;
            values[key] = { formatted: metric.formatted, tone: metric.tone };
        });
        rows.push({ label, tip, values });
    });
    const refunds = keys.map((key) => Number(views[key].projection?.ikze_refund_total) || 0);
    if (refunds.some((value) => value > 0.5)) {
        const values = {};
        keys.forEach((key, index) => {
            values[key] = { formatted: window.ResultsModel.fmtMoney(refunds[index]) };
        });
        rows.push({
            label: "Ulga IKZE",
            tip: "Suma zwrotów podatku z wpłat na IKZE w całym planie, reinwestowana zgodnie z planem.",
            values,
        });
    }
    const columns = keys.map((key) => ({
        key,
        label: `${WZ_SCENARIO_LABELS[key] || key}${data.crash_mode ? " · krach" : ""}`,
        icon: iconSvg(data.crash_mode ? "crash" : WZ_SCENARIO_ICONS[key]),
    }));
    box.innerHTML = window.ResultsMetrics.compareHtml(columns, rows);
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

// Widok wyniku: plan bazowy albo plan z krachem (wszystkie scenariusze).
function wzResultView(base) {
    if (!wzCrashMode || wzCrashPlanSignature !== wzPlanSignature || !wzCrashPlan) return base;
    return {
        ...wzCrashPlan,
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

function wzCrashPlanBody(base) {
    const body = JSON.parse(JSON.stringify(wzPlanBodyCache || wzPlanBody()));
    body.answers.crash_at_fire = true;
    body.scenarios = true;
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

// Plan z krachem dla trzech scenariuszy. Po pokazaniu wyniku dociągamy go
// w tle, więc przełączanie zwykle nie czeka; loader widać tylko wtedy,
// gdy krach wybrano, zanim wynik doszedł.
async function wzLoadCrashPlan(base) {
    if (wzCrashPlanSignature !== wzPlanSignature) {
        wzCrashPlan = null;
        wzCrashError = "";
        wzCrashPlanSignature = wzPlanSignature;
    }
    if (wzCrashPlan || wzCrashPending) return;
    const seq = ++wzCrashSeq;
    wzCrashPending = true;
    wzCrashError = "";
    try {
        const data = await wzPostJson("/api/wizard/plan", wzCrashPlanBody(base), "Błąd planowania.");
        if (seq !== wzCrashSeq || wzCrashPlanSignature !== wzPlanSignature) return;
        wzCrashPlan = data;
        wzSavePlanCache();
    } catch (err) {
        if (seq !== wzCrashSeq) return;
        wzCrashError = err?.status === 429
            ? "Zbyt wiele zapytań do planera. Spróbuj za chwilę."
            : (err?.message || "Nie udało się przeliczyć planu z krachem.");
    } finally {
        if (seq === wzCrashSeq) {
            wzCrashPending = false;
            if (wzPlan === base) {
                // Bez krachu na ekranie zmienia się tylko pasek (ikona w rogu kafla).
                if (wzCrashMode) wzRenderResult(base);
                else wzSyncCrashWarn(base);
            }
        }
    }
}

// Dokłada ikonę ostrzeżenia do kafla „Krach” bez przerysowania paska
// (nie gubi fokusu ani otwartego dymka).
function wzSyncCrashWarn(base) {
    const button = document.querySelector('#wzScenariosBox [data-crash-mode="on"]');
    if (!button || button.querySelector(".wz-pick-warn")) return;
    const path = base.path || wzCurrentPath();
    if (!wzScenarioInfeasible(wzCrashPlan?.scenarios?.[wzSelectedScenario], path)) return;
    button.insertAdjacentHTML(
        "beforeend",
        `<span class="wz-pick-warn" title="Plan nieosiągalny z krachem">${iconSvg("warning")}</span>`
    );
}

function wzPrefetchCrashPlan(base) {
    if (wzCrashMode || wzCrashPending) return;
    if (wzCrashPlanSignature === wzPlanSignature && (wzCrashPlan || wzCrashError)) return;
    wzLoadCrashPlan(base);
}

function wzSetCrashMode(on) {
    if (wzCrashMode === on || !wzPlan) return;
    wzCrashMode = on;
    // Błąd z dociągania w tle: wybór krachu ponawia próbę.
    if (on && !wzCrashPlan) wzCrashError = "";
    wzRenderResult(wzPlan);
    wzSavePlanCache();
}

function wzFactsFor(projection, plan = null, input = null, summary = null) {
    const facts = [];
    const budget = window.ResultsSummary.budgetFact(input, summary);
    if (budget) facts.push(budget);
    return facts
        .concat(window.ResultsSummary.ikzeFacts(projection, { refund: false }))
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

