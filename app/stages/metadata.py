"""Static stage metadata: descriptions, field hints, account info, and UI definitions.

All Polish labels and descriptions are intentionally kept as-is because they
are user-facing strings.
"""

from typing import Any

# Canonical processing order for stages.
STAGE_ORDER = ["akumulacja", "realizacja"]

# Product descriptions and links (tooltip content on card headers).
ACCOUNT_INFO = {
    "broker": {
        "description": (
            "Zwykły rachunek maklerski. Zyski ze sprzedaży są opodatkowane 19% "
            "(podatek Belki) od nadwyżki ponad wpłacony kapitał."
        ),
    },
    "lokata": {
        "description": (
            "Lokata bankowa. Odsetki (zysk) są opodatkowane 19% ryczałtem pobieranym przez bank."
        ),
    },
    "obligacje": {
        "description": (
            "Obligacje skarbowe. Zyski (odsetki) opodatkowane 19% podatkiem "
            "Belki. Dla obligacji indeksowanych inflacją (EDO, COI) realna stopa "
            "zwrotu to marża ponad inflację."
        ),
    },
    "gotowka": {
        "description": (
            "Gotówka na rachunku, bez oprocentowania. Realnie traci na wartości "
            "wskutek inflacji (domyślnie -2,5% rocznie)."
        ),
    },
    "ike": {
        "description": (
            "Indywidualne Konto Emerytalne. Wpłaty objęte rocznym limitem; wypłaty "
            "po 60. r.ż. są całkowicie zwolnione z podatku od zysków."
        ),
    },
    "ikze": {
        "description": (
            "Indywidualne Konto Zabezpieczenia Emerytalnego. Wpłaty odliczane od "
            "dochodu (bonus podatkowy), wypłaty po 65. r.ż. opodatkowane ryczałtem "
            "10%; wcześniejszy zwrot — skalą PIT od całej kwoty."
        ),
    },
    "oipe": {
        "description": (
            "OIPE — konto emerytalne o zasadach zbliżonych do IKE: wypłaty po 60. "
            "r.ż. zwolnione z podatku od zysków, osobny roczny limit wpłat."
        ),
    },
    "ppk": {
        "description": (
            "Pracownicze Plany Kapitałowe. Składki pracownika i pracodawcy od "
            "podstawy wynagrodzenia + dopłaty państwa: 240 zł rocznie i 250 zł "
            "powitalne. Po 60. r.ż. wypłata bez podatku od zysków."
        ),
        "url": "https://www.mojeppk.pl/",
    },
    "ppe": {
        "description": (
            "Pracowniczy Program Emerytalny. Składkę podstawową finansuje "
            "pracodawca (max 7% wynagrodzenia); uczestnik może dopłacać dodatkową "
            "składkę w ramach rocznego limitu."
        ),
        "url": "https://www.mojeppk.pl/",
    },
    "oki_inw": {
        "description": (
            "OKI inwestycyjne (od 2027) — rachunek, w którym zamiast podatku Belki "
            "od zysków płacisz roczny podatek od wartości aktywów ponad wspólny limit "
            "zwolnienia dla wszystkich kont OKI. W ramach tego limitu mniejsza część "
            "może przypadać na aktywa oszczędnościowe. Wypłaty w każdym wieku bez "
            "podatku od zysku. Stawki i limity: Konfiguracja."
        ),
    },
    "oki_osk": {
        "description": (
            "OKI oszczędnościowe (od 2027) — lokaty i obligacje skarbowe na rachunku "
            "OKI. W ramach wspólnego limitu OKI zwolniona jest tylko część "
            "oszczędnościowa do własnego progu; nadwyżka podlega rocznemu podatkowi "
            "od wartości aktywów. Stawki i limity: Konfiguracja."
        ),
    },
    "krypto": {
        "description": (
            "Kryptowaluty. 19% od zysku przy sprzedaży za złotówki (PIT-38, FIFO); "
            "zamiany krypto→krypto są neutralne podatkowo."
        ),
    },
    "zus": {
        "description": (
            "ZUS — obowiązkowy system emerytalny. Składki 19,52% podstawy, kapitał "
            "waloryzowany; emerytura wyliczana z kapitału i tablic dalszego trwania "
            "życia (ŚDTŻ)."
        ),
        "url": "https://www.zus.pl/",
    },
    "nieruchomosc": {
        "description": (
            "Nieruchomość inwestycyjna (na wynajem lub pod wzrost wartości). "
            "Niepodzielne aktywo: jej wartość rośnie wg realnego ROI, czynsz najmu "
            "(opodatkowany ryczałtem 8,5% do 100 tys. zł/rok i 12,5% powyżej) "
            "zasila portfel w akumulacji lub wypłaty w realizacji, a opcjonalnie "
            "można ją spieniężyć w wybranym wieku (0% PIT po 5 latach)."
        ),
    },
}

