// nav.js — mobilne menu sekcji (natywny dialog) i aktywna pozycja nawigacji.

(function () {
    function fillIcons(root) {
        if (!root || typeof window.iconSvg !== "function") return;
        root.querySelectorAll("[data-site-icon]").forEach((el) => {
            if (el.querySelector("svg")) return;
            el.innerHTML = window.iconSvg(el.dataset.siteIcon);
        });
    }

    function currentKey() {
        const path = window.location.pathname;
        const params = new URLSearchParams(window.location.search);
        if (path === "/") return "home";
        if (path.startsWith("/compare")) return "compare";
        if (path.startsWith("/wizard")) return "wizard";
        if (path.startsWith("/help")) return "help";
        if (path.startsWith("/sim")) {
            const config = document.body.dataset.section === "konfiguracja"
                || params.get("view") === "config";
            return config ? "config" : "sim";
        }
        return "";
    }

    function syncSiteNav() {
        const key = currentKey();
        const active = { home: "", compare: "porownywarka", wizard: "asystent", sim: "edytor", config: "konfiguracja", help: "pomoc" }[key] || "";
        const activeTab = key === "config" ? "edytor" : active;
        document.querySelectorAll(".site-menu-link").forEach((link) => {
            if (link.dataset.siteLink === key) link.setAttribute("aria-current", "page");
            else link.removeAttribute("aria-current");
        });
        document.querySelectorAll(".topnav a[data-nav]").forEach((link) => {
            if (link.dataset.nav === active) link.setAttribute("aria-current", "page");
            else link.removeAttribute("aria-current");
        });
        document.querySelectorAll(".tabbar a[data-nav]").forEach((link) => {
            if (link.dataset.nav === activeTab) link.setAttribute("aria-current", "page");
            else link.removeAttribute("aria-current");
        });
        // Globalna Pomoc wraca do sekcji, z której ją otwarto.
        const helpFrom = key === "wizard" ? "wizard"
            : key === "sim" || key === "config" ? "sim"
                : key === "compare" ? "compare"
                    : key === "home" ? "home"
                        : "";
        document.querySelectorAll('.topnav a[data-nav="pomoc"], .site-menu-link[data-site-link="help"]').forEach((link) => {
            link.href = helpFrom ? `/help?from=${helpFrom}` : "/help";
        });
        document.querySelectorAll('.site-menu-link[data-site-link="privacy"]').forEach((link) => {
            link.href = `/help${helpFrom ? `?from=${helpFrom}` : ""}#dane-w-przegladarce`;
        });
    }

    function initSiteMenu() {
        fillIcons(document);
        syncSiteNav();
        const dialog = document.getElementById("siteMenu");
        const trigger = document.getElementById("siteMenuBtn");
        if (!dialog || !trigger) return;
        const closeBtn = document.getElementById("siteMenuClose");

        const setExpanded = (open) => trigger.setAttribute("aria-expanded", String(open));
        const close = () => {
            if (dialog.open && typeof dialog.close === "function") dialog.close();
            else {
                dialog.removeAttribute("open");
                document.body.classList.remove("menu-open");
                setExpanded(false);
                trigger.focus();
            }
        };
        trigger.addEventListener("click", () => {
            syncSiteNav();
            if (typeof dialog.showModal === "function") dialog.showModal();
            else dialog.setAttribute("open", "");
            document.body.classList.add("menu-open");
            setExpanded(true);
            dialog.querySelector("#siteMenuTitle")?.focus();
        });
        closeBtn?.addEventListener("click", close);
        dialog.addEventListener("close", () => {
            document.body.classList.remove("menu-open");
            setExpanded(false);
            trigger.focus();
        });
        dialog.addEventListener("click", (event) => {
            if (event.target === dialog) close();
        });
        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && dialog.open) {
                event.preventDefault();
                close();
            }
        });
        window.addEventListener("resize", () => {
            if (dialog.open && window.innerWidth > 640) close();
        });
    }

    window.syncSiteNav = syncSiteNav;
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initSiteMenu);
    } else {
        initSiteMenu();
    }
})();
