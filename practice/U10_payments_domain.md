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

**Before the first drill.** Open a terminal in `practice-lab/` and run `source .venv/bin/activate` (`practice/00_PRACTICE_SYSTEM.md` §4). For every drill and project, create the evidence file first and write your prediction into it. For a project, leave out `--drill`:

```bash
python harness/evidence.py new u10-d10-1 --drill --unit U10 --project D10.1 --title "Decode a terminal message"
python harness/evidence.py add u10-d10-1 Hypothesis "the bitmap announces 11 fields: 2, 3, 4, …"
```

Your own code goes into the same folder. The results in the "Expected results" blocks are real runs on a small Linux machine, unless a block says otherwise. If a "Say it" text contains a measured number, replace it with your own before you use it.

### D10.1 — Decode a terminal message by hand, then in code
- **After:** `domain/01_card_payments.md`
- **Time:** 45 min · **Type:** build · **Tools:** Python, paper
- **Question:** What's actually inside an ISO 8583 authorization and its EMV chip data?
- **Predict:** which data elements the primary bitmap `7230040008C08000` announces — on paper, before any code.

**Background.** An **ISO 8583** message has three parts: the **MTI** (message type indicator, four digits such as `0100`), a **bitmap**, and the fields. The bitmap has 64 bits. If bit *n* is 1, field *n* follows. Bit 1 is the leftmost bit of the first byte. The chip of the card adds its own data in field 55, in the format **TLV**: tag, length, value. The tag says what it is, and the length says how many bytes the value has. (More: `domain/01_card_payments.md` §3.3, §3.4 and §5.3. Read them, then close them.)

**Do**

1. Decode the bitmap by hand (bit 1 is the most significant bit of the first byte), then write `fields_present(bitmap_hex) -> list[int]` and check your paper answer. On paper, write the eight bytes below each other, change each hex digit into four bits, and number the bits: byte 1 has the bits 1 to 8, byte 2 the bits 9 to 16, and so on.
2. Name the fields that you found: amount, trace number, terminal …
3. Without looking at §5's parser, write `parse_tlv(hex)` and decode `9F02060000000042505F2A0207569A032611169C01009F360200A7`. Name each tag (amount authorised, transaction currency code, transaction date, transaction type, ATC) and decode the values. The rules that you need:
    - If the lowest five bits of the first tag byte are all 1, a second tag byte follows.
    - If the highest bit of the length byte is 0, the byte is the length. If it is 1, the other seven bits say how many length bytes follow.
4. Compare your parser with the chapter's; feed both a value with a 2-byte length (`81 xx`). For example, tag `9F10` with a value of 200 bytes: `"9F10" + "81C8" + "AB" * 200`.
5. Feed both a message that is cut off: remove the last byte of the example. What should a parser do then?

**Record:** the field list; the five decoded values; differences between the two parsers.

| Tag | Name | Raw value | Meaning |
|---|---|---|---|
| | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after your own attempt)</summary>

The bitmap, byte by byte:

```text
72  0111 0010   bits  1- 8   →  2, 3, 4, 7
30  0011 0000   bits  9-16   →  11, 12
04  0000 0100   bits 17-24   →  22
00              bits 25-32   →  –
08  0000 1000   bits 33-40   →  37
C0  1100 0000   bits 41-48   →  41, 42
80  1000 0000   bits 49-56   →  49
00              bits 57-64   →  –
```

Eleven fields: `[2, 3, 4, 7, 11, 12, 22, 37, 41, 42, 49]`. These are the PAN (the card number), processing code, amount, transmission time, STAN (trace number), local time, entry mode, RRN (retrieval reference number), terminal, merchant, and currency.

Bit 1 is 0, so there is no second bitmap. Field 55 is **not** announced, so this message would carry no chip data. With field 55, the seventh byte would be `82` and not `80`.

| Tag | Name | Raw value | Meaning |
|---|---|---|---|
| `9F02` | amount, authorised | `000000004250` | CHF 42.50 in rappen, digits in BCD |
| `5F2A` | currency code | `0756` | 756 = CHF |
| `9A` | transaction date | `261116` | YYMMDD: 16 November 2026 |
| `9C` | transaction type | `00` | purchase of goods or services |
| `9F36` | ATC, application transaction counter | `00A7` | a binary number: 167 |

**BCD** (binary-coded decimal) stores one decimal digit in four bits, so the hex text *is* the number. The counter is ordinary binary. If you read `00A7` as BCD, you get an error; if you read the amount as binary, you get 16,976 and not 4,250. This is the typical mistake.

**The long length:** `81 C8` means "one length byte follows, and its value is 200". A parser that takes `81` as the length reads 129 bytes and continues in the middle of the value. It then finds "tags" that don't exist, without any error.

**The cut message:** slicing in Python (`data[i:i + length]`) doesn't complain if there are too few bytes. A good parser compares the length with what it got, and raises an error.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `int(bitmap_hex, 16)` gives one number with 64 bits. Bit 1 of the standard is the highest one, so field *n* corresponds to a shift by `64 - n`.
2. Work with `bytes.fromhex(...)` and an index `i` that only moves forward. Each step of the loop reads one tag, one length, one value.
3. `tag & 0x1F == 0x1F` tests the lowest five bits, and `length & 0x80` the highest one.

