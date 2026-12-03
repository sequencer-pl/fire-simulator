// results-metrics.js — wspólna siatka metryk wyników.

(function () {
    function metricHtml(metric) {
        const classes = ["metric", metric.tone ? `is-${metric.tone}` : ""]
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
        </div>`;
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

    // Tabela porównawcza: wiersze to metryki, kolumny to warianty (scenariusze).
    // columns: [{ key, label, icon, selected, warn }]
    // rows: [{ label, tip, values: { [key]: { formatted, tone } } }]
    function compareHtml(columns, rows) {
        const head = columns.map((column) => {
            const classes = ["amount", column.selected ? "is-selected" : ""].filter(Boolean).join(" ");
            const warn = column.warn ? window.iconSvg("warning", "wz-compare-warn") : "";
            return `<th class="${classes}" scope="col" data-col="${window.escapeHtml(column.key)}">
                <span class="wz-compare-head">${column.icon || ""}${window.escapeHtml(column.label)}${warn}</span>
            </th>`;
        }).join("");
        const body = rows.map((row) => {
            const label = row.tip
                ? window.tipLabelHtml(row.label, row.tip)
                : window.escapeHtml(row.label);
            const cells = columns.map((column) => {
                const cell = row.values[column.key] || { formatted: "—" };
                const classes = [
                    "amount",
                    column.selected ? "is-selected" : "",
                    cell.tone ? `is-${cell.tone}` : "",
                ].filter(Boolean).join(" ");
                return `<td class="${classes}" data-col="${window.escapeHtml(column.key)}">${cell.formatted}</td>`;
            }).join("");
            return `<tr><td class="wz-compare-label">${label}</td>${cells}</tr>`;
        }).join("");
        return `<div class="table-wrap"><table class="wz-compare-table">
            <thead><tr><th class="wz-compare-label" scope="col"><span class="visually-hidden">Metryka</span></th>${head}</tr></thead>
            <tbody>${body}</tbody>
        </table></div>`;
    }

    window.ResultsMetrics = { metricHtml, render, html, compareHtml };
})();
