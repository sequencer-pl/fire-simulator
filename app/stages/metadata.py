"""Static stage metadata: descriptions, field hints, account info, and UI definitions.

All Polish labels and descriptions are intentionally kept as-is because they
are user-facing strings.
"""

from typing import Any

# Canonical processing order for stages.
STAGE_ORDER = ["akumulacja", "realizacja"]

# Opisy kont i linki (dymek przy nagłówku karty). Składnia dymków: pusta linia
# = akapit, „- ” = lista, **x** = pogrubienie, {cfg:ścieżka|pct|zl} = wartość
# z bieżącego configu (tipRich w static/js/sim-utils.js).
ACCOUNT_INFO = {
    "broker": {
        "description": (
            "Zwykły rachunek maklerski.\n\n"
            "Od zysku przy sprzedaży płacisz **{cfg:accounts.broker.tax_rate|pct}** "
            "podatku Belki — od nadwyżki ponad wpłacony kapitał."
        ),
    },
    "lokata": {
        "description": (
            "Lokata bankowa. Od odsetek bank pobiera "
            "{cfg:accounts.lokata.tax_rate|pct} podatku Belki na koniec każdego okresu."
        ),
    },
    "obligacje": {
        "description": (
            "Obligacje skarbowe. Od odsetek płacisz "
            "{cfg:accounts.obligacje.tax_rate|pct} podatku Belki.\n\n"
            "W obligacjach indeksowanych inflacją (EDO, COI) realny zwrot to marża "
            "ponad inflację."
        ),
    },
    "gotowka": {
        "description": (
            "Gotówka bez oprocentowania. Realnie traci co roku tyle, ile wynosi "
            "inflacja ({cfg:inflation|pct})."
        ),
    },
    "ike": {
        "description": (
            "Indywidualne Konto Emerytalne, z rocznym limitem wpłat.\n\n"
            "Po **{cfg:accounts.ike.min_withdrawal_age}. roku życia** wypłacasz bez "
            "podatku od zysku. Wcześniej płacisz "
            "{cfg:accounts.ike.early_tax_rate|pct} podatku Belki."
        ),
    },
    "ikze": {
        "description": (
            "Indywidualne Konto Zabezpieczenia Emerytalnego, z rocznym limitem wpłat.\n"
            "- wpłaty odliczasz od dochodu, więc co roku płacisz mniej podatku,\n"
            "- po {cfg:accounts.ikze.min_withdrawal_age}. roku życia płacisz "
            "{cfg:accounts.ikze.tax_rate|pct} ryczałtu od wypłaty,\n"
            "- wcześniejsza wypłata trafia w całości do PIT według skali."
        ),
    },
    "oipe": {
        "description": (
            "Ogólnoeuropejski produkt emerytalny o zasadach jak IKE, z osobnym "
            "limitem wpłat.\n\n"
            "Po {cfg:accounts.oipe.min_withdrawal_age}. roku życia wypłacasz bez "
            "podatku od zysku."
        ),
    },
    "ppk": {
        "description": (
            "Pracownicze Plany Kapitałowe. Wpłacasz Ty i pracodawca, a państwo "
            "dopłaca {cfg:ppk.state_welcoming|zl} na start i "
            "{cfg:ppk.state_annual|zl} co roku.\n\n"
            "Po {cfg:accounts.ppk.min_withdrawal_age}. roku życia wypłacasz bez "
            "podatku od zysku."
        ),
        "url": "https://www.mojeppk.pl/",
    },
    "ppe": {
        "description": (
            "Pracowniczy Program Emerytalny. Składkę podstawową płaci pracodawca, "
            "do {cfg:ppe.max_employer_pct|pct} pensji. Możesz dopłacać składkę "
            "dodatkową do rocznego limitu.\n\n"
            "Po {cfg:accounts.ppe.min_withdrawal_age}. roku życia wypłacasz bez "
            "podatku od zysku."
        ),
    },
    "oki_inw": {
        "description": (
            "OKI inwestycyjne (od 2027). Zamiast podatku Belki płacisz co roku "
            "podatek od wartości konta ponad wspólny limit zwolnienia wszystkich "
            "OKI ({cfg:accounts.oki_inw.asset_exemption|zl}).\n\n"
            "Wypłaty w każdym wieku bez podatku od zysku. Stawki zmienisz "
            "w Konfiguracji."
        ),
    },
    "oki_osk": {
        "description": (
            "OKI oszczędnościowe (od 2027): lokaty i obligacje skarbowe na koncie "
            "OKI.\n\n"
            "We wspólnym limicie OKI część oszczędnościowa jest zwolniona tylko do "
            "{cfg:accounts.oki_osk.asset_exemption|zl}. Od nadwyżki płacisz co roku "
            "podatek od wartości aktywów."
        ),
    },
    "krypto": {
        "description": (
            "Kryptowaluty. Od zysku przy sprzedaży za złotówki płacisz "
            "{cfg:accounts.krypto.tax_rate|pct} podatku. Zamiana jednej "
            "kryptowaluty na inną nie jest opodatkowana."
        ),
    },
    "zus": {
        "description": (
            "Obowiązkowy system emerytalny. Na Twoje konto trafia "
            "{cfg:zus.skladka_rate|pct} podstawy, a kapitał co roku rośnie "
            "o waloryzację.\n\n"
            "Emerytura to zebrany kapitał podzielony przez średnią długość dalszego "
            "życia z tablic GUS."
        ),
        "url": "https://www.zus.pl/",
    },
    "nieruchomosc": {
        "description": (
            "Nieruchomość na wynajem albo pod wzrost wartości. Nie da się jej "
            "sprzedawać po kawałku.\n"
            "- wartość rośnie o realny zwrot (ROI),\n"
            "- czynsz po ryczałcie od najmu zasila portfel, gdy odkładasz, albo "
            "wypłaty, gdy z niego żyjesz,\n"
            "- możesz ją sprzedać w wybranym wieku, bez PIT po 5 latach od zakupu."
        ),
    },
}

