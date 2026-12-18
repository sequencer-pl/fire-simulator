// help.js — ikony i delikatne podświetlanie aktywnej sekcji w spisie treści.

(function () {
    function fillIcons(root) {
        root.querySelectorAll("[data-icon]").forEach((el) => {
            if (el.querySelector("svg")) return;
            el.insertAdjacentHTML("afterbegin", window.iconSvg(el.dataset.icon));
        });
    }

    function initTocSpy() {
        const links = [...document.querySelectorAll(".help-toc-link")];
        if (!links.length || !("IntersectionObserver" in window)) return;
        const byId = new Map(links.map((link) => [link.getAttribute("href").slice(1), link]));
        const sections = [...document.querySelectorAll(".help-card[id]")].filter((section) =>
            byId.has(section.id),
        );
        if (!sections.length) return;
        const visible = new Map();
        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => visible.set(entry.target.id, entry.isIntersecting));
                const active = sections.find((section) => visible.get(section.id));
                links.forEach((link) => {
                    const isActive = Boolean(active) && link === byId.get(active.id);
                    link.classList.toggle("is-active", isActive);
                    if (isActive) link.setAttribute("aria-current", "location");
                    else link.removeAttribute("aria-current");
                });
            },
            { rootMargin: "-20% 0px -65% 0px", threshold: 0 },
        );
        sections.forEach((section) => observer.observe(section));
    }

    document.addEventListener("DOMContentLoaded", () => {
        const root = document.querySelector(".help") || document;
        fillIcons(root);
        initTocSpy();
    });
})();
