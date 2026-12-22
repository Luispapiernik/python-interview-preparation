from __future__ import annotations
from dataclasses import dataclass
from src.domain.model.money import Money


@dataclass(frozen=True, slots=True)
class AuthorizePayment:
    payment_id: str
    merchant_id: str
    amount: Money


@dataclass(frozen=True, slots=True)
class CapturePayment:
    payment_id: str
    amount: Money


@dataclass(frozen=True, slots=True)
class VoidPayment:
    payment_id: str
    reason: str
