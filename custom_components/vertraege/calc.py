"""Fristberechnung, ohne Abhängigkeit von Home Assistant (für Tests nutzbar).

Muss inhaltlich zur Berechnung in www/vertraege-card.js passen.
"""

from __future__ import annotations

import calendar
from datetime import date, timedelta
from typing import Any


def parse_date(value: str) -> date:
    """ISO-Datum JJJJ-MM-TT lesen."""
    return date.fromisoformat(value)


def add_months(day: date, months: int) -> date:
    """Monate addieren; der Tag wird auf das Monatsende begrenzt (31.01. + 1 = 28./29.02.)."""
    year, month0 = divmod(day.month - 1 + months, 12)
    year += day.year
    month = month0 + 1
    return date(year, month, min(day.day, calendar.monthrange(year, month)[1]))


def evaluate(contract: dict[str, Any], today: date) -> dict[str, Any]:
    """Kosten, nächstes Ende und Kündigungsfrist eines Vertrags berechnen.

    Rückgabe:
      monat, jahr   Kosten
      art           "frist" (normale Frist), "frei" (nach Mindestlaufzeit monatlich kündbar),
                    "endet" (keine Verlängerung)
      ende          relevantes Vertragsende
      kuendigen_bis spätester Kündigungstag (None bei "endet")
      verpasst      True, wenn die Frist der laufenden Periode schon vorbei ist
                    (ende/kuendigen_bis zeigen dann auf die nächste Periode)
      aus           True, wenn ein gekündigter Vertrag bereits ausgelaufen ist

    Bereits gekündigte Verträge (gek = True) haben art "gekuendigt",
    ende = gek_zum und keine Kündigungsfrist mehr.
    """
    if contract.get("gek") and contract.get("gek_zum"):
        res = evaluate({**contract, "gek": False}, today)
        ende = parse_date(contract["gek_zum"])
        res.update(
            art="gekuendigt",
            ende=ende,
            kuendigen_bis=None,
            verpasst=False,
            aus=ende < today,
        )
        return res

    monat = float(contract["betrag"]) / int(contract["int"])
    res: dict[str, Any] = {
        "monat": monat,
        "jahr": monat * 12,
        "art": "frist",
        "verpasst": False,
        "aus": False,
    }
    frist = int(contract["frist"])
    verl = int(contract["verl"])

    if contract.get("zum") == "jahr":

        def kb_of(year: int) -> date:
            return add_months(date(year + 1, 1, 1), -frist) - timedelta(days=1)

        year = today.year
        ende, kb = date(year, 12, 31), kb_of(year)
        if kb < today:
            res["verpasst"] = True
            ende, kb = date(year + 1, 12, 31), kb_of(year + 1)
        res.update(ende=ende, kuendigen_bis=kb)
        return res

    min_ende = parse_date(contract["ende"])

    if verl == 0:
        res.update(art="endet", ende=min_ende, kuendigen_bis=None)
        return res

    if verl == 1 and min_ende <= today:
        res.update(art="frei", ende=add_months(today, frist), kuendigen_bis=today)
        return res

    k = 0
    ende = min_ende
    while ende < today:
        k += 1
        ende = add_months(min_ende, k * verl)
    kb = add_months(ende, -frist)
    # Frist verpasst: auf die nächste Periode springen, deren Frist noch erreichbar ist
    # (bei Kündigungsfristen länger als die Verlängerung auch mehrere Perioden).
    while kb < today:
        res["verpasst"] = True
        k += 1
        ende = add_months(min_ende, k * verl)
        kb = add_months(ende, -frist)
    res.update(ende=ende, kuendigen_bis=kb)
    return res


def next_deadline(
    contracts: list[dict[str, Any]], today: date
) -> tuple[dict[str, Any], date] | None:
    """Den Vertrag mit der nächsten echten Kündigungsfrist finden."""
    best: tuple[dict[str, Any], date] | None = None
    for contract in contracts:
        res = evaluate(contract, today)
        if res["art"] != "frist":
            continue
        kb = res["kuendigen_bis"]
        if best is None or kb < best[1]:
            best = (contract, kb)
    return best
