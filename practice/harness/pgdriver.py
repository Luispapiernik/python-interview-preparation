"""Tiny database seam shared by isorace / invariants / explain_diff.

Real use: psycopg 3 (`pip install "psycopg[binary]"`). Tests: any object with the same two methods.
"""
from __future__ import annotations

import os

DEFAULT_DSN = os.environ.get("DSN", "postgresql://lab:lab@127.0.0.1:5432/lab")


class DBError(Exception):
    def __init__(self, sqlstate, message):
        super().__init__(f"{sqlstate or '?????'} {message}")
        self.sqlstate = sqlstate
        self.message = message


class PsycopgConn:
    """execute(sql) -> (columns, rows) or (None, None); raises DBError with .sqlstate."""

    def __init__(self, dsn, application_name="harness"):
        try:
            import psycopg  # noqa: F401
        except ImportError as e:
            raise SystemExit('psycopg 3 is required: pip install "psycopg[binary]"') from e
        import psycopg
        self._psycopg = psycopg
        self.conn = psycopg.connect(dsn, autocommit=True, application_name=application_name)

    def execute(self, sql):
        try:
            cur = self.conn.execute(sql)
            if cur.description is None:
                return None, None
            return [d.name for d in cur.description], cur.fetchall()
        except self._psycopg.Error as e:
            diag = getattr(e, "diag", None)
            msg = (diag.message_primary if diag and diag.message_primary else str(e)).strip()
            raise DBError(getattr(e, "sqlstate", None), msg) from None

    def backend_pid(self):
        return self.conn.info.backend_pid

    def close(self):
        self.conn.close()


def connect(dsn=None, application_name="harness"):
    return PsycopgConn(dsn or DEFAULT_DSN, application_name)


SQLSTATE_HINTS = {
    "40001": "serialization_failure — retry the whole transaction",
    "40P01": "deadlock_detected — Postgres killed one side; retry, and take locks in a consistent order",
    "23505": "unique_violation — the constraint did its job",
    "25P02": "in_failed_sql_transaction — an earlier statement failed; only ROLLBACK works now",
    "55P03": "lock_not_available — NOWAIT / lock_timeout fired",
    "57014": "query_canceled — statement_timeout fired",
    "23514": "check_violation",
    "P0001": "raise_exception — a trigger/function refused",
}
