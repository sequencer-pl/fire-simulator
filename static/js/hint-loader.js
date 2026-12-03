// hint-loader.js — wspólny loader długich obliczeń: pasek postępu i podpowiedź
// „Warto wiedzieć”, zmieniana co kilka sekund. Podpowiedzi podaje wywołujący.
// Wymaga: helpers.js (escapeHtml), icons.js (iconSvg).

(function () {
    const INTERVAL_MS = 6000;
    // Osobna kolejka na każdą listę podpowiedzi, wspólna dla wszystkich loaderów.
    const bags = new WeakMap();

    function shuffled(list) {
        const copy = [...list];
        for (let i = copy.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    }

    // opening: neutralne podpowiedzi na start; reszta losowo, bez powtórki z rzędu.
    function nextTip(tips, opening = []) {
        let state = bags.get(tips);
        if (!state) {
            state = { bag: [], last: "" };
            bags.set(tips, state);
        }
        if (!state.bag.length) {
            // Kolejka jest opróżniana od końca, więc neutralne trafiają na start.
            state.bag = [...shuffled(tips.filter((tip) => !opening.includes(tip))), ...opening];
        }
        let tip = state.bag.pop();
        if (tip === state.last && state.bag.length) {
            const swap = state.bag.pop();
            state.bag.push(tip);
            tip = swap;
        }
        state.last = tip;
        return tip;
    }

    function reset(tips) {
        bags.delete(tips);
    }

    function tipHtml(text) {
        return `<span class="wz-loader-tip-icon">${window.iconSvg("sun")}</span>
            <span class="wz-loader-tip-body">
                <span class="wz-loader-tip-label">Warto wiedzieć</span>
                <span class="wz-loader-tip-text">${window.escapeHtml(text)}</span>
            </span>`;
    }

    function html(title, progressLabel = "Trwa obliczanie") {
        return `<div class="loader card-inset" role="status" aria-live="polite" data-hint-loader>
            <div class="loader-body">
                <strong>${window.escapeHtml(title)}</strong>
                <div class="wz-loader-tip" aria-live="polite"></div>
                <div class="progress wz-loader-progress" role="progressbar" aria-label="${window.escapeHtml(progressLabel)}" aria-valuetext="Obliczanie">
                    <div class="progress-bar"></div>
                </div>
            </div>
        </div>`;
    }

    function stop(container) {
        if (!container?._hintTimer) return;
        clearInterval(container._hintTimer);
        container._hintTimer = null;
    }

    // Startuje rotację podpowiedzi w .wz-loader-tip wewnątrz container.
    function start(container, tips, opening = []) {
        const box = container?.querySelector(".wz-loader-tip");
        if (!box || !tips?.length) return;
        stop(container);
        const show = () => {
            if (!box.isConnected) {
                stop(container);
                return;
            }
            box.innerHTML = tipHtml(nextTip(tips, opening));
        };
        show();
        container._hintTimer = setInterval(show, INTERVAL_MS);
    }

    window.HintLoader = { html, start, stop, nextTip, reset };
})();
