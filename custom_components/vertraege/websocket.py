"""WebSocket-Befehle für die Dashboard-Karte."""

from __future__ import annotations

from datetime import date
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .const import (
    CANCEL_AT,
    CATEGORIES,
    CO_INSURED,
    CONTRACT_TYPES,
    DOMAIN,
    INTERVALS,
    MAX_CONTRACTS,
    NOTICE_PERIODS,
    RENEWALS,
    SHARED_PAYER,
    SIGNAL_UPDATED,
)
from .store import ContractLimitError, ContractStore


def _text(max_len: int, required: bool = False):
    def validate(value: Any) -> str:
        if not isinstance(value, str):
            raise vol.Invalid("Text erwartet")
        value = value.strip()
        if required and not value:
            raise vol.Invalid("Feld darf nicht leer sein")
        if len(value) > max_len:
            raise vol.Invalid(f"höchstens {max_len} Zeichen")
        return value

    return validate


def _iso_date(value: Any) -> str:
    if not isinstance(value, str) or len(value) != 10:
        raise vol.Invalid("Datum im Format JJJJ-MM-TT erwartet")
    try:
        parsed = date.fromisoformat(value)
    except ValueError as err:
        raise vol.Invalid("ungültiges Datum") from err
    if not 1900 <= parsed.year <= 2200:
        raise vol.Invalid("Jahr außerhalb des erlaubten Bereichs")
    return value


def _choice(options: list[int]):
    def validate(value: Any) -> int:
        if isinstance(value, bool):
            raise vol.Invalid("Zahl erwartet")
        try:
            number = int(value)
        except (TypeError, ValueError) as err:
            raise vol.Invalid("Zahl erwartet") from err
        if number != value and str(number) != str(value):
            raise vol.Invalid("ganze Zahl erwartet")
        if number not in options:
            raise vol.Invalid("unzulässiger Wert")
        return number

    return validate


def _optional_number(max_value: float):
    def validate(value: Any) -> float | None:
        if value is None or value == "":
            return None
        if isinstance(value, bool):
            raise vol.Invalid("Zahl erwartet")
        try:
            number = float(value)
        except (TypeError, ValueError) as err:
            raise vol.Invalid("Zahl erwartet") from err
        if not 0 <= number <= max_value:  # schließt auch NaN aus
            raise vol.Invalid("Wert außerhalb des erlaubten Bereichs")
        return round(number, 3)

    return validate


def _co_insured(value: Any) -> list[str]:
    if value is None:
        return []
    if not isinstance(value, list):
        raise vol.Invalid("Liste erwartet")
    result: list[str] = []
    for item in value:
        if item not in CO_INSURED:
            raise vol.Invalid("unbekannte Person")
        if item not in result:
            result.append(item)
    return result


def _optional_date(value: Any) -> str:
    if value is None or value == "":
        return ""
    return _iso_date(value)


def _cancelled(contract: dict[str, Any]) -> dict[str, Any]:
    """Gekündigt-Status prüfen: ohne Haken kein Datum, mit Haken ein Datum."""
    if not contract.get("gek"):
        contract["gek"] = False
        contract["gek_zum"] = ""
    elif not contract.get("gek_zum"):
        raise vol.Invalid("Bei gekündigten Verträgen fehlt das Datum „läuft aus zum“")
    return contract


def _amount(value: Any) -> float:
    if isinstance(value, bool):
        raise vol.Invalid("Betrag erwartet")
    try:
        number = float(value)
    except (TypeError, ValueError) as err:
        raise vol.Invalid("Betrag erwartet") from err
    if not 0 <= number <= 1_000_000:  # schließt auch NaN aus
        raise vol.Invalid("Betrag außerhalb des erlaubten Bereichs")
    return round(number, 2)


