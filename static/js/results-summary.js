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

    function tip(text) {
        return typeof window.tipHtml === "function" ? window.tipHtml(text) : "";
    }

    // Wiek startu emerytury ZUS z etapów planu (etap realizacji z kontem zus).
    function zusStartAge(input) {
        const stage = (input?.stages || []).find((item) => item.stage_type === "withdrawal"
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
                <span class="icon-badge" aria-hidden="true">${window.iconSvg(stat.icon || "info")}</span>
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
                + "Jeśli pieniędzy zabraknie, plan sięgnie po IKZE wcześniej.";
        text += "\n\nWśród kont z tej samej grupy wypłaty idą proporcjonalnie do sald.";
        return text;
    }

    function factsForSimulator(input, projection, summary) {
        // Budżet, wcześniejszy zwrot IKZE i zobowiązania są w kluczowych liczbach.
        const facts = [];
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
        policyText,
        render,
        renderHero,
        heroStatsHtml,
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
