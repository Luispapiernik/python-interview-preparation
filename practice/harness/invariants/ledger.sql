-- Invariants for the pypay schema (lab/01_PROOFS.md). Each query returns VIOLATING rows.

-- name: entries_balance
-- why: the postings of every journal entry sum to zero (double entry)
SELECT entry_id, sum(amount_minor) AS imbalance
FROM postings GROUP BY entry_id HAVING sum(amount_minor) <> 0;

-- name: books_balance_per_currency
-- why: across the whole ledger, debits equal credits in every currency
SELECT currency, sum(amount_minor) AS imbalance
FROM postings GROUP BY currency HAVING sum(amount_minor) <> 0;

-- name: capture_within_authorization
-- why: we never capture more than was authorized, nor refund more than was captured
SELECT id, authorized_minor, captured_minor, refunded_minor
FROM payments WHERE captured_minor > authorized_minor OR refunded_minor > captured_minor;

-- name: captured_matches_ledger
-- why: the captured amount on the payment equals what the ledger says was captured
SELECT p.id, p.captured_minor, coalesce(l.captured, 0) AS ledger_captured
FROM payments p
LEFT JOIN (
  SELECT je.payment_id, sum(po.amount_minor) AS captured
  FROM journal_entries je JOIN postings po ON po.entry_id = je.id
  WHERE je.kind = 'capture' AND po.amount_minor > 0
  GROUP BY je.payment_id
) l ON l.payment_id = p.id
WHERE p.captured_minor <> coalesce(l.captured, 0);

-- name: outbox_not_stuck
-- why: nothing waits in the outbox for more than 60 seconds (relay alive and keeping up)
SELECT o.id, o.type
FROM outbox o
WHERE o.published_at IS NULL
  AND o.id <= (SELECT coalesce(max(id), 0) FROM outbox)
  AND EXISTS (SELECT 1 FROM journal_entries je WHERE je.payment_id = o.aggregate_id
              AND je.created_at < now() - interval '60 seconds');

-- name: no_payment_stuck_unknown
-- why: an 'unknown' outcome is resolved (reversal or confirmation) within 5 minutes
SELECT id, created_at FROM payments
WHERE status = 'unknown' AND created_at < now() - interval '5 minutes';
