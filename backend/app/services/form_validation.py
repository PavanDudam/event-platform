"""Validate a visitor's answers against an event's stored form (ARCHITECTURE.md section 12).
Pure: no database, no FastAPI. The registration endpoint (block 4) calls this before its transaction."""

import math
import re
from datetime import date
from typing import Any

from email_validator import EmailNotValidError, validate_email

from app.schemas.auth import PHONE_RE

DEFAULT_MAX = {"text": 200, "textarea": 2000}


def _check(field: dict[str, Any], raw: Any) -> tuple[Any, str | None]:
    """Return (clean value, error). A None clean value means "empty"."""
    ftype = field["type"]
    rules = field.get("validation") or {}
    options = field.get("options") or []

    if ftype == "checkbox":
        values = raw if isinstance(raw, list) else ([] if raw in (None, "") else [raw])
        if not all(isinstance(v, str) for v in values):
            return None, "Invalid selection."
        if len(set(values)) != len(values) or any(v not in options for v in values):
            return None, "Pick from the listed options."
        return (values or None), None

    if raw is None or (isinstance(raw, str) and not raw.strip()):
        return None, None
    if ftype == "number":
        if isinstance(raw, bool) or not isinstance(raw, (int, float, str)):
            return None, "Enter a number."
        try:
            num = float(raw)
        except ValueError:
            return None, "Enter a number."
        if not math.isfinite(num):
            return None, "Enter a number."
        if rules.get("min") is not None and num < rules["min"]:
            return None, f"Must be at least {rules['min']:g}."
        if rules.get("max") is not None and num > rules["max"]:
            return None, f"Must be at most {rules['max']:g}."
        return (int(num) if num.is_integer() else num), None

    if not isinstance(raw, str):
        return None, "Invalid value."
    value = raw.strip()

    if ftype in ("text", "textarea"):
        max_len = rules.get("max_length") or DEFAULT_MAX[ftype]
        if len(value) > max_len:
            return None, f"At most {max_len} characters."
        if rules.get("min_length") and len(value) < rules["min_length"]:
            return None, f"At least {rules['min_length']} characters."
        return value, None
    if ftype == "email":
        if len(value) > 254:
            return None, "Enter a valid email."
        try:
            return validate_email(value, check_deliverability=False).normalized.lower(), None
        except EmailNotValidError:
            return None, "Enter a valid email."
    if ftype == "phone":
        phone = re.sub(r"[\s\-()]", "", value)
        return (phone, None) if PHONE_RE.fullmatch(phone) else (None, "Enter a valid phone number.")
    if ftype in ("dropdown", "radio"):
        return (value, None) if value in options else (None, "Pick from the listed options.")
    if ftype == "date":
        try:
            return date.fromisoformat(value).isoformat(), None
        except ValueError:
            return None, "Enter a valid date."
    return None, "Unsupported field."


def validate(form_schema: dict[str, Any], answers: dict[str, Any]) -> tuple[dict[str, Any], dict[str, str]]:
    """Return (clean answers, {field key: error}). Unknown keys are dropped; empty optional values too."""
    clean: dict[str, Any] = {}
    errors: dict[str, str] = {}
    for field in form_schema["fields"]:
        key = field["key"]
        value, error = _check(field, answers.get(key))
        if error:
            errors[key] = error
        elif value is None:
            if field.get("required"):
                errors[key] = "This field is required."
        else:
            clean[key] = value
    return clean, errors
