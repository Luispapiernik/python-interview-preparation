"""Every test here runs with ZERO I/O: no DB, no network, no mock library.
That is the entire point of the refactoring."""
from __future__ import annotations
from datetime import datetime
from decimal import Decimal as D

import pytest

from src.domain.model.money import Money, Currency, CurrencyMismatch, DomainError
from src.domain.model.payment import (
    Payment, PaymentStatus, OverCapture, IllegalTransition,
)
from src.domain.events import PaymentCaptured, PaymentVoided
from src.application.commands import AuthorizePayment, CapturePayment, VoidPayment
from src.application.services import PaymentApplicationService, CaptureDeclined
from src.infrastructure.adapters import (
    InMemoryPaymentRepository, RecordingPublisher, AlwaysApproves,
    AlwaysDeclines, FixedClock,
)

COP = Currency.COP
AT = datetime(2026, 7, 29, 12, 0, 0)


def money(v: str, cur: Currency = COP) -> Money:
    return Money(D(v), cur)


def service(acquirer=None):
    return PaymentApplicationService(
        payments=InMemoryPaymentRepository(),
        publisher=RecordingPublisher(),
        acquirer=acquirer or AlwaysApproves(),
        clock=FixedClock(AT),
    )


# ---------------- Money value object ----------------

def test_money_rejects_float():
    with pytest.raises(DomainError):
        Money(100.0, COP)                      # type: ignore[arg-type]


def test_money_rejects_sub_cent_precision():
    with pytest.raises(DomainError):
        Money(D("10.005"), COP)


def test_money_cannot_mix_currencies():
    with pytest.raises(CurrencyMismatch):
        money("10.00", COP) + money("10.00", Currency.USD)


def test_money_is_a_value_object():
    assert money("50.00") == money("50.00")     # equality by value
    assert hash(money("50.00")) == hash(money("50.00"))


# ---------------- Aggregate invariants ----------------

def test_authorized_amount_must_be_positive():
    with pytest.raises(DomainError):
        Payment.authorize("p1", "m1", money("0.00"), AT)


def test_capture_within_authorization_succeeds():
    p = Payment.authorize("p1", "m1", money("100.00"), AT)
    p.capture(money("60.00"), AT)
    assert p.captured_total == money("60.00")
    assert p.status is PaymentStatus.AUTHORIZED       # partial capture


def test_full_capture_transitions_status():
    p = Payment.authorize("p1", "m1", money("100.00"), AT)
    p.capture(money("100.00"), AT)
    assert p.status is PaymentStatus.CAPTURED


def test_over_capture_is_rejected():
    p = Payment.authorize("p1", "m1", money("100.00"), AT)
    with pytest.raises(OverCapture):
        p.capture(money("150.00"), AT)


def test_cumulative_over_capture_is_rejected():
    p = Payment.authorize("p1", "m1", money("100.00"), AT)
    p.capture(money("60.00"), AT)
    with pytest.raises(OverCapture):
        p.capture(money("50.00"), AT)          # 60 + 50 > 100


def test_void_before_capture_is_legal():
    p = Payment.authorize("p1", "m1", money("100.00"), AT)
    p.void("customer cancelled", AT)
    assert p.status is PaymentStatus.VOIDED


def test_void_after_capture_is_illegal():
    p = Payment.authorize("p1", "m1", money("100.00"), AT)
    p.capture(money("40.00"), AT)
    with pytest.raises(IllegalTransition):
        p.void("too late", AT)


def test_cannot_capture_a_voided_payment():
    p = Payment.authorize("p1", "m1", money("100.00"), AT)
    p.void("cancelled", AT)
    with pytest.raises(IllegalTransition):
        p.capture(money("10.00"), AT)


def test_captures_collection_is_not_externally_mutable():
    p = Payment.authorize("p1", "m1", money("100.00"), AT)
    p.capture(money("10.00"), AT)
    assert isinstance(p.captures, tuple)        # callers cannot append


# ---------------- Domain events ----------------

def test_capture_records_an_event():
    p = Payment.authorize("p1", "m1", money("100.00"), AT)
    p.pull_events()
    p.capture(money("100.00"), AT)
    events = p.pull_events()
    assert len(events) == 1 and isinstance(events[0], PaymentCaptured)


def test_pulling_events_drains_them():
    p = Payment.authorize("p1", "m1", money("100.00"), AT)
    assert len(p.pull_events()) == 1
    assert p.pull_events() == []


# ---------------- Application service ----------------

def test_service_authorize_then_capture():
    svc = service()
    svc.authorize(AuthorizePayment("p1", "m1", money("100.00")))
    svc.capture(CapturePayment("p1", money("100.00")))
    assert svc._payments.get("p1").status is PaymentStatus.CAPTURED


def test_declined_acquirer_prevents_capture():
    svc = service(acquirer=AlwaysDeclines())
    svc.authorize(AuthorizePayment("p1", "m1", money("100.00")))
    with pytest.raises(CaptureDeclined):
        svc.capture(CapturePayment("p1", money("100.00")))
    # the aggregate must be untouched
    assert svc._payments.get("p1").captured_total == money("0.00")


def test_service_publishes_events():
    svc = service()
    svc.authorize(AuthorizePayment("p1", "m1", money("100.00")))
    svc.void(VoidPayment("p1", "cancelled"))
    kinds = [type(e).__name__ for e in svc._publisher.published]
    assert "PaymentAuthorized" in kinds and "PaymentVoided" in kinds
