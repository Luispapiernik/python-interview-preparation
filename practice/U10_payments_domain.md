# U10 · Payments Domain — Practice

> Domain knowledge is what makes a Swiss payments or banking team pick you over an equally strong generalist. This unit makes the card and Swiss-rails chapters tactile: decode a terminal message by hand, prove what a check digit catches, round-trip a camt.053 statement, and then build the two things payment companies actually lose sleep over — the unknown outcome and the daily reconciliation.

| | |
|---|---|
| **Chapters** | `domain/01_card_payments.md`, `domain/02_swiss_payments_and_regulation.md`, `domain/03_cv_stack_refresh.md` |
| **Exam** | the chapter quizzes + the interview simulator's domain questions |
| **Practice day** | P10.1 Unknown outcome & reversal, P10.2 The daily reconciliation job |
| **Feeds pypay** | proofs P5 and P10 |
| **Setup** | Standard library for the drills; Postgres for the projects |

---

## Drills

### D10.1 — Decode a terminal message by hand, then in code
- **After:** `domain/01_card_payments.md`
- **Time:** 45 min · **Type:** build · **Tools:** Python, paper
- **Question:** What's actually inside an ISO 8583 authorization and its EMV chip data?
- **Predict:** which data elements the primary bitmap `7230040008C08000` announces — on paper, before any code.

**Do**

1. Decode the bitmap by hand (bit 1 is the most significant bit of the first byte), then write `fields_present(bitmap_hex) -> list[int]` and check your paper answer.
2. Without looking at §5's parser, write `parse_tlv(hex)` and decode `9F02060000000042505F2A0207569A032611169C01009F360200A7`. Name each tag (amount authorised, transaction currency code, transaction date, transaction type, ATC) and decode the values.
3. Compare your parser with the chapter's; feed both a value with a 2-byte length (`81 xx`).

**Record:** the field list; the five decoded values; differences between the two parsers.

**Say it:** "The MTI says what the message is, the bitmap says which fields follow, and field 55 carries the chip's TLV data — amount, currency 756 for CHF, date, the application transaction counter. I've parsed it by hand, so I know where a byte-level bug would hide."

### D10.2 — What does a check digit actually catch?
- **After:** `domain/02_swiss_payments_and_regulation.md` (§3 The QR-bill)
- **Time:** 45 min · **Type:** measurement · **Tools:** Python
- **Question:** How safe are QR references and RF creditor references against typing errors?
- **Predict:** the share of single-digit errors and of adjacent transpositions detected by the recursive mod-10 check digit, and by ISO 11649 mod 97.

**Do**

1. Implement both generators/validators; verify against `210000000003139471430009017` (QR reference) and `RF18539007547034` (RF).
2. For 10 000 random valid references: mutate one digit (all 9 alternatives) and swap every adjacent pair; count what each validator detects.
3. Write `is_qr_iban(iban)` (IID 30000–31999) and the rule: QR-IBAN ⇒ QR reference required.

**Record:** detection rates for both schemes and both error types.

**Say it:** "The recursive mod-10 catches every single-digit error and N % of adjacent transpositions; mod 97 catches M %. Validation at input time is cheap, and it's why a QR-bill payment reconciles by exact match."

### D10.3 — Round-trip a camt.053
- **After:** `domain/02_swiss_payments_and_regulation.md` (§2 ISO 20022)
- **Time:** 50 min · **Type:** build + measurement · **Tools:** `datagen.py recon`, `xml.etree.ElementTree`
- **Question:** Can you produce and consume the statement your reconciler depends on — including batch bookings?
- **Predict:** parse time and peak memory for a 100 000-entry statement with `ET.parse` vs `ET.iterparse` (clearing elements as you go).

**Do**

1. Convert `data/recon/bank.csv` into a camt.053-shaped XML (namespace `urn:iso:std:iso:20022:tech:xsd:camt.053.001.08`, `Ntry` with `Amt Ccy`, `CdtDbtInd`, `BookgDt`, `ValDt`, `NtryDtls/TxDtls/Refs/EndToEndId`, `RmtInf/Strd/CdtrRefInf/Ref`). Make the `split` cases one `Ntry` with several `TxDtls`.
2. Parse it back with the chapter's `camt053_entries` and with your own `iterparse` version; compare outputs.
3. Time and `tracemalloc` both on 100 000 entries.

**Record:** time and peak memory for both parsers; the number of TxDtls inside batch entries.

**Say it:** "camt.053 is the end-of-day statement; a batch booking is one entry with many transaction details, so I match at the TxDtls level. For large files I stream with iterparse — N MB vs M MB peak in my test."

