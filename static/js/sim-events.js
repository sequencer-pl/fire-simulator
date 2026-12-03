// Zdarzenia w Symulatorze: zmiana rynku i jednorazowy wydatek lub wpływ.
// Trzeci rodzaj, koszt miesięczny przez okres, to zobowiązanie czasowe
// (osobny wiersz w simulator.js). Silnik: SimulationInput.events.
// Wymaga: helpers.js, icons.js, controls.js.

let simEventSeq = 0;

function simDefaultEventAge() {
    const realization = document.querySelector(
        '#stages-container .stage-block[data-stage-type="realizacja"] .start-age'
    );
    const first = document.querySelector("#stages-container .stage-block .start-age");
    const age = parseInt((realization || first)?.value, 10);
    return Number.isFinite(age) ? age : 45;
}

function simEventNumField(label, opts) {
    return `
        <div class="field">
            <span class="obligation-label">${label}</span>
            ${numControlsHtml(opts)}
        </div>`;
}

const SIM_EVENT_TIPS = {
    market: "Akcje i fundusze zmieniają wartość na początku roku o podany procent, krypto mocniej; "
        + "lokaty, obligacje, wersje oszczędnościowe IKE/IKZE i ZUS bez zmian. Przez podaną liczbę lat "
        + "rynek odrabia zmianę, aż bez wypłat saldo wróci na ścieżkę bez zdarzenia. 0 lat = zmiana trwała. "
        + "Ujemna zmiana to krach, dodatnia — hossa.",
    cash: "Jednorazowa kwota na początku roku, w dzisiejszych złotych. Wydatek pokrywają najpierw konta "
        + "z najniższym podatkiem od wypłaty (gotówka, lokata, potem konta z podatkiem od zysku); "
        + "kwota jest na rękę, podatek dochodzi osobno. ZUS, nieruchomość, IKZE, PPK i PPE nie pokrywają "
        + "wydatku. Wpływ trafia na konto płynne jako koszt nabycia.",
};

function simEventHeadHtml(name, ariaName, kindLabel, tip) {
    return `
        <div class="obligation-head">
            <label class="field obligation-name-field">
                <span class="obligation-label">${tipLabelHtml(kindLabel, tip)}</span>
                <input type="text" class="input event-name" maxlength="80"
                       value="${escapeHtml(name)}" aria-label="${ariaName}">
            </label>
            <button type="button" class="btn btn-ghost btn-icon btn-sm event-remove"
                    title="Usuń zdarzenie" aria-label="Usuń zdarzenie">${iconSvg("x")}</button>
        </div>`;
}

function simMarketEventRowHtml(data) {
    const change = Math.round((Number(data.change ?? -0.3)) * 100);
    const recovery = Number.isFinite(Number(data.recovery_years)) ? Number(data.recovery_years) : 5;
    return `
        ${simEventHeadHtml(data.name || "Krach", "Nazwa zmiany rynku", "Zmiana rynku", SIM_EVENT_TIPS.market)}
        <div class="obligation-main">
            ${simEventNumField("Wiek", {
                value: String(Number.isFinite(Number(data.age)) ? Number(data.age) : simDefaultEventAge()),
                min: "0", max: "120", step: "1", fieldClass: "event-age", aria: "wiek zdarzenia",
            })}
            ${simEventNumField("Zmiana cen (%)", {
                value: String(change), min: "-90", max: "200", step: "5",
                fieldClass: "event-change", aria: "zmiana cen w procentach",
            })}
            ${simEventNumField("Lata odrabiania", {
                value: String(recovery), min: "0", max: "30", step: "1",
                fieldClass: "event-recovery", aria: "lata odrabiania",
            })}
        </div>`;
}

