"""Sensoren: Gesamtkosten, Anzahl und nächste Kündigungsfrist."""

from __future__ import annotations

from datetime import date
from typing import Any

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.event import async_track_time_change
from homeassistant.util import dt as dt_util

from .calc import evaluate, next_deadline
from .const import DOMAIN, SIGNAL_UPDATED
from .store import ContractStore


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    store: ContractStore = hass.data[DOMAIN]
    async_add_entities(
        [
            CostSensor(store, entry, "kosten_monat", "Kosten pro Monat", 1),
            CostSensor(store, entry, "kosten_jahr", "Kosten pro Jahr", 12),
            CountSensor(store, entry),
            DeadlineSensor(store, entry),
        ]
    )


class _Base(SensorEntity):
    _attr_has_entity_name = False
    _attr_should_poll = False

    def __init__(self, store: ContractStore, entry: ConfigEntry, key: str, name: str) -> None:
        self._store = store
        self._attr_unique_id = f"{entry.entry_id}_{key}"
        self._attr_name = f"Verträge {name}"
        self.entity_id = f"sensor.vertraege_{key}"

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(
            async_dispatcher_connect(self.hass, SIGNAL_UPDATED, self._refresh)
        )
        self.async_on_remove(
            async_track_time_change(self.hass, self._midnight, hour=0, minute=0, second=5)
        )
        self._refresh()

    @callback
    def _midnight(self, _now: Any) -> None:
        self._refresh()

    @callback
    def _refresh(self) -> None:
        self._update(dt_util.now().date())
        self.async_write_ha_state()

    def _update(self, today: date) -> None:
        raise NotImplementedError


class CostSensor(_Base):
    _attr_device_class = SensorDeviceClass.MONETARY
    _attr_native_unit_of_measurement = "EUR"
    _attr_suggested_display_precision = 2
    _attr_icon = "mdi:cash-multiple"

    def __init__(self, store, entry, key, name, months: int) -> None:
        super().__init__(store, entry, key, name)
        self._months = months

    def _update(self, today: date) -> None:
        total = 0.0
        payers: dict[str, float] = {}
        categories: dict[str, float] = {}
        for contract in self._store.as_list():
            res = evaluate(contract, today)
            if res["aus"]:  # gekündigt und bereits ausgelaufen: kostet nichts mehr
                continue
            value = res["monat"] * self._months
            total += value
            payers[contract["zahler"]] = payers.get(contract["zahler"], 0) + value
            categories[contract["cat"]] = categories.get(contract["cat"], 0) + value
        self._attr_native_value = round(total, 2)
        self._attr_extra_state_attributes = {
            "pro_person": {k: round(v, 2) for k, v in payers.items()},
            "pro_bereich": {k: round(v, 2) for k, v in categories.items()},
        }


class CountSensor(_Base):
    _attr_icon = "mdi:file-document-multiple-outline"
    _attr_native_unit_of_measurement = "Verträge"

    def __init__(self, store, entry) -> None:
        super().__init__(store, entry, "anzahl", "Anzahl")

    def _update(self, today: date) -> None:
        self._attr_native_value = len(self._store.contracts)


class DeadlineSensor(_Base):
    _attr_device_class = SensorDeviceClass.DATE
    _attr_icon = "mdi:calendar-alert"

    def __init__(self, store, entry) -> None:
        super().__init__(store, entry, "naechste_frist", "Nächste Kündigungsfrist")

    def _update(self, today: date) -> None:
        found = next_deadline(self._store.as_list(), today)
        if found is None:
            self._attr_native_value = None
            self._attr_extra_state_attributes = {}
            return
        contract, deadline = found
        self._attr_native_value = deadline
        self._attr_extra_state_attributes = {
            "vertrag": contract["name"],
            "anbieter": contract["anb"],
            "tage": (deadline - today).days,
        }
