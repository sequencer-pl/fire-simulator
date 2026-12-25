// results-model.js — wspólny model i formatowanie wyników.
// Ładowany po helpers.js/sim-utils.js; nie zależy od konkretnego ekranu.

(function () {
    function asNumber(value) {
        if (value == null || value === "") return null;
        const number = Number(value);
        return Number.isFinite(number) ? number : null;
    }

    function fmtMoney(value, options = {}) {
        const number = asNumber(value);
        if (number == null) return "—";
        if (options.dashZero && Math.round(number) === 0) return "—";
        const rounded = Math.round(number) || 0;
        const sign = options.signed && rounded > 0 ? "+" : "";
        return sign + rounded.toLocaleString("pl-PL") + " zł";
    }

    function fmtMoneyCompact(value) {
        const number = asNumber(value);
        if (number == null) return "—";
        const absolute = Math.abs(number);
        if (absolute >= 1_000_000) {
            return `${(number / 1_000_000).toLocaleString("pl-PL", {
                maximumFractionDigits: 1,
            })} mln`;
        }
        if (absolute >= 1_000) {
            return `${Math.round(number / 1_000).toLocaleString("pl-PL")} tys.`;
        }
        return Math.round(number).toLocaleString("pl-PL");
    }

    function fmtPct(value, digits = 1) {
        const number = asNumber(value);
        if (number == null) return "—";
        return `${number.toLocaleString("pl-PL", {
            minimumFractionDigits: digits,
            maximumFractionDigits: digits,
        })}%`;
    }

    function fmtMultiple(value) {
        const number = asNumber(value);
        if (number == null) return "—";
        return `×${number.toLocaleString("pl-PL", {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
        })}`;
    }

    function fmtNumber(value) {
        const number = asNumber(value);
        if (number == null) return "—";
        return Math.round(number).toLocaleString("pl-PL");
    }

    function horizonAge(input, summary = null) {
        const maxAge = Number(input?.max_age);
        if (Number.isFinite(maxAge)) return maxAge + 1;
        const endAge = Number(summary?.end_age);
        return Number.isFinite(endAge) ? endAge + 1 : null;
    }

    function summaryOf(plan) {
        if (!plan) return {};
        return plan.summary || plan.projection?.summary || {};
    }

    function metricValue(plan, key) {
        const summary = summaryOf(plan);
        const result = plan?.result || {};
        const projection = plan?.projection || {};
        switch (key) {
            case "totalNetBenefit":
                return (
                    summary.total_net_benefit ??
                    (summary.total_withdrawn ?? result.total_withdrawn ?? 0) +
                        (summary.final_wealth_net ??
                            result.final_wealth_net ??
                            0)
                );
            case "totalWithdrawn":
                return (
                    summary.total_withdrawn ??
                    result.total_withdrawn ??
                    projection.total_withdrawn ??
                    0
                );
            case "totalWithdrawnPrivate":
                return (
                    summary.total_withdrawn_private ??
                    summary.total_withdrawn ??
                    result.total_withdrawn ??
                    0
                );
            // Wszystkie metryki liczy summary.py — front tylko je czyta.
            case "avgMonthly":
                return summary.avg_monthly ?? null;
            case "minMonthly":
                return summary.min_monthly ?? null;
            case "avgIncome":
                return summary.avg_income ?? summary.avg_monthly ?? null;
            case "minIncome":
                return summary.min_income ?? summary.min_monthly ?? null;
            case "avgObligations":
                return summary.avg_obligations ?? 0;
            case "portfolioAvgMonthly":
                return summary.avg_monthly_portfolio ?? null;
            case "portfolioMinMonthly":
                return summary.min_monthly_portfolio ?? null;
            case "zusMonthly":
                return summary.zus_monthly ?? null;
            case "taxAndHealth":
                return (summary.total_tax ?? 0) + (summary.total_health ?? 0);
            case "finalWealth":
                return (
                    summary.final_wealth ??
                    result.final_wealth ??
                    projection.final_wealth ??
                    0
                );
            case "finalWealthNet":
                return (
                    summary.final_wealth_net ??
                    result.final_wealth_net ??
                    projection.final_wealth_net ??
                    0
                );
            case "peakWealth":
                return (
                    summary.peak_wealth ??
                    result.peak_wealth ??
                    projection.peak_wealth ??
                    0
                );
            case "totalTax":
                return summary.total_tax ?? result.total_tax ?? 0;
            case "taxRefund":
                return (
                    summary.total_tax_refund ??
                    result.total_tax_refund ??
                    projection.ikze_refund_total ??
                    0
                );
            case "roiMultiple":
                return summary.roi_multiple ?? null;
            case "taxEfficiency":
                return summary.tax_efficiency ?? null;
            case "initialCapital":
                return summary.initial_capital ?? 0;
            case "contributions":
                return summary.total_user_contributions ?? 0;
            case "years":
                return summary.years ?? result.years?.length ?? null;
            case "warnings":
                return (
                    summary.warnings_count ??
                    summary.warnings ??
                    result.warnings?.length ??
                    0
                );
            default:
                return summary[key] ?? result[key] ?? null;
        }
    }

    const METRIC_DEFS = {
        totalNetBenefit: {
            label: "Łącznie na rękę",
            tip: "Suma wypłat na rękę w całym planie plus majątek końcowy netto — po podatku, gdyby na koniec wypłacić wszystko.",
            kind: "money",
            tone: "positive",
        },
        totalWithdrawn: {
            label: "Suma wypłat netto",
            tip: "Łączna kwota wypłacona na rękę po podatkach i składce zdrowotnej.",
            kind: "money",
        },
        totalWithdrawnPrivate: {
            label: "Suma wypłat z portfela",
            tip: "Wypłaty netto z kont prywatnych (broker, IKE, IKZE, PPK itd.), bez ZUS. ZUS pokazujemy osobno.",
            kind: "money",
        },
        minMonthly: {
            label: "Minimalny budżet na życie",
            tip: "Kwota, którą możesz wydać co miesiąc po opłaceniu zobowiązań.\n\nTo **najniższy** budżet w całym planie: portfel, ZUS i praca minus zobowiązania. Najgorszy miesiąc, nie średnia.",
            kind: "money",
            suffix: "/mies.",
        },
        minIncome: {
            label: "Minimalna wypłata netto",
            tip: "Najniższy miesięczny dochód na rękę z planu (portfel, ZUS i praca), przed odjęciem zobowiązań.",
            kind: "money",
            suffix: "/mies.",
        },
        avgIncome: {
            label: "Średnia wypłata netto",
            tip: "Średni miesięczny dochód na rękę z planu (portfel, ZUS i praca), przed odjęciem zobowiązań.",
            kind: "money",
            suffix: "/mies.",
        },
        avgObligations: {
            label: "Zobowiązania mies.",
            tip: "Średnia miesięczna kwota zobowiązań w latach, w których trwają.",
            kind: "money",
            suffix: "/mies.",
        },
        portfolioMinMonthly: {
            label: "Minimalna wypłata z portfela i ZUS",
            tip: "Najniższa miesięczna wypłata na rękę z portfela i ZUS — bez pracy na część etatu, przed odjęciem zobowiązań.\n\n0 oznacza rok bez wypłat z portfela (ZUS albo praca pokrywają życie) albo pusty portfel.",
            kind: "money",
            suffix: "/mies.",
        },
        portfolioAvgMonthly: {
            label: "Średnia wypłata z portfela i ZUS",
            tip: "Średnia miesięczna wypłata na rękę z portfela i ZUS — bez pracy na część etatu, przed odjęciem zobowiązań.",
            kind: "money",
            suffix: "/mies.",
        },
        zusMonthly: {
            label: "ZUS mies.",
            tip: "Miesięczna emerytura ZUS na koniec planu. Pokazujemy ją osobno, bo to nie są Twoje prywatne oszczędności.",
            kind: "money",
            suffix: "/mies.",
        },
        taxAndHealth: {
            label: "Podatki i składki",
            tip: "Suma podatków (PIT/Belka/ryczałt) i składki zdrowotnej ZUS w całym horyzoncie.",
            kind: "money",
        },
        avgMonthly: {
            label: "Średni budżet na życie",
            tip: "Kwota, którą możesz wydać co miesiąc po opłaceniu zobowiązań — z portfela, ZUS i pracy, nie tylko z portfela.\n\nTo **średni** budżet w planie: portfel, ZUS i praca na część etatu minus zobowiązania. Jak zmienia się wypłata po końcu zobowiązania, zobaczysz w tabeli „Rok po roku”.",
            kind: "money",
            suffix: "/mies.",
        },
        finalWealth: {
            label: "Majątek na koniec",
            tip: "Majątek na koniec planu, zanim zapłacisz podatek od wypłaty wszystkiego.",
            kind: "money",
        },
        finalWealthNet: {
            label: "Majątek końcowy netto",
            tip: "Majątek na koniec planu po podatku, gdyby wypłacić wszystko.",
            kind: "money",
        },
        peakWealth: {
            label: "Szczyt majątku",
            tip: "Najwyższa suma sald Twoich kont w trakcie planu, przed podatkiem. Bez ZUS i OFE — tego kapitału nie da się wypłacić.",
            kind: "money",
        },
        totalTax: {
            label: "Suma podatków",
            tip: "Łączna kwota podatków po odliczeniu ulgi IKZE. Wartość ujemna oznacza, że ulga była większa niż podatki.",
            kind: "money",
        },
        taxRefund: {
            label: "Zwrot IKZE",
            tip: "Suma zwrotów podatku z wpłat na IKZE w całym planie.",
            kind: "money",
        },
        roiMultiple: {
            label: "Mnożnik kapitału",
            tip: "Łączna korzyść netto podzielona przez kapitał początkowy i wpłaty własne.",
            kind: "multiple",
        },
        taxEfficiency: {
            label: "Efektywność podatkowa",
            tip: "Jaka część pieniędzy wypłacanych z planu zostaje Ci na rękę: wypłaty netto podzielone przez wypłaty netto plus podatki i składkę zdrowotną. Im wyżej, tym mniej oddajesz w podatkach.",
            kind: "percent",
        },
        initialCapital: {
            label: "Kapitał początkowy",
            tip: "Suma sald startowych wszystkich kont.",
            kind: "money",
        },
        contributions: {
            label: "Wpłaty własne",
            tip: "Suma Twoich wpłat w całym planie.",
            kind: "money",
        },
        years: {
            label: "Lata symulacji",
            tip: "Liczba lat objętych planem.",
            kind: "number",
        },
        warnings: {
            label: "Ostrzeżenia",
            tip: "Liczba ostrzeżeń w planie.",
            kind: "number",
        },
    };

    function formatMetricValue(value, kind, def = {}) {
        if (kind === "multiple") return fmtMultiple(value);
        if (kind === "percent") return fmtPct(value);
        if (kind === "number") return fmtNumber(value);
        const formatted = fmtMoney(value);
        if (formatted === "—") return formatted;
        return formatted + (def.suffix || "");
    }

    function metric(plan, key, overrides = {}) {
        const def = { ...(METRIC_DEFS[key] || {}), ...overrides };
        const value = metricValue(plan, key);
        const formatted = formatMetricValue(value, def.kind || "money", def);
        let tone = def.tone || "";
        if (key === "totalTax" && (asNumber(value) ?? 0) < 0) tone = "positive";
        if (key === "finalWealthNet" && (asNumber(value) ?? 0) <= 0) tone = "muted";
        return {
            key,
            label: def.label || key,
            tip: def.tip || "",
            value,
            formatted: def.formatted ?? formatted,
            tone,
            note: def.note || "",
            title: def.title || "",
        };
    }

    function fromWizard(plan, scenarioKey = "base") {
        const key = scenarioKey || "base";
        return {
            id: "wizard",
            name: "Plan z Asystenta",
            source: "wizard",
            color: null,
            input: plan?.scenario_inputs?.[key] || plan?.input || null,
            result: null,
            projection: plan?.scenario_projections?.[key] || plan?.projection || null,
            summary:
                plan?.scenario_summaries?.[key] ||
                plan?.summary ||
                plan?.scenario_projections?.[key]?.summary ||
                plan?.projection?.summary ||
                {},
            scenarios: plan?.scenarios || {},
            scenarioSummaries: plan?.scenario_summaries || {},
            optimization: plan?.optimization || null,
            path: plan?.path ?? null,
            solved: plan?.solved || null,
            scenarioKey: key,
        };
    }

    function fromSimulator(input, result, meta = {}) {
        return {
            id: meta.id || "simulator",
            name: meta.name || "Plan z Symulatora",
            source: "simulator",
            color: meta.color || null,
            input: input || null,
            result: result || null,
            projection: meta.projection || null,
            summary: meta.summary || result?.summary || {},
            scenarios: {},
            optimization: null,
            path: null,
            solved: null,
        };
    }

    function fromCompare(item, index = 0) {
        return {
            id: item?.id ?? `plan-${index}`,
            name: item?.name || `Plan ${index + 1}`,
            source: item?.source || "file",
            color: item?.color || null,
            input: item?.input || null,
            result: item?.result || null,
            projection: item?.projection || item?.result?.projection || null,
            summary: item?.summary || item?.result?.summary || {},
            scenarios: {},
            optimization: null,
            path: null,
            solved: null,
        };
    }

    window.ResultsModel = {
        asNumber,
        fmtMoney,
        fmtMoneyCompact,
        fmtPct,
        fmtMultiple,
        fmtNumber,
        horizonAge,
        summaryOf,
        metricValue,
        metric,
        METRIC_DEFS,
        fromWizard,
        fromSimulator,
        fromCompare,
    };
})();