# Krótkie podpowiedzi pól (dymek przy etykiecie pola).
FIELD_HINTS = {
    "starting_balance": "Saldo na początku etapu. Kolejny etap przejmuje je sam.",
    "annual_contribution": "Wpłata roczna, w równych ratach przez cały etap.",
    "buffer": "Kwota, która zostaje na koncie na koniec etapu i nie jest wypłacana.",
    "monthly_base": (
        "Miesięczna pensja brutto. Od niej liczymy składki ZUS, PPK i PPE oraz "
        "ulgę z IKZE."
    ),
    "employee_pct": "Twoja wpłata, w % pensji brutto.",
    "employer_pct": "Wpłata pracodawcy, w % pensji brutto.",
    "state_topups": (
        "Dopłaty państwa: {cfg:ppk.state_welcoming|zl} na start "
        "i {cfg:ppk.state_annual|zl} co roku."
    ),
    "starting_balance_ofe": "Kapitał zebrany w OFE.",
    "ofe_member": (
        "W OFE część składki ({cfg:zus.ofe_rate|pct} podstawy) trafia do funduszu "
        "i rośnie o jego zwrot (ROI)."
    ),
    "waloryzacja_skladek": "O ile co roku rośnie kapitał zebrany w ZUS.",
    "waloryzacja_swiadczenia": "O ile co roku rośnie wypłacana emerytura.",
    "cost_basis_enabled": (
        "Zaznacz, jeśli znasz cenę zakupu. Wtedy podatek liczymy tylko od zysku, "
        "a nie od całej wypłaty."
    ),
    "cost_basis": "Łączna kwota wpłacona na zakup. Podatek zapłacisz tylko od nadwyżki.",
    "rental_income_monthly": (
        "Miesięczny czynsz po opłatach administracyjnych, przed podatkiem. "
        "Ryczałt od najmu ({cfg:rental_lump_rate_lower|pct} do "
        "{cfg:rental_lump_threshold|zl} rocznie, {cfg:rental_lump_rate_upper|pct} "
        "od nadwyżki) plan potrąci sam."
    ),
    "liquidation_age": (
        "Wiek sprzedaży nieruchomości. 0 = nie sprzedajesz, tylko pobierasz czynsz. "
        "W podanym wieku cała wartość trafia do portfela, bez PIT."
    ),
}

_ROI_REAL = "Średni roczny zwrot ponad inflację"


def _roi_wrapper_hint(account: str) -> str:
    return (
        f"{_ROI_REAL}, brutto — przed podatkiem od wypłaty. Po "
        f"{{cfg:accounts.{account}.min_withdrawal_age}}. roku życia ten podatek "
        "zwykle wynosi 0."
    )


_ROI_BELKA = f"{_ROI_REAL}, brutto — przed Belką. Podatek od zysku plan nalicza przy wypłacie."

