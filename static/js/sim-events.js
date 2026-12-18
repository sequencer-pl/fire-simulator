// Zdarzenia w Symulatorze: karty na liście etapów, w trzech rodzajach —
// zmiana rynku, wydatek lub wpływ, koszt miesięczny przez okres (zobowiązanie).
// Silnik: SimulationInput.events i SimulationInput.obligations.
//
// Lista jest osią czasu: miejsce karty wynika z jej wieku (zdarzenie stoi
// przed pierwszym etapem, który zaczyna się w tym samym wieku lub później).
// Przesunięcie karty (strzałki, przeciąganie) ustawia wiek z nowego miejsca,
// a zmiana wieku przestawia kartę dopiero po wyjściu z niej, żeby nie
// skakała w trakcie edycji.
// Wymaga: helpers.js, icons.js, controls.js; createObligationRow
// z simulator.js (wołane dopiero przy dodaniu karty).

const SIM_EVENT_LIMIT = 20;
let simEventSeq = 0;

const SIM_EVENT_KINDS = {
    market: {
        label: "Zmiana rynku",
        tip: "Na początku roku akcje i fundusze zmieniają wartość o podany procent, krypto mocniej. "
            + "Lokaty, obligacje, oszczędnościowe IKE/IKZE i ZUS bez zmian.\n\n"
            + "Przez podaną liczbę lat rynek odrabia zmianę. Saldo wróci na dawną ścieżkę tylko wtedy, "
            + "gdy w latach odrabiania nie wypłacasz z portfela — wypłaty w tym czasie zmniejszają saldo. "
            + "0 lat = zmiana trwała.\n\n"
            + "Ujemna zmiana to **krach**, dodatnia — **hossa**.",
    },
    cash: {
        label: "Wydatek lub wpływ",
        tip: "Jednorazowa kwota na początku roku, w dzisiejszych złotych.\n\n"
            + "**Wydatek** podajesz na rękę — podatek od wypłaty dochodzi osobno. Pokrywają go najpierw konta "
            + "z najniższym podatkiem: gotówka, lokata, potem konta z podatkiem od zysku. "
            + "ZUS, nieruchomość, IKZE, PPK i PPE go nie pokrywają.\n\n"
            + "**Wpływ** trafia na pierwsze konto w aktywnym etapie, z którego można wypłacać: broker, obligacje, "
            + "lokata, OKI inwestycyjne albo gotówka. Jeśli żadnego z nich nie ma, plan doda gotówkę. "
            + "Nie wybierasz konta docelowego. Podatek zapłacisz tylko od późniejszego zysku.",
    },
    obligation: {
        label: "Koszt miesięczny przez okres",
        tip: "Zobowiązanie (kredyt, alimenty, czynsz) to koszt ponad budżet na życie.\n\n"
            + "W Symulatorze obniża Twój budżet, dopóki sam nie podniesiesz wypłat. "
            + "Asystent dolicza je do wypłaty automatycznie.",
    },
};

function simStagesContainer() {
    return document.getElementById("stages-container");
}