function simCashEventRowHtml(data) {
    const amount = Number(data.amount ?? -50000);
    const inflow = amount > 0;
    const direction = `simEventDirection${++simEventSeq}`;
    return `
        ${simEventHeadHtml(data.name || (inflow ? "Wpływ" : "Wydatek"), "Nazwa wydatku lub wpływu", "Wydatek lub wpływ", SIM_EVENT_TIPS.cash)}
        <div class="obligation-main">
            ${simEventNumField("Wiek", {
                value: String(Number.isFinite(Number(data.age)) ? Number(data.age) : simDefaultEventAge()),
                min: "0", max: "120", step: "1", fieldClass: "event-age", aria: "wiek zdarzenia",
            })}
            ${simEventNumField("Kwota (zł)", {
                value: String(Math.round(Math.abs(amount))), min: "0", max: "100000000", step: "1000",
                fieldClass: "event-amount", aria: "kwota zdarzenia",
            })}
        </div>
        <div class="segmented is-sm" role="radiogroup" aria-label="Kierunek przepływu">
            <label class="seg-option"><input type="radio" class="event-outflow" name="${direction}" value="out" ${inflow ? "" : "checked"}> Wydatek z portfela</label>
            <label class="seg-option"><input type="radio" class="event-inflow" name="${direction}" value="in" ${inflow ? "checked" : ""}> Wpływ do portfela</label>
        </div>`;
}

function simCreateEventRow(data = {}) {
    const kind = data.kind === "cash" ? "cash" : "market";
    const row = document.createElement("div");
    row.className = "obligation-row event-row";
    row.dataset.eventKind = kind;
    row.innerHTML = kind === "cash" ? simCashEventRowHtml(data) : simMarketEventRowHtml(data);
    row.querySelector(".event-remove").addEventListener("click", () => row.remove());
    return row;
}

function simAddEventRow(data = {}) {
    const list = document.getElementById("eventsList");
    if (!list) return null;
    const row = simCreateEventRow(data);
    list.appendChild(row);
    return row;
}

function simRenderEvents(events = []) {
    const list = document.getElementById("eventsList");
    if (!list) return;
    list.innerHTML = "";
    events.forEach((event) => simAddEventRow(event));
}

function simGatherEvents() {
    return [...document.querySelectorAll("#eventsList .event-row")]
        .map((row) => {
            const name = row.querySelector(".event-name")?.value.trim();
            const age = parseInt(row.querySelector(".event-age")?.value, 10);
            if (!Number.isFinite(age)) return null;
            if (row.dataset.eventKind === "cash") {
                const value = parseFloat(row.querySelector(".event-amount")?.value) || 0;
                if (value <= 0) return null;
                const inflow = Boolean(row.querySelector(".event-inflow")?.checked);
                return { kind: "cash", name: name || (inflow ? "Wpływ" : "Wydatek"), age, amount: inflow ? value : -value };
            }
            const change = (parseFloat(row.querySelector(".event-change")?.value) || 0) / 100;
            if (change === 0) return null;
            const recovery = parseInt(row.querySelector(".event-recovery")?.value, 10);
            return {
                kind: "market",
                name: name || "Zmiana rynku",
                age,
                change: Math.max(-0.9, Math.min(2, change)),
                recovery_years: Number.isFinite(recovery) ? Math.max(0, Math.min(30, recovery)) : 0,
            };
        })
        .filter(Boolean);
}

function simInitEvents() {
    const panel = document.getElementById("simObligationsPanel");
    const addBtn = document.getElementById("addEventBtn");
    const picker = document.getElementById("eventKindPicker");
    if (!panel || !addBtn || !picker) return;
    const setOpen = (open) => {
        picker.hidden = !open;
        addBtn.setAttribute("aria-expanded", String(open));
    };
    addBtn.addEventListener("click", () => setOpen(picker.hidden));
    picker.addEventListener("click", (event) => {
        const button = event.target.closest("[data-event-kind]");
        if (!button) return;
        setOpen(false);
        if (button.dataset.eventKind === "obligation") return; // obsługuje addObligationBtn
        const row = simAddEventRow({ kind: button.dataset.eventKind });
        row?.querySelector(".event-name")?.focus();
    });
}
