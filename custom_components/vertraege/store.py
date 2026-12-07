"""Dauerhafte Ablage der Verträge in .storage/vertraege.data."""

from __future__ import annotations

from typing import Any
from uuid import uuid4

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.storage import Store

from .const import MAX_CONTRACTS, SIGNAL_UPDATED, STORAGE_KEY, STORAGE_VERSION


class ContractLimitError(Exception):
    """Zu viele Verträge."""


class ContractStore:
    """Hält die Verträge im Speicher und schreibt Änderungen sofort auf die Platte."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self.contracts: dict[str, dict[str, Any]] = {}

    async def async_load(self) -> None:
        data = await self._store.async_load()
        if data and isinstance(data.get("contracts"), list):
            self.contracts = {
                c["id"]: c
                for c in data["contracts"]
                if isinstance(c, dict) and isinstance(c.get("id"), str)
            }

    @callback
    def as_list(self) -> list[dict[str, Any]]:
        return list(self.contracts.values())

    async def _async_commit(self) -> None:
        await self._store.async_save({"contracts": self.as_list()})
        async_dispatcher_send(self.hass, SIGNAL_UPDATED)

    async def async_save_contract(self, contract: dict[str, Any]) -> dict[str, Any]:
        contract = dict(contract)
        cid = contract.get("id")
        if not cid or cid not in self.contracts:
            if len(self.contracts) >= MAX_CONTRACTS:
                raise ContractLimitError
            cid = uuid4().hex
        contract["id"] = cid
        self.contracts[cid] = contract
        await self._async_commit()
        return contract

    async def async_delete(self, cid: str) -> bool:
        if self.contracts.pop(cid, None) is None:
            return False
        await self._async_commit()
        return True

    async def async_replace_all(self, contracts: list[dict[str, Any]]) -> None:
        if len(contracts) > MAX_CONTRACTS:
            raise ContractLimitError
        new: dict[str, dict[str, Any]] = {}
        for contract in contracts:
            contract = dict(contract)
            cid = contract.get("id")
            if not cid or cid in new:
                cid = uuid4().hex
            contract["id"] = cid
            new[cid] = contract
        self.contracts = new
        await self._async_commit()
