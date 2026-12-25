// results-metrics.js — Kluczowe liczby jako infografika.
// Wspólne dla Asystenta i Symulatora. Wszystkie wartości pochodzą z gotowego
// ResultSummary i wykresu z API; front tylko je rysuje, niczego nie przelicza.

(function () {
    const SVG_NS = 'xmlns="http://www.w3.org/2000/svg"';
    // Kwoty poniżej tej wartości w majątku końcowym to szum zaokrągleń
    // wieloletniego planu, nie realny zapas.
    const NEAR_ZERO = 1000;

    const esc = (value) => window.escapeHtml(String(value ?? ""));
    const num = (value) => window.ResultsModel.asNumber(value);
    const money = (value) => window.ResultsModel.fmtMoney(value);
    const compact = (value) => `${window.ResultsModel.fmtMoneyCompact(value)} zł`;
    const accountLabel = (account) => window.accountDisplayLabel?.(account) || account;
    // Duża liczba: miliony z dwoma miejscami, żeby „1 mln” nie zjadał różnic.
    function bigMoney(value) {
        const number = num(value);
        if (number == null || Math.abs(number) < 1_000_000) return compact(value);
        return `${(number / 1_000_000).toLocaleString("pl-PL", { maximumFractionDigits: 2 })} mln zł`;
    }
    const pct = (value) => `${Math.round(value).toLocaleString("pl-PL")}%`;
    const clampPct = (value) => Math.max(0, Math.min(100, value)).toFixed(2);

    function labelHtml(label, tip) {
        return tip ? window.tipLabelHtml(label, tip) : esc(label);
    }

    function tileHtml({ kind, icon, label, tip, body }) {
        return `<article class="ig-tile is-${kind}">
            <header class="ig-head">
                <span class="icon-badge" aria-hidden="true">${window.iconSvg(icon)}</span>
                <span class="ig-label">${labelHtml(label, tip)}</span>
            </header>
            ${body}
        </article>`;
    }

    function bigHtml(value, unit = "") {
        const unitHtml = unit ? `<span class="ig-unit">${esc(unit)}</span>` : "";
        return `<div class="ig-big">${esc(value)}${unitHtml}</div>`;
    }

    function amount(value) {
        return Math.round(value).toLocaleString("pl-PL");
    }

    const isZusKey = (key) => key === "zus" || key.startsWith("zus:");

    // Wypłaty netto rok po roku z danych wykresu: portfel i ZUS osobno,
    // od pierwszej wypłaty do końca horyzontu.
    function payoutSeries(projection, summary) {
        const chart = projection?.chart;
        const ages = chart?.ages || [];
        const series = chart?.withdrawals_net || {};
        const endAge = num(summary.end_age);
        const rows = ages.map((age, index) => {
            let portfolio = 0;
            let zus = 0;
            Object.entries(series).forEach(([key, values]) => {
                const value = Math.max(0, Number(values?.[index]) || 0);
                if (isZusKey(key)) zus += value;
                else portfolio += value;
            });
            return { age, portfolio, zus };
        }).filter((row) => endAge == null || row.age <= endAge);
        const first = rows.findIndex((row) => row.portfolio + row.zus > 0.5);
        return first < 0 ? [] : rows.slice(first);
    }

    function columnsHtml(rows) {
        const max = Math.max(...rows.map((row) => row.portfolio + row.zus));
        if (rows.length < 2 || !(max > 0)) return "";
        const h = (value) => clampPct((value / max) * 100);
        const hasZus = rows.some((row) => row.zus > 0.5);
        const zusFrom = rows.find((row) => row.zus > 0.5)?.age;
        const columns = rows.map((row) => `<span class="ig-col">
                <span class="ig-col-part is-zus" style="height:${h(row.zus)}%"></span>
                <span class="ig-col-part is-out" style="height:${h(row.portfolio)}%"></span>
            </span>`).join("");
        const aria = hasZus
            ? `Wypłaty rok po roku od ${rows[0].age} do ${rows[rows.length - 1].age} lat; ZUS od ${zusFrom} lat`
            : `Wypłaty rok po roku od ${rows[0].age} do ${rows[rows.length - 1].age} lat, tylko z portfela`;
        return `<div class="ig-columns-wrap">
            <div class="ig-columns" role="img" aria-label="${esc(aria)}">${columns}</div>
            <div class="ig-spark-axis" aria-hidden="true">
                <span>${rows[0].age} lat</span>
                ${hasZus ? `<span class="ig-legend"><span><i class="ig-key is-out"></i>portfel</span><span><i class="ig-key is-zus"></i>ZUS</span></span>` : ""}
                <span>${rows[rows.length - 1].age} lat</span>
            </div>
        </div>`;
    }

    // Budżet na życie: średnia, rozpiętość i wypłaty rok po roku.
    function budgetTile(summary, projection) {
        const avg = num(summary.avg_monthly);
        const min = num(summary.min_monthly);
        const max = num(summary.max_monthly) ?? avg;
        if (avg == null || min == null || !(max > 0)) return "";
        const steady = max - Math.max(0, min) < max * 0.02;
        const years = Number(summary.payout_years) || 0;
        const range = steady
            ? "stały w całym planie"
            : `od ${money(min)} do ${money(max)}`;
        const sub = years ? `średnio przez ${years} lat wypłat · ${range}` : range;
        return tileHtml({
            kind: "budget",
            icon: "target",
            label: "Średni budżet na życie",
            tip: window.ResultsModel.METRIC_DEFS.avgMonthly.tip
                + "\n\nSłupki to wypłaty na rękę rok po roku: z portfela i z ZUS, przed odjęciem zobowiązań.",
            body: `${bigHtml(amount(avg), " zł/mies.")}
                <div class="ig-sub">${esc(sub)}</div>
                ${columnsHtml(payoutSeries(projection, summary))}`,
        });
    }

    // Wpłaty a wypłaty: ile na rękę daje portfel na każdą wpłaconą złotówkę.
    function balanceTile(summary) {
        const initial = Math.max(0, num(summary.initial_capital) || 0);
        const contributions = Math.max(0, num(summary.total_user_contributions) || 0);
        const invested = initial + contributions;
        const withdrawn = Math.max(0, num(summary.total_withdrawn_private) || 0);
        const left = Math.max(0, num(summary.final_wealth_net) || 0);
        const multiple = num(summary.private_multiple);
        if (!(invested > 0) || multiple == null) return "";
        const out = withdrawn + left;
        const scale = Math.max(invested, out);
        const w = (value) => clampPct((value / scale) * 100);
        const outParts = [`<span class="ig-bar-part is-out" style="width:${w(withdrawn)}%"></span>`];
        if (left >= NEAR_ZERO) {
            outParts.push(`<span class="ig-bar-part is-left" style="width:${w(left)}%"></span>`);
        }
        const leftNote = left >= NEAR_ZERO ? ` (w tym ${compact(left)} na koniec)` : "";
        return tileHtml({
            kind: "balance",
            icon: "scale",
            label: "Wpłaty a wypłaty",
            tip: "Ile na rękę daje Twój portfel na każdą wpłaconą złotówkę.\n\nPorównujemy kapitał startowy i wpłaty własne z wypłatami netto z portfela i majątkiem końcowym netto. Kwoty są w dzisiejszych pieniądzach. ZUS nie jest tu liczony, a dopłaty pracodawcy i państwa do PPK oraz ulga IKZE zwiększają wynik.",
            body: `<div class="ig-multiple">
                    ${bigHtml(window.ResultsModel.fmtMultiple(multiple))}
                    <div class="ig-sub">na rękę z każdej wpłaconej złotówki</div>
                </div>
                <div class="ig-bars" role="img" aria-label="${esc(`Wpłacasz ${compact(invested)}, wypłacasz z portfela ${compact(out)}${leftNote}`)}">
                    <div class="ig-bar-row">
                        <span class="ig-bar-label">Wpłacasz</span>
                        <span class="ig-bar">
                            <span class="ig-bar-part is-initial" style="width:${w(initial)}%"></span>
                            <span class="ig-bar-part is-in" style="width:${w(contributions)}%"></span>
                        </span>
                        <span class="ig-bar-value">${esc(compact(invested))}</span>
                    </div>
                    <div class="ig-bar-row">
                        <span class="ig-bar-label">Wypłacasz</span>
                        <span class="ig-bar">${outParts.join("")}</span>
                        <span class="ig-bar-value">${esc(compact(out))}</span>
                    </div>
                </div>
                <div class="ig-legend" aria-hidden="true">
                    ${initial > 0 ? '<span><i class="ig-key is-initial"></i>kapitał startowy</span>' : ""}
                    <span><i class="ig-key is-in"></i>wpłaty</span>
                    <span><i class="ig-key is-out"></i>wypłaty z portfela</span>
                    ${left >= NEAR_ZERO ? '<span><i class="ig-key is-left"></i>zostaje na koniec</span>' : ""}
                </div>`,
        });
    }

    function ringHtml(share, kind, center, caption, aria) {
        const value = clampPct(share);
        return `<div class="ig-ring is-${kind}" role="img" aria-label="${esc(aria)}">
            <svg ${SVG_NS} viewBox="0 0 42 42" aria-hidden="true">
                <circle class="ig-ring-track" cx="21" cy="21" r="15.9155"></circle>
                <circle class="ig-ring-value" cx="21" cy="21" r="15.9155"
                    pathLength="100" stroke-dasharray="${value} 100"></circle>
            </svg>
            <span class="ig-ring-center">
                <strong>${esc(center)}</strong>
                <span>${esc(caption)}</span>
            </span>
        </div>`;
    }

    // Skąd wypłaty: portfel kontra ZUS w całym planie.
    function sourcesTile(summary) {
        const portfolio = Math.max(0, num(summary.total_withdrawn_private) || 0);
        const zus = Math.max(0, num(summary.total_withdrawn_zus) || 0);
        const total = portfolio + zus;
        if (!(portfolio > 0.5) || !(zus > 0.5)) return "";
        const share = (portfolio / total) * 100;
        const zusMonthly = num(summary.zus_monthly);
        const zusNote = zusMonthly > 0 ? `<span class="ig-dim">${esc(money(zusMonthly))}/mies.</span>` : "";
        return tileHtml({
            kind: "sources",
            icon: "arrows",
            label: "Skąd wypłaty",
            tip: "Suma wypłat na rękę w całym planie: z Twojego portfela (konta prywatne) i z emerytury ZUS. Kwota ZUS pod legendą to miesięczna emerytura na koniec planu.",
            body: `<div class="ig-split">
                    ${ringHtml(share, "sources", pct(share), "z portfela",
                        `Wypłaty: z portfela ${pct(share)}, z ZUS ${pct(100 - share)}`)}
                    <ul class="ig-list">
                        <li><i class="ig-key is-out"></i><span>Portfel</span><strong>${esc(compact(portfolio))}</strong></li>
                        <li><i class="ig-key is-zus"></i><span>ZUS ${zusNote}</span><strong>${esc(compact(zus))}</strong></li>
                    </ul>
                </div>`,
        });
    }

    // Suma sald kont prywatnych rok po roku z danych wykresu (bez ZUS).
    function wealthSeries(projection, summary) {
        const chart = projection?.chart;
        const ages = chart?.ages || [];
        const balances = chart?.balances || {};
        const endAge = num(summary.end_age);
        const points = [];
        ages.forEach((age, index) => {
            if (endAge != null && age > endAge) return;
            let total = 0;
            Object.entries(balances).forEach(([key, values]) => {
                if (isZusKey(key)) return;
                total += Math.max(0, Number(values?.[index]) || 0);
            });
            points.push({ age, total });
        });
        return points;
    }

    function sparkHtml(points) {
        const max = Math.max(...points.map((point) => point.total));
        if (points.length < 2 || !(max > 0)) return { svg: "", peak: null };
        const x = (index) => (index / (points.length - 1)) * 100;
        const y = (value) => 38 - (value / max) * 34;
        const line = points
            .map((point, index) => `${index ? "L" : "M"}${x(index).toFixed(2)},${y(point.total).toFixed(2)}`)
            .join(" ");
        const peakIndex = points.reduce(
            (best, point, index) => (point.total > points[best].total ? index : best),
            0
        );
        const peak = { ...points[peakIndex], left: x(peakIndex), top: (y(points[peakIndex].total) / 40) * 100 };
        const svg = `<svg ${SVG_NS} class="ig-spark" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
            <path class="ig-spark-area" d="${line} L100,40 L0,40 Z"></path>
            <path class="ig-spark-line" d="${line}" vector-effect="non-scaling-stroke"></path>
        </svg>`;
        return { svg, peak };
    }

    // Majątek: krzywa sald portfela, szczyt i to, co zostaje na koniec.
    function wealthTile(summary, projection) {
        const peakValue = num(summary.peak_wealth);
        if (!(peakValue > 0)) return "";
        const finalNet = num(summary.final_wealth_net) || 0;
        const points = wealthSeries(projection, summary);
        const { svg, peak } = sparkHtml(points);
        const nearZero = Math.abs(finalNet) < NEAR_ZERO;
        const finalText = nearZero ? "≈ 0 zł" : compact(finalNet);
        const finalNote = nearZero ? "plan zużywa cały majątek" : "po podatku";
        const peakAge = peak ? ` · ${peak.age} lat` : "";
        const chart = svg
            ? `<div class="ig-spark-wrap" role="img" aria-label="${esc(`Szczyt majątku ${compact(peakValue)}${peak ? ` w wieku ${peak.age} lat` : ""}, na koniec ${finalText}`)}">
                    <div class="ig-spark-plot">
                        ${svg}
                        <span class="ig-spark-peak" style="left:${peak.left.toFixed(2)}%;top:${peak.top.toFixed(2)}%"></span>
                    </div>
                    <div class="ig-spark-axis" aria-hidden="true">
                        <span>${points[0].age} lat</span>
                        <span>${points[points.length - 1].age} lat</span>
                    </div>
                </div>`
            : "";
        return tileHtml({
            kind: "wealth",
            icon: "rocket",
            label: "Majątek",
            tip: `${window.ResultsModel.METRIC_DEFS.peakWealth.tip}\n\n**Na koniec** to majątek po podatku, który trzeba by zapłacić, wypłacając wszystko na końcu planu — np. kwota dla spadkobierców.`,
            body: `<div class="ig-pair">
                    <div><div class="ig-sub">szczyt${esc(peakAge)}</div>${bigHtml(bigMoney(peakValue))}</div>
                    <div class="ig-pair-end"><div class="ig-sub">na koniec</div>
                        <div class="ig-mid${nearZero ? " is-muted" : ""}">${esc(finalText)}</div>
                        <div class="ig-dim">${esc(finalNote)}</div></div>
                </div>
                ${chart}`,
        });
    }

    // Podatki: jaka część wypłat zostaje na rękę i ile idzie na podatki.
    function taxTile(summary, projection) {
        const efficiency = num(summary.tax_efficiency);
        if (efficiency == null || !(efficiency > 0)) return "";
        const paid = (num(summary.total_tax) || 0) + (num(summary.total_health) || 0);
        const refund = num(summary.total_tax_refund) || num(projection?.ikze_refund_total) || 0;
        const refundRow = refund > 0.5
            ? `<li><i class="ig-key is-out"></i><span>Zwrot podatku z IKZE</span><strong>+${esc(compact(refund))}</strong></li>`
            : "";
        return tileHtml({
            kind: "tax",
            icon: "shield",
            label: "Podatki i składki",
            tip: `${window.ResultsModel.METRIC_DEFS.taxEfficiency.tip}\n\n${window.ResultsModel.METRIC_DEFS.taxAndHealth.tip}`,
            body: `<div class="ig-split">
                    ${ringHtml(efficiency, "tax", pct(efficiency), "na rękę", `Na rękę zostaje ${pct(efficiency)} wypłat`)}
                    <ul class="ig-list">
                        <li><i class="ig-key is-tax"></i><span>Podatki i składki</span><strong>${esc(compact(paid))}</strong></li>
                        ${refundRow}
                    </ul>
                </div>`,
        });
    }

    const accountIcon = (account) => {
        const icon = typeof window.accountIconFor === "function"
            ? window.accountIconFor(account)
            : "";
        return icon || window.iconSvg("cash");
    };

    const accountAccent = (account) => {
        const raw = window.baseAccountKey
            ? window.baseAccountKey(account)
            : String(account || "other");
        const key = String(raw || "other").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
        return `--accent: var(--acct-${key}, var(--primary))`;
    };

    // Wcześniejszy zwrot całego salda IKZE (przed wiekiem uprawniającym)
    // na wybrane konta — przepływ konto → konto z kwotą netto i podatkiem.
    function earlyIkzeTile(projection) {
        const total = num(projection?.early_return_total) || 0;
        if (!(total > 0.5)) return "";
        const entries = Object.entries(projection.early_return_allocations || {})
            .filter(([, value]) => (num(value) || 0) > 0.5);
        const tax = num(projection.early_return_tax_total) || 0;
        const age = num(projection.early_return_age);
        const source = `<div class="ig-node" style="${accountAccent("ikze")}">
                <span class="icon-badge" aria-hidden="true">${window.iconSvg("ikze")}</span>
                <span class="ig-node-text">
                    <span class="ig-node-label">IKZE</span>
                    <span class="ig-node-sub">całe saldo${age != null ? ` · w wieku ${esc(String(age))} lat` : ""}</span>
                </span>
            </div>`;
        const targets = entries.length
            ? entries.map(([account, value]) => `<div class="ig-node" style="${accountAccent(account)}">
                    <span class="icon-badge" aria-hidden="true">${accountIcon(account)}</span>
                    <span class="ig-node-text">
                        <span class="ig-node-label">${esc(accountLabel(account))}</span>
                        <strong class="ig-node-amount">${esc(money(value))}</strong>
                    </span>
                </div>`).join("")
            : `<div class="ig-node">
                    <span class="icon-badge" aria-hidden="true">${window.iconSvg("arrow")}</span>
                    <span class="ig-node-text"><span class="ig-node-label">wybrane konto</span></span>
                </div>`;
        const targetText = entries.length
            ? entries.map(([account, value]) => `${accountLabel(account)}: ${money(value)}`).join(", ")
            : "wybrane konto";
        const aria = `Wcześniejszy zwrot IKZE: ${money(total)} na rękę z IKZE na ${targetText}`
            + (tax > 0.5 ? `, podatek jednorazowy ${money(tax)}` : "");
        const tipText = "Wcześniejszy zwrot IKZE to wypłata całego salda IKZE przed "
            + "{cfg:accounts.ikze.min_withdrawal_age}. rokiem życia. Płacisz wtedy jednorazowy PIT według skali — razem z emeryturą ZUS za ten rok."
            + `\n\nNa rękę: ${money(total)}.`
            + (tax > 0.5 ? ` Podatek jednorazowy: ${money(tax)}.` : "")
            + (entries.length ? ` Przeniesione na: ${entries.map(([account, value]) => `${accountLabel(account)}: ${money(value)}`).join(", ")}.` : "");
        const taxNote = tax > 0.5
            ? `<div class="ig-transfer-tax">podatek jednorazowy ${esc(money(tax))}</div>`
            : "";
        return tileHtml({
            kind: "early-ikze",
            icon: "ikze",
            label: "Wcześniejszy zwrot IKZE",
            tip: tipText,
            body: `<div class="ig-transfer" role="img" aria-label="${esc(aria)}">
                    ${source}
                    <div class="ig-transfer-link" aria-hidden="true">
                        <div class="ig-transfer-line">${window.iconSvg("arrow")}</div>
                        <div class="ig-transfer-value">${esc(amount(total))}<span class="ig-unit"> zł</span></div>
                        <div class="ig-transfer-sub">na rękę</div>
                        ${taxNote}
                    </div>
                    <div class="ig-transfer-targets">${targets}</div>
                </div>`,
        });
    }

    function fireAgeFor(input) {
        const starts = (input?.stages || [])
            .filter((stage) => stage.stage_type === "withdrawal"
                && Object.keys(stage.accounts || {}).some((key) => {
                    const base = window.baseAccountKey ? window.baseAccountKey(key) : key;
                    return base !== "zus" && base !== "zus:ofe";
                }))
            .map((stage) => Number(stage.start_age))
            .filter(Number.isFinite);
        return starts.length ? Math.min(...starts) : null;
    }

    // Zobowiązania czasowe na osi całego planu: szczyt miesięcznie i paski
    // każdego zobowiązania w kontekście wieku od startu do końca horyzontu.
    function obligationsTile(input, summary = null) {
        const obligations = (input?.obligations || [])
            .map((item) => ({
                name: item.name || "Zobowiązanie",
                monthly: num(item.monthly) || 0,
                start: num(item.start_age) ?? 0,
                end: num(item.end_age) ?? 0,
                redirectToSavings: item.redirect_to_savings !== false,
            }))
            .filter((item) => item.monthly > 0.01 && item.end > item.start);
        if (!obligations.length) return "";
        const obligationStart = Math.min(...obligations.map((item) => item.start));
        const obligationEnd = Math.max(...obligations.map((item) => item.end));
        const summaryStart = num(summary?.start_age);
        const summaryEnd = num(summary?.end_age);
        const startAge = Math.min(
            Number.isFinite(summaryStart) ? summaryStart : obligationStart,
            obligationStart
        );
        const endAge = Math.max(
            Number.isFinite(summaryEnd) ? summaryEnd : obligationEnd,
            obligationEnd
        );
        const span = Math.max(1, endAge - startAge);
        let peak = 0;
        for (let age = obligationStart; age < obligationEnd; age += 1) {
            const active = obligations.reduce(
                (sum, item) => sum + (item.start <= age && age < item.end ? item.monthly : 0),
                0
            );
            peak = Math.max(peak, active);
        }
        const rows = obligations.map((item) => {
            const left = ((item.start - startAge) / span) * 100;
            const width = Math.max(1.5, ((item.end - item.start) / span) * 100);
            return `<div class="ig-oblig-row">
                <div class="ig-oblig-meta">
                    <span class="ig-oblig-name">${esc(item.name)}</span>
                    <span class="ig-oblig-amount">${esc(money(item.monthly))}/mies. · od ${esc(String(item.start))} do ${esc(String(item.end))} r.ż.</span>
                </div>
                <div class="ig-oblig-track" aria-hidden="true">
                    <span class="ig-oblig-bar" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%"></span>
                </div>
            </div>`;
        }).join("");
        const midAge = Math.round(startAge + span / 2);
        const axis = [startAge, midAge, endAge]
            .map((age) => `<span>${esc(String(age))} lat</span>`)
            .join("");
        const aria = `Zobowiązania w planie od ${startAge} do ${endAge} r.ż.: ${
            obligations.map((item) => `${item.name} od ${item.start} do ${item.end} r.ż.`).join("; ")
        }`;
        const fireAge = fireAgeFor(input);
        const details = obligations.map((item) => {
            const afterFire = Number.isFinite(fireAge) && item.end >= fireAge;
            const redirect = afterFire
                ? "po zakończeniu wypłata wraca do budżetu"
                : item.redirectToSavings
                    ? "po zakończeniu na oszczędności"
                    : "po zakończeniu zostaje w budżecie";
            return `- ${item.name}: ${money(item.monthly)}/mies. od ${item.start} do ${item.end} r.ż., ${redirect}.`;
        }).join("\n");
        const tipText = "Zobowiązania to koszt ponad budżet na życie. Asystent dolicza je do wypłaty w latach ich trwania; w Symulatorze budżet to kwota, która zostaje po ich opłaceniu."
            + `\n\n${details}`;
        return tileHtml({
            kind: "obligations",
            icon: "calendar",
            label: "Zobowiązania",
            tip: tipText,
            body: `<div class="ig-oblig-wrap">
                    <div class="ig-oblig-summary">
                        <div class="ig-sub">szczyt miesięcznie</div>
                        ${bigHtml(amount(peak), " zł/mies.")}
                        <div class="ig-sub">do ${esc(String(obligationEnd))} r.ż.</div>
                    </div>
                    <div class="ig-oblig-timeline" role="img" aria-label="${esc(aria)}">
                        ${rows}
                        <div class="ig-spark-axis" aria-hidden="true">${axis}</div>
                    </div>
                </div>`,
        });
    }

    // `plan`: { input, summary, projection } wybranego wariantu.
    function infographicHtml(plan) {
        const summary = plan?.summary || {};
        const projection = plan?.projection || null;
        const tiles = [
            budgetTile(summary, projection),
            balanceTile(summary),
            sourcesTile(summary),
            wealthTile(summary, projection),
            taxTile(summary, projection),
            earlyIkzeTile(projection),
            obligationsTile(plan?.input, summary),
        ].filter(Boolean);
        return `<div class="ig-grid">${tiles.join("")}</div>`;
    }

    window.ResultsMetrics = { infographicHtml };
})();
