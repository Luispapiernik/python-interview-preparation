from __future__ import annotations
from dataclasses import dataclass
from datetime import datetime
from enum import Enum

from .money import Money, Currency, DomainError
from ..events import DomainEvent, PaymentAuthorized, PaymentCaptured, PaymentVoided


class IllegalTransition(DomainError): ...
class OverCapture(DomainError): ...


class PaymentStatus(str, Enum):
    AUTHORIZED = "authorized"
    CAPTURED = "captured"
    VOIDED = "voided"
    SETTLED = "settled"
    REFUNDED = "refunded"


# Explicit State pattern: every illegal transition is rejected in one place, at runtime.
_LEGAL: dict[PaymentStatus, set[PaymentStatus]] = {
    PaymentStatus.AUTHORIZED: {PaymentStatus.CAPTURED, PaymentStatus.VOIDED},
    PaymentStatus.CAPTURED: {PaymentStatus.SETTLED},
    PaymentStatus.SETTLED: {PaymentStatus.REFUNDED},
    PaymentStatus.VOIDED: set(),
    PaymentStatus.REFUNDED: set(),
}


@dataclass(frozen=True, slots=True)
class Capture:
    amount: Money
    at: datetime


class Payment:
    """Aggregate Root.

    Invariants enforced here and nowhere else:
      1. authorized amount must be positive
      2. total captured never exceeds authorized
      3. only legal status transitions occur
      4. void is illegal once anything has been captured
    """

    def __init__(self, id: str, merchant_id: str, authorized: Money) -> None:
        if not authorized.is_positive:
            raise DomainError("authorized amount must be positive")
        self._id = id
        self._merchant_id = merchant_id
        self._authorized = authorized
        self._status = PaymentStatus.AUTHORIZED
        self._captures: list[Capture] = []
        self._events: list[DomainEvent] = []

    # ---------- factories ----------
    @classmethod
    def authorize(cls, id: str, merchant_id: str, amount: Money,
                  at: datetime) -> "Payment":
        p = cls(id, merchant_id, amount)
        p._record(PaymentAuthorized(occurred_at=at, payment_id=id, amount=amount))
        return p

    @classmethod
    def rehydrate(cls, id: str, merchant_id: str, authorized: Money,
                  status: PaymentStatus, captures: list[Capture]) -> "Payment":
        p = cls.__new__(cls)
        p._id, p._merchant_id, p._authorized = id, merchant_id, authorized
        p._status, p._captures, p._events = status, list(captures), []
        return p

    # ---------- behaviour ----------
    def capture(self, amount: Money, at: datetime) -> None:
        if self._status is not PaymentStatus.AUTHORIZED:
            raise IllegalTransition(f"cannot capture a {self._status.value} payment")
        if not amount.is_positive:
            raise DomainError("capture amount must be positive")
        if self.captured_total + amount > self._authorized:
            raise OverCapture(
                f"capturing {amount} on top of {self.captured_total} "
                f"exceeds authorized {self._authorized}"
            )
        self._captures.append(Capture(amount, at))
        if self.captured_total >= self._authorized:
            self._transition_to(PaymentStatus.CAPTURED)
        self._record(PaymentCaptured(occurred_at=at, payment_id=self._id, amount=amount))

    def void(self, reason: str, at: datetime) -> None:
        if self._captures:
            raise IllegalTransition("cannot void a partially captured payment")
        self._transition_to(PaymentStatus.VOIDED)
        self._record(PaymentVoided(occurred_at=at, payment_id=self._id, reason=reason))

    def _transition_to(self, new: PaymentStatus) -> None:
        if new not in _LEGAL[self._status]:
            raise IllegalTransition(f"{self._status.value} -> {new.value}")
        self._status = new

    # ---------- queries ----------
    @property
    def id(self) -> str: return self._id
    @property
    def merchant_id(self) -> str: return self._merchant_id
    @property
    def authorized(self) -> Money: return self._authorized
    @property
    def status(self) -> PaymentStatus: return self._status
    @property
    def captures(self) -> tuple[Capture, ...]: return tuple(self._captures)

    @property
    def captured_total(self) -> Money:
        total = Money.zero(self._authorized.currency)
        for c in self._captures:
            total = total + c.amount
        return total

    # ---------- events ----------
    def pull_events(self) -> list[DomainEvent]:
        events, self._events = self._events, []
        return events

    def _record(self, e: DomainEvent) -> None:
        self._events.append(e)
