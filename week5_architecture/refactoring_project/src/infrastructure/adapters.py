"""Driven adapters, including the in-memory fakes used by tests."""
from __future__ import annotations
from dataclasses import dataclass
from datetime import datetime

from src.domain.model.payment import Payment
from src.domain.model.money import Money
from src.domain.events import DomainEvent


class PaymentNotFound(Exception): ...


class InMemoryPaymentRepository:
    def __init__(self) -> None:
        self._store: dict[str, Payment] = {}

    def get(self, id: str) -> Payment:
        if id not in self._store:
            raise PaymentNotFound(id)
        return self._store[id]

    def save(self, payment: Payment) -> None:
        self._store[payment.id] = payment


class RecordingPublisher:
    def __init__(self) -> None:
        self.published: list[DomainEvent] = []

    def publish(self, events: list[DomainEvent]) -> None:
        self.published.extend(events)


@dataclass(frozen=True, slots=True)
class Outcome:
    approved: bool
    reason: str = ""


class AlwaysApproves:
    def request_capture(self, payment_id: str, amount: Money) -> Outcome:
        return Outcome(True)


class AlwaysDeclines:
    def request_capture(self, payment_id: str, amount: Money) -> Outcome:
        return Outcome(False, "insufficient_funds")


class FixedClock:
    def __init__(self, at: datetime) -> None: self._at = at
    def now(self) -> datetime: return self._at


class SystemClock:
    def now(self) -> datetime: return datetime.now()
