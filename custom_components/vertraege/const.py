"""Konstanten für die Verträge-Integration."""

DOMAIN = "vertraege"
VERSION = "1.3.0"

STORAGE_KEY = "vertraege.data"
STORAGE_VERSION = 1

URL_BASE = "/vertraege_static"
SIGNAL_UPDATED = "vertraege_updated"

CATEGORIES = ["vers", "energie", "tel", "hobby", "abo", "sonst"]
INTERVALS = [1, 3, 6, 12]
RENEWALS = [0, 1, 3, 6, 12, 24]
NOTICE_PERIODS = [0, 1, 2, 3, 6]
CANCEL_AT = ["laufzeit", "jahr"]
SHARED_PAYER = "gemeinsam"
CONTRACT_TYPES = ["12", "24", "0", "jahr", "sonst"]
CO_INSURED = ["ehe", "partner", "kinder"]

MAX_CONTRACTS = 500