# Short descriptive hints for form fields (tooltip text next to field labels).
FIELD_HINTS = {
    "custom_name": (
        "Opcjonalna własna nazwa konta (np. „Lokata mBank”, „XTB — ETF”, „IBKR — Akcje”, "
        "„Kawalerka Kraków”), wyświetlana w tabelach i na wykresach."
    ),
    "starting_balance": "Saldo zgromadzone na starcie etapu (przenoszone między etapami).",
    "annual_contribution": "Dopłata wnoszona co roku (równymi ratami przez cały etap).",
    "buffer": "Kwota, która zostaje na koncie po etapie (nie jest wypłacana).",
    "monthly_base": (
        "Miesięczne wynagrodzenie brutto — podstawa wymiaru składek "
        "(ZUS/PPK/PPE) lub dochodu do wyliczenia oszczędności podatkowej (IKZE)."
    ),
    "employee_pct": "Wpłata pracownika (% podstawy, ustawowo min. 2%).",
    "employer_pct": "Wpłata pracodawcy (% podstawy, min. 1,5%, max 4%).",
    "state_topups": (
        "Dopłaty państwa: 240 zł rocznie + 250 zł powitalne w pierwszym roku akumulacji."
    ),
    "starting_balance_ofe": "Zgromadzony kapitał w OFE.",
    "ofe_member": "Członek OFE: część składki (2,92 pkt) trafia do OFE i rośnie wg ROI.",
    "waloryzacja_skladek": "Roczna waloryzacja składek zgromadzonych w ZUS.",
    "waloryzacja_swiadczenia": "Roczna waloryzacja wypłacanego świadczenia emerytalnego.",
    "monthly_pension": "Świadczenie miesięczne; 0 = wylicz z kapitału i tablic ŚDTŻ.",
    "asset_exemption": (
        "Próg zwolnienia w OKI. Konta OKI dzielą wspólny limit 100 000 zł; "
        "w jego ramach część oszczędnościowa (lokaty/obligacje) do 25 000 zł."
    ),
    "cost_basis_enabled": (
        "Zaznacz, jeśli znasz koszty zakupu (cenę nabycia). "
        "Dzięki temu podatek 19% naliczany jest tylko od zysku, "
        "a nie od całej kwoty wypłaty."
    ),
    "cost_basis": ("Łączny koszt zakupu (wpłacony kapitał) — podatek zapłacisz tylko od różnicy."),
    "rental_income_monthly": (
        "Miesięczny przychód z wynajmu (po kosztach administracyjnych, przed ryczałtem). "
        "Silnik automatycznie potrąca ryczałt 8,5% (12,5% powyżej 100 tys. zł/rok)."
    ),
    "liquidation_age": (
        "Opcjonalny wiek sprzedaży nieruchomości (0 = nie sprzedawaj, czerp czynsz). "
        "W podanym wieku cała wartość nieruchomości zasila płynny portfel z 0% PIT."
    ),
}

