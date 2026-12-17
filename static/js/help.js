// help.js — ikony w kafelkach nawigacji i sekcjach pomocy.

(function () {
    function fillIcons(root) {
        root.querySelectorAll("[data-icon]").forEach((el) => {
            if (el.querySelector("svg")) return;
            el.insertAdjacentHTML("afterbegin", window.iconSvg(el.dataset.icon));
        });
    }

    document.addEventListener("DOMContentLoaded", () => {
        fillIcons(document.querySelector(".help") || document);
    });
})();
