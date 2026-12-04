// results-metrics.js — wspólna siatka metryk wyników.

(function () {
    function metricHtml(metric) {
        const classes = [
            "metric",
            metric.tone ? `is-${metric.tone}` : "",
            metric.answer ? "is-answer" : "",
        ]
            .filter(Boolean)
            .join(" ");
        const label = metric.tip
            ? window.tipLabelHtml(metric.label, metric.tip)
            : window.escapeHtml(metric.label);
        const title = !metric.tip && metric.title
            ? ` title="${window.escapeHtml(metric.title)}"`
            : "";
        const note = metric.note
            ? `<span class="metric-note">${window.escapeHtml(metric.note)}</span>`
            : "";
        return `<div class="${classes}"${title}>
            <span class="metric-label">${label}</span>
            <span class="metric-value">${metric.formatted}${note}</span>
            ${metric.viz || ""}
        </div>`;
    }

    function pctText(value) {
        return `${Math.round(value).toLocaleString("pl-PL")}%`;
    }

    // Skąd pochodzą wypłaty: portfel i ZUS. Tylko proporcja gotowych sum
    // z backendu — front niczego tu nie liczy od nowa.
    function sourcesViz(summary) {
        const portfolio = Math.max(0, Number(summary?.total_withdrawn_private) || 0);
        const zus = Math.max(0, Number(summary?.total_withdrawn_zus) || 0);
        const total = portfolio + zus;
        if (total <= 0 || zus <= 0.5 || portfolio <= 0.5) return "";
        const share = (portfolio / total) * 100;
        const text = `Wypłaty: z portfela ${pctText(share)}, z ZUS ${pctText(100 - share)}`;
        return `<div class="metric-viz" role="img" aria-label="${window.escapeHtml(text)}">
            <span class="metric-bar">
                <span class="metric-bar-part is-portfolio" style="width:${share.toFixed(2)}%"></span>
                <span class="metric-bar-part is-zus" style="width:${(100 - share).toFixed(2)}%"></span>
            </span>
            <span class="metric-viz-legend" aria-hidden="true">
                <span><span class="metric-key is-portfolio"></span>portfel ${pctText(share)}</span>
                <span><span class="metric-key is-zus"></span>ZUS ${pctText(100 - share)}</span>
            </span>
        </div>`;
    }

    // Ile z wypłacanych pieniędzy zostaje na rękę (efektywność podatkowa).
    function netShareViz(summary) {
        const efficiency = Number(summary?.tax_efficiency);
        if (!Number.isFinite(efficiency) || efficiency <= 0) return "";
        const share = Math.min(100, efficiency);
        const text = `Na rękę zostaje ${pctText(share)} wypłat`;
        return `<div class="metric-viz" role="img" aria-label="${window.escapeHtml(text)}">
            <span class="metric-bar">
                <span class="metric-bar-part is-net" style="width:${share.toFixed(2)}%"></span>
            </span>
            <span class="metric-viz-legend" aria-hidden="true"><span>${window.escapeHtml(text)}</span></span>
        </div>`;
    }

    const VIZ = { avgMonthly: sourcesViz, taxAndHealth: netShareViz };

    // Kafle kluczowych liczb: wspólne dla Asystenta i Symulatora. `summary`
    // to ResultSummary wybranego wariantu; z niego biorą się infografiki.
    function tilesHtml(metrics, summary) {
        const tiles = (metrics || []).map((metric) => {
            const viz = VIZ[metric.key]?.(summary) || "";
            return metricHtml(viz ? { ...metric, viz } : metric);
        });
        return `<div class="metric-grid is-wide is-tiles">${tiles.join("")}</div>`;
    }

    function render(container, metrics, options = {}) {
        if (!container) return;
        container.classList.add("metric-grid");
        if (options.wide) container.classList.add("is-wide");
        if (options.className) container.classList.add(options.className);
        container.innerHTML = (metrics || []).map(metricHtml).join("");
    }

    function html(metrics, options = {}) {
        const classes = [
            "metric-grid",
            options.wide ? "is-wide" : "",
            options.className || "",
        ]
            .filter(Boolean)
            .join(" ");
        return `<div class="${classes}">${(metrics || []).map(metricHtml).join("")}</div>`;
    }

    window.ResultsMetrics = { metricHtml, render, html, tilesHtml };
})();