---

## Practice day

### P10.1 — The unknown outcome, end to end
- **Type:** failure-first + build · **Time:** 150 min · **Tools:** `flaky_server.py`, `fault_proxy.py`, `invariants.py`, `hammer.py`
- **Question:** "The authorization request to the acquirer timed out. Did the customer get charged? What does your system do?" — the question you can answer better than almost anyone, because you've lived it.
- **Hypothesis to write first:** for 10 000 authorizations with 20 % lost responses, how many end in a state that disagrees with the acquirer if you treat timeouts as declines.

**Build the wrong way.** `POST /payments/authorize`: call the acquirer (`flaky_server` behind `fault_proxy --lose-response-rate 0.2`), on timeout/disconnect mark the payment `declined`.

**Break it.**
```bash
python harness/flaky_server.py --port 8099 --latency-ms 60 --dedupe &
python harness/fault_proxy.py --listen 18099 --target 127.0.0.1:8099 --lose-response-rate 0.2 &
python harness/hammer.py http://127.0.0.1:8000/payments/authorize -X POST -d '{"amount": 4250}' --idem unique -c 20 -n 10000
curl -s localhost:8099/stats     # effects = authorizations the acquirer actually approved
```
Disagreement = acquirer effects − payments you hold as authorized.

**Decisions you make live**

1. The `unknown` state: who resolves it, and how fast (`no_payment_stuck_unknown` invariant: < 5 min)?
2. Resolution strategy: status inquiry, retry with the same idempotency key/STAN, or reversal — and which is safe if the inquiry itself times out.
3. Reversal semantics: idempotent, retried until acknowledged, keyed to the original.
4. What the merchant/customer sees while unknown (pending, not declined).
5. Ledger: no postings until the outcome is known? Or a pending posting that's reversed?

**Fix and re-measure.** Unknown → resolver worker (reversal or confirmation) → final state. Same run, then `invariants.py harness/invariants/ledger.sql --interval 1 --duration 600`. Target: disagreement 0 after the resolver has run; no payment unknown for more than 5 minutes.

**Failure cases to provoke:** the resolver crashes mid-run (kill it); reversals also lose 20 % of responses; the acquirer is down for 2 minutes (`chaos.py set http://127.0.0.1:8099 '{"error_rate": 1.0}' --duration 120`).

**Done when**

- [ ] Disagreement count: naive vs fixed (target 0), and time to resolve all unknowns
- [ ] Every failure case run once, with what happened
- [ ] A 90-second answer that ties this to your Bold.co experience
- [ ] `evidence.py check` passes

**Feeds the lab:** proof P5 — this *is* the implementation.

### P10.2 — The daily reconciliation job, operated
- **Type:** build + failure-first · **Time:** 150 min · **Tools:** your P6.1 matcher, D10.3's camt files, Postgres, `invariants.py`
- **Question:** "How do you run reconciliation in production? What if the file arrives twice, late, or half-written?"
- **Hypothesis to write first:** what your matcher from P6.1 does if the same statement is imported twice.

**Build the wrong way.** A job that reads today's camt.053, matches against the ledger (P6.1), writes matches and exceptions to tables. Run it twice on the same file.

**Break it.**

1. Same file twice (duplicate matches? double fee postings?).
2. Kill the job halfway, rerun.
3. A truncated XML file (half-written upload).
4. A late file: yesterday's statement arrives after today's.
5. Two instances started at the same time by mistake.

**Decisions you make live**

1. Idempotency of the import: statement id + sequence as a unique key; content hash for "same id, different content".
2. Atomicity: one transaction per statement, or resumable batches with a checkpoint?
3. Concurrency: advisory lock (`pg_try_advisory_lock`) or a `job_runs` row with a unique constraint.
4. Isolation for the matching queries (ADR-009 says SERIALIZABLE for the reconciler's checks — verify why).
5. The exception workflow: statuses (`open`, `investigating`, `resolved`), who resolves, audit trail.

**Fix and re-measure.** All five failure cases leave the database consistent; `invariants.py` (add rules: no ledger entry matched twice, no statement imported twice) stays green across all runs.

**Done when**

- [ ] The five failure cases, each with before/after behaviour
- [ ] Invariants green across repeated and interrupted runs
- [ ] `evidence.py check` passes

**Feeds the lab:** proof P10.

---

## Gate

- [ ] All three drills; the chapter quizzes at ≥ 80 %
- [ ] P10.1 passes `evidence.py check` (it's your best interview story — do it even if nothing else in this unit)
- [ ] Ten domain questions in the interview simulator, answered out loud