// Domyślny wiek nowego zdarzenia: start pierwszego etapu realizacji (FIRE),
// więc karta ląduje między akumulacją a realizacją.
function simDefaultEventAge() {
    const realization = document.querySelector(
        '#stages-container .stage-block[data-stage-type="withdrawal"] .start-age'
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

function simEventNameHtml(name, ariaName) {
    return `
        <div class="obligation-head">
            <label class="field obligation-name-field">
                <span class="obligation-label">Nazwa</span>
                <input type="text" class="input event-name" maxlength="80"
                       value="${escapeHtml(name)}" aria-label="${ariaName}">
            </label>
        </div>`;
}

function simMarketEventRowHtml(data) {
    const change = Math.round((Number(data.change ?? -0.3)) * 100);
    const recovery = Number.isFinite(Number(data.recovery_years)) ? Number(data.recovery_years) : 5;
    return `
        ${simEventNameHtml(data.name || "Krach", "Nazwa zmiany rynku")}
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
        ${simEventNameHtml(data.name || (inflow ? "Wpływ" : "Wydatek"), "Nazwa wydatku lub wpływu")}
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

function simEventBodyElement(kind, data) {
    if (kind === "obligation") return createObligationRow(data);
    const row = document.createElement("div");
    row.className = "obligation-row event-row";
    row.dataset.eventKind = kind;
    row.innerHTML = kind === "cash" ? simCashEventRowHtml(data) : simMarketEventRowHtml(data);
    return row;
}

// Karta zdarzenia: ten sam uchwyt co etap (przeciąganie, strzałki, usuń),
// niebieski akcent zdarzeń.
function simCreateEventBlock(kind, data = {}) {
    const meta = SIM_EVENT_KINDS[kind] || SIM_EVENT_KINDS.market;
    const block = document.createElement("div");
    block.className = "event-block";
    block.dataset.eventKind = kind;
    block.innerHTML = `
        <div class="stage-handle">
            <span class="stage-grip" title="Przeciągnij, aby zmienić wiek zdarzenia">${iconSvg("grip")}</span>
            <span class="chip chip-event">${meta.label}</span>
            ${tipHtml(meta.tip)}
            <div class="stage-handle-actions btn-row">
                <button type="button" class="btn btn-ghost btn-icon btn-sm move-btn move-up" title="Przesuń wcześniej" aria-label="Przesuń wcześniej">${iconSvg("up")}</button>
                <button type="button" class="btn btn-ghost btn-icon btn-sm move-btn move-down" title="Przesuń później" aria-label="Przesuń później">${iconSvg("down")}</button>
                <button type="button" class="btn btn-ghost btn-icon btn-sm remove-btn event-remove" title="Usuń zdarzenie" aria-label="Usuń zdarzenie">${iconSvg("x")}</button>
            </div>
        </div>`;
    block.querySelector(".stage-handle").draggable = true;
    block.appendChild(simEventBodyElement(kind, data));
    block.querySelector(".move-up").addEventListener("click", () => simMoveEvent(block, "up"));
    block.querySelector(".move-down").addEventListener("click", () => simMoveEvent(block, "down"));
    block.querySelector(".event-remove").addEventListener("click", () => {
        const container = simStagesContainer();
        block.remove();
        if (container) updateStageButtons(container);
    });
    return block;
}

function simEventBlocks(container = simStagesContainer()) {
    return container ? [...container.querySelectorAll(".event-block")] : [];
}

function simEventAgeInput(block) {
    return block.querySelector(block.dataset.eventKind === "obligation" ? ".obligation-start" : ".event-age");
}

function simEventAge(block) {
    const age = parseInt(simEventAgeInput(block)?.value, 10);
    return Number.isFinite(age) ? age : 0;
}

function simSetEventAge(block, age) {
    const input = simEventAgeInput(block);
    if (!input) return;
    const next = Math.max(0, Math.min(120, Math.round(age)));
    const previous = simEventAge(block);
    input.value = String(next);
    // Zobowiązanie przesuwa się w całości: koniec idzie za startem.
    if (block.dataset.eventKind === "obligation") {
        const end = block.querySelector(".obligation-end");
        const endAge = parseInt(end?.value, 10);
        if (end && Number.isFinite(endAge)) end.value = String(Math.min(120, endAge + (next - previous)));
    }
}

function simStageStart(block) {
    const age = parseInt(block.querySelector(".start-age")?.value, 10);
    return Number.isFinite(age) ? age : 0;
}

// Ustawia karty zdarzeń według wieku. Sortowanie jest stabilne względem
// obecnej kolejności, więc zdarzenia w tym samym wieku zachowują układ.
function simPlaceEvents(container = simStagesContainer()) {
    if (!container) return;
    const events = simEventBlocks(container)
        .map((block, index) => ({ block, index, age: simEventAge(block) }))
        .sort((a, b) => a.age - b.age || a.index - b.index);
    const stages = [...container.querySelectorAll(".stage-block")];
    events.forEach(({ block, age }) => {
        const before = stages.find((stage) => simStageStart(stage) >= age);
        container.insertBefore(block, before || null);
    });
}

// Wiek z miejsca na liście: jak następna karta (start etapu albo wiek
// zdarzenia); na końcu listy — co najmniej rok po starcie ostatniego etapu.
function simEventAgeFromPosition(block) {
    let next = block.nextElementSibling;
    while (next && !next.matches(".stage-block, .event-block")) next = next.nextElementSibling;
    if (next) return next.matches(".event-block") ? simEventAge(next) : simStageStart(next);
    const stages = [...simStagesContainer().querySelectorAll(".stage-block")];
    const lastStart = stages.length ? Math.max(...stages.map(simStageStart)) : 0;
    return Math.max(simEventAge(block), lastStart + 1);
}

function simListBlocks(container) {
    return [...container.querySelectorAll(".stage-block, .event-block")];
}

function simMoveEvent(block, direction) {
    const container = simStagesContainer();
    if (!container) return;
    const blocks = simListBlocks(container);
    const index = blocks.indexOf(block);
    const target = blocks[direction === "up" ? index - 1 : index + 1];
    if (!target) return;
    container.insertBefore(block, direction === "up" ? target : target.nextSibling);
    simDropEvent(block);
    block.querySelector(direction === "up" ? ".move-up" : ".move-down")?.focus();
}

// Po przestawieniu karty (strzałki, przeciąganie): wiek z nowego miejsca.
function simDropEvent(block) {
    simSetEventAge(block, simEventAgeFromPosition(block));
    if (block.dataset.eventKind === "obligation") syncObligationRedirects?.();
    updateStageButtons(simStagesContainer());
}

function simUpdateEventButtons(container) {
    const blocks = simListBlocks(container);
    blocks.forEach((block, index) => {
        if (!block.matches(".event-block")) return;
        const up = block.querySelector(".move-up");
        const down = block.querySelector(".move-down");
        if (up) up.disabled = index === 0;
        if (down) down.disabled = index === blocks.length - 1;
    });
}

function simAddEvent(kind, data = {}) {
    const container = simStagesContainer();
    if (!container) return null;
    if (simEventBlocks(container).length >= SIM_EVENT_LIMIT) {
        alert(`Plan może mieć maksymalnie ${SIM_EVENT_LIMIT} zdarzeń.`);
        return null;
    }
    const block = simCreateEventBlock(kind, data);
    container.appendChild(block);
    initNumControls(block);
    updateStageButtons(container);
    if (kind === "obligation") syncObligationRedirects?.();
    return block;
}

// Wczytanie planu: karty danego rodzaju zastępują dotychczasowe.
function simReplaceEvents(kinds, items, kindOf) {
    simEventBlocks()
        .filter((block) => kinds.includes(block.dataset.eventKind))
        .forEach((block) => block.remove());
    items.forEach((item) => simAddEvent(kindOf(item), item));
}

function simRenderEvents(events = []) {
    simReplaceEvents(["market", "cash"], events, (event) => (event.kind === "cash" ? "cash" : "market"));
}

function simRenderObligationEvents(obligations = []) {
    simReplaceEvents(
        ["obligation"],
        obligations.filter((item) => Number(item.monthly) > 0),
        () => "obligation"
    );
}

function simGatherEvents() {
    return simEventBlocks()
        .filter((block) => block.dataset.eventKind !== "obligation")
        .map((block) => {
            const name = block.querySelector(".event-name")?.value.trim();
            const age = parseInt(block.querySelector(".event-age")?.value, 10);
            if (!Number.isFinite(age)) return null;
            if (block.dataset.eventKind === "cash") {
                const value = parseFloat(block.querySelector(".event-amount")?.value) || 0;
                if (value <= 0) return null;
                const inflow = Boolean(block.querySelector(".event-inflow")?.checked);
                return { kind: "cash", name: name || (inflow ? "Wpływ" : "Wydatek"), age, amount: inflow ? value : -value };
            }
            const change = (parseFloat(block.querySelector(".event-change")?.value) || 0) / 100;
            if (change === 0) return null;
            const recovery = parseInt(block.querySelector(".event-recovery")?.value, 10);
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

// Wąski ekran: jeden przycisk „Dodaj” z opisanym menu zamiast trzech plusów.
// Pozycje wywołują te same akcje co przyciski na szerokim pasku.
function simInitAddMenu() {
    const button = document.getElementById("addMenuBtn");
    const menu = document.getElementById("addMenu");
    if (!button || !menu) return;
    const setOpen = (open) => {
        menu.hidden = !open;
        button.setAttribute("aria-expanded", String(open));
        if (!open) return;
        menu.querySelectorAll("[data-add-click]").forEach((item) => {
            item.disabled = Boolean(document.getElementById(item.dataset.addClick)?.disabled);
        });
        menu.querySelector(".add-menu-item:not(:disabled)")?.focus();
    };
    button.addEventListener("click", () => setOpen(menu.hidden));
    menu.addEventListener("click", (event) => {
        const item = event.target.closest(".add-menu-item");
        if (!item) return;
        setOpen(false);
        if (item.dataset.addClick) {
            document.getElementById(item.dataset.addClick)?.click();
            return;
        }
        document.querySelector(`#eventKindMenu [data-event-kind="${item.dataset.addEvent}"]`)?.click();
    });
    document.addEventListener("click", (event) => {
        if (menu.hidden || event.target.closest("#addMenu, #addMenuBtn")) return;
        setOpen(false);
    });
    document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || menu.hidden) return;
        setOpen(false);
        button.focus();
    });
}

