from __future__ import annotations
from dataclasses import dataclass, field
from datetime import datetime
from uuid import UUID, uuid4
from .model.money import Money


@dataclass(frozen=True, slots=True)
class DomainEvent:
    occurred_at: datetime
    event_id: UUID = field(default_factory=uuid4)


@dataclass(frozen=True, slots=True)
class PaymentAuthorized(DomainEvent):
    payment_id: str = ""
    amount: Money | None = None


@dataclass(frozen=True, slots=True)
class PaymentCaptured(DomainEvent):
    payment_id: str = ""
    amount: Money | None = None


@dataclass(frozen=True, slots=True)
class PaymentVoided(DomainEvent):
    payment_id: str = ""
    reason: str = ""