ROI_HINTS = {
    "broker": _ROI_BELKA,
    "krypto": _ROI_BELKA,
    "obligacje": _ROI_BELKA,
    "lokata": (
        f"{_ROI_REAL}, brutto — przed Belką. Belkę plan pobiera na koniec "
        "każdego okresu lokaty."
    ),
    "ike": _roi_wrapper_hint("ike"),
    "ikze": (
        f"{_ROI_REAL}, brutto. Podatek od wypłaty: "
        "{cfg:accounts.ikze.tax_rate|pct} ryczałtu po "
        "{cfg:accounts.ikze.min_withdrawal_age}. roku życia, wcześniej skala PIT."
    ),
    "ppk": _roi_wrapper_hint("ppk"),
    "ppe": _roi_wrapper_hint("ppe"),
    "oipe": _roi_wrapper_hint("oipe"),
    "oki_inw": (
        f"{_ROI_REAL}, brutto — przed rocznym podatkiem od wartości aktywów "
        "(stawka w Konfiguracji)."
    ),
    "oki_osk": (
        f"{_ROI_REAL}, brutto — przed rocznym podatkiem od wartości aktywów "
        "(stawka w Konfiguracji)."
    ),
    "zus": "Zwrot części kapitału w OFE. Reszta kapitału w ZUS rośnie o waloryzację.",
    "nieruchomosc": (
        "Realna zmiana wartości samej nieruchomości, ponad inflację. Czynsz "
        "podaj w osobnym polu."
    ),
}

STAGE_META: dict[str, dict[str, Any]] = {
    "akumulacja": {
        "label": "Akumulacja",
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
                            "Wpłata roczna, do ustawowego limitu (wartość "
                            "w Konfiguracji)."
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
                            "W co inwestujesz wewnątrz konta. Maklerskie i funduszowe "
                            "tracą w krachu i zyskują w hossie, oszczędnościowe "
                            "(lokaty, obligacje) nie. Zwrot (ROI) ustawiasz osobno."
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
                            "Wpłata roczna. Limit zależy od formy pracy: etat "
                            "albo działalność (wartości w Konfiguracji)."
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
                            "i ryczałcie zwrot to Twoja stawka razy wpłata."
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
                            "Konto, na które co roku trafia zwrot podatku z IKZE. "
                            "Jeśli go nie ma w etapie, dodamy je.\n\n"
                            "IKE i OIPE przyjmą zwrot tylko do rocznego limitu. "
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
                            "W co inwestujesz wewnątrz konta. Maklerskie i funduszowe "
                            "tracą w krachu i zyskują w hossie, oszczędnościowe "
                            "(lokaty, obligacje) nie. Zwrot (ROI) ustawiasz osobno."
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
                            "Wpłata roczna, do ustawowego limitu (wartość "
                            "w Konfiguracji)."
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
                            "Wpłata roczna. Powyżej wspólnego limitu OKI "
                            "({cfg:accounts.oki_inw.asset_exemption|zl}) płacisz co roku "
                            "podatek od wartości nadwyżki."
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
                            "Wpłata roczna. We wspólnym limicie OKI część "
                            "oszczędnościowa jest zwolniona do "
                            "{cfg:accounts.oki_osk.asset_exemption|zl}."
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
                        "hint": "Wpłata roczna (zakup kryptowalut za złotówki).",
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
                            "Składka podstawowa pracodawcy, w % pensji brutto "
                            "(najwyżej {cfg:ppe.max_employer_pct|pct})."
                        ),
                    },
                    "annual_contribution": {
                        "label": "Składka dodatkowa",
                        "type": "number",
                        "step": 1000,
                        "hint": (
                            "Twoja dodatkowa składka roczna, do ustawowego limitu."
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
                            "Długość jednej lokaty. Na koniec każdego okresu bank "
                            "pobiera Belkę, a resztę odsetek dolicza do kapitału."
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
                            "Średni roczny zwrot ponad inflację. Dla obligacji "
                            "indeksowanych (EDO, COI) wpisz marżę ponad inflację (np. 2%)."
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
                        "hint": (
                            "Kapitał na koncie i subkoncie ZUS "
                            "(sprawdzisz na PUE ZUS albo w mObywatelu)."
                        ),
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
                        "hint": "Dzisiejsza wartość rynkowa nieruchomości.",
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
                            "Długość jednej lokaty. Na koniec każdego okresu bank "
                            "pobiera Belkę, a resztę odsetek dolicza do kapitału."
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
                            "Średni roczny zwrot ponad inflację. Dla obligacji "
                            "indeksowanych (EDO, COI) wpisz marżę ponad inflację (np. 2%)."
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
                            "Od płci zależy ustawowy wiek emerytalny: "
                            "{cfg:zus.wiek_emerytalny_k} lat dla kobiet, "
                            "{cfg:zus.wiek_emerytalny_m} dla mężczyzn. Plan ostrzeże, "
                            "jeśli emerytura zacznie się wcześniej."
                        ),
                    },
                    "monthly_pension": {
                        "label": "Emerytura mies.",
                        "type": "number",
                        "step": 1000,
                        "hint": (
                            "Emerytura miesięczna. 0 = policz z kapitału "
                            "i średniej długości dalszego życia z tablic GUS."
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
