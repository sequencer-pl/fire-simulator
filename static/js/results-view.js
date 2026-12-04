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
        const scenariosHtml = scenarios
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
            <section class="wz-result-card" data-results-section="metrics">
                <h3 class="wz-section-title" data-results-numbers-title>Kluczowe liczby</h3>
                ${numbersHtml}
                <div id="wzFacts" class="wz-fact-row" data-results-facts></div>
                <div class="wz-notes hidden" data-results-notes>
                    <h4 class="wz-plan-subhead">${tip("Na co uważać", "Skutki planu, które warto znać, choć nie podważają wyniku — np. podatek od wypłaty z IKE przed {cfg:accounts.ike.min_withdrawal_age}. rokiem życia.")}</h4>
                    <div data-results-notes-list></div>
                </div>
            </section>
            <section class="wz-result-card" data-results-section="plan-time">
                <h3 class="wz-section-title">
                    ${tip("Twój plan w czasie", "Górna oś to etapy życia. Pasek kont pokazuje, na które konta wpłacasz i z których wypłacasz w danym wieku.\n\nKliknij etap albo pasek, aby zobaczyć szczegóły.")}
                </h3>
                <div data-results-plan-time></div>
                <div class="wz-gantt-tip hidden" id="wzGanttTip" role="tooltip">
                    <button type="button" class="wz-gantt-tip-close" id="wzGanttTipClose" aria-label="Zamknij podpowiedź">×</button>
                    <div id="wzGanttTipBody"></div>
                </div>
            </section>
            <section class="wz-result-card" data-results-section="charts">
                <div class="wz-section-head">
                    <h3 class="wz-section-title">Wykresy</h3>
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
            <section class="wz-result-card" data-results-section="year-table">
                <h3 class="wz-section-title">
                    ${tip("Rok po roku", "**Majątek** to suma sald prywatnych kont na koniec roku, przed podatkiem, bez ZUS i OFE. ZUS ma osobną kolumnę.\n\nMajątek końcowy netto w kluczowych liczbach to wartość po podatku, gdyby na koniec wypłacić wszystko.\n\nWiersz po horyzoncie pokazuje już tylko ZUS — prywatnego majątku plan dalej nie liczy.")}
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

    window.ResultsView = { mount, shellHtml, section, role };
})();