// Menu rodzajów nad przyciskiem „Zdarzenie” na dolnym pasku.
function simInitEvents() {
    const container = simStagesContainer();
    const addBtn = document.getElementById("addEventBtn");
    const menu = document.getElementById("eventKindMenu");
    if (!container || !addBtn || !menu) return;
    const setOpen = (open) => {
        menu.hidden = !open;
        addBtn.setAttribute("aria-expanded", String(open));
        if (open) menu.querySelector("[data-event-kind]")?.focus();
    };
    addBtn.addEventListener("click", () => setOpen(menu.hidden));
    menu.addEventListener("click", (event) => {
        const button = event.target.closest("[data-event-kind]");
        if (!button) return;
        setOpen(false);
        const block = simAddEvent(button.dataset.eventKind);
        if (!block) return;
        block.scrollIntoView({ behavior: "smooth", block: "center" });
        block.querySelector(".event-name, .obligation-name")?.focus({ preventScroll: true });
    });
    document.addEventListener("click", (event) => {
        if (menu.hidden || event.target.closest("#eventKindMenu, #addEventBtn")) return;
        setOpen(false);
    });
    document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || menu.hidden) return;
        setOpen(false);
        addBtn.focus();
    });
    // Zmiana wieku przestawia kartę dopiero po wyjściu z niej (także karty
    // etapu, której start zmienia miejsce zdarzeń wokół).
    simInitAddMenu();
    container.addEventListener("focusout", (event) => {
        const block = event.target.closest?.(".stage-block, .event-block");
        if (!block || block.contains(event.relatedTarget)) return;
        updateStageButtons(container);
    });
}