CONTRACT_SCHEMA = vol.All(vol.Schema(
    {
        vol.Optional("id"): vol.All(str, vol.Match(r"^[0-9a-f]{32}$")),
        vol.Required("name"): _text(100, required=True),
        vol.Required("anb"): _text(100, required=True),
        vol.Required("cat"): vol.In(CATEGORIES),
        vol.Required("zahler"): vol.All(
            str,
            vol.Length(max=120),
            vol.Match(rf"^({SHARED_PAYER}|person\.[a-z0-9_]+)$"),
        ),
        vol.Required("betrag"): _amount,
        vol.Required("int"): _choice(INTERVALS),
        vol.Required("beginn"): _iso_date,
        vol.Required("ende"): _iso_date,
        vol.Required("verl"): _choice(RENEWALS),
        vol.Required("frist"): _choice(NOTICE_PERIODS),
        vol.Required("zum"): vol.In(CANCEL_AT),
        vol.Optional("art", default="sonst"): vol.In(CONTRACT_TYPES),
        vol.Optional("mit", default=list): _co_insured,
        vol.Optional("kwh", default=None): _optional_number(1000),
        vol.Optional("grund", default=None): _optional_number(10000),
        vol.Optional("down", default=None): _optional_number(100000),
        vol.Optional("up", default=None): _optional_number(100000),
        vol.Optional("daten", default=""): _text(30),
        vol.Optional("nr", default=""): _text(100),
        vol.Optional("kdnr", default=""): _text(100),
        vol.Optional("kond", default=""): _text(2000),
        vol.Optional("notiz", default=""): _text(2000),
        vol.Optional("gek", default=False): bool,
        vol.Optional("gek_zum", default=""): _optional_date,
    },
    extra=vol.REMOVE_EXTRA,
), _cancelled)


def _store(hass: HomeAssistant) -> ContractStore:
    return hass.data[DOMAIN]


@callback
def async_register(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, ws_subscribe)
    websocket_api.async_register_command(hass, ws_save)
    websocket_api.async_register_command(hass, ws_delete)
    websocket_api.async_register_command(hass, ws_import)


@websocket_api.websocket_command({vol.Required("type"): "vertraege/subscribe"})
@callback
def ws_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Liefert alle Verträge und danach jede Änderung."""
    store = _store(hass)

    @callback
    def forward() -> None:
        connection.send_message(
            websocket_api.event_message(msg["id"], {"contracts": store.as_list()})
        )

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(
        hass, SIGNAL_UPDATED, forward
    )
    connection.send_result(msg["id"])
    forward()


@websocket_api.websocket_command(
    {vol.Required("type"): "vertraege/save", vol.Required("contract"): dict}
)
@websocket_api.async_response
async def ws_save(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    try:
        contract = CONTRACT_SCHEMA(msg["contract"])
    except vol.Invalid as err:
        connection.send_error(msg["id"], "invalid_format", f"Ungültige Eingabe: {err}")
        return
    try:
        saved = await _store(hass).async_save_contract(contract)
    except ContractLimitError:
        connection.send_error(
            msg["id"], "limit", f"Es sind höchstens {MAX_CONTRACTS} Verträge möglich."
        )
        return
    connection.send_result(msg["id"], {"contract": saved})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "vertraege/delete",
        vol.Required("contract_id"): vol.All(str, vol.Match(r"^[0-9a-f]{32}$")),
    }
)
@websocket_api.async_response
async def ws_delete(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    if not await _store(hass).async_delete(msg["contract_id"]):
        connection.send_error(msg["id"], "not_found", "Vertrag nicht gefunden.")
        return
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {vol.Required("type"): "vertraege/import", vol.Required("contracts"): list}
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_import(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Ersetzt alle Verträge durch eine zuvor exportierte Liste (nur Administratoren)."""
    if len(msg["contracts"]) > MAX_CONTRACTS:
        connection.send_error(
            msg["id"], "limit", f"Es sind höchstens {MAX_CONTRACTS} Verträge möglich."
        )
        return
    try:
        contracts = [CONTRACT_SCHEMA(c) for c in msg["contracts"]]
    except vol.Invalid as err:
        connection.send_error(msg["id"], "invalid_format", f"Ungültige Datei: {err}")
        return
    await _store(hass).async_replace_all(contracts)
    connection.send_result(msg["id"], {"count": len(contracts)})