ROI_HINTS = {
    "broker": (
        "Roczna stopa zwrotu realna (ponad inflacją), brutto — przed Belką. "
        "Podatek 19% od zysku silnik nalicza przy wypłacie."
    ),
    "krypto": (
        "Roczna stopa zwrotu realna (ponad inflacją), brutto — przed Belką. "
        "Podatek 19% od zysku silnik nalicza przy wypłacie."
    ),
    "obligacje": (
        "Roczna stopa zwrotu realna (ponad inflacją), brutto — przed Belką. "
        "Podatek 19% od zysku silnik nalicza przy wypłacie."
    ),
    "lokata": (
        "Roczna stopa zwrotu realna (ponad inflacją), brutto — przed Belką. "
        "Belka 19% rozliczana co okres; silnik przelicza nominalnie i urealnia."
    ),
    "ike": (
        "Roczna stopa zwrotu realna (ponad inflacją), brutto — przed podatkiem "
        "od wypłaty. Po 60. r.ż. zwykle 0%."
    ),
    "ikze": (
        "Roczna stopa zwrotu realna (ponad inflacją), brutto — przed ryczałtem "
        "10% (po 65. r.ż.) lub skalą PIT (przed 65.)."
    ),
    "ppk": (
        "Roczna stopa zwrotu realna (ponad inflacją), brutto — przed podatkiem "
        "od wypłaty. Po 60. r.ż. zwykle 0%."
    ),
    "ppe": (
        "Roczna stopa zwrotu realna (ponad inflacją), brutto — przed podatkiem "
        "od wypłaty. Po 60. r.ż. zwykle 0%."
    ),
    "oipe": (
        "Roczna stopa zwrotu realna (ponad inflacją), brutto — przed podatkiem "
        "od wypłaty. Po 60. r.ż. zwykle 0%."
    ),
    "oki_inw": (
        "Roczna stopa zwrotu realna (ponad inflacją), brutto — przed rocznym "
        "podatkiem od aktywów (0,85%)."
    ),
    "oki_osk": (
        "Roczna stopa zwrotu realna (ponad inflacją), brutto — przed rocznym "
        "podatkiem od aktywów (0,85%)."
    ),
    "zus": "ROI części kapitału w OFE; reszta kapitału ZUS rośnie przez waloryzację.",
    "nieruchomosc": (
        "Realna zmiana wartości rynkowej samej nieruchomości (ponad inflacją). "
        "Przychód z wynajmu podaj w osobnym polu."
    ),
}

