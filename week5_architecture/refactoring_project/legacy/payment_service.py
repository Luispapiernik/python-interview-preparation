"""DELIBERATELY BAD. This is the starting point for the refactoring exercise.

Every architectural sin is intentional. Do not fix it in place --
rebuild it in src/ following the staged instructions.
"""
import sqlite3, json, urllib.request, logging
from datetime import datetime

logger = logging.getLogger(__name__)
DB = "payments.db"
ACQUIRER_URL = "https://acquirer.example.com/v2/txn"


class PaymentService:
    def __init__(self):
        self.conn = sqlite3.connect(DB)          # SIN: constructs its own dependency

    def authorize(self, merchant_id, amount, currency, card_number, acquirer):
        # SIN: primitive obsession -- amount is a float, currency a bare string
        if amount <= 0:
            raise Exception("bad amount")        # SIN: generic exception

        # SIN: business rule buried in an if/elif chain, violates OCP
        if acquirer == "credibanco":
            fee = amount * 0.029
        elif acquirer == "redeban":
            fee = amount * 0.025
        elif acquirer == "visanet":
            fee = amount * 0.031
        else:
            raise Exception("unknown acquirer")

        # SIN: infrastructure call inline in "domain" logic
        req = urllib.request.Request(
            ACQUIRER_URL,
            data=json.dumps({"amt": amount, "cur": currency, "pan": card_number}).encode(),
            headers={"Content-Type": "application/json"},
        )
        try:
            resp = json.loads(urllib.request.urlopen(req).read())
        except Exception as e:
            logger.error("acquirer failed: %s", e)
            return None                          # SIN: returns None on failure

        if resp.get("rc") != "00":
            return None

        # SIN: SQL inline; domain state is a raw dict/tuple; no aggregate
        cur = self.conn.cursor()
        cur.execute(
            "INSERT INTO payments (merchant_id, amount, currency, status, fee, "
            "auth_code, captured, created_at) VALUES (?,?,?,?,?,?,?,?)",
            (merchant_id, amount, currency, "authorized", fee,
             resp["authCode"], 0.0, datetime.now().isoformat()),
        )
        self.conn.commit()
        pid = cur.lastrowid

        # SIN: side effect fired mid-method, not transactional with the write
        self._notify(pid, "authorized")
        return pid

    def capture(self, payment_id, amount):
        cur = self.conn.cursor()
        cur.execute("SELECT amount, status, captured FROM payments WHERE id=?", (payment_id,))
        row = cur.fetchone()
        if not row:
            raise Exception("not found")
        authorized, status, captured = row

        # SIN: the core invariant lives in a service, not the model.
        # SIN: float arithmetic on money.
        if status != "authorized":
            raise Exception("wrong status")
        if captured + amount > authorized:
            raise Exception("over capture")

        new_captured = captured + amount
        new_status = "captured" if new_captured >= authorized else "authorized"
        cur.execute("UPDATE payments SET captured=?, status=? WHERE id=?",
                    (new_captured, new_status, payment_id))
        self.conn.commit()
        self._notify(payment_id, "captured")

    def void(self, payment_id):
        cur = self.conn.cursor()
        cur.execute("SELECT status, captured FROM payments WHERE id=?", (payment_id,))
        status, captured = cur.fetchone()
        if status != "authorized" or captured > 0:
            raise Exception("cannot void")
        cur.execute("UPDATE payments SET status='voided' WHERE id=?", (payment_id,))
        self.conn.commit()
        self._notify(payment_id, "voided")

    def _notify(self, payment_id, event):
        # SIN: no retry, no outbox, fire-and-forget, untestable
        urllib.request.urlopen(urllib.request.Request(
            "https://webhooks.example.com/notify",
            data=json.dumps({"id": payment_id, "event": event}).encode(),
        ))

    def receipt_pdf(self, payment_id):
        # SIN: SRP violation -- rendering lives on the same class as business logic
        ...
