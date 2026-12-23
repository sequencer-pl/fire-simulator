// compare.js — porównanie 1–4 planów: karty planów, różnice w założeniach,
// kluczowe liczby względem planu odniesienia, wykres w czasie, etapy na
// wspólnej osi wieku i tabela rok po roku. Liczby czytamy z API
// (summary/projection) — front ich nie liczy, tylko zestawia.
// $, show, escapeHtml, fmtMoney, iconSvg, tipLabelHtml — helpery z base.html.

const CMP_MAX_PLANS = 4;
const CMP_SOURCE_LABELS = { simulator: "Symulator", wizard: "Asystent", file: "Plik" };
const CMP_SCENARIO_KEYS = ["conservative", "base", "optimistic"];

function cmpScenarioKey(value) {
    return CMP_SCENARIO_KEYS.includes(value) ? value : "base";
}

let cmpPlans = [];
let cmpRef = 0;
let cmpChartKind = "budget";
let cmpTableKind = "budget";
let cmpTableDensity = 5;
let cmpChartAge = null;
let cmpBusy = false;

/* ── Formatowanie ─────────────────────────────────────────────── */

function cmpColor(index) {
    return `var(--series-${(index % 5) + 1})`;
}

function cmpSigned(value, kind) {
    const rounded = kind === "multiple" ? Math.round(value * 10) / 10 : Math.round(value);
    if (!rounded) return "bez zmian";
    const sign = rounded > 0 ? "+" : "−";
    const abs = Math.abs(rounded);
    if (kind === "multiple") return `${sign}${abs.toFixed(1).replace(".", ",")}`;
    if (kind === "years") return `${sign}${abs} ${abs === 1 ? "rok" : abs < 5 ? "lata" : "lat"}`;
    return `${sign}${abs.toLocaleString("pl-PL")} zł`;
}

function cmpPct(value) {
    return value == null ? "—" : `${(value * 100).toFixed(1).replace(".", ",")}%`;
}

function cmpAxisNumber(value) {
    const text = value.toLocaleString("pl-PL", { maximumFractionDigits: 2 });
    const [integer, fraction] = text.split(",");
    const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    return fraction ? `${grouped},${fraction}` : grouped;
}

function cmpNiceStep(value, targetTicks) {
    if (!(value > 0)) return 1;
    const raw = value / Math.max(1, targetTicks);
    const power = 10 ** Math.floor(Math.log10(raw));
    const normalized = raw / power;
    const factor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
    return factor * power;
}

/* ── Odczyt gotowych wartości planu ───────────────────────────── */

function cmpView(plan, index) {
    return window.ResultsModel.fromCompare(plan, index);
}

function cmpMetric(plan, key) {
    return window.ResultsModel.metricValue(cmpView(plan), key);
}

function cmpYears(plan) {
    return plan.result?.years || [];
}

function cmpPayoutPhases(plan) {
    return (plan.result?.projection?.phase_metrics || []).filter((phase) => phase.cashflow === "payout");
}

function cmpFireAge(plan) {
    const phases = cmpPayoutPhases(plan);
    return phases.length ? Math.min(...phases.map((phase) => phase.start_age)) : null;
}

function cmpZusAge(plan) {
    return window.ResultsSummary.zusStartAge(plan.input);
}

function cmpHorizon(plan) {
    return window.ResultsModel.horizonAge(plan.input, plan.result?.summary);
}

function cmpStartAge(plan) {
    const ages = (plan.input?.stages || []).map((stage) => Number(stage.start_age));
    return ages.length ? Math.min(...ages) : null;
}

function cmpInflation(plan) {
    return plan.input?.inflation ?? plan.input?.config?.inflation ?? null;
}

function cmpAccountsText(plan) {
    const labels = plan.result?.account_labels || {};
    return (plan.result?.accounts || [])
        .map((key) => labels[key] || key)
        .join(", ");
}

/* ── Źródła planów ────────────────────────────────────────────── */

function cmpReadJson(key) {
    try {
        return JSON.parse(localStorage.getItem(key) || "null");
    } catch {
        return null;
    }
}

function cmpSimulatorSource() {
    const stored = cmpReadJson(SIM_LAST_KEY);
    if (Number(stored?.version) !== SIM_LAST_VERSION || !Array.isArray(stored?.input?.stages)) return null;
    return { name: "Plan z Symulatora", source: "simulator", input: stored.input };
}

function cmpWizardSource() {
    const stored = cmpReadJson(WIZARD_PLAN_KEY);
    if (Number(stored?.version) !== WIZARD_PLAN_VERSION || !stored?.plan) return null;
    const scenario = cmpScenarioKey(stored.selectedScenario);
    const input = stored.plan.scenario_inputs?.[scenario] || stored.plan.input;
    if (!Array.isArray(input?.stages)) return null;
    const label = window.ResultsView.scenarioLabel(scenario);
    return { name: `Asystent · ${label}`, source: "wizard", input, scenario };
}

function cmpUniqueName(name) {
    const taken = new Set(cmpPlans.map((plan) => plan.name));
    if (!taken.has(name)) return name;
    let n = 2;
    while (taken.has(`${name} (${n})`)) n += 1;
    return `${name} (${n})`;
}

