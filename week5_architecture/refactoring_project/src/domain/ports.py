"""Driven ports. Defined BY the domain, implemented by infrastructure.

This file is what makes the dependency arrow point inward.
"""
from __future__ import annotations
from datetime import datetime
from typing import Protocol

from .model.payment import Payment
from .model.money import Money
from .events import DomainEvent


class PaymentRepository(Protocol):
    def get(self, id: str) -> Payment: ...
    def save(self, payment: Payment) -> None: ...


class EventPublisher(Protocol):
    def publish(self, events: list[DomainEvent]) -> None: ...


class CaptureOutcome(Protocol):
    approved: bool
    reason: str


class AcquirerGateway(Protocol):
    """Described in OUR language, not the acquirer's. This is an ACL boundary."""
    def request_capture(self, payment_id: str, amount: Money) -> "CaptureOutcome": ...


class Clock(Protocol):
    def now(self) -> datetime: ...
