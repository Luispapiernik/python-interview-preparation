from __future__ import annotations
from dataclasses import dataclass
from decimal import Decimal
from enum import Enum


class Currency(str, Enum):
    COP = "COP"
    USD = "USD"


class DomainError(Exception): ...
class CurrencyMismatch(DomainError): ...


@dataclass(frozen=True, slots=True)
class Money:
    amount: Decimal
    currency: Currency

    def __post_init__(self) -> None:
        if not isinstance(self.amount, Decimal):
            raise DomainError("Money.amount must be Decimal, never float")
        if self.amount != self.amount.quantize(Decimal("0.01")):
            raise DomainError("Money supports at most 2 decimal places")

    @classmethod
    def zero(cls, currency: Currency) -> "Money":
        return cls(Decimal("0.00"), currency)

    def _same(self, other: "Money") -> None:
        if self.currency is not other.currency:
            raise CurrencyMismatch(f"{self.currency.value} vs {other.currency.value}")

    def __add__(self, other: "Money") -> "Money":
        self._same(other)
        return Money(self.amount + other.amount, self.currency)

    def __sub__(self, other: "Money") -> "Money":
        self._same(other)
        return Money(self.amount - other.amount, self.currency)

    def __gt__(self, other: "Money") -> bool:
        self._same(other); return self.amount > other.amount

    def __ge__(self, other: "Money") -> bool:
        self._same(other); return self.amount >= other.amount

    @property
    def is_positive(self) -> bool:
        return self.amount > 0

    def __str__(self) -> str:
        return f"{self.amount} {self.currency.value}"