STAGE_META: dict[str, dict[str, Any]] = {
    "akumulacja": {
        "label": "Akumulacja",
        "description": "Etap akumulacji kapitału - oszczędzanie i inwestowanie",
        "type": "accumulation",
        "available_accounts": {
            "broker": {
                "label": "Broker",
                "fields": {
                    "starting_balance": {
                        "label": "Saldo startowe",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["starting_balance"],
                    },
                    "annual_contribution": {
                        "label": "Dopłata roczna",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["annual_contribution"],
                    },
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["broker"],
                    },
                    "cost_basis_enabled": {
                        "label": "Koszty zakupu",
                        "type": "checkbox",
                        "hint": FIELD_HINTS["cost_basis_enabled"],
                    },
                    "cost_basis": {
                        "label": "Koszt zakupu (zł)",
                        "type": "number",
                        "step": 1000,
                        "visible_when": "cost_basis_enabled",
                        "hint": FIELD_HINTS["cost_basis"],
                    },
                },
            },
            "ike": {
                "label": "IKE",
                "fields": {
                    "starting_balance": {
                        "label": "Saldo startowe",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["starting_balance"],
                    },
                    "annual_contribution": {
                        "label": "Dopłata roczna",
                        "type": "number",
                        "step": 1000,
                        "hint": (
                            "Dopłata wnoszona co roku. Limit roczny ustawowy — "
                            "przekroczenie to błąd konfiguracji."
                        ),
                    },
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["ike"],
                    },
                    "vehicle": {
                        "label": "Rodzaj inwestycji",
                        "type": "select",
                        "options": [
                            {"value": "broker", "label": "Maklerskie"},
                            {"value": "fund", "label": "Funduszowe"},
                            {"value": "savings", "label": "Oszczędnościowe"},
                        ],
                        "hint": (
                            "Co jest w środku opakowania. Maklerskie i funduszowe "
                            "zmieniają wartość w zdarzeniach rynkowych (krach), "
                            "oszczędnościowe (lokaty, obligacje) nie. ROI ustawiasz osobno."
                        ),
                    },
                },
            },
            "ikze": {
                "label": "IKZE",
                "fields": {
                    "starting_balance": {
                        "label": "Saldo startowe",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["starting_balance"],
                    },
                    "annual_contribution": {
                        "label": "Dopłata roczna",
                        "type": "number",
                        "step": 1000,
                        "hint": (
                            "Dopłata wnoszona co roku. Limit roczny zależy od formy "
                            "zatrudnienia (etat albo działalność), wartości: Konfiguracja."
                        ),
                    },
                    "monthly_base": {
                        "label": "Wynagrodzenie (brutto)",
                        "type": "number",
                        "step": 100,
                        "hint": FIELD_HINTS["monthly_base"],
                    },
                    "ikze_tax_regime": {
                        "label": "Opodatkowanie dochodu",
                        "type": "select",
                        "options": [
                            {"value": "scale", "label": "Skala PIT"},
                            {"value": "flat_19", "label": "Podatek liniowy"},
                            {"value": "lump_sum", "label": "Ryczałt"},
                        ],
                        "hint": (
                            "Od formy opodatkowania zależy ulga IKZE. Na skali wpłata "
                            "obniża dochód, więc ulga zależy od progu. Na liniowym "
                            "i ryczałcie zwrot to stawka podatku razy wpłata."
                        ),
                    },
                    "ikze_lump_sum_rate": {
                        "label": "Stawka ryczałtu",
                        "type": "select",
                        "visible_when": "ikze_tax_regime=lump_sum",
                        "options": [
                            {"value": "0.055", "label": "5,5%"},
                            {"value": "0.085", "label": "8,5%"},
                            {"value": "0.12", "label": "12%"},
                            {"value": "0.14", "label": "14%"},
                            {"value": "0.15", "label": "15%"},
                        ],
                        "hint": "Stawka ryczałtu od przychodów ewidencjonowanych.",
                    },
                    "ikze_refund_target": {
                        "label": "Zwrot podatku",
                        "type": "select",
                        "options": [
                            {"value": "", "label": "— wybierz konto —"},
                            {"value": "auto", "label": "Auto (IKE → OIPE → broker)"},
                            {"value": "ike", "label": "IKE"},
                            {"value": "oipe", "label": "OIPE"},
                            {"value": "broker", "label": "Broker"},
                            {"value": "lokata", "label": "Lokata"},
                            {"value": "obligacje", "label": "Obligacje"},
                            {"value": "oki_inw", "label": "OKI (instrumenty)"},
                            {"value": "oki_osk", "label": "OKI (oszczędności)"},
                            {"value": "krypto", "label": "Krypto"},
                            {"value": "gotowka", "label": "Gotówka"},
                            {"value": "none", "label": "Nie reinwestuj"},
                        ],
                        "hint": (
                            "Wybierz konto, na które ma trafiać zwrot z ulgi IKZE. "
                            "Konto zostanie automatycznie dodane do etapu, a część "
                            "jego wpływów będzie pochodziła z tego zwrotu. IKE/OIPE "
                            "przyjmą zwrot tylko do wysokości rocznego limitu wpłat. "
                            "„Nie reinwestuj” oznacza, że ulga tylko obniża podatek."
                        ),
                    },
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["ikze"],
                    },
                    "vehicle": {
                        "label": "Rodzaj inwestycji",
                        "type": "select",
                        "options": [
                            {"value": "broker", "label": "Maklerskie"},
                            {"value": "fund", "label": "Funduszowe"},
                            {"value": "savings", "label": "Oszczędnościowe"},
                        ],
                        "hint": (
                            "Co jest w środku opakowania. Maklerskie i funduszowe "
                            "zmieniają wartość w zdarzeniach rynkowych (krach), "
                            "oszczędnościowe (lokaty, obligacje) nie. ROI ustawiasz osobno."
                        ),
                    },
                },
            },
            "oipe": {
                "label": "OIPE",
                "fields": {
                    "starting_balance": {
                        "label": "Saldo startowe",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["starting_balance"],
                    },
                    "annual_contribution": {
                        "label": "Dopłata roczna",
                        "type": "number",
                        "step": 1000,
                        "hint": (
                            "Dopłata wnoszona co roku. Limit roczny ustawowy — "
                            "przekroczenie to błąd konfiguracji."
                        ),
                    },
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["oipe"],
                    },
                },
            },
            "oki_inw": {
                "label": "OKI inwestycyjne",
                "fields": {
                    "starting_balance": {
                        "label": "Saldo startowe",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["starting_balance"],
                    },
                    "annual_contribution": {
                        "label": "Dopłata roczna",
                        "type": "number",
                        "step": 1000,
                        "hint": (
                            "Dopłata wnoszona co roku. Powyżej wspólnego limitu OKI "
                            "(100 000 zł) płacisz podatek od wartości aktywów od nadwyżki."
                        ),
                    },
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["oki_inw"],
                    },
                },
            },
            "oki_osk": {
                "label": "OKI oszczędnościowe",
                "fields": {
                    "starting_balance": {
                        "label": "Saldo startowe",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["starting_balance"],
                    },
                    "annual_contribution": {
                        "label": "Dopłata roczna",
                        "type": "number",
                        "step": 1000,
                        "hint": (
                            "Dopłata wnoszona co roku. W ramach wspólnego limitu OKI "
                            "zwolnienie części oszczędnościowej wynosi 25 000 zł."
                        ),
                    },
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["oki_osk"],
                    },
                },
            },
            "krypto": {
                "label": "Krypto",
                "fields": {
                    "starting_balance": {
                        "label": "Saldo startowe",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["starting_balance"],
                    },
                    "annual_contribution": {
                        "label": "Dopłata roczna",
                        "type": "number",
                        "step": 1000,
                        "hint": "Dopłata roczna (kupno kryptowalut za złotówki).",
                    },
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["krypto"],
                    },
                    "cost_basis_enabled": {
                        "label": "Koszty zakupu",
                        "type": "checkbox",
                        "hint": FIELD_HINTS["cost_basis_enabled"],
                    },
                    "cost_basis": {
                        "label": "Koszt zakupu (zł)",
                        "type": "number",
                        "step": 1000,
                        "visible_when": "cost_basis_enabled",
                        "hint": FIELD_HINTS["cost_basis"],
                    },
                },
            },
            "ppk": {
                "label": "PPK",
                "fields": {
                    "starting_balance": {
                        "label": "Saldo startowe",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["starting_balance"],
                    },
                    "monthly_base": {
                        "label": "Wynagrodzenie (brutto)",
                        "type": "number",
                        "step": 100,
                        "hint": FIELD_HINTS["monthly_base"],
                    },
                    "employee_pct": {
                        "label": "Wpłata pracownika",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": FIELD_HINTS["employee_pct"],
                    },
                    "employer_pct": {
                        "label": "Wpłata pracodawcy",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": FIELD_HINTS["employer_pct"],
                    },
                    "state_topups": {
                        "label": "Dopłaty państwa",
                        "type": "checkbox",
                        "hint": FIELD_HINTS["state_topups"],
                    },
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["ppk"],
                    },
                },
            },
            "ppe": {
                "label": "PPE",
                "fields": {
                    "starting_balance": {
                        "label": "Saldo startowe",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["starting_balance"],
                    },
                    "monthly_base": {
                        "label": "Wynagrodzenie (brutto)",
                        "type": "number",
                        "step": 100,
                        "hint": FIELD_HINTS["monthly_base"],
                    },
                    "employer_pct": {
                        "label": "Składka pracodawcy",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": (
                            "Składka podstawowa finansowana przez pracodawcę "
                            "(% podstawy, ustawowo max 7%)."
                        ),
                    },
                    "annual_contribution": {
                        "label": "Składka dodatkowa",
                        "type": "number",
                        "step": 1000,
                        "hint": (
                            "Dodatkowa składka uczestnika wnoszona rocznie (limit roczny ustawowy)."
                        ),
                    },
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["ppe"],
                    },
                },
            },
            "gotowka": {
                "label": "Gotówka",
                "fields": {
                    "starting_balance": {
                        "label": "Saldo startowe",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["starting_balance"],
                    },
                    "annual_contribution": {
                        "label": "Dopłata roczna",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["annual_contribution"],
                    },
                },
            },
            "lokata": {
                "label": "Lokata",
                "fields": {
                    "starting_balance": {
                        "label": "Saldo startowe",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["starting_balance"],
                    },
                    "annual_contribution": {
                        "label": "Dopłata roczna",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["annual_contribution"],
                    },
                    "roi": {
                        "label": "Oprocentowanie",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["lokata"],
                    },
                    "lokata_term_months": {
                        "label": "Czas lokaty",
                        "type": "select",
                        "options": [
                            {"value": 1, "label": "1 mies."},
                            {"value": 2, "label": "2 mies."},
                            {"value": 3, "label": "3 mies."},
                            {"value": 4, "label": "4 mies."},
                            {"value": 6, "label": "6 mies."},
                            {"value": 12, "label": "12 mies."},
                            {"value": 24, "label": "24 mies."},
                            {"value": 36, "label": "36 mies."},
                            {"value": 60, "label": "60 mies."},
                        ],
                        "hint": (
                            "Długość pojedynczej lokaty. Belka jest pobierana "
                            "na koniec każdego okresu, a odsetki doliczane do "
                            "kapitału (kapitalizacja)."
                        ),
                    },
                },
            },
            "obligacje": {
                "label": "Obligacje",
                "fields": {
                    "starting_balance": {
                        "label": "Saldo startowe",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["starting_balance"],
                    },
                    "annual_contribution": {
                        "label": "Dopłata roczna",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["annual_contribution"],
                    },
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": (
                            "Roczna stopa zwrotu realna (ponad inflacją). Dla obligacji "
                            "indeksowanych (EDO, COI) wpisz realną marżę ponad inflację (np. 2%)."
                        ),
                    },
                    "cost_basis_enabled": {
                        "label": "Koszty zakupu",
                        "type": "checkbox",
                        "hint": FIELD_HINTS["cost_basis_enabled"],
                    },
                    "cost_basis": {
                        "label": "Koszt zakupu (zł)",
                        "type": "number",
                        "step": 1000,
                        "visible_when": "cost_basis_enabled",
                        "hint": FIELD_HINTS["cost_basis"],
                    },
                },
            },
            "zus": {
                "label": "ZUS (składki)",
                "fields": {
                    "starting_balance": {
                        "label": "Kapitał dziś",
                        "type": "number",
                        "step": 1000,
                        "hint": "Zgromadzony kapitał emerytalny (dane z eZUS).",
                    },
                    "starting_balance_ofe": {
                        "label": "Kapitał OFE",
                        "type": "number",
                        "step": 1000,
                        "visible_when": "ofe_member",
                        "hint": FIELD_HINTS["starting_balance_ofe"],
                    },
                    "monthly_base": {
                        "label": "Wynagrodzenie (brutto)",
                        "type": "number",
                        "step": 100,
                        "hint": FIELD_HINTS["monthly_base"],
                    },
                    "ofe_member": {
                        "label": "Członek OFE",
                        "type": "checkbox",
                        "hint": FIELD_HINTS["ofe_member"],
                    },
                    "roi": {
                        "label": "ROI (OFE)",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "visible_when": "ofe_member",
                        "hint": ROI_HINTS["zus"],
                    },
                    "waloryzacja_skladek": {
                        "label": "Waloryzacja",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": FIELD_HINTS["waloryzacja_skladek"],
                    },
                },
            },
            "nieruchomosc": {
                "label": "Nieruchomość",
                "fields": {
                    "starting_balance": {
                        "label": "Wartość obecna",
                        "type": "number",
                        "step": 10000,
                        "hint": "Obecna wartość rynkowa nieruchomości inwestycyjnej (zł).",
                    },
                    "rental_income_monthly": {
                        "label": "Przychód z najmu (mies.)",
                        "type": "number",
                        "step": 100,
                        "hint": FIELD_HINTS["rental_income_monthly"],
                    },
                    "roi": {
                        "label": "Wzrost wartości",
                        "type": "number",
                        "step": 0.5,
                        "percent": True,
                        "hint": ROI_HINTS["nieruchomosc"],
                    },
                    "liquidation_age": {
                        "label": "Wiek sprzedaży (0 = brak)",
                        "type": "number",
                        "step": 1,
                        "hint": FIELD_HINTS["liquidation_age"],
                    },
                },
            },
        },
    },
    "realizacja": {
        "label": "Realizacja",
        "description": "Etap realizacji zysków - wypłaty PMT (annuitet)",
        "type": "withdrawal",
        "available_accounts": {
            "broker": {
                "label": "Broker",
                "fields": {
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["broker"],
                    },
                    "buffer": {
                        "label": "Bufor",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["buffer"],
                    },
                },
            },
            "ike": {
                "label": "IKE",
                "fields": {
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["ike"],
                    },
                    "buffer": {
                        "label": "Bufor",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["buffer"],
                    },
                },
            },
            "ikze": {
                "label": "IKZE",
                "fields": {
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["ikze"],
                    },
                    "buffer": {
                        "label": "Bufor",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["buffer"],
                    },
                },
            },
            "oipe": {
                "label": "OIPE",
                "fields": {
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["oipe"],
                    },
                    "buffer": {
                        "label": "Bufor",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["buffer"],
                    },
                },
            },
            "oki_inw": {
                "label": "OKI inwestycyjne",
                "fields": {
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["oki_inw"],
                    },
                    "buffer": {
                        "label": "Bufor",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["buffer"],
                    },
                },
            },
            "oki_osk": {
                "label": "OKI oszczędnościowe",
                "fields": {
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["oki_osk"],
                    },
                    "buffer": {
                        "label": "Bufor",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["buffer"],
                    },
                },
            },
            "krypto": {
                "label": "Krypto",
                "fields": {
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["krypto"],
                    },
                    "buffer": {
                        "label": "Bufor",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["buffer"],
                    },
                },
            },
            "ppk": {
                "label": "PPK",
                "fields": {
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["ppk"],
                    },
                    "buffer": {
                        "label": "Bufor",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["buffer"],
                    },
                },
            },
            "ppe": {
                "label": "PPE",
                "fields": {
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["ppe"],
                    },
                    "buffer": {
                        "label": "Bufor",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["buffer"],
                    },
                },
            },
            "gotowka": {
                "label": "Gotówka",
                "fields": {
                    "buffer": {
                        "label": "Bufor",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["buffer"],
                    },
                },
            },
            "lokata": {
                "label": "Lokata",
                "fields": {
                    "roi": {
                        "label": "Oprocentowanie",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": ROI_HINTS["lokata"],
                    },
                    "lokata_term_months": {
                        "label": "Czas lokaty",
                        "type": "select",
                        "options": [
                            {"value": 1, "label": "1 mies."},
                            {"value": 2, "label": "2 mies."},
                            {"value": 3, "label": "3 mies."},
                            {"value": 4, "label": "4 mies."},
                            {"value": 6, "label": "6 mies."},
                            {"value": 12, "label": "12 mies."},
                            {"value": 24, "label": "24 mies."},
                            {"value": 36, "label": "36 mies."},
                            {"value": 60, "label": "60 mies."},
                        ],
                        "hint": (
                            "Długość pojedynczej lokaty. Belka jest pobierana "
                            "na koniec każdego okresu, a odsetki doliczane do "
                            "kapitału (kapitalizacja)."
                        ),
                    },
                    "buffer": {
                        "label": "Bufor",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["buffer"],
                    },
                },
            },
            "obligacje": {
                "label": "Obligacje",
                "fields": {
                    "roi": {
                        "label": "ROI",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": (
                            "Roczna stopa zwrotu realna (ponad inflacją). Dla obligacji "
                            "indeksowanych (EDO, COI) wpisz realną marżę ponad inflację (np. 2%)."
                        ),
                    },
                    "buffer": {
                        "label": "Bufor",
                        "type": "number",
                        "step": 1000,
                        "hint": FIELD_HINTS["buffer"],
                    },
                },
            },
            "zus": {
                "label": "ZUS (emerytura)",
                "fields": {
                    "gender": {
                        "label": "Płeć",
                        "type": "gender",
                        "hint": (
                            "Płeć wpływa na powszechny wiek emerytalny ZUS "
                            "(60 r.ż. kobiety / 65 r.ż. mężczyźni) — używana do "
                            "weryfikacji wypłat emerytury przed wiekiem emerytalnym."
                        ),
                    },
                    "monthly_pension": {
                        "label": "Emerytura mies.",
                        "type": "number",
                        "step": 1000,
                        "hint": (
                            "Świadczenie miesięczne. 0 = wylicz z kapitału i tablic "
                            "dalszego trwania życia (ŚDTŻ)."
                        ),
                    },
                    "waloryzacja_swiadczenia": {
                        "label": "Waloryzacja",
                        "type": "number",
                        "step": 1,
                        "percent": True,
                        "hint": FIELD_HINTS["waloryzacja_swiadczenia"],
                    },
                },
            },
            "nieruchomosc": {
                "label": "Nieruchomość",
                "fields": {
                    "rental_income_monthly": {
                        "label": "Przychód z najmu (mies.)",
                        "type": "number",
                        "step": 100,
                        "hint": FIELD_HINTS["rental_income_monthly"],
                    },
                    "roi": {
                        "label": "Wzrost wartości",
                        "type": "number",
                        "step": 0.5,
                        "percent": True,
                        "hint": ROI_HINTS["nieruchomosc"],
                    },
                    "liquidation_age": {
                        "label": "Wiek sprzedaży (0 = brak)",
                        "type": "number",
                        "step": 1,
                        "hint": FIELD_HINTS["liquidation_age"],
                    },
                },
            },
        },
    },
}


def _inject_account_info(stage_meta: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """Inject description/url from ACCOUNT_INFO into stage metadata."""
    for stage_cfg in stage_meta.values():
        for account_key, meta in stage_cfg.get("available_accounts", {}).items():
            info = ACCOUNT_INFO.get(account_key, {})
            if "description" in info:
                meta.setdefault("description", info["description"])
            if "url" in info:
                meta.setdefault("url", info["url"])
    return stage_meta


STAGE_META = _inject_account_info(STAGE_META)