</details>

**If it doesn't work:** field 2 is missing and you have a field 63 → you counted from the wrong side. `ValueError: non-hexadecimal number` → a space or the letter O is in the string.

**Conclude:** both formats have no separators, so one wrong length destroys everything after it. A parser for such data must check every length, and tests need cut and strange messages, not only good ones.

**Say it:** "The MTI says what the message is, the bitmap says which fields follow, and field 55 carries the chip's TLV data — amount, currency 756 for CHF, date, the application transaction counter. I've parsed it by hand, so I know where a byte-level bug would hide."

### D10.2 — What does a check digit actually catch?
- **After:** `domain/02_swiss_payments_and_regulation.md` (§3 The QR-bill)
- **Time:** 45 min · **Type:** measurement · **Tools:** Python
- **Question:** How safe are QR references and RF creditor references against typing errors?
- **Predict:** the share of single-digit errors and of adjacent transpositions detected by the recursive mod-10 check digit, and by ISO 11649 mod 97.

**Background.** A **check digit** is calculated from the other digits. A typing error usually makes the calculation fail. The two most frequent errors of people are one wrong digit (`1234` → `1734`) and an **adjacent transposition**, two neighbours exchanged (`1234` → `1324`). The Swiss **QR reference** has 27 digits; the last one comes from the *recursive modulo 10* method with a table. The international **creditor reference** starts with `RF` and two check digits, calculated with modulo 97 like in an IBAN. (More: `domain/02_swiss_payments_and_regulation.md` §3.3, "Validating references".)

**Do**

1. Implement both generators/validators; verify against `210000000003139471430009017` (QR reference) and `RF18539007547034` (RF). You need this table for the first one, `[0, 9, 4, 6, 8, 2, 7, 1, 3, 5]`, and these rules:

```text
mod 10 recursive:  carry = 0;  for each digit d: carry = table[(carry + d) % 10];  check digit = (10 - carry) % 10
RF check digits:   put "RF00" before the reference, move these 4 characters to the end, letters → numbers
                   (A = 10 … Z = 35), check digits = 98 - (number % 97), always written with 2 digits
RF is valid:       first 4 characters to the end, letters → numbers, number % 97 == 1
```

2. For 10 000 random valid references: mutate one digit (all 9 alternatives) and swap every adjacent pair; count what each validator detects. Two rules for fair counting:
    - Skip pairs of equal digits. Exchanging `4` and `4` isn't an error.
    - For RF, change only the part after the letters `RF`. Use 21 digits after the check digits.
3. Print which pairs of digits the recursive method misses. Is there a pattern?
4. Write `is_qr_iban(iban)` (IID 30000–31999) and the rule: QR-IBAN ⇒ QR reference required. The IID (institution ID) are the digits 5 to 9 of a Swiss IBAN. Test with `CH4431999123000889012` (a QR-IBAN) and `CH9300762011623852957` (a normal one).

**Record:** detection rates for both schemes and both error types.

| Scheme | one wrong digit | adjacent transposition | missed pairs |
|---|---|---|---|
| QR reference, mod 10 recursive | | | |
| RF reference, mod 97 | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

Measured with 3,000 references for each scheme (729,000 and 621,000 single errors, about 70,000 and 60,000 transpositions):

| Scheme | one wrong digit | adjacent transposition | missed pairs |
|---|---|---|---|
| QR reference | **100 %** | **97.8 %** | `03`, `07`, `14`, `18`, `25`, `29`, `36`, `47`, `58`, `69` and their reverses |
| RF reference | **100 %** | **100 %** | none |

- **One wrong digit, mod 10:** each step uses a table without repeated values. Two different digits therefore give two different carries, and from there on the carries stay different until the end.
- **Transpositions, mod 10:** for each of the ten pairs above there is exactly one carry (of ten) at which both orders lead to the same result. So of the 90 ordered pairs × 10 carries = 900 cases, 20 are missed: 2.2 %.
- **Mod 97:** an exchange of the digits a and b changes the number by 9 × (a − b) × a power of 10. This is never a multiple of the prime number 97, so the remainder always changes.
- With letters in the RF reference, about 0.5 % of the transpositions of a letter or digit with its neighbour are missed, because a letter counts as two digits. So "mod 97 catches everything" is true only for references that consist of digits.

What neither scheme catches: a *correct* reference of another invoice. A check digit proves that a number is well-formed. It doesn't prove that it is the right one.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `int(c, 36)` changes a digit or letter into its number, exactly A = 10 to Z = 35.
2. Generate a random body and calculate the check digits. Don't try random strings until one is valid.
3. For the missed pairs, test all 10 carries × 90 ordered pairs. That is faster and more exact than chance.

</details>

**If it doesn't work:** the RF example fails, the QR example works → you forgot to move the first four characters. Your detection rate for single digits is about 99 % → you also counted "mutations" to the same digit.

**Conclude:** a check at the moment of input finds practically every typing error for free. After that, an error costs an investigation by a person.

**Say it:** "The recursive mod-10 catches every single-digit error and 97.8 % of adjacent transpositions; mod 97 catches all of both, as long as the reference is numeric. Validation at input time is cheap, and it's why a QR-bill payment reconciles by exact match."