function cmpSave() {
    try {
        localStorage.setItem(COMPARE_KEY, JSON.stringify({
            version: COMPARE_VERSION,
            ref: cmpRef,
            items: cmpPlans.map(({ name, source, input, scenario }) => ({ name, source, input, scenario })),
        }));
    } catch {
        // Bez miejsca w localStorage porównanie działa do odświeżenia strony.
    }
}

async function cmpEvaluate(items) {
    const res = await fetch("/api/compare/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            items: items.map(({ name, input, scenario }) => ({
                name,
                input,
                scenario: cmpScenarioKey(scenario),
            })),
        }),
    });
    const data = await res.json();
    if (!res.ok) {
        const detail = apiErrorDetail(data.detail, "");
        throw new Error(detail || "Nie udało się przeliczyć planów.");
    }
    return data.map((item, index) => ({
        ...item,
        source: items[index].source || "file",
        scenario: cmpScenarioKey(items[index].scenario),
    }));
}

async function cmpAdd(items) {
    if (!items.length || cmpBusy) return;
    show("errorMsg", false);
    const free = CMP_MAX_PLANS - cmpPlans.length;
    if (free <= 0) {
        cmpShowError(`Porównasz najwyżej ${CMP_MAX_PLANS} plany naraz. Usuń jeden, aby dodać kolejny.`);
        return;
    }
    const batch = items.slice(0, free).map((item) => ({ ...item, name: cmpUniqueName(item.name) }));
    cmpBusy = true;
    try {
        const evaluated = await cmpEvaluate(batch);
        cmpPlans = [...cmpPlans, ...evaluated].slice(0, CMP_MAX_PLANS);
        cmpSave();
        cmpRender();
        if (items.length > free) {
            cmpShowError(`Dodano ${free} z ${items.length} planów — porównasz najwyżej ${CMP_MAX_PLANS}.`);
        }
    } catch (err) {
        cmpShowError(err.message);
    } finally {
        cmpBusy = false;
    }
}

function cmpParseFile(parsed, fallbackName) {
    if (parsed?.schema === CONFIG_SCHEMA) {
        throw new Error("To plik konfiguracji (.config.json) — wczytaj go w Konfiguracji.");
    }
    if (parsed?.schema !== SIM_SCHEMA || !Array.isArray(parsed?.input?.stages)) {
        throw new Error(
            `Ten plik nie jest planem zapisanym w bieżącej wersji (${SIM_SCHEMA}). ` +
            "Wyeksportuj plan z Symulatora lub Asystenta i wczytaj nowy plik."
        );
    }
    const name = (parsed.name || fallbackName || "Plan z pliku").slice(0, 200);
    return { name, source: "file", input: parsed.input, scenario: cmpScenarioKey(parsed.scenario) };
}

async function cmpHandleFiles(fileList) {
    if (!fileList || !fileList.length) return;
    const items = [];
    for (const file of Array.from(fileList)) {
        try {
            const parsed = JSON.parse(await file.text());
            const fallback = file.name.replace(/\.sim\.json$|\.json$/i, "") || "Plan z pliku";
            items.push(cmpParseFile(parsed, fallback));
        } catch (err) {
            cmpShowError(err instanceof SyntaxError ? `Nieprawidłowy plik JSON: ${file.name}` : err.message);
            return;
        }
    }
    await cmpAdd(items);
}

function cmpShowError(message) {
    const node = $("errorMsg");
    if (!node) return;
    window.ResultsBanners.error(node, message);
    show("errorMsg", true);
}

function cmpRefreshSourceButtons() {
    const available = { simulator: Boolean(cmpSimulatorSource()), wizard: Boolean(cmpWizardSource()) };
    const full = cmpPlans.length >= CMP_MAX_PLANS;
    document.querySelectorAll("[data-cmp-add]").forEach((button) => {
        button.classList.toggle("hidden", !available[button.dataset.cmpAdd]);
        button.disabled = full;
    });
    // Bez planów z Symulatora i Asystenta wczytanie pliku jest jedyną, więc główną akcją.
    const onlyFile = !available.simulator && !available.wizard;
    $("cmpEmptyJsonBtn")?.classList.toggle("btn-primary", onlyFile);
    $("cmpEmptyJsonBtn")?.classList.toggle("btn-secondary", !onlyFile);
}

/* ── Karty planów ─────────────────────────────────────────────── */

