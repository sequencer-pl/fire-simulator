// hint-loader.js — wspólny loader długich obliczeń: pasek postępu, podpowiedź
// „Warto wiedzieć” i modal. Wspólną pulę podpowiedzi udostępnia HintLoader.TIPS.
// Wymaga: helpers.js (escapeHtml), icons.js (iconSvg).

(function () {
    const INTERVAL_MS = 8000;
    // Osobna kolejka na każdą listę podpowiedzi, wspólna dla wszystkich loaderów.
    const bags = new WeakMap();

    const TIPS = [
        // Cierpliwość, czas i oczekiwanie

        "Procent składany wynagradza cierpliwość. Ten pasek postępu sprawdza ją tylko przez chwilę.",
        "Plan FIRE to maraton, nie sprint. Szkoda tylko, że maraton nie ma opcji pominięcia pierwszych 30 kilometrów.",
        "Czas w rynku bije timing rynku. Przynajmniej w teorii, którą wyjątkowo łatwo zrozumieć na wykresie historycznym.",
        "Spokojnie. Twoja wolność finansowa nie przyjdzie szybciej tylko dlatego, że patrzysz na pasek postępu.",
        "Każdy chce efektów procentu składanego. Mało kto ma cierpliwość, żeby doczekać chwili, w której je widać.",
        "Symulacja trwa sekundy. Oszczędzanie — lata.",
        "Za chwilę zobaczysz wynik symulacji. Przyszłości niestety nie.",
        "Za chwilę zobaczysz trzy scenariusze. Żaden nie jest przepowiednią.",
        "Ten symulator działa znacznie szybciej niż procent składany.",
        "Wynik — za chwilę. Konsekwencje — za dwadzieścia lat.",
        "Ten pasek postępu nie ma nic wspólnego z postępem Twojego portfela.",

        // Pieniądze i życie

        "Możesz mieć wszystko, czego chcesz. Problem w tym, że wtedy nie będziesz mieć pieniędzy.",
        "Bogactwo jest przereklamowane. Wystarczy przestać udawać, że lubi się poniedziałki.",
        "Prawdziwy luksus to nie samochód. To możliwość powiedzenia szefowi, co się naprawdę myśli.",
        "Nie oszczędzasz po to, żeby umrzeć z największym portfelem. To byłaby dość kiepska strategia.",
        "Rynek potrafi zepsuć plan FIRE. Nowy samochód co trzy lata też.",

        // Czas i rynek

        "Inwestowanie długoterminowe jest trudne głównie dlatego, że jest długoterminowe.",
        "Każdy potrafi czytać wykres w lewo.",
        "Długi horyzont nie naprawi złej strategii. Da Ci tylko więcej czasu na obserwowanie jej porażki.",
        "Nikt nie wie, kiedy rynek spadnie. Ci, którzy twierdzą inaczej, zwykle sprzedają szkolenia.",
        "Rynek nie wie, że istniejesz. I całe szczęście, bo nie musisz mu niczego udowadniać.",
        "Kupowanie tanio i sprzedawanie drogo brzmi banalnie. Dlatego większość ludzi robi dokładnie odwrotnie.",
        "Giełda jest jedynym miejscem, w którym ludzie uciekają ze sklepu, gdy przeceny są największe.",
        "Trudno jest prognozować, szczególnie jeśli prognozy te dotyczą przyszłości.",
        "Tym razem jest inaczej. Najdroższe zdanie w historii inwestowania.",
        "Historyczna stopa zwrotu mówi, co się wydarzyło. Reklamy funduszy mówią, że to się powtórzy.",
        "Reguła 4% powstała na danych z USA. Polska giełda nic o tym nie wie.",
        "Średni zwrot 7% nie oznacza, że jakikolwiek rok przyniósł 7%.",
        "Spadek cen o 30% na wykresie to kreska. Na koncie to kilka lat oszczędności.",
        "Rynek może pozostać nieracjonalny dłużej, niż starczy Ci pieniędzy.",

        // Ryzyko i niepewność

        "Każdy plan opiera się na założeniach. Przyszłość ma jednak irytujący zwyczaj, żeby ich nie przestrzegać.",
        "ROI z symulacji nie jest obietnicą. Jest hipotezą, dopóki rynek nie powie: sprawdzam.",
        "Spadek cen o 50% wymaga wzrostu o 100%, żeby wrócić do punktu wyjścia.",
        "Jeśli Twój plan zakłada ROI 15% rocznie, to może zamiast symulować FIRE, zasymuluj jednorożca.",
        "Jeśli plan działa wyłącznie przy optymistycznych założeniach, to nie jest plan. To życzenie z Excela.",
        "Excel przyjmie każdą stopę zwrotu. Rynek — niekoniecznie.",
        "Ryzyko rynkowe możesz ograniczyć, trzymając gotówkę. Wtedy zaczynasz martwić się inflacją. Ryzyko nie lubi bezrobocia.",

        // Podatki, ZUS i polskie realia

        "IKE i IKZE nie zarabiają więcej. Po prostu mniej oddają.",
        "Podatek Belki ma jedną zaletę: płacisz go tylko od zysku. To w zasadzie cała lista zalet.",
        "Lokata na 6% przy inflacji 6% to bardzo bezpieczny sposób na stanie w miejscu. Po Belce — nawet nie w miejscu.",
        "Inflacja nie zabiera Ci banknotów. Zabiera to, co możesz za nie kupić.",
        "Gotówka nie straci 30% w miesiąc. Przy inflacji 2,5% zajmie jej to spokojnie 14 lat.",
        "Inflacja 3% brzmi niewinnie. Po 24 latach ceny są dwa razy wyższe.",
        "Opłata 1% rocznie brzmi skromnie. Przez 30 lat zjada mniej więcej co czwartą złotówkę.",
        "Podatki są pewne. Stopy zwrotu już niekoniecznie.",
        "W PPK pracodawca i państwo dopłacają za to, że zostajesz. Mimo to spora część ludzi się wypisuje.",
        "Emerytura z ZUS to kapitał podzielony przez długość dalszego życia. Matematyka jest prosta. Wynik — rzadko przyjemny.",
        "ZUS to nie skarbonka, tylko ubezpieczenie od długiego życia. Portfel może się skończyć. Dożywotnia emerytura — z definicji nie.",
        "Najgorszy scenariusz dla portfela to nie krach. To dożyć setki bez emerytury.",
        "Ani ten symulator, ani kalkulator ZUS nie wie, co Sejm uchwali w 2040 roku.",

        // Zachowanie i psychologia

        "Oglądanie portfela codziennie nie zwiększa stopy zwrotu.",
        "Jeśli strategia wymaga codziennego sprawdzania, czy nadal działa, to raczej hobby niż strategia.",
        "Zmiana strategii po każdym spadku to też strategia, tylko kosztowna.",
        "Wybór strategii jest łatwy. Trudniej jest jej nie zmieniać co tydzień.",
        "Czasem najlepszą decyzją inwestycyjną jest nie robić nic. Dla niektórych okazuje się to zadaniem ekstremalnie trudnym.",
        "Człowiek potrafi racjonalizować niemal każdą decyzję. Szczególnie tę, którą już podjął.",
        "Podnoszenie standardu życia wraz z pensją to inflacja na własne życzenie.",
        "Najłatwiej wydaje się pieniądze, których nie widzimy. Dlatego karta kredytowa jest tak doskonałym wynalazkiem.",
        "Twój portfel nie potrzebuje emocjonalnego wsparcia. Potrzebuje świętego spokoju.",

        // FIRE i niezależność finansowa

        "Wiek FIRE to wynik oszczędności, nie odwagi.",
        "Możesz pracować do siedemdziesiątki. To też jest strategia. Niekoniecznie dobra, ale matematycznie dopuszczalna.",
        "Nie musisz być Warrenem Buffettem, żeby przejść na FIRE. On sam zresztą nigdy nie przeszedł.",
        "Warren Buffett był milionerem przed 35. urodzinami, a pracował po dziewięćdziesiątkę. Najwyraźniej FI bez RE też się liczy.",
        "Możesz przejść na emeryturę w wieku 35 lat. Wystarczy, że odziedziczysz kilka milionów.",
        "Nie każda osoba z drogim zegarkiem jest bogata. Niektóre po prostu mają drogi zegarek.",

        // Wpłaty a procent składany

        "Na starcie wpłaty biją stopę zwrotu. Dołożenie 1 000 zł do 1 000 zł to +100%. Żaden uczciwy fundusz tyle nie obiecuje.",
        "Przy milionie w portfelu 8% zwrotu to 80 000 zł rocznie. Odkładając po 1 000 zł miesięcznie, zbierasz to prawie 7 lat.",
        "Przy małym kapitale liczy się każda wpłata. Przy dużym — każdy ułamek procenta.",
        "Pierwszy milion zbudują głównie Twoje wpłaty. Kolejne — w coraz większej części procent składany.",
    ];

    function shuffled(list) {
        const copy = [...list];
        for (let i = copy.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    }

    // opening: neutralne podpowiedzi na start (też tasowane); reszta losowo,
    // bez powtórki z rzędu.
    function nextTip(tips, opening = []) {
        let state = bags.get(tips);
        if (!state) {
            state = { bag: [], last: "" };
            bags.set(tips, state);
        }
        if (!state.bag.length) {
            // Kolejka jest opróżniana od końca, więc otwierające trafiają na start.
            state.bag = [
                ...shuffled(tips.filter((tip) => !opening.includes(tip))),
                ...shuffled(opening),
            ];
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

    const modalId = "hintLoaderDialog";

    function modal() {
        let dialog = document.getElementById(modalId);
        if (dialog) return dialog;
        dialog = document.createElement("dialog");
        dialog.className = "wz-quick-modal";
        dialog.id = modalId;
        dialog.innerHTML = `<div class="wz-quick-modal-panel" tabindex="-1">
            <div data-hint-loader-slot></div>
        </div>`;
        dialog.addEventListener("cancel", (event) => event.preventDefault());
        document.body.appendChild(dialog);
        return dialog;
    }

    // Modal z tym samym loaderem dla operacji, które zasłaniają cały wynik.
    function showModal({
        title,
        progressLabel = "Trwa obliczanie",
        label = progressLabel,
        tips = TIPS,
        opening = [],
    }) {
        const dialog = modal();
        const slot = dialog.querySelector("[data-hint-loader-slot]");
        const panel = dialog.querySelector(".wz-quick-modal-panel");
        slot.innerHTML = html(title, progressLabel);
        dialog.setAttribute("aria-label", label);
        start(slot, tips, opening);
        if (typeof dialog.showModal === "function") {
            if (!dialog.open) dialog.showModal();
        } else {
            dialog.setAttribute("open", "");
        }
        panel?.focus({ preventScroll: true });
        return dialog;
    }

    function hideModal() {
        const dialog = document.getElementById(modalId);
        if (!dialog) return;
        const slot = dialog.querySelector("[data-hint-loader-slot]");
        if (slot) {
            stop(slot);
            slot.innerHTML = "";
        }
        if (typeof dialog.close === "function" && dialog.open) {
            dialog.close();
        } else {
            dialog.removeAttribute("open");
        }
    }

    window.HintLoader = { html, start, stop, nextTip, reset, showModal, hideModal, TIPS };
})();