### D10.3 — Round-trip a camt.053
- **After:** `domain/02_swiss_payments_and_regulation.md` (§2 ISO 20022)
- **Time:** 50 min · **Type:** build + measurement · **Tools:** `datagen.py recon`, `xml.etree.ElementTree`
- **Question:** Can you produce and consume the statement your reconciler depends on — including batch bookings?
- **Predict:** parse time and peak memory for a 100 000-entry statement with `ET.parse` vs `ET.iterparse` (clearing elements as you go).

**Background.** **camt.053** is the end-of-day account statement in ISO 20022, an XML format. One `Ntry` (entry) is one booking on the account. A **batch booking** is one entry with several transactions (`TxDtls`) inside: the bank books one sum for many payments. `ET.parse` builds the whole document as a tree in memory. `ET.iterparse` gives you each element as soon as it is complete, and you can throw it away after use. This is called **streaming**. (More: `domain/02_swiss_payments_and_regulation.md`, "A camt.053 entry, trimmed".)

**Do**

1. Generate two days, a small one for the tests and a big one for the measurement:

```bash
python harness/datagen.py recon --n 5000 --out data/recon
python harness/datagen.py recon --n 100000 --out data/recon-100k
```

2. Convert `data/recon/bank.csv` into a camt.053-shaped XML (namespace `urn:iso:std:iso:20022:tech:xsd:camt.053.001.08`, `Ntry` with `Amt Ccy`, `CdtDbtInd`, `BookgDt`, `ValDt`, `NtryDtls/TxDtls/Refs/EndToEndId`, `RmtInf/Strd/CdtrRefInf/Ref`). Make the `split` cases one `Ntry` with several `TxDtls`. This is the target for one batch entry:

```xml
<Ntry>
  <Amt Ccy="CHF">148.50</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts>
  <BookgDt><Dt>2026-11-03</Dt></BookgDt><ValDt><Dt>2026-11-03</Dt></ValDt>
  <NtryDtls>
    <TxDtls><Refs><EndToEndId>L000010</EndToEndId></Refs><Amt Ccy="CHF">98.50</Amt>
      <RmtInf><Strd><CdtrRefInf><Ref>RF…</Ref></CdtrRefInf></Strd></RmtInf></TxDtls>
    <TxDtls><Refs><EndToEndId>L000011</EndToEndId></Refs><Amt Ccy="CHF">50.00</Amt> … </TxDtls>
  </NtryDtls>
</Ntry>
```

Rules for the conversion:

- The split lines have a `description` that begins with `BATCH`. Their parts are the lines in `ledger.csv` with the same reference. Take the ledger `id` as `EndToEndId`.
- All other lines get one `TxDtls` with the `EndToEndId` `NOTPROVIDED`, the standard's word for "the payer gave none".
- Every `TxDtls` of a batch needs its own `Amt`. The chapter's parser raises an error if it is missing, because nobody could say which part belongs to which payment.
- Write amounts from the integer cents, without `float`: `f"{c // 100}.{c % 100:02d}"`.

3. Parse it back with the chapter's `camt053_entries` and with your own `iterparse` version; compare outputs. Both must give the same number of rows and the same total as `bank.csv`.
4. Time and `tracemalloc` both on 100 000 entries. `tracemalloc` is a module that counts the memory allocated by Python: `tracemalloc.start()`, run, `tracemalloc.get_traced_memory()[1]` is the peak in bytes. It makes the program slower, so measure time and memory in two separate runs.

**Record:** time and peak memory for both parsers; the number of TxDtls inside batch entries.

| Parser | rows | time | peak memory |
|---|---|---|---|
| whole tree | | | |
| `iterparse`, nothing cleared | | | |
| `iterparse`, entries cleared | | | |
| `iterparse`, entries and their parent cleared | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

The file with the default seed 7 and `--n 100000` has 98,126 entries, 105,520 transactions and 36 MB. 4,916 entries are batches with 12,310 transactions together. (The small file: 4,921 entries, 261 batches with 660 transactions.)

| Parser | rows | time | peak memory |
|---|---|---|---|
| whole tree | 105,520 | 1.2 s | **321 MB** |
| `iterparse`, nothing cleared | 105,520 | 1.8 s | 321 MB |
| `iterparse`, entries cleared | 105,520 | 1.5 s | 8.1 MB |
| `iterparse`, entries and their parent cleared | 105,520 | 1.4 s | **0.3 MB** |

- The tree needs about nine times the size of the file, because each element is an object with its text and its list of children.
- **`iterparse` alone saves nothing.** It still builds the tree in the background. Only `clear()` frees the memory.
- After `entry.clear()`, 98,126 *empty* elements still hang in their parent `Stmt`. That is the difference between 8 MB, which grows with the file, and 0.3 MB, which stays constant.
- Streaming is not faster here. It is a decision about memory: a file of 2 GB would need roughly 18 GB as a tree.

