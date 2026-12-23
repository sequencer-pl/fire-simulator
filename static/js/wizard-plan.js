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
        wzSelectedScenario = "base";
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
        wzClearCopiedFrom();
    } catch (err) {
        if (seq !== wzPlanSeq) return;
        wzPlan = null;
        wzPlanSignature = "";
        wzPlanBodyCache = null;
        const result = wzEl("wzResult");
        if (result) result.classList.remove("hidden");
        wzEl("wzResultActions")?.classList.add("hidden");
        if (errorBox) {
            if (err?.status === 429) {
                const seconds = wzRetryAfterSeconds(err.retryAfter);
                const waitText = seconds ? ` Spróbuj ponownie za ${seconds} s.` : " Spróbuj ponownie za chwilę.";
                errorBox.innerHTML = `${iconSvg("danger")}<div class="banner-body">
                    <p>Asystent ma limit zapytań.${waitText}</p>
                    <button type="button" class="btn btn-secondary btn-sm" data-wz-retry-plan>Spróbuj ponownie</button>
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
    const labels = { safe: "bezpieczne", market: "rynkowe", high: "crypto" };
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
    const tableBox = wzEl("wzYearTable");
    const cached = wzFullResults.get(key);
    if (cached) {
        // Unieważnij ewentualną odpowiedź w locie dla innego scenariusza.
        wzFullResultSeq += 1;
        wzRenderYearTableFromResult(cached, input);
        return;
    }
    if (tableBox) {
        tableBox.innerHTML = '<p class="field-hint">Liczę tabelę rok po roku…</p>';
    }
    const seq = ++wzFullResultSeq;
    const scenario = key.split(":")[0];
    const params = new URLSearchParams({ scenario });
    fetch(`/api/simulate?${params}`, {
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
            wzRenderYearTableFromResult(result, input);
        })
        .catch(() => {
            if (seq !== wzFullResultSeq) return;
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
    wzEl("wzResultActions")?.classList.remove("hidden");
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

// Rozrzut odpowiedzi między bessą a hossą: niepewność widać w nagłówku bez
// przełączania scenariuszy. Tylko gdy każdy scenariusz ma odpowiedź.
function wzScenarioRangeStat(data, path) {
    const values = window.ResultsView.SCENARIOS.map(({ key }) => {
        const proj = data.scenario_projections?.[key];
        const solved = data.scenario_solved?.[key];
        if (!proj || !solved?.feasible || !proj.met) return null;
        if (path === 1) return proj.min_monthly > 0 ? proj.min_monthly : null;
        if (path === 2) return solved.savings_monthly ?? null;
        return solved.retire_early_age ?? null;
    });
    if (values.length < 2 || values.some((value) => value == null)) return null;
    const fmt = (value) => Math.round(value).toLocaleString("pl-PL");
    const low = fmt(Math.min(...values));
    const high = fmt(Math.max(...values));
    const unit = path === 3 ? "lat" : "zł/mies.";
    return {
        icon: "arrows",
        label: "Bessa–hossa",
        value: low === high ? `${low} ${unit}` : `${low}–${high} ${unit}`,
    };
}

// Mini-statystyki nagłówka: start FIRE, start ZUS i horyzont planu.
function wzHeroStats(input, { fire = null, end = null } = {}) {
    const zus = window.ResultsSummary.zusStartAge(input);
    const horizon = end ?? wzInputHorizonAge(input);
    return [
        fire != null
            ? { icon: "rocket", label: input?.semi_fire_enabled ? "Pełne FIRE" : "FIRE", value: `od ${fire} lat` }
            : null,
        zus != null ? { icon: "zus", label: "ZUS", value: `od ${zus} lat` } : null,
        horizon != null ? { icon: "calendar", label: "Horyzont", value: `do ${horizon} lat` } : null,
    ];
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
            const stats = [wzScenarioRangeStat(data, path), ...wzHeroStats(input, { fire: reAge, end: endAge })];
            if (totalObjective) {
                return {
                    kicker: escapeHtml(kicker),
                    headline: `Budżet na życie: co najmniej ${fmt(payout)} zł/mies.`,
                    label: "Budżet na życie, co najmniej",
                    value: fmt(payout),
                    unit: "zł/mies.",
                    icon: "target",
                    stats,
                    desc: `Wariant pod najwyższą sumę: łącznie <strong>${fmt(proj.total_withdrawn)} zł</strong>, średnio ${fmt(proj.mean_monthly)} zł/mies. budżetu.`,
                };
            }
            return {
                kicker: escapeHtml(kicker),
                headline: `Budżet na życie: co najmniej ${fmt(payout)} zł/mies.`,
                label: "Budżet na życie, co najmniej",
                value: fmt(payout),
                unit: "zł/mies.",
                icon: "target",
                stats,
                desc: `Co najmniej tyle co miesiąc zostaje Ci na życie po zobowiązaniach — ${window.ResultsSummary.incomeSourcesText(input)}.`,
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
            const fire = solved.retire_early_age ?? input?.retire_early_age ?? wzInt("wzRe", 55);
            const share = solved.savings_pct != null
                ? { icon: "scale", label: "Pensji netto", value: `${solved.savings_pct.toLocaleString("pl-PL")}%` }
                : null;
            return {
                kicker: escapeHtml(kicker),
                headline: `Odkładaj ${fmt(savings)} zł/mies.${pct}`,
                label: "Odkładaj co miesiąc",
                value: fmt(savings),
                unit: "zł/mies.",
                icon: "cash",
                stats: [wzScenarioRangeStat(data, path), share, ...wzHeroStats(input, { fire })],
                desc: `Tyle wystarczy, aby utrzymać budżet na życie <strong>${fmt(target)} zł/mies.</strong> przez cały horyzont planu.`,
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
            label: "Wiek FIRE",
            value: String(re),
            unit: "lat",
            icon: "calendar",
            stats: [
                wzScenarioRangeStat(data, path),
                { icon: "clock", label: "Za", value: wzFormatYears(yearsLeft) },
                { icon: "target", label: "Budżet", value: `${fmt(target)} zł/mies.` },
                ...wzHeroStats(input, {}),
            ],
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

const WZ_SCENARIO_KEYS = ["conservative", "base", "optimistic"];

function wzScenarioInfeasible(scenario, path) {
    if (!scenario) return false;
    return path === 3
        ? !(scenario.feasible && scenario.retire_early_age != null)
        : !scenario.feasible;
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
    const base = data.crash_base || data;
    // Ikona ostrzeżenia jest przypięta do rogu kafla: wynik dociągnięty
    // w tle dokłada ją bez przesuwania układu.
    const crashPlan = wzCrashPlanSignature === wzPlanSignature ? wzCrashPlan : null;
    box.innerHTML = window.ResultsView.picksHtml({
        keys,
        selected: wzSelectedScenario,
        crashMode: wzCrashMode,
        crash: base.input?.config?.crash || {},
        warn: keys.filter((key) => wzScenarioInfeasible(scenarios[key], path)),
        crashWarn: wzScenarioInfeasible(crashPlan?.scenarios?.[wzSelectedScenario], path),
        scenarioTip: "Twoje odpowiedzi w trzech wersjach rynku:\n"
            + "- **Bessa** — wyższa inflacja, niższy zwrot (na krypto nawet ujemny), słabsza waloryzacja ZUS,\n"
            + "- **Realne** — założenia z Twojej Konfiguracji,\n"
            + "- **Hossa** — niższa inflacja, wyższy zwrot, mocniejsza waloryzacja ZUS.\n\n"
            + "Asystent przelicza każdą wersję od nowa, więc wiek FIRE albo wymagane oszczędności mogą się różnić. "
            + "Wybrany scenariusz pokazujemy w całych wynikach poniżej.",
    });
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

// Kafel odpowiedzi na pytanie ścieżki: budżet, oszczędności albo wiek FIRE.
// Kluczowe liczby wybranego wariantu — tego samego, co wykresy i tabele
// poniżej. Odpowiedź na pytanie ścieżki jest w nagłówku wyniku, więc tutaj
// jej nie powtarzamy. Porównanie wariantów jest w porównywarce.
function wzRenderNumbers(data) {
    const box = document.querySelector("[data-results-compare]");
    if (!box) return;
    const path = data.path || wzCurrentPath();
    const view = window.ResultsModel.fromWizard(data, wzSelectedScenario);
    // Ścieżka 3: wyższy budżet możliwy w tym samym wieku FIRE. Backend liczy
    // go tylko dla głównego wariantu (assumptions z wzCollectAnswers) bez krachu.
    const affordable = Number(data.solved?.affordable_monthly) || 0;
    const callout = path === 3 && affordable > 0 && wzSelectedScenario === "base" && !data.crash_mode
        ? {
            label: "W tym wieku stać Cię na",
            tip: "Wiek FIRE liczymy w pełnych latach, więc wypłaty są dobrane do Twojego budżetu, a nie do zużycia całego portfela — niewydane pieniądze zostają na kontach i rosną.\n\nTyle możesz wydawać co miesiąc w tym samym wieku FIRE.",
            formatted: `${window.ResultsModel.fmtMoney(affordable)}/mies.`,
        }
        : null;
    box.innerHTML = window.ResultsView.variantChipHtml(wzSelectedScenario, data.crash_mode)
        + window.ResultsMetrics.infographicHtml(view, { callout });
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
            ? `, a potem budżet wyniesie około ${fmtMoney(test.budget_after_depletion_monthly)}/mies.`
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
            ? "Asystent ma limit zapytań. Spróbuj ponownie za chwilę."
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

function wzTriggerPlanDownload(payload, name) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = wzSimulationFileName(name);
    a.click();
    URL.revokeObjectURL(a.href);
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
        schema: SIM_SCHEMA,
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
    wzTriggerPlanDownload(payload, name);
}

function wzStoredPlanPayload(stored) {
    const plan = stored?.plan;
    if (!plan) return null;
    const scenario = stored.selectedScenario || "base";
    const input = plan.scenario_inputs?.[scenario] || plan.input;
    if (!input) return null;
    const path = stored.body?.path || stored.path || plan.path || 1;
    const target = path !== 1 ? Number(stored.body?.target_monthly) || 0 : 0;
    const answers = stored.body?.answers || {};
    const allocations = answers.allocations || {};
    const name = target > 0
        ? `Plan FIRE — ${Math.round(target)} zł/mies.`
        : `Plan FIRE ${new Date().toISOString().slice(0, 10)}`;
    return {
        name,
        payload: {
            schema: SIM_SCHEMA,
            name,
            exported_at: new Date().toISOString(),
            source: "wizard",
            scenario,
            meta: {
                path,
                target_monthly: path !== 1 ? target || null : null,
                strategy: answers.strategy || "balanced",
                risk_profile: answers.risk_profile || "balanced",
                allocation_mode: Object.keys(allocations).length ? "manual" : "auto",
                allocations,
                wrapper_vehicles: answers.wrapper_vehicles || {},
                pool_monthly: 0,
                optimized: Boolean(plan.optimization),
                recommended_allocations: plan.optimization?.recommended?.allocations || null,
                recommended_wrapper_vehicles: plan.optimization?.recommended?.vehicles || null,
                recommended_zus_start_age: plan.optimization?.recommended?.zus_start_age ?? null,
            },
            input,
        },
    };
}

function wzDownloadStoredPlan() {
    const stored = typeof wzReadStoredPlan === "function" ? wzReadStoredPlan() : null;
    const built = wzStoredPlanPayload(stored);
    if (!built) return;
    wzTriggerPlanDownload(built.payload, built.name);
}

function wzBuildDraft(activeInput) {
    const input = activeInput || {};
    return {
        version: WIZARD_DRAFT_VERSION,
        input,
        scenario: wzSelectedScenario,
        source: "wizard",
    };
}

function wzFinish() {
    if (!wzPlan) return;
    wzSaveState();
    wzSavePlanCache();
    const draft = wzBuildDraft(wzActiveInput());
    try {
        localStorage.setItem(WIZARD_DRAFT_KEY, JSON.stringify(draft));
    } catch {
        // Gdy localStorage jest pełny, przejście do symulatora nadal działa.
    }
    window.location.href = "/sim?wizard=1";
}