function cmpPlanCardHtml(plan, index) {
    const ref = cmpPlans[cmpRef];
    const isRef = index === cmpRef;
    const budget = cmpMetric(plan, "avgMonthly");
    const refBudget = cmpMetric(ref, "avgMonthly");
    const fire = cmpFireAge(plan);
    const zus = cmpZusAge(plan);
    const horizon = cmpHorizon(plan);
    const delta = isRef || cmpPlans.length < 2
        ? (cmpPlans.length > 1 ? "punkt odniesienia" : "")
        : `${cmpSigned((budget ?? 0) - (refBudget ?? 0))}/mies. względem odniesienia`;
    const stats = window.ResultsSummary.heroStatsHtml([
        fire != null ? { icon: "rocket", label: "Wypłaty", value: `od ${fire} lat` } : null,
        zus != null ? { icon: "zus", label: "ZUS", value: `od ${zus} lat` } : null,
        horizon != null ? { icon: "calendar", label: "Horyzont", value: `do ${horizon} lat` } : null,
    ]);
    const refControl = cmpPlans.length < 2
        ? ""
        : isRef
            ? `<span class="chip chip-primary">${iconSvg("target")}Odniesienie</span>`
            : `<button type="button" class="btn btn-ghost btn-sm" data-cmp-ref="${index}">Ustaw jako odniesienie</button>`;
    const name = escapeHtml(plan.name);
    const depletionAge = Number(plan.result?.projection?.depletion_age);
    const hasDepletion = plan.result?.projection?.depletion_age != null
        && Number.isFinite(depletionAge) && depletionAge > 0;
    const afterBudget = plan.result?.projection?.budget_after_depletion_monthly;
    const afterText = afterBudget != null ? `; od ${Math.round(depletionAge)} r.ż. ok. ${fmtMoney(afterBudget)}/mies.` : "";
    const depletionBanner = hasDepletion
        ? `<div class="banner banner-warn">${iconSvg("warning")}<span>Prywatne oszczędności starczają do ${Math.round(depletionAge - 1)} r.ż.${afterText}</span></div>`
        : "";
    return `<article class="ig-tile cmp-plan${isRef && cmpPlans.length > 1 ? " is-ref" : ""}" style="--accent: ${cmpColor(index)}">
        <div class="cmp-plan-head">
            <span class="cmp-swatch" aria-hidden="true"></span>
            <h3 class="cmp-plan-name" title="${name}">${name}</h3>
            <button type="button" class="btn btn-ghost btn-icon btn-sm" data-cmp-remove="${index}" title="Usuń z porównania" aria-label="Usuń ${name} z porównania">${iconSvg("x")}</button>
        </div>
        <div class="chip-row cmp-plan-meta">
            <span class="chip">${escapeHtml(CMP_SOURCE_LABELS[plan.source] || CMP_SOURCE_LABELS.file)}</span>
            ${plan.scenario && plan.scenario !== "base"
                ? `<span class="chip">${escapeHtml(window.ResultsView.scenarioLabel(plan.scenario))}</span>`
                : ""}
            ${refControl}
        </div>
        <div class="cmp-plan-answer">
            <span class="ig-head">${tipLabelHtml("Średni budżet na życie", "Średnio tyle co miesiąc zostaje na życie w latach wypłat: portfel, ZUS i praca na część etatu minus zobowiązania.")}</span>
            <span class="ig-big">${budget != null ? Math.round(budget).toLocaleString("pl-PL") : "—"}<span class="ig-unit">zł/mies.</span></span>
            <span class="cmp-plan-delta">${escapeHtml(delta)}</span>
        </div>
        ${stats}
        ${depletionBanner}
        <button type="button" class="btn btn-ghost btn-sm cmp-plan-open" data-cmp-open="${index}">${iconSvg("pencil")}Otwórz w Symulatorze</button>
    </article>`;
}

/* ── Co się różni ─────────────────────────────────────────────── */

const CMP_DIFF_ROWS = [
    { label: "Start planu", value: cmpStartAge, fmt: (v) => `${v} lat` },
    { label: "Początek wypłat", value: cmpFireAge, fmt: (v) => `od ${v} lat` },
    { label: "ZUS", value: cmpZusAge, fmt: (v) => `od ${v} lat` },
    { label: "Horyzont", value: cmpHorizon, fmt: (v) => `do ${v} lat` },
    { label: "Kapitał początkowy", value: (p) => cmpMetric(p, "initialCapital"), fmt: fmtMoney },
    { label: "Wpłaty własne", value: (p) => cmpMetric(p, "contributions"), fmt: fmtMoney },
    { label: "Inflacja", value: cmpInflation, fmt: cmpPct },
    { label: "Konta", value: cmpAccountsText, fmt: (v) => v || "—" },
    { label: "Zdarzenia", value: (p) => (p.input?.events || []).length, fmt: (v) => String(v) },
    { label: "Zobowiązania", value: (p) => (p.input?.obligations || []).length, fmt: (v) => String(v) },
];

function cmpDiffRows() {
    return CMP_DIFF_ROWS.map((row) => {
        const cells = cmpPlans.map((plan) => {
            const value = row.value(plan);
            return value == null ? "—" : row.fmt(value);
        });
        return { label: row.label, cells, differs: new Set(cells).size > 1 };
    }).filter((row) => row.differs);
}

