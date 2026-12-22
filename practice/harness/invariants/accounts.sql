-- Invariants for the U1 practice schema: CREATE TABLE acct (id int PRIMARY KEY, balance bigint NOT NULL)
-- Run with: --var expected_total=<sum of all balances before the experiment>

-- name: no_negative_balance
-- why: no account is overdrawn
SELECT id, balance FROM acct WHERE balance < 0;

-- name: money_conserved
-- why: transfers move money, they never create or destroy it
SELECT sum(balance) AS total, {expected_total} AS expected FROM acct HAVING sum(balance) <> {expected_total};
