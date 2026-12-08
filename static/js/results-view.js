// results-view.js — wspólny szkielet ekranu wyników.
// Tworzy identyczne karty i kontenery dla Asystenta i Symulatora.
// Moduły results-* wypełniają poszczególne sekcje.

(function () {
    function esc(value) {
        return window.escapeHtml ? window.escapeHtml(value) : String(value ?? "");
    }

    function tip(title, text) {
        if (typeof window.tipLabelHtml === "function") {
            return window.tipLabelHtml(title, text);
        }
        return esc(title);
    }

    // Odznaka ikony przed tytułem sekcji wyników (wspólny sznyt z krokami).
    function badge(icon) {
        const svg = typeof window.iconSvg === "function" ? window.iconSvg(icon) : "";
        return `<span class="icon-badge is-lg" aria-hidden="true">${svg}</span>`;
    }

    // Scenariusze rynkowe — nazwy ze słowniczka (DESIGN §7).
    const SCENARIOS = [
        { key: "conservative", label: "Bessa", icon: "rain" },
        { key: "base", label: "Realne", icon: "cloudSun" },
        { key: "optimistic", label: "Hossa", icon: "sun" },
    ];

    function scenarioLabel(key) {
        return SCENARIOS.find((item) => item.key === key)?.label || key;
    }

    function scenarioIcon(key) {
        return SCENARIOS.find((item) => item.key === key)?.icon || "cloudSun";
    }

    function pickHtml(attrs, icon, label, selected, extra = "") {
        const svg = typeof window.iconSvg === "function" ? window.iconSvg(icon) : "";
        return `<button type="button" class="wz-pick${selected ? " is-selected" : ""}" ${attrs} aria-pressed="${selected}">
        ${svg}<span class="wz-pick-label">${esc(label)}</span>${extra}
    </button>`;
    }

    function warnBadge(title) {
        const svg = typeof window.iconSvg === "function" ? window.iconSvg("warning") : "";
        return `<span class="wz-pick-warn" title="${esc(title)}">${svg}</span>`;
    }

    // Pasek wyboru nad wynikiem: scenariusz rynkowy i test krachu, bez liczb.
    // options: selected, crashMode, crash ({depth, recovery_years}),
    // scenarioTip, keys, warn (klucze z ostrzeżeniem), crashWarn.
    function picksHtml(options = {}) {
        const keys = options.keys || SCENARIOS.map((item) => item.key);
        const warn = new Set(options.warn || []);
        const scenarioButtons = SCENARIOS.filter((item) => keys.includes(item.key)).map((item) => pickHtml(
            `data-scenario="${item.key}"`,
            item.icon,
            item.label,
            item.key === options.selected,
            warn.has(item.key) ? warnBadge("Plan nieosiągalny w tym scenariuszu") : ""
        )).join("");
        const crash = options.crash || {};
        const depth = Math.round((crash.depth ?? 0) * 100);
        const crashMode = Boolean(options.crashMode);
        const crashButtons = pickHtml('data-crash-mode="off"', "steady", "Bez krachu", !crashMode)
            + pickHtml(
                'data-crash-mode="on"',
                "crash",
                `Krach −${depth}%`,
                crashMode,
                options.crashWarn ? warnBadge("Plan nieosiągalny z krachem") : ""
            );
        const crashTip = `Ten sam plan, ale w pierwszym roku FIRE akcje i fundusze tracą **${depth}%** `
            + `(krypto więcej), a przez ${crash.recovery_years ?? "—"} lat odrabiają stratę.\n\n`
            + "Średni zwrot się nie zmienia, tylko kolejność: wypłaty w dołku sprzedają tanio. "
            + "Lokaty, obligacje, oszczędnościowe IKE/IKZE/OIPE i ZUS nie tracą.\n\n"
            + "Głębokość i czas odrabiania zmienisz w Konfiguracji.";
        return `<div class="wz-picks">
        <div class="wz-pick-group" role="group" aria-label="Scenariusz rynkowy">
            <span class="wz-pick-title">${tip("Scenariusz rynkowy", options.scenarioTip || "")}</span>
            <div class="wz-pick-row">${scenarioButtons}</div>
        </div>
        <div class="wz-pick-group wz-crash-test" role="group" aria-label="Test krachu">
            <span class="wz-pick-title">${tip("Test krachu", crashTip)}</span>
            <div class="wz-pick-row">${crashButtons}</div>
        </div>
    </div>`;
    }

    // Chip wariantu nad kaflami kluczowych liczb.
    function variantChipHtml(scenario, crashMode) {
        const icon = typeof window.iconSvg === "function"
            ? window.iconSvg(crashMode ? "crash" : scenarioIcon(scenario))
            : "";
        const label = `${scenarioLabel(scenario)}${crashMode ? " · krach" : ""}`;
        return `<div class="wz-metrics-variant"><span class="chip">${icon}${esc(label)}</span></div>`;
    }

    function chartCard(kind, title) {
        const containerId = kind === "withdrawals" ? "wzWithdrawalsChart" : "wzCapitalChart";
        const legendId = kind === "withdrawals" ? "wzWithdrawalsLegend" : "wzCapitalLegend";
        const titleId = kind === "withdrawals" ? "wzWithdrawalsTitle" : "wzCapitalTitle";
        const titleHtml = kind === "withdrawals"
            ? tip(
                title,
                "Wypłaty na rękę z kont i ZUS, rok po roku.\n\nZobowiązania są pod wykresami, jako koszt, a nie źródło pieniędzy. Szczegóły każdego roku znajdziesz w tabeli „Rok po roku”."
            )
            : esc(title);
        return `<section class="wz-chart-card" data-results-chart-card="${kind}" aria-labelledby="${titleId}">
            <div class="wz-chart-head">
                <h4 class="wz-plan-subhead" id="${titleId}">${titleHtml}</h4>
                <div class="wz-chart-legend" id="${legendId}" data-results-legend="${kind}"></div>
            </div>
            <div class="wz-chart" id="${containerId}" data-results-chart="${kind}"></div>
        </section>`;
    }

    function shellHtml(options = {}) {
        // scenarios: Asystent — pasek wyboru warunków rynkowych nad odpowiedzią
        // i tabela liczb dla trzech scenariuszy zamiast siatki metryk.
        const scenarios = Boolean(options.scenarios);
        const picks = Boolean(options.picks);
        const scenariosHtml = scenarios || picks
            ? `<section class="wz-result-card" id="wzScenariosSection" data-results-section="scenarios">
                    <div id="wzScenariosBox" data-results-scenarios></div>
                </section>`
            : "";
        const numbersHtml = scenarios
            ? '<div id="wzMetrics" class="wz-compare" data-results-compare></div>'
            : '<div id="wzMetrics" class="wz-compare" data-results-metrics></div>';
        return `<div class="wz-result" data-results-root>
            ${scenariosHtml}
            <section class="wz-result-card" data-results-section="hero">
                <div id="wzHeroAnswer" data-results-hero></div>
                <div id="wzPlanWhy" class="hidden" data-results-why></div>
                <div id="wzWarnings" class="wz-warnings" data-results-warnings aria-live="polite"></div>
            </section>
            <section class="wz-result-card accent-card" data-results-section="metrics">
                <h3 class="wz-section-title title-with-badge" data-results-numbers-title>${badge("bolt")}<span>Kluczowe liczby</span></h3>
                ${numbersHtml}
                <div id="wzFacts" class="wz-fact-row" data-results-facts></div>
                <div class="wz-notes hidden" data-results-notes>
                    <h4 class="wz-plan-subhead">${tip("Na co uważać", "Skutki planu, które warto znać, choć nie podważają wyniku — np. podatek od wypłaty z IKE przed {cfg:accounts.ike.min_withdrawal_age}. rokiem życia.")}</h4>
                    <div data-results-notes-list></div>
                </div>
            </section>
            <section class="wz-result-card accent-card is-accum" data-results-section="plan-time">
                <h3 class="wz-section-title title-with-badge">
                    ${badge("calendar")}${tip("Twój plan w czasie", "Górna oś to etapy życia. Pasek kont pokazuje, na które konta wpłacasz i z których wypłacasz w danym wieku.\n\nKliknij etap albo pasek, aby zobaczyć szczegóły.")}
                </h3>
                <div data-results-plan-time></div>
                <div class="wz-gantt-tip hidden" id="wzGanttTip" role="tooltip">
                    <button type="button" class="wz-gantt-tip-close" id="wzGanttTipClose" aria-label="Zamknij podpowiedź">×</button>
                    <div id="wzGanttTipBody"></div>
                </div>
            </section>
            <section class="wz-result-card accent-card is-real" data-results-section="charts">
                <div class="wz-section-head">
                    <h3 class="wz-section-title title-with-badge">${badge("chart")}<span>Wykresy</span></h3>
                    <button type="button" class="pill-toggle hidden" id="wzChartMilestonesToggle" aria-pressed="true">
                        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>
                        <span id="wzChartMilestonesToggleLabel">Ukryj kamienie milowe</span>
                    </button>
                </div>
                <div class="wz-charts-wrap" id="wzChartsWrap" data-results-charts>
                    ${chartCard("withdrawals", "Wypłaty netto w czasie")}
                    ${chartCard("capital", "Kapitał prywatny FIRE")}
                </div>
                <div id="wzObligationsCosts" class="wz-costs-card hidden" data-results-costs></div>
                <div class="wz-gantt-tip hidden" id="wzChartTip" role="tooltip">
                    <button type="button" class="wz-gantt-tip-close" id="wzChartTipClose" aria-label="Zamknij podpowiedź">×</button>
                    <div id="wzChartTipBody"></div>
                </div>
                <div class="wz-gantt-tip wz-chart-milestone-tip hidden" id="wzChartMilestoneTip" role="tooltip">
                    <button type="button" class="wz-gantt-tip-close" id="wzChartMilestoneTipClose" aria-label="Zamknij opis kamienia milowego">×</button>
                    <div id="wzChartMilestoneTipBody"></div>
                </div>
            </section>
            <section class="wz-result-card accent-card is-event" data-results-section="year-table">
                <h3 class="wz-section-title title-with-badge">
                    ${badge("list")}${tip("Rok po roku", "**Majątek** to suma sald prywatnych kont na koniec roku, przed podatkiem, bez ZUS i OFE. ZUS ma osobną kolumnę.\n\nMajątek „na koniec” w kluczowych liczbach jest już po podatku od wypłaty wszystkiego.\n\nWiersz po horyzoncie pokazuje już tylko ZUS — prywatnego majątku plan dalej nie liczy.")}
                </h3>
                <div id="wzYearTable" data-results-year-table></div>
            </section>
        </div>`;
    }

    function mount(container, options = {}) {
        if (!container) return null;
        container.innerHTML = shellHtml(options);
        return container.querySelector("[data-results-root]");
    }

    function section(root, name) {
        return root?.querySelector(`[data-results-section="${name}"]`) || null;
    }

    function role(root, name) {
        return root?.querySelector(`[data-results-${name}]`) || null;
    }

    window.ResultsView = {
        mount,
        shellHtml,
        section,
        role,
        picksHtml,
        variantChipHtml,
        scenarioLabel,
        scenarioIcon,
        SCENARIOS,
    };
})();