If you count one row per `Ntry`, you get 98,126 rows. The total is still correct, but 12,310 payments have disappeared behind 4,916 sums.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. In ElementTree, a tag contains its namespace: `{urn:iso:std:iso:20022:tech:xsd:camt.053.001.08}Ntry`.
2. `ET.iterparse(path, events=("start", "end"))`: at `start` of `Stmt`, remember the element; at `end` of `Ntry`, the entry is complete. Read it, then clear it, then clear the remembered parent.
3. Don't clear at `end` of `TxDtls`. The entry still needs its children.
4. Write your parser as a generator. If you collect all rows in a list, you measure the list.

</details>

**If it doesn't work:** no rows at all → the namespace is missing in your tag names. `ValueError: batch without single amounts` → an `Amt` is missing in a `TxDtls`. The total differs → you used `float`, or the lines with a duplicate were written only once.

**Conclude:** match at the level of `TxDtls`, and stream if you don't control the size of the file. A streaming parser gives you rows *before* it knows whether the file is complete. Project P10.2 shows why that is dangerous.

**Say it:** "camt.053 is the end-of-day statement; a batch booking is one entry with many transaction details, so I match at the TxDtls level. For large files I stream with iterparse — N MB vs M MB peak in my test."

---

## Practice day

### P10.1 — The unknown outcome, end to end
- **Type:** failure-first + build · **Time:** 150 min · **Tools:** `flaky_server.py`, `fault_proxy.py`, `invariants.py`, `hammer.py`
- **Question:** "The authorization request to the acquirer timed out. Did the customer get charged? What does your system do?" — the question behind the authorizations, voids and reversions in your CV.
- **Hypothesis to write first:** for 10 000 authorizations with 20 % lost responses, how many end in a state that disagrees with the acquirer if you treat timeouts as declines.

**Background.** The **acquirer** is the company that processes card payments for the merchant. An **authorization** asks the customer's bank for approval, and an approval blocks the amount (a **hold**). If the answer gets lost, you know only that you don't know. The request may have been lost before the acquirer saw it, or the approval may have been lost on the way back. Three tools help:

- a **status inquiry** or a **retry with the same idempotency key**: the acquirer recognises the operation and tells you its result;
- a **reversal**: a message that says "undo the authorization with this trace number, if it exists". It has the same effect whether you send it once or five times;
- an honest state `unknown` in your own system, until one of them has succeeded.

