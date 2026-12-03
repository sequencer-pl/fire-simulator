// landing-next.js — ikony i przełącznik scenariusza w przykładowym planie.

(function () {
    function fillIcons(root) {
        root.querySelectorAll("[data-icon]").forEach((el) => {
            if (el.querySelector("svg")) return;
            el.insertAdjacentHTML("afterbegin", window.iconSvg(el.dataset.icon));
        });
    }

    function selectScenario(button) {
        document.querySelectorAll("[data-ln-scenario]").forEach((other) => {
            const active = other === button;
            other.classList.toggle("is-selected", active);
            other.setAttribute("aria-checked", String(active));
        });
        const budget = document.getElementById("lnBudget");
        const name = document.getElementById("lnScenarioName");
        if (budget) budget.textContent = button.dataset.lnBudget;
        if (name) name.textContent = button.dataset.lnScenario;
    }

    document.addEventListener("DOMContentLoaded", () => {
        const root = document.querySelector(".ln");
        if (!root) return;
        fillIcons(root);
        root.addEventListener("click", (event) => {
            const button = event.target.closest("[data-ln-scenario]");
            if (button) selectScenario(button);
        });
    });
})();
