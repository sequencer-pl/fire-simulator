// results-summary.js — wspólne hero, metryki i fakty ekranu wyników.
// Nie liczy metryk finansowych: czyta je z ResultsModel / backendu.

(function () {
    function esc(value) {
        return window.escapeHtml ? window.escapeHtml(value) : String(value ?? "");
    }

    function money(value) {
        return window.ResultsModel.fmtMoney(value);
    }

    function pct(value) {
        return window.ResultsModel.fmtPct(value);
    }

    function label(account) {
        return window.accountDisplayLabel?.(account) || account;
    }

    function tip(text) {
        return typeof window.tipHtml === "function" ? window.tipHtml(text) : "";
    }

    // Wiek startu emerytury ZUS z etapów planu (etap realizacji z kontem zus).
    function zusStartAge(input) {
        const stage = (input?.stages || []).find((item) => item.stage_type === "realizacja"
            && Object.keys(item.accounts || {}).some((key) => key === "zus" || key.startsWith("zus:")));
        return stage?.start_age ?? null;
    }

    // Skąd jest budżet w tym planie: portfel zawsze, ZUS i praca na część
    // etatu (Coast/Barista) tylko wtedy, gdy są w etapach.
    function incomeSourcesText(input) {
        const stages = input?.stages || [];
        const partTime = stages.some((stage) => (Number(stage.part_time_net_monthly) || 0) > 0
            || (Number(stage.part_time_gross_monthly) || 0) > 0);
        const sources = ["portfela"];
        if (zusStartAge(input) != null) sources.push("ZUS");
        if (partTime) sources.push("pracy na część etatu");
        if (sources.length === 1) return "z portfela";
        return `z ${sources.slice(0, -1).join(", ")} i ${sources[sources.length - 1]}`;
    }

    function heroStatsHtml(stats) {
        const items = (stats || []).filter((stat) => stat && stat.value);
        if (!items.length) return "";
        return `<ul class="wz-hero-stats">${items.map((stat) => `<li>
                <span class="wz-hero-stat-icon" aria-hidden="true">${window.iconSvg(stat.icon || "info")}</span>
                <span><span class="wz-hero-stat-label">${esc(stat.label)}</span>
                <strong>${esc(stat.value)}</strong></span>
            </li>`).join("")}</ul>`;
    }

    // Nagłówek wyniku. Z `value` — duża liczba z odznaką i mini-statystykami;
    // bez niej (np. plan do korekty) — zwykły nagłówek zdaniem.
    function renderHero(container, hero) {
        if (!container) return;
        if (!hero) {
            container.innerHTML = "";
            container.className = "wz-hero-answer hidden";
            return;
        }
        const big = hero.value != null && !hero.warn;
        container.className = `wz-hero-answer${hero.warn ? " is-warn" : ""}${big ? " is-big" : ""}`;
        if (!big) {
            container.innerHTML = `<div class="wz-hero-kicker">${hero.kicker || ""}</div>
                <div class="wz-hero-headline">${hero.headline || ""}</div>
                <div class="wz-hero-desc">${hero.desc || ""}</div>`;
            return;
        }
        const unit = hero.unit ? `<span class="wz-hero-unit">${esc(hero.unit)}</span>` : "";
        container.innerHTML = `<div class="wz-hero-main">
                <div class="wz-hero-kicker">${hero.kicker || ""}</div>
                <div class="wz-hero-label">${esc(hero.label || "")}</div>
                <div class="wz-hero-value">${esc(hero.value)}${unit}</div>
                <div class="wz-hero-desc">${hero.desc || ""}</div>
                ${heroStatsHtml(hero.stats)}
            </div>
            <div class="wz-hero-badge" aria-hidden="true">${window.iconSvg(hero.icon || "target")}</div>`;
    }

    function renderWarnings(container, warnings) {
        if (!container) return;
        window.ResultsBanners.render(container, warnings || [], {
            variant: "warn",
            mode: "list",
        });
    }

    // Kluczowe liczby wyglądają tak samo w Asystencie i Symulatorze.
    function renderMetrics(container, planView) {
        if (!container) return;
        container.innerHTML = window.ResultsMetrics.infographicHtml(planView);
    }

    function renderFacts(container, facts) {
        if (!container) return;
        const list = (facts || []).filter(Boolean);
        container.innerHTML = list.join("");
        container.classList.toggle("hidden", !list.length);
    }

    function renderWhy(container, why) {
        if (!container) return;
        if (!why) {
            container.innerHTML = "";
            container.className = "hidden";
            return;
        }
        container.className = "banner banner-info wz-plan-why";
        container.innerHTML = `${window.iconSvg("info")}<div class="banner-body">${why}</div>`;
    }

    // Informacje o konsekwencjach planu (wcześniejsza wypłata z wrappera,
    // ZUS liczony przed wiekiem emerytalnym) trafiają do „Na co uważać”;
    // reszta ostrzeżeń zostaje przy odpowiedzi, bo może ją podważać.
    const NOTE_PATTERNS = [
        /: .*w wieku \d+ lat — przed \d+ r\.ż\./,
        /wyliczana z kapitału od \d+ r\.ż\. — przed powszechnym wiekiem/,
    ];

    function splitWarnings(warnings) {
        const critical = [];
        const notes = [];
        (warnings || []).forEach((warning) => {
            (NOTE_PATTERNS.some((pattern) => pattern.test(String(warning))) ? notes : critical)
                .push(warning);
        });
        return { critical, notes };
    }

    function renderNotes(container, notes) {
        if (!container) return;
        const list = container.querySelector("[data-results-notes-list]");
        container.classList.toggle("hidden", !(notes || []).length);
        window.ResultsBanners.render(list, notes || [], { variant: "info", mode: "list" });
    }

    function policyText(policy) {
        const value = String(policy || "");
        const early = value.startsWith("early");
        const roi = value.endsWith("_roi");
        const tax = value.endsWith("_tax");
        const ikeAge = "{cfg:accounts.ike.min_withdrawal_age}";
        const ikzeAge = "{cfg:accounts.ikze.min_withdrawal_age}";
        let text = "Kolejność wypłat z kont:\n"
            + "- najpierw konta dostępne bez kary,\n"
            + `- potem IKE i OIPE przed ${ikeAge}. rokiem życia, z podatkiem Belki od zysku,\n`
            + `- potem PPK i PPE przed {cfg:accounts.ppk.min_withdrawal_age}. rokiem życia — tracisz też dopłaty państwa i część wpłat pracodawcy,\n`
            + `- na końcu IKZE przed ${ikzeAge}. rokiem życia, w całości do PIT według skali.\n\n`;
        text += early
            ? "W tym planie IKZE wypłacasz wcześniej, a IKE i PPK później."
            : "W tym planie IKZE nie jest wypłacane przed czasem — najpierw idą konta dostępne, potem IKE, OIPE i PPK. "
                + "Jeśli portfel nie wystarczy, plan sięgnie po IKZE wcześniej.";
        text += "\n\n";
        text += tax
            ? `Wśród kont z tej samej grupy najpierw te z najniższym podatkiem (np. OKI, IKE po ${ikeAge}. roku życia).`
            : roi
                ? "Wśród kont z tej samej grupy najpierw te z niższym zwrotem (ROI)."
                : "Wśród kont z tej samej grupy wypłaty idą proporcjonalnie do sald.";
        return text;
    }

    function ikzeFacts(projection, options = {}) {
        const facts = [];
        if (!projection) return facts;

        const earlyTotal = Number(projection.early_return_total) || 0;
        if (earlyTotal > 0.5) {
            const entries = Object.entries(projection.early_return_allocations || {})
                .filter(([, amount]) => amount > 0.5);
            const parts = entries.map(([account, amount]) => `${label(account)}: ${money(amount)}`);
            const targets = entries.map(([account]) => label(account));
            const tax = Number(projection.early_return_tax_total) || 0;
            const targetLabel = targets.length ? targets.join(" + ") : "konto docelowe";
            const tipText = `Podatek jednorazowy: ${money(tax)}. Na rękę ${money(earlyTotal)}${
                parts.length ? `, przeniesione na: ${parts.join(", ")}` : ""
            }.`;
            facts.push(
                `<span class="chip wz-fact">Wcześniejszy zwrot IKZE: ${money(earlyTotal)} → ${esc(targetLabel)}${tip(tipText)}</span>`
            );
        }

        const refundTotal = Number(projection.ikze_refund_total) || 0;
        if (refundTotal > 0 && options.refund !== false) {
            const entries = Object.entries(projection.ikze_refund_allocations || {})
                .filter(([, amount]) => amount > 0.5);
            const parts = entries.map(([account, amount]) => `${label(account)}: ${money(amount)}`);
            const targets = entries.map(([account]) => label(account));
            const allocated = entries.reduce((sum, [, amount]) => sum + amount, 0);
            let tipText = parts.length
                ? `Zainwestowano: ${parts.join(", ")}.`
                : "Zwrot nie trafia na żadne konto — tylko obniża podatek.";
            if (parts.length) tipText += " Zwrot wraca co roku i powiększa kapitał.";
            const unallocated = refundTotal - allocated;
            if (parts.length && unallocated > 0.5) {
                tipText += ` Pozostałe ${money(unallocated)} tylko obniża podatek.`;
            }
            const targetSuffix = targets.length === 1 ? ` → ${esc(targets[0])}` : "";
            facts.push(
                `<span class="chip wz-fact">Ulga IKZE: ${money(refundTotal)}${targetSuffix}${tip(tipText)}</span>`
            );
        }
        return facts;
    }

    function obligationsFor(input) {
        if (Array.isArray(input?.obligations) && input.obligations.length) {
            return input.obligations;
        }
        if (Number(input?.mortgage_monthly) > 0 && input?.mortgage_end_age != null) {
            return [{
                name: "Kredyt hipoteczny",
                monthly: Number(input.mortgage_monthly),
                start_age: 0,
                end_age: Number(input.mortgage_end_age),
            }];
        }
        return [];
    }

    function fireAgeFor(input) {
        const starts = (input?.stages || [])
            .filter((stage) => stage.stage_type === "realizacja"
                && Object.keys(stage.accounts || {}).some((key) => {
                    const base = window.baseAccountKey ? window.baseAccountKey(key) : key;
                    return base !== "zus" && base !== "zus:ofe";
                }))
            .map((stage) => Number(stage.start_age))
            .filter(Number.isFinite);
        return starts.length ? Math.min(...starts) : null;
    }

    function obligationFacts(input) {
        const obligations = obligationsFor(input);
        if (!obligations.length) return [];
        const total = obligations.reduce((sum, item) => sum + (Number(item.monthly) || 0), 0);
        const startAges = obligations.map((item) => Number(item.start_age)).filter(Number.isFinite);
        const endAges = obligations.map((item) => Number(item.end_age)).filter(Number.isFinite);
        const firstAge = startAges.length ? Math.min(...startAges) : 0;
        const lastAge = endAges.length ? Math.max(...endAges) : firstAge;
        let peak = 0;
        for (let age = firstAge; age <= lastAge; age += 1) {
            const active = obligations.reduce(
                (sum, item) => sum
                    + ((Number(item.start_age) <= age && age < Number(item.end_age))
                        ? (Number(item.monthly) || 0)
                        : 0),
                0
            );
            peak = Math.max(peak, active);
        }
        peak = peak || total;
        const fireAge = fireAgeFor(input);
        const details = obligations.map((item) => {
            const from = Number(item.start_age) || 0;
            const to = Number(item.end_age) || 0;
            const afterFire = Number.isFinite(fireAge) && to >= fireAge;
            const redirect = afterFire
                ? "po zakończeniu wypłata wraca do budżetu"
                : item.redirect_to_savings === false
                    ? "po zakończeniu zostaje w budżecie"
                    : "po zakończeniu na oszczędności";
            return `- ${item.name || "Zobowiązanie"}: ${money(item.monthly)}/mies. od ${from} do ${to} r.ż., ${redirect}.`;
        }).join("\n");
        const endLabel = endAges.length ? ` do ${Math.max(...endAges)} r.ż.` : "";
        return [
            `<span class="chip wz-fact">Zobowiązania: do ${money(peak)}/mies.${endLabel}${tip(`Zobowiązania to koszt ponad budżet na życie. Asystent dolicza je do wypłaty w latach ich trwania; w Symulatorze budżet to kwota, która zostaje po ich opłaceniu.\n\n${details}`)}</span>`
        ];
    }

    function budgetFact(input, summary) {
        const obligations = obligationsFor(input);
        if (!obligations.length) return "";
        const avgRaw = summary?.avg_monthly;
        const minRaw = summary?.min_monthly;
        const avg = avgRaw == null ? null : Number(avgRaw);
        const min = minRaw == null ? null : Number(minRaw);
        if (!Number.isFinite(avg)) return "";
        const label = Number.isFinite(min)
            ? `min. ${money(min)}/mies.`
            : `średnio ${money(avg)}/mies.`;
        const detail = Number.isFinite(min)
            ? ` Minimalny budżet: ${money(min)}/mies., średni: ${money(avg)}/mies.`
            : ` Średni budżet: ${money(avg)}/mies.`;
        return `<span class="chip wz-fact">Budżet na życie: ${label}${tip(`Budżet na życie to kwota do wydania po opłaceniu zobowiązań — z portfela, ZUS i pracy, nie tylko z portfela.\n\n${detail.trim()}\n\nJak zmienia się wypłata po końcu zobowiązania, zobaczysz w tabeli „Rok po roku”.`)}</span>`;
    }

    function factsForSimulator(input, projection, summary) {
        const obligationChips = obligationFacts(input);
        // Szczyt majątku, efektywność podatkowa i ulga IKZE są w kluczowych liczbach.
        const facts = ikzeFacts(projection, { refund: false }).concat(obligationChips);
        const budget = budgetFact(input, summary);
        if (budget) facts.push(budget);
        const finalGross = Number(summary?.final_wealth);
        const finalNet = Number(summary?.final_wealth_net);
        if (Number.isFinite(finalGross) && finalGross > 0.5
            && (!Number.isFinite(finalNet) || Math.abs(finalGross - finalNet) > 0.5)) {
            facts.push(
                `<span class="chip wz-fact">Na koniec brutto: ${money(finalGross)}${tip("Majątek na koniec planu, zanim zapłacisz podatek od wypłaty wszystkiego. Wartość po podatku jest w kluczowych liczbach.")}</span>`
            );
        }
        const policy = projection?.withdrawal_policy || input?.withdrawal_policy;
        if (policy) {
            facts.push(
                `<span class="chip wz-fact">Kolejność wypłat${tip(policyText(policy))}</span>`
            );
        }
        return facts;
    }

    function render(root, view = {}) {
        if (!root) return;
        const hero = data => root.querySelector(`[data-results-${data}]`);
        const { critical, notes } = splitWarnings(view.warnings);
        renderHero(hero("hero"), view.hero);
        renderWarnings(hero("warnings"), critical);
        renderNotes(hero("notes"), notes);
        if (hero("metrics")) {
            renderMetrics(hero("metrics"), view.planView);
        }
        renderFacts(hero("facts"), view.facts);
        renderWhy(hero("why"), view.why);
    }

    window.ResultsSummary = {
        factsForSimulator,
        obligationFacts,
        budgetFact,
        ikzeFacts,
        policyText,
        render,
        renderHero,
        zusStartAge,
        incomeSourcesText,
        renderWarnings,
        renderMetrics,
        renderFacts,
        renderWhy,
        splitWarnings,
        fmtPct: pct,
    };
})();