(More: `domain/01_card_payments.md` §4, "The reversal is the one to understand deeply", and §10b with a small running program. Read it before, and don't copy it.)

**Prepare** (20 min)

1. Create a separate database, and load the pypay schema into it. It is the first SQL block in `lab/01_PROOFS.md`, "The core schema"; save it as `schema.sql` in the folder `p10-1-unknown/`. `invariants.py` needs exactly these tables:

```bash
python harness/evidence.py new p10-1-unknown --unit U10 --project P10.1 --title "The unknown outcome"
alias dc='docker compose -f harness/docker-compose.yml'
dc up -d postgres
dc exec postgres createdb -U lab unknown
dc exec -T postgres psql -U lab unknown < p10-1-unknown/schema.sql
export DSN=postgresql://lab:lab@127.0.0.1:5432/unknown
```

2. Start the acquirer and the bad network in front of it. `--dedupe` means that the acquirer recognises a repeated `Idempotency-Key` and answers with the stored result:

```bash
python harness/flaky_server.py --port 8099 --latency-ms 60 --dedupe &
python harness/fault_proxy.py --listen 18099 --target 127.0.0.1:8099 --lose-response-rate 0.2 &
```

3. Know your measuring instrument. For `flaky_server.py`, *every* accepted request is an **effect**, whatever its path. So an authorization is one effect, and a reversal is another one. It can't cancel anything. You therefore calculate the open holds yourself:

| Strategy | open holds at the acquirer | must be equal to |
|---|---|---|
| retry with the same key | `effects` | your payments in the state `authorized` |
| reversal with its own key | `effects − 2 × reversed` | your payments in the state `authorized` |

In the second line, each reversed payment has caused two effects, the authorization and its reversal, and has no open hold any more. The formula is valid only if every reversed payment had really been approved. That is the case with lost *responses*.

**Build the wrong way** (25 min). `POST /payments/authorize`: call the acquirer (`flaky_server` behind `fault_proxy --lose-response-rate 0.2`), on timeout/disconnect mark the payment `declined`.

```text
payment = INSERT … status 'authorizing', new uuid, any fixed merchant_id, 'CHF', authorized_minor = amount; commit
answer  = POST http://127.0.0.1:18099/authorize   header Idempotency-Key: <payment id>, timeout 2 s
200 / 201                         → status 'authorized'      → client gets 201
timeout or broken connection      → status 'declined'        → client gets 402          ← the mistake
```

Write it as `service.py` in the project folder, with FastAPI and `def` endpoints, and start it with `uvicorn service:app --app-dir p10-1-unknown --port 8000 --log-level warning`. Use one shared `httpx.Client`, a pool of 20 connections, and no open transaction during the call.

**Break it** (10 min)

```bash
python harness/hammer.py http://127.0.0.1:8000/payments/authorize -X POST -d '{"amount": 4250}' --idem unique -c 20 -n 10000
curl -s localhost:8099/stats     # effects = authorizations the acquirer actually approved
psql "$DSN" -c "SELECT status, count(*) FROM payments GROUP BY status"
```

(No `psql` on your computer? `dc exec postgres psql -U lab unknown -c "…"`.) Disagreement = acquirer effects − payments you hold as authorized. Multiply it by CHF 42.50.

**Decisions you make live**

1. The `unknown` state: who resolves it, and how fast (`no_payment_stuck_unknown` invariant: < 5 min)?
2. Resolution strategy: status inquiry, retry with the same idempotency key/STAN, or reversal — and which is safe if the inquiry itself times out.
3. Reversal semantics: idempotent, retried until acknowledged, keyed to the original.
4. What the merchant/customer sees while unknown (pending, not declined).
5. Ledger: no postings until the outcome is known? Or a pending posting that's reversed?

**Fix and re-measure** (60 min). Unknown → resolver worker (reversal or confirmation) → final state. Same run, then `invariants.py harness/invariants/ledger.sql --interval 1 --duration 600`. Target: disagreement 0 after the resolver has run; no payment unknown for more than 5 minutes.

The endpoint changes in one line: a timeout, a broken connection *and* a `5xx` give `unknown`, and the client gets `202` with the status `pending`. The resolver is a separate program:

```text
repeat for ever, in several workers:
    claim up to 50 payments: status = 'unknown' and next_attempt_at <= now      (one short transaction)
        and move their next_attempt_at 30 s into the future, so that no other worker takes them
    for each of them, outside any transaction:
        send the same authorization with the same key          (strategy "confirm")
        or send POST /reverse with the key "rev-<payment id>"  (strategy "reverse")
        clear answer      → guarded update: … SET status = <final> WHERE id = … AND status = 'unknown'
        timeout or 5xx    → attempts + 1, next_attempt_at = now + random(0, min(30 s, 0.5 s × 2^attempts))
```

You need two more columns in `payments`: `attempts` and `next_attempt_at`. Build the strategy "confirm" first, and then the reversal as an option of the same worker. Empty the tables and call `curl -X POST localhost:8099/reset` before each run.

Run the invariants in a second terminal while the load runs:

```bash
python harness/invariants.py harness/invariants/ledger.sql --dsn "$DSN" --interval 1 --duration 600
```

**Failure cases to provoke:** the resolver crashes mid-run (kill it); reversals also lose 20 % of responses; the acquirer is down for 2 minutes (`chaos.py set http://127.0.0.1:8099 '{"error_rate": 1.0}' --duration 120`).

- *Crash:* start the resolver, wait until some payments are resolved, `kill -9 <pid>`, count the `unknown` ones, start it again.
- *Lost reversals:* this happens automatically, because the resolver uses the same proxy.
- *Outage:* start the command 10 seconds after `hammer.py` (`--after 10`), and measure the time until the last payment is resolved. Use the strategy "confirm" here.

**Record**

| Run | authorized | declined | unknown at the end of the load | reversed | effects | disagreement | time until all are resolved |
|---|---|---|---|---|---|---|---|
| naive | | | – | – | | | – |
| confirm | | | | – | | | |
| reverse | | | | | | | |
| confirm + 2 min outage | | | | – | | | |
| resolver killed and restarted | | | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

Measured with the real tools and a stand-in for your service: the same states and the same resolver, but with a dictionary in memory instead of PostgreSQL. The load lasted 53 seconds.

| Run | authorized | declined | unknown at the end of the load | reversed | effects | disagreement | resolved after the load |
|---|---|---|---|---|---|---|---|
| naive | 8,043 | 1,957 | – | – | 10,000 | **1,957** | never |
| confirm, 4 workers | 10,000 | 0 | 10 | – | 10,000 | **0** | 3 s |
| reverse, 4 workers | 8,040 | 0 | 14 | 1,960 | 11,960 | **0** | 2 s |
| confirm, 8 workers, 2 min outage | 10,000 | 0 | 8,115 | – | 10,000 | **0** | 178 s |

- **Naive:** *every* payment that you called "declined" had been approved. 1,957 customers have CHF 42.50 blocked for something that they didn't get, together CHF 83,172.50. Many of them will pay a second time. The number of lost responses is random, about 2,000.
- **Confirm:** the acquirer received 12,388 requests and performed 10,000 effects; 2,388 were answered from its memory. The median time in `unknown` was 0.35 s, the longest 28 s. The proxy also loses the answer to the retry, one payment needed seven attempts, and nothing bad happened. This is the value of the key.
- **Reverse:** 11,960 − 2 × 1,960 = 8,040 open holds, exactly the authorized ones. The result is consistent, but 1,960 customers who could have paid must start again.
- **Outage:** all requests during the two minutes became `unknown`. The longest one waited 214 s, not far below the limit of 5 minutes. With a single worker the limit would be broken: in another run, one worker at 65 ms per call needed more than 90 s for only 2,000 payments.
- **Killed resolver:** nothing is lost, because the state is in the table. The payments that it had just claimed wait until their 30 seconds are over.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. A worker that reads the state from the database, not a task in the memory of the API process. An alert fires on the *age* of the oldest unknown payment, for example after 2 minutes, before the limit of 5 is reached.
2. If the acquirer supports keys or an inquiry, ask first. All three methods can time out themselves, and all three may be repeated. A new authorization *without* a key may not. If the customer has left (a terminal in a shop), reverse: a late "approved" is of no use to anybody.
3. The reversal refers to the original with its STAN, RRN or key. Store it *before* you send it. Send it until it is acknowledged. A reversal for an unknown original must also be answered with "done", and the acquirer must then refuse the original if it arrives later.
4. "We are checking your payment." Never "declined", because the customer would pay again. The order stays reserved, and the client asks for the status or gets a webhook.
5. No posting while unknown is the simplest rule, since no money has moved at an authorization. If you want to show the risk, write it to a separate pending account and cancel it with a second entry. Never delete a posting.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Which exceptions mean "unknown"? In httpx, `httpx.TransportError` covers timeouts, broken connections and refused connections.
2. For the claim: `UPDATE payments SET next_attempt_at = now() + interval '30 seconds' WHERE id IN (SELECT id FROM payments WHERE status = 'unknown' AND next_attempt_at <= now() ORDER BY next_attempt_at LIMIT 50 FOR UPDATE SKIP LOCKED) RETURNING id`. `SKIP LOCKED` jumps over rows that another worker is just claiming.
3. The disagreement isn't 0 after "confirm"? Check that the retry sends the *payment id* as the key, and not a new UUID.
4. A `5xx` of the acquirer also belongs to `unknown`. You don't know whether it failed before or after the work.
5. A payment that hangs in `authorizing` is the same problem: your API process died during the call. Let the resolver also take payments that are `authorizing` for more than 10 seconds.

</details>

**If it doesn't work:** `duplicate_effects` stays 0 in all runs → correct, it counts only repeated keys without `--dedupe`. The invariant `outbox_not_stuck` fails → you write outbox rows, but no relay marks them as published; leave out the outbox here. hammer reports `timeout` → your service waits too long; check the 2 seconds.

**Done when**

- [ ] Disagreement count: naive vs fixed (target 0), and time to resolve all unknowns
- [ ] Every failure case run once, with what happened
- [ ] A 90-second answer that ties this to your Bold.co experience
- [ ] `evidence.py check` passes

**The 90-second answer.** Use five sentences as a frame, and fill them with what you really did. `domain/01_card_payments.md` §11 has the version for the terminal flows; leave out what you didn't build yourself.

```text
1  The question:    "A timeout is not a decline. It means that I don't know."
2  Your experience: where you met it at Bold (terminal, late authorization, timeout reversal), and your part in it
3  The mechanism:   state unknown, stored before the call; a resolver; same key or reversal; repeat until acknowledged
4  The proof:       "In my lab, with 20 % lost answers in 10,000 payments, … disagreed before, and 0 after."
5  The limit:       "During a two-minute outage, the slowest one took … seconds. Reconciliation finds the rest."
```

**Conclude:** the solution is not a better timeout. It is a state that admits ignorance, and operations that are safe to repeat.

**Say it:** "Treating timeouts as declines left N of 10,000 payments with a hold that we had called declined. I added an `unknown` state and a resolver that repeats the same request with the same key, or sends a reversal, until it is acknowledged. The disagreement went to zero, also when the acquirer was down for two minutes and when I killed the resolver."

**Feeds the lab:** proof P5 — this *is* the implementation.

### P10.2 — The daily reconciliation job, operated
- **Type:** build + failure-first · **Time:** 150 min · **Tools:** your P6.1 matcher, D10.3's camt files, Postgres, `invariants.py`
- **Question:** "How do you run reconciliation in production? What if the file arrives twice, late, or half-written?"
- **Hypothesis to write first:** what your matcher from P6.1 does if the same statement is imported twice.

**Background.** In P6.1 you solved the *matching*. This project is about the *job*: a program that runs every day without a person, gets files from outside, and sometimes dies in the middle. The goal is that every run can be repeated without damage. Such a job is **idempotent**: running it twice has the same effect as running it once. A camt.053 helps with that. Each statement has an identification and a sequence number, and it contains the opening and the closing balance. So you can recognise a repeated file, a missing file and an incomplete one. (More: `domain/02_swiss_payments_and_regulation.md` §2, and `domain/01_card_payments.md` §8, "Reconciliation — three-way".)

**Prepare** (30 min)

1. Create the evidence file in the folder `p10-2-recon/`. Extend the converter of D10.3: it writes **one file per booking date** into `p10-2-recon/camt/`, for example `2026-11-03.xml`. Use the big data set, `data/recon-100k`: it gives about 4,600 entries per day, enough to be interrupted in the middle. Add the header of the statement, with a real identification, a sequence number and the balances. The example starts with an opening balance of 0:

```xml
<Stmt>
  <Id>STMT-2026-11-03</Id>
  <ElctrncSeqNb>2</ElctrncSeqNb>
  <Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="CHF">310250.15</Amt></Bal>
  <Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="CHF">702114.60</Amt></Bal>
  <Ntry>…</Ntry>
</Stmt>
```

`OPBD` is the opening booked balance, `CLBD` the closing one. All entries of the generated data are credits, so closing = opening + the sum of the entries. The sequence number counts the days: 1, 2, 3 …

2. Create a database `recon` as in P10.1, and these tables. **They have no constraints on purpose:**

```sql
CREATE TABLE ledger_entries (id text PRIMARY KEY, date date NOT NULL, amount_cents bigint NOT NULL,
                             currency text NOT NULL, reference text NOT NULL, kind text NOT NULL);     -- the columns of ledger.csv
CREATE TABLE statement_imports (statement_id text, seq int, content_sha256 text, opening_cents bigint,
                                closing_cents bigint, status text, imported_at timestamptz DEFAULT now());
CREATE TABLE bank_lines (statement_id text, line_no int, amount_cents bigint, booked date, reference text);
CREATE TABLE recon_matches (statement_id text, line_no int, ledger_entry_id text, kind text);
CREATE TABLE recon_exceptions (statement_id text, line_no int, ledger_entry_id text, reason text,
                               status text DEFAULT 'open', opened_at timestamptz DEFAULT now(), resolved_by text);
CREATE TABLE fee_postings (statement_id text, line_no int, ledger_entry_id text, fee_cents bigint);
```

3. Load `ledger.csv` into `ledger_entries`. `COPY … FROM STDIN` reads the rows from the input of `psql`, and `HEADER` skips the first line:

```bash
dc exec -T postgres psql -U lab recon -c "COPY ledger_entries FROM STDIN WITH (FORMAT csv, HEADER)" < data/recon-100k/ledger.csv
export DSN=postgresql://lab:lab@127.0.0.1:5432/recon
```

**Build the wrong way** (25 min). A job that reads today's camt.053, matches against the ledger (P6.1), writes matches and exceptions to tables. Run it twice on the same file.

Write it as `recon_job.py` in the project folder, called with one file as its argument, with the streaming parser of D10.3 and a commit after every 500 lines. For each fee that the acquirer has kept, it writes a row into `fee_postings`.

**Break it** (25 min).

1. Same file twice (duplicate matches? double fee postings?).
2. Kill the job halfway, rerun.
3. A truncated XML file (half-written upload).
4. A late file: yesterday's statement arrives after today's.
5. Two instances started at the same time by mistake.

Commands for the cases 2, 3 and 5, to run inside the folder `p10-2-recon/`. For case 2, add a pause of 0.2 s after each commit, so that you can hit the middle:

```bash
timeout -s KILL 2 python recon_job.py camt/2026-11-03.xml                       # case 2 (macOS: gtimeout from coreutils)
head -c "$(( $(wc -c < camt/2026-11-04.xml) / 2 ))" camt/2026-11-04.xml > camt/half.xml    # case 3: the first half
python recon_job.py camt/2026-11-05.xml & python recon_job.py camt/2026-11-05.xml & wait     # case 5
```

After each case, count: matches, different matched ledger entries, fee postings, imports. `TRUNCATE` the result tables between the cases.

**Decisions you make live**

1. Idempotency of the import: statement id + sequence as a unique key; content hash for "same id, different content".
2. Atomicity: one transaction per statement, or resumable batches with a checkpoint?
3. Concurrency: advisory lock (`pg_try_advisory_lock`) or a `job_runs` row with a unique constraint.
4. Isolation for the matching queries (ADR-009 says SERIALIZABLE for the reconciler's checks — verify why).
5. The exception workflow: statuses (`open`, `investigating`, `resolved`), who resolves, audit trail.

An **advisory lock** is a lock on a number that you choose, not on a row. PostgreSQL only guarantees that one session at a time holds it. `pg_try_advisory_lock(42)` returns `false` at once if somebody else has it, and it is released when the session ends, also after a crash.

**Fix and re-measure** (60 min). All five failure cases leave the database consistent; `invariants.py` (add rules: no ledger entry matched twice, no statement imported twice) stays green across all runs.

Save these rules as `recon.sql` in the folder of the project. Each query returns the rows that *break* the rule:

```sql
-- name: no_ledger_entry_matched_twice
-- why: one expected payment can be paid only once
SELECT ledger_entry_id, count(*) FROM recon_matches GROUP BY ledger_entry_id HAVING count(*) > 1;

-- name: no_statement_imported_twice
-- why: a repeated file changes nothing
SELECT statement_id, count(*) FROM statement_imports WHERE status = 'done' GROUP BY statement_id HAVING count(*) > 1;

-- name: no_lines_without_finished_import
-- why: a file is imported completely or not at all
SELECT statement_id, count(*) FROM bank_lines b
WHERE NOT EXISTS (SELECT 1 FROM statement_imports s WHERE s.statement_id = b.statement_id AND s.status = 'done')
GROUP BY statement_id;

-- name: every_line_explained_once
-- why: each bank line is either matched or an exception, never both and never neither
SELECT b.statement_id, b.line_no FROM bank_lines b
WHERE EXISTS (SELECT 1 FROM recon_matches m WHERE (m.statement_id, m.line_no) = (b.statement_id, b.line_no))
    = EXISTS (SELECT 1 FROM recon_exceptions e WHERE (e.statement_id, e.line_no) = (b.statement_id, b.line_no));
```

```bash
python harness/invariants.py p10-2-recon/recon.sql --dsn "$DSN" --interval 0.5 --duration 300
```

Run it first against the *wrong* version. A check that has never failed proves nothing. Then change the job in this order, and repeat all five cases:

```text
1  take the job lock; somebody else has it → exit with a message
2  read the WHOLE file: parse error, or opening + credits − debits ≠ closing → reject, nothing written, alert
3  the same id: same hash → "already imported", exit 0;   other hash → reject, a person must look
4  sequence number ≠ last one + 1 → import anyway, and report the gap
5  one transaction: import row, lines, matches, fee postings, exceptions; commit
6  try the open exceptions of earlier days again (perhaps the missing partner has arrived)
```

**Record**

| Case | wrong version: what is broken? | invariant that found it | fixed version |
|---|---|---|---|
| 1 same file twice | | | |
| 2 killed halfway, then again | | | |
| 3 truncated file | | | |
| 4 late file | | | |
| 5 two instances | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

The behaviour follows from the design. Only the numbers of case 3 were measured.

| Case | Wrong version | Fixed version |
|---|---|---|
| 1 | Every line, match and **fee posting** exists twice. The fee is the worst part, because it is money in the ledger. If your matcher skips entries that are already matched, the second run instead reports all lines as "missing in ledger" | "already imported", no change |
| 2 | The first 500 or 1,000 lines are stored. The second run stores them again, and the rest once | The killed transaction disappears completely; the second run is a normal first run |
| 3 | The streaming parser delivers rows until it reaches the cut. A file with 5,320 transactions, cut in half, gave 2,654 rows *before* the error `unclosed token`. With a commit every 500 lines, 2,500 of them are already stored | Refused before anything is written |
| 4 | The partners of late payments are reported as missing for ever | Imported with a warning about the gap; the open exceptions are resolved in step 6 |
| 5 | As case 1, but only sometimes: a race | The second instance exits at once |

A cut at the end of an entry would still be an XML error, because the closing tags are missing. The **balance check** finds more: a file that is valid XML but lacks an entry.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. `PRIMARY KEY (statement_id)` in `statement_imports`, and the same key plus `line_no` in all other tables. The hash distinguishes a harmless repetition from a corrected statement with the same number, which needs a person. The constraint is the real protection. The check before it only gives the nicer message.
2. One transaction per statement. Some ten thousand lines are written in seconds, and "all or nothing" is easy to explain. Checkpoints are worth their complexity only when one run takes hours.
3. The advisory lock is the simplest, and it can't remain after a crash. It needs a direct connection: through PgBouncer in transaction mode, a session lock can end up in the wrong session. A `job_runs` row survives a crash and then needs a rule for "too old". Keep the unique constraints in both cases, because a lock only prevents the accident that you thought of.
4. Under Read Committed, each query sees a new snapshot. A payment that is captured *during* the job can be missing in the first query and present in the second, and the totals don't fit. Repeatable Read gives one snapshot for all reads. Serializable also protects a decision "this entry is still unmatched, so I write a match" against a parallel transaction. `UNIQUE (ledger_entry_id)` in `recon_matches` protects this special rule more cheaply. Serializable needs a retry for the error `40001`.
5. Never overwrite an exception. Store each change of status with time, person and reason in a history table. A resolution that moves money is a new ledger entry that refers to the exception, and above a limit a second person must approve it. Alert on the age of the oldest open exception.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `hashlib.sha256(path.read_bytes()).hexdigest()` gives the hash. A daily file fits into memory. If it doesn't, read it twice: once for the check of the structure and the balance, once for the import.
2. Keep the connection that holds the advisory lock open during the whole job. If you borrow another connection from a pool, that one doesn't have the lock.
3. For the retry of open exceptions, use the same matching function. Input: the unmatched bank lines and the unmatched ledger entries of the last 10 days.
4. `missing_in_bank` exceptions have no bank line. So `line_no` is empty there, and the rule `every_line_explained_once` doesn't look at them. A payment of today that arrives tomorrow is not a break yet: wait for the tolerance of your matcher (2 days) before you report it.

</details>

**If it doesn't work:** `every_line_explained_once` reports split lines → a split has one bank line and several matches, which is allowed; check that you don't also write an exception. `no_ledger_entry_matched_twice` fails with a single clean run → your matcher matches both lines of `duplicate_in_bank`; the second one must become an exception. `timeout: command not found` → on macOS, `brew install coreutils` provides `gtimeout`.

**Done when**

- [ ] The five failure cases, each with before/after behaviour
- [ ] Invariants green across repeated and interrupted runs
- [ ] `evidence.py check` passes

**Conclude:** the matching algorithm is a small part of a reconciliation system. The rest is recognising a repeated, missing or broken file, and making every step repeatable.

**Say it:** "My reconciliation job checks the file before it writes anything: the XML must be complete, and the opening balance plus the entries must give the closing balance. Then everything goes into one transaction with the statement id as a unique key. So a second import changes nothing, and a killed run leaves nothing behind. A lock stops a second instance. If a file arrives late, the job reports the gap and tries the open exceptions again. I tested all five cases, first with a version where they did damage."

**Feeds the lab:** proof P10.

---

## Gate

- [ ] All three drills; the chapter quizzes at ≥ 80 %
- [ ] P10.1 passes `evidence.py check` (it's your best interview story — do it even if nothing else in this unit)
- [ ] Ten domain questions in the interview simulator, answered out loud