function cmpDiffHtml() {
    if (cmpPlans.length < 2) return "";
    const rows = cmpDiffRows();
    const body = rows.length
        ? `<div class="table-wrap cmp-table-wrap"><table class="cmp-table">
            <thead><tr><th scope="col">Założenie</th>${cmpPlanHeadCells()}</tr></thead>
            <tbody>${rows.map((row) => `<tr><th scope="row">${escapeHtml(row.label)}</th>${row.cells.map((cell, index) => `<td class="${index === cmpRef ? "is-ref" : ""}">${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}</tbody>
        </table></div>`
        : `<p class="cmp-empty-note">Plany mają te same główne założenia — różnią się szczegółami etapów.</p>`;
    return cmpSectionHtml({
        accent: "",
        icon: "sliders",
        title: tipLabelHtml("Co się różni", "Założenia, w których plany się różnią. Różnica w wynikach zawsze wynika z różnicy w założeniach.\n\nWiersze z identycznymi wartościami pomijamy."),
        body,
    });
}

function cmpPlanHeadCells() {
    return cmpPlans.map((plan, index) => `<th scope="col" class="cmp-col-plan${index === cmpRef ? " is-ref" : ""}" style="--accent: ${cmpColor(index)}"><span class="cmp-swatch" aria-hidden="true"></span>${escapeHtml(plan.name)}</th>`).join("");
}

/* ── Kluczowe liczby ──────────────────────────────────────────── */

const CMP_METRICS = [
    { key: "avgMonthly", unit: "/mies." },
    { key: "minMonthly", unit: "/mies." },
    { key: "peakWealth" },
    { key: "finalWealthNet" },
    { key: "totalWithdrawn", sum: true },
    { key: "taxAndHealth", sum: true },
    { key: "roiMultiple", kind: "multiple" },
];

function cmpHorizonsDiffer() {
    return new Set(cmpPlans.map(cmpHorizon)).size > 1;
}

function cmpMetricHtml(def) {
    const meta = window.ResultsModel.METRIC_DEFS[def.key] || {};
    const kind = def.kind || "money";
    const values = cmpPlans.map((plan) => cmpMetric(plan, def.key));
    const max = Math.max(0, ...values.map((value) => Math.abs(Number(value) || 0)));
    const refValue = Number(values[cmpRef]) || 0;
    const sumWarn = def.sum && cmpHorizonsDiffer()
        ? `<span class="cmp-metric-warn" title="Plany mają różne horyzonty — suma z całego planu nie jest porównywalna">${iconSvg("warning")}</span>`
        : "";
    const rows = cmpPlans.map((plan, index) => {
        const value = values[index];
        const number = Number(value) || 0;
        const width = max > 0 ? Math.max(1, (Math.abs(number) / max) * 100) : 0;
        const formatted = kind === "multiple"
            ? window.ResultsModel.fmtMultiple(value)
            : `${fmtMoney(value)}${def.unit || ""}`;
        const delta = cmpPlans.length < 2 || index === cmpRef
            ? ""
            : cmpSigned(number - refValue, kind);
        return `<div class="cmp-bar-row${index === cmpRef ? " is-ref" : ""}" style="--accent: ${cmpColor(index)}">
            <span class="cmp-bar-name" title="${escapeHtml(plan.name)}">${escapeHtml(plan.name)}</span>
            <span class="cmp-bar" aria-hidden="true"><span class="cmp-bar-fill" style="width: ${width.toFixed(1)}%"></span></span>
            <span class="cmp-bar-value">${formatted}</span>
            <span class="cmp-bar-delta">${delta}</span>
        </div>`;
    }).join("");
    return `<div class="cmp-metric">
        <div class="ig-head">${tipLabelHtml(meta.label || def.key, meta.tip || "")}${sumWarn}</div>
        <div class="cmp-bars">${rows}</div>
    </div>`;
}

function cmpMetricsHtml() {
    const banner = cmpHorizonsDiffer()
        ? `<div class="banner banner-warn">${iconSvg("warning")}<span>Plany mają różne horyzonty — sumy z całego planu nie są porównywalne. Porównuj kwoty miesięczne.</span></div>`
        : "";
    return cmpSectionHtml({
        accent: "",
        icon: "bolt",
        title: tipLabelHtml("Kluczowe liczby", "Te same wskaźniki co w wynikach planu, obok siebie.\n\nRóżnica przy każdym planie jest liczona względem **planu odniesienia** — zmienisz go na karcie planu. To nie jest ranking: lepszy wynik w jednej liczbie często kosztuje w innej."),
        body: `${banner}<div class="cmp-metrics">${CMP_METRICS.map(cmpMetricHtml).join("")}</div>`,
    });
}

/* ── Wykres w czasie ──────────────────────────────────────────── */

const CMP_CHART_KINDS = {
    budget: {
        label: "Budżet na życie",
        unit: "zł/mies.",
        value: (year) => year.lifestyle_monthly,
        // Przed wypłatami budżetu z planu nie ma — linia zaczyna się od FIRE.
        skip: (year, plan) => {
            const fire = cmpFireAge(plan);
            return fire == null || year.age < fire;
        },
    },
    wealth: {
        label: "Majątek",
        unit: "tys. zł",
        scale: 1000,
        value: (year) => year.private_wealth,
        skip: () => false,
    },
};

function cmpChartSeries(kind) {
    const def = CMP_CHART_KINDS[kind];
    const allAges = cmpPlans.flatMap((plan) => cmpYears(plan).map((year) => year.age));
    if (!allAges.length) return null;
    const minAge = Math.min(...allAges);
    const maxAge = Math.max(...allAges);
    const ages = [];
    for (let age = minAge; age <= maxAge; age += 1) ages.push(age);
    const series = cmpPlans.map((plan) => {
        const byAge = new Map(cmpYears(plan).map((year) => [year.age, year]));
        return ages.map((age) => {
            const year = byAge.get(age);
            if (!year || def.skip(year, plan)) return null;
            return Number(def.value(year)) || 0;
        });
    });
    return { ages, series, def };
}

function cmpLinePath(x, y, values) {
    let path = "";
    let open = false;
    values.forEach((value, index) => {
        if (value == null) {
            open = false;
            return;
        }
        path += `${open ? " L" : " M"} ${x(index).toFixed(2)} ${y(value).toFixed(2)}`;
        open = true;
    });
    return path.trim();
}

function cmpChartSvg(container, data) {
    const width = Math.max(280, Math.round(container.clientWidth || 640));
    const compact = width < 560;
    const height = compact ? 220 : 280;
    const margin = { top: 18, right: 12, bottom: 28, left: compact ? 52 : 60 };
    const plotW = width - margin.left - margin.right;
    const plotH = height - margin.top - margin.bottom;
    const { ages, series, def } = data;
    const scale = def.scale || 1;
    const count = ages.length;
    const maxValue = Math.max(0, ...series.flat().filter((value) => value != null)) / scale;
    const step = cmpNiceStep(Math.max(1, maxValue * 1.08), 5);
    const yMax = Math.max(step, Math.ceil((maxValue * 1.08) / step) * step);
    const x = (index) => margin.left + (count <= 1 ? plotW / 2 : (index / (count - 1)) * plotW);
    const y = (value) => margin.top + plotH - (Math.max(0, value / scale) / yMax) * plotH;

    const label = `${def.label} w czasie, ${cmpPlans.length} ${cmpPlans.length === 1 ? "plan" : "plany"}, wiek ${ages[0]}–${ages[count - 1]}. Strzałki zmieniają wiek odczytu.`;
    let svg = `<svg class="wz-chart-svg cmp-chart-svg" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" tabindex="0" aria-label="${escapeHtml(label)}">`;
    svg += `<rect class="wz-chart-plot-bg" x="${margin.left}" y="${margin.top}" width="${plotW}" height="${plotH}" rx="8"/>`;
    for (let tick = 0; tick * step <= yMax + 0.0001; tick += 1) {
        const value = tick * step;
        const yPos = margin.top + plotH - (value / yMax) * plotH;
        svg += `<line class="wz-chart-grid" x1="${margin.left}" y1="${yPos.toFixed(2)}" x2="${margin.left + plotW}" y2="${yPos.toFixed(2)}"/>`;
        svg += `<text class="wz-chart-axis-text wz-chart-axis-y" x="${margin.left - 8}" y="${yPos.toFixed(2)}" text-anchor="end">${cmpAxisNumber(Number(value.toFixed(2)))}</text>`;
    }
    const span = count > 1 ? ages[count - 1] - ages[0] : 1;
    let ageStep = span <= 12 ? 1 : span <= 24 ? 2 : 5;
    if (compact) ageStep = span <= 12 ? 2 : 10;
    for (let age = Math.ceil(ages[0] / ageStep) * ageStep; age <= ages[count - 1]; age += ageStep) {
        const xPos = x(ages.indexOf(age));
        svg += `<line class="wz-chart-grid-v" x1="${xPos.toFixed(2)}" y1="${margin.top}" x2="${xPos.toFixed(2)}" y2="${margin.top + plotH}"/>`;
        const anchor = xPos < margin.left + 20 ? "start" : xPos > margin.left + plotW - 20 ? "end" : "middle";
        svg += `<text class="wz-chart-axis-text" x="${xPos.toFixed(2)}" y="${height - 8}" text-anchor="${anchor}">${age}</text>`;
    }
    svg += `<text class="wz-chart-unit" x="${margin.left}" y="11">${def.unit}</text>`;
    svg += `<line class="cmp-chart-cursor" x1="0" y1="${margin.top}" x2="0" y2="${margin.top + plotH}"/>`;
    series.forEach((values, index) => {
        svg += `<path class="cmp-chart-line${index === cmpRef ? " is-ref" : ""}" style="--chart-color: ${cmpColor(index)}" d="${cmpLinePath(x, y, values)}"/>`;
    });
    series.forEach((values, index) => {
        svg += `<circle class="cmp-chart-dot" data-series="${index}" r="4" cx="0" cy="0" style="--chart-color: ${cmpColor(index)}"/>`;
    });
    svg += `<rect class="wz-chart-hit" x="${margin.left}" y="${margin.top}" width="${plotW}" height="${plotH}"/>`;
    svg += `</svg>`;
    container.innerHTML = svg;
    return { x, y, margin, plotW, count };
}

function cmpDefaultChartAge(data) {
    // Domyślnie wiek, od którego plan odniesienia wypłaca — tam plany różnią się najbardziej.
    const fire = cmpFireAge(cmpPlans[cmpRef]);
    if (fire != null && data.ages.includes(fire)) return fire;
    return data.ages[Math.floor(data.ages.length / 2)];
}

function cmpUpdateChartReadout(card, data, geom, age) {
    const index = data.ages.indexOf(age);
    if (index === -1) return;
    cmpChartAge = age;
    const svg = card.querySelector(".cmp-chart-svg");
    const cursor = svg?.querySelector(".cmp-chart-cursor");
    const xPos = geom.x(index);
    cursor?.setAttribute("x1", xPos.toFixed(2));
    cursor?.setAttribute("x2", xPos.toFixed(2));
    svg?.querySelectorAll(".cmp-chart-dot").forEach((dot) => {
        const value = data.series[Number(dot.dataset.series)][index];
        dot.classList.toggle("hidden", value == null);
        if (value == null) return;
        dot.setAttribute("cx", xPos.toFixed(2));
        dot.setAttribute("cy", geom.y(value).toFixed(2));
    });
    const ageNode = card.querySelector("[data-cmp-chart-age]");
    if (ageNode) ageNode.textContent = `w wieku ${age} lat`;
    card.querySelectorAll("[data-cmp-legend-value]").forEach((node) => {
        const value = data.series[Number(node.dataset.cmpLegendValue)][index];
        const suffix = data.def === CMP_CHART_KINDS.budget ? "/mies." : "";
        node.textContent = value == null ? "—" : `${fmtMoney(value)}${suffix}`;
    });
}

function cmpRenderChart() {
    const card = document.querySelector("[data-cmp-chart]");
    if (!card) return;
    const box = card.querySelector("[data-cmp-chart-box]");
    const data = cmpChartSeries(cmpChartKind);
    if (!box || !data) return;
    const geom = cmpChartSvg(box, data);
    if (cmpChartAge == null || !data.ages.includes(cmpChartAge)) cmpChartAge = cmpDefaultChartAge(data);
    cmpUpdateChartReadout(card, data, geom, cmpChartAge);
    const svg = box.querySelector(".cmp-chart-svg");
    const ageFromEvent = (event) => {
        const rect = svg.getBoundingClientRect();
        const ratio = rect.width ? (event.clientX - rect.left) / rect.width : 0;
        const viewX = ratio * Number(svg.viewBox.baseVal.width);
        const rel = (viewX - geom.margin.left) / Math.max(1, geom.plotW);
        const index = Math.round(Math.min(1, Math.max(0, rel)) * (geom.count - 1));
        return data.ages[index];
    };
    svg.addEventListener("pointermove", (event) => cmpUpdateChartReadout(card, data, geom, ageFromEvent(event)));
    svg.addEventListener("click", (event) => cmpUpdateChartReadout(card, data, geom, ageFromEvent(event)));
    svg.addEventListener("keydown", (event) => {
        const index = data.ages.indexOf(cmpChartAge);
        let next = null;
        if (event.key === "ArrowRight") next = Math.min(data.ages.length - 1, index + 1);
        else if (event.key === "ArrowLeft") next = Math.max(0, index - 1);
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = data.ages.length - 1;
        if (next == null) return;
        event.preventDefault();
        cmpUpdateChartReadout(card, data, geom, data.ages[next]);
    });
}

function cmpSegmentedHtml(name, options, selected, label) {
    return `<div class="segmented is-sm is-auto" role="group" aria-label="${escapeHtml(label)}">${options.map(([value, text]) => `<button type="button" class="seg-option" data-${name}="${value}" aria-pressed="${value === selected}">${escapeHtml(text)}</button>`).join("")}</div>`;
}

function cmpChartHtml() {
    const legend = cmpPlans.map((plan, index) => `<span class="cmp-legend-item${index === cmpRef ? " is-ref" : ""}" style="--chart-color: ${cmpColor(index)}">
            <span class="cmp-legend-line" aria-hidden="true"></span>
            <span class="cmp-legend-name" title="${escapeHtml(plan.name)}">${escapeHtml(plan.name)}</span>
            <strong class="cmp-legend-value" data-cmp-legend-value="${index}">—</strong>
        </span>`).join("");
    return cmpSectionHtml({
        accent: "is-real",
        icon: "chart",
        title: tipLabelHtml("W czasie", "**Budżet na życie** — ile co miesiąc zostaje na życie w latach wypłat (portfel, ZUS i praca minus zobowiązania).\n\n**Majątek** — suma sald prywatnych kont na koniec roku, przed podatkiem, bez ZUS.\n\nDotknij wykresu, najedź na niego albo użyj strzałek, by odczytać wartości w danym wieku."),
        actions: cmpSegmentedHtml("cmp-chart-kind", [["budget", "Budżet na życie"], ["wealth", "Majątek"]], cmpChartKind, "Co pokazać na wykresie"),
        body: `<div class="wz-chart-card cmp-chart-card" data-cmp-chart>
            <div class="cmp-legend">
                <span class="cmp-legend-age" data-cmp-chart-age></span>
                ${legend}
            </div>
            <div class="wz-chart" data-cmp-chart-box></div>
        </div>`,
    });
}

/* ── Etapy na wspólnej osi ────────────────────────────────────── */

function cmpLanesHtml() {
    const phasesOf = (plan) => [...(plan.result?.projection?.phase_metrics || [])]
        .sort((a, b) => a.start_age - b.start_age);
    const ages = cmpPlans.flatMap((plan) => [
        ...phasesOf(plan).flatMap((phase) => [phase.start_age, phase.end_age]),
        cmpHorizon(plan),
    ]).filter((age) => Number.isFinite(age));
    if (!ages.length) return "";
    const min = Math.min(...ages);
    const max = Math.max(...ages);
    const width = max - min || 1;
    const pct = (age) => ((age - min) / width) * 100;
    const lanes = cmpPlans.map((plan, index) => {
        const segments = phasesOf(plan).map((phase) => {
            const isAccum = phase.cashflow === "contribution";
            const name = phase.key === "partial_fire" ? "Częściowe FIRE" : phase.name;
            const span = pct(phase.end_age) - pct(phase.start_age);
            const amount = phase.monthly > 0 ? `~${fmtMoney(phase.monthly)}/mies.` : "";
            const title = `${name}, ${phase.start_age}–${phase.end_age} r.ż.${amount ? `, ${isAccum ? "wpłaty" : "wypłata netto"} ${amount}` : ""}`;
            return `<div class="cmp-lane-seg ${isAccum ? "is-acc" : "is-real"}" style="left: ${pct(phase.start_age).toFixed(2)}%; width: ${Math.max(1, span).toFixed(2)}%" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}" role="button" tabindex="0">
                ${span >= 14 ? `<span class="wz-tl-name">${escapeHtml(name)}</span>` : ""}
                ${span >= 8 ? `<span class="wz-tl-age">${phase.start_age}–${phase.end_age}</span>` : ""}
            </div>`;
        }).join("");
        const horizon = cmpHorizon(plan);
        const horizonLine = Number.isFinite(horizon)
            ? `<span class="wz-gantt-horizon" style="left: ${pct(horizon).toFixed(2)}%" title="Horyzont planu: ${horizon} r.ż." role="img" aria-label="Horyzont planu: ${horizon} r.ż."></span>`
            : "";
        return `<div class="cmp-lane" style="--accent: ${cmpColor(index)}">
            <span class="cmp-lane-name" title="${escapeHtml(plan.name)}"><span class="cmp-swatch" aria-hidden="true"></span>${escapeHtml(plan.name)}</span>
            <div class="cmp-lane-track">${segments}${horizonLine}</div>
        </div>`;
    }).join("");
    const tickStep = width <= 24 ? 2 : 5;
    const ticks = [];
    for (let age = Math.ceil(min / tickStep) * tickStep; age <= max; age += tickStep) {
        ticks.push(`<span class="cmp-axis-tick${age % 10 ? " is-minor" : ""}" style="left: ${pct(age).toFixed(2)}%">${age}</span>`);
    }
    return cmpSectionHtml({
        accent: "is-accum",
        icon: "calendar",
        title: tipLabelHtml("Etapy w czasie", "Etapy każdego planu na wspólnej osi wieku: akumulacja (wpłaty) i wypłaty. Kreska to horyzont planu.\n\nDotknij etapu albo najedź na niego, aby zobaczyć wiek i kwotę."),
        body: `<div class="cmp-lanes">${lanes}
            <div class="cmp-lane cmp-lane-axis" aria-hidden="true"><span></span><div class="cmp-axis">${ticks.join("")}</div></div>
        </div>
        <p class="cmp-lane-readout" data-cmp-lane-readout aria-live="polite">Dotknij etapu albo najedź na niego, aby zobaczyć wiek i kwotę.</p>`,
    });
}

/* ── Rok po roku ──────────────────────────────────────────────── */

const CMP_TABLE_KINDS = {
    budget: { label: "Budżet na życie", value: (year) => (year.lifestyle_monthly > 0 ? year.lifestyle_monthly : null), suffix: "/mies." },
    wealth: { label: "Majątek", value: (year) => year.private_wealth, suffix: "" },
    tax: { label: "Podatek", value: (year) => year.tax_paid, suffix: "" },
};

function cmpTableHtml() {
    const def = CMP_TABLE_KINDS[cmpTableKind];
    const allAges = cmpPlans.flatMap((plan) => cmpYears(plan).map((year) => year.age));
    if (!allAges.length) return "";
    const min = Math.min(...allAges);
    const max = Math.max(...allAges);
    const ages = [];
    for (let age = min; age <= max; age += 1) {
        if (age === min || age === max || age % cmpTableDensity === 0) ages.push(age);
    }
    const maps = cmpPlans.map((plan) => new Map(cmpYears(plan).map((year) => [year.age, year])));
    const rows = ages.map((age) => {
        const values = maps.map((byAge) => {
            const year = byAge.get(age);
            return year ? def.value(year) : null;
        });
        // Wiek, w którym żaden plan nie ma wartości (np. budżet przed FIRE), pomijamy.
        if (values.every((value) => value == null)) return "";
        const cells = values.map((value, index) => `<td class="amount${index === cmpRef ? " is-ref" : ""}">${value == null ? "—" : `${fmtMoney(value)}${def.suffix}`}</td>`).join("");
        return `<tr><th scope="row">${age}</th>${cells}</tr>`;
    }).join("");
    const controls = `<div class="toolbar cmp-table-toolbar">
        <div class="toolbar-left">${cmpSegmentedHtml("cmp-table-kind", Object.entries(CMP_TABLE_KINDS).map(([key, item]) => [key, item.label]), cmpTableKind, "Wartość w tabeli")}</div>
        <div class="toolbar-right density-control">
            <label class="dim" for="cmpDensity">Wiersze</label>
            <select class="select" id="cmpDensity">
                ${[1, 5, 10].map((n) => `<option value="${n}"${n === cmpTableDensity ? " selected" : ""}>${n === 1 ? "co roku" : `co ${n} lat`}</option>`).join("")}
            </select>
        </div>
    </div>`;
    return cmpSectionHtml({
        accent: "is-event",
        icon: "list",
        title: tipLabelHtml("Rok po roku", "Wartości planów na koniec każdego roku, w tym samym wieku.\n\n**Majątek** to suma sald prywatnych kont przed podatkiem, bez ZUS. „—” znaczy, że plan w tym wieku już się skończył albo jeszcze nie wypłaca."),
        body: `${controls}<div class="table-wrap cmp-table-wrap"><table class="cmp-table">
            <thead><tr><th scope="col">Wiek</th>${cmpPlanHeadCells()}</tr></thead>
            <tbody>${rows}</tbody>
        </table></div>`,
    });
}

/* ── Szkielet ─────────────────────────────────────────────────── */

function cmpSectionHtml({ accent, icon, title, body, actions = "" }) {
    return `<section class="wz-result-card accent-card ${accent}">
        <div class="wz-section-head">
            <h3 class="wz-section-title title-with-badge"><span class="icon-badge is-lg" aria-hidden="true">${iconSvg(icon)}</span>${title}</h3>
            ${actions}
        </div>
        ${body}
    </section>`;
}

function cmpRender() {
    const has = cmpPlans.length > 0;
    if (cmpRef >= cmpPlans.length) cmpRef = 0;
    show("cmpEmptyState", !has);
    show("cmpResults", has);
    show("cmpClearBtn", has);
    cmpRefreshSourceButtons();
    const root = $("cmpResults");
    if (!root) return;
    if (!has) {
        root.innerHTML = "";
        return;
    }
    root.innerHTML = `<section class="cmp-plans" style="--cmp-cols: ${cmpPlans.length}" aria-label="Porównywane plany">${cmpPlans.map(cmpPlanCardHtml).join("")}</section>
        ${cmpDiffHtml()}
        ${cmpMetricsHtml()}
        ${cmpChartHtml()}
        ${cmpLanesHtml()}
        ${cmpTableHtml()}`;
    cmpRenderChart();
    if (typeof initTipAnchoring === "function") initTipAnchoring();
}

function cmpOpenInSimulator(plan) {
    localStorage.setItem(
        WIZARD_DRAFT_KEY,
        JSON.stringify({
            version: WIZARD_DRAFT_VERSION,
            input: plan.input,
            scenario: cmpScenarioKey(plan.scenario),
            source: "compare",
        })
    );
    window.location.href = "/sim?wizard=1";
}

function cmpShowLaneDetail(target) {
    const seg = target?.closest?.(".cmp-lane-seg");
    const out = document.querySelector("[data-cmp-lane-readout]");
    if (!seg || !out) return;
    out.textContent = seg.getAttribute("aria-label") || "";
}

function cmpOnClick(event) {
    const target = event.target;
    const remove = target.closest("[data-cmp-remove]");
    if (remove) {
        const index = Number(remove.dataset.cmpRemove);
        cmpPlans.splice(index, 1);
        if (cmpRef === index) cmpRef = 0;
        else if (cmpRef > index) cmpRef -= 1;
        cmpSave();
        cmpRender();
        return;
    }
    const ref = target.closest("[data-cmp-ref]");
    if (ref) {
        cmpRef = Number(ref.dataset.cmpRef);
        cmpSave();
        cmpRender();
        return;
    }
    const open = target.closest("[data-cmp-open]");
    if (open) {
        cmpOpenInSimulator(cmpPlans[Number(open.dataset.cmpOpen)]);
        return;
    }
    const chartKind = target.closest("[data-cmp-chart-kind]");
    if (chartKind) {
        cmpChartKind = chartKind.dataset.cmpChartKind;
        cmpRender();
        return;
    }
    const tableKind = target.closest("[data-cmp-table-kind]");
    if (tableKind) {
        cmpTableKind = tableKind.dataset.cmpTableKind;
        cmpRender();
    }
}

async function cmpRestore() {
    const stored = cmpReadJson(COMPARE_KEY);
    if (Number(stored?.version) !== COMPARE_VERSION || !Array.isArray(stored?.items) || !stored.items.length) {
        localStorage.removeItem(COMPARE_KEY);
        cmpRender();
        return;
    }
    try {
        cmpPlans = await cmpEvaluate(stored.items.slice(0, CMP_MAX_PLANS));
        cmpRef = Math.min(Number(stored.ref) || 0, cmpPlans.length - 1);
    } catch (err) {
        cmpPlans = [];
        localStorage.removeItem(COMPARE_KEY);
        cmpShowError(`Nie udało się odtworzyć porównania: ${err.message}`);
    }
    cmpRender();
}

document.addEventListener("DOMContentLoaded", () => {
    const input = $("cmpJsonInput");
    input?.addEventListener("change", async (event) => {
        await cmpHandleFiles(event.target.files);
        input.value = "";
    });
    $("cmpClearBtn")?.addEventListener("click", () => {
        cmpPlans = [];
        cmpRef = 0;
        show("errorMsg", false);
        cmpSave();
        cmpRender();
    });
    document.querySelectorAll("[data-cmp-add]").forEach((button) => {
        button.addEventListener("click", () => {
            const item = button.dataset.cmpAdd === "wizard" ? cmpWizardSource() : cmpSimulatorSource();
            if (item) cmpAdd([item]);
        });
    });
    const results = $("cmpResults");
    results?.addEventListener("click", cmpOnClick);
    results?.addEventListener("click", (event) => cmpShowLaneDetail(event.target));
    results?.addEventListener("focusin", (event) => cmpShowLaneDetail(event.target));
    results?.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const seg = event.target.closest?.(".cmp-lane-seg");
        if (!seg) return;
        event.preventDefault();
        cmpShowLaneDetail(seg);
    });
    results?.addEventListener("change", (event) => {
        if (event.target.id === "cmpDensity") {
            cmpTableDensity = Number(event.target.value) || 5;
            cmpRender();
        }
    });
    const drop = $("cmpEmptyState");
    drop?.addEventListener("dragover", (event) => {
        event.preventDefault();
        drop.classList.add("is-dragover");
    });
    drop?.addEventListener("dragleave", () => drop.classList.remove("is-dragover"));
    drop?.addEventListener("drop", async (event) => {
        event.preventDefault();
        drop.classList.remove("is-dragover");
        await cmpHandleFiles(event.dataTransfer?.files);
    });
    let resizeTimer = null;
    window.addEventListener("resize", () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(cmpRenderChart, 150);
    });
    cmpRestore();
});
