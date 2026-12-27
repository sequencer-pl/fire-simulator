// landing.js — ikony i przełącznik scenariusza w przykładowym planie.

(function () {
    function fillIcons(root) {
        root.querySelectorAll("[data-icon]").forEach((el) => {
            if (el.querySelector("svg")) return;
            el.insertAdjacentHTML("afterbegin", window.iconSvg(el.dataset.icon));
        });
    }

    function selectScenario(button) {
        const scenario = button.dataset.lnScenario;
        document.querySelectorAll("[data-ln-scenario]").forEach((other) => {
            const active = other === button;
            other.classList.toggle("is-selected", active);
            other.setAttribute("aria-checked", String(active));
        });
        const name = document.getElementById("lnScenarioName");
        const age = document.getElementById("lnFireAge");
        const desc = document.getElementById("lnScenarioDesc");
        if (name) name.textContent = scenario;
        if (age) age.textContent = button.dataset.lnAge || "";
        if (desc) desc.textContent = button.dataset.lnDesc || "";
        document.querySelectorAll("[data-ln-ribbon]").forEach((ribbon) => {
            ribbon.hidden = ribbon.dataset.lnRibbon !== scenario;
        });
    }

    document.addEventListener("DOMContentLoaded", () => {
        const root = document.querySelector(".ln");
        if (!root) return;
        fillIcons(root);
        const initial = root.querySelector("[data-ln-scenario].is-selected");
        if (initial) selectScenario(initial);
        root.addEventListener("click", (event) => {
            const button = event.target.closest("[data-ln-scenario]");
            if (button) selectScenario(button);
        });
    });
})();
