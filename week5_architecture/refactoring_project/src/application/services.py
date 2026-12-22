"""Application layer: ORCHESTRATION ONLY. No business rules live here."""
from __future__ import annotations

from src.domain.model.payment import Payment
from src.domain.model.money import DomainError
from src.domain.ports import PaymentRepository, EventPublisher, AcquirerGateway, Clock
from .commands import AuthorizePayment, CapturePayment, VoidPayment


class CaptureDeclined(DomainError): ...


class PaymentApplicationService:
    def __init__(self, payments: PaymentRepository, publisher: EventPublisher,
                 acquirer: AcquirerGateway, clock: Clock) -> None:
        self._payments = payments
        self._publisher = publisher
        self._acquirer = acquirer
        self._clock = clock

    def authorize(self, cmd: AuthorizePayment) -> Payment:
        payment = Payment.authorize(cmd.payment_id, cmd.merchant_id,
                                    cmd.amount, self._clock.now())
        self._payments.save(payment)
        self._publisher.publish(payment.pull_events())
        return payment

    def capture(self, cmd: CapturePayment) -> None:
        payment = self._payments.get(cmd.payment_id)
        outcome = self._acquirer.request_capture(payment.id, cmd.amount)
        if not outcome.approved:
            raise CaptureDeclined(outcome.reason)
        payment.capture(cmd.amount, self._clock.now())   # rules live in the aggregate
        self._payments.save(payment)
        self._publisher.publish(payment.pull_events())

    def void(self, cmd: VoidPayment) -> None:
        payment = self._payments.get(cmd.payment_id)
        payment.void(cmd.reason, self._clock.now())
        self._payments.save(payment)
        self._publisher.publish(payment.pull_events())
