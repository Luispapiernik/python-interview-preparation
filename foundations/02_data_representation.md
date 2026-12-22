# Foundations 2 — Data Representation: Bits, Numbers, Text, and Bytes on the Wire

> Everything a computer stores or transmits is bytes. This chapter builds, from zero, the standard representations — integers, floats, text, structured data — and the failure modes each one carries. Payoffs downstream: why money never goes in a float (Week 5's `Money` object), why encoding bugs happen at boundaries, what serialization formats trade off (tooling track's protobuf), and what "hashing" precisely means before Week 6 builds hash tables on it and Week 7 builds security on its cryptographic cousin.

---

## 1. Bits, bytes, and interpretation

A **bit** is one binary digit; a **byte** is 8 bits, the smallest addressable memory unit, holding one of 256 values. Crucially, **bytes have no intrinsic meaning** — `0x41` is the integer 65, the letter "A", or part of a pointer, *depending entirely on how the program interprets it*. Every "corrupted data" story is an interpretation mismatch: reading bytes with the wrong lens.

Counting conventions you must not fumble: 1 KB = 10³ bytes vs 1 KiB = 2¹⁰ = 1024 (storage marketing vs memory reality); hexadecimal as compact byte notation (one hex digit = 4 bits, `0xFF` = 255).

---

## 2. Integers: two's complement

Unsigned n-bit integers cover 0 … 2ⁿ−1 by positional binary. Signed integers use **two's complement**: −x is represented as 2ⁿ − x. Why this and not a sign bit: addition hardware becomes *identical* for signed and unsigned, there's a single zero, and comparison is cheap. Consequences: the asymmetric range (−128…127 in 8 bits — there's one more negative number), and **overflow wraps silently** in most languages.

Python's exemption: `int` is arbitrary-precision — CPython grows the representation as needed, so Python integers never overflow (they slow down instead). But the fixed-width reality returns wherever Python touches the outside: NumPy dtypes (`int32` overflows exactly like C), struct packing, databases (Postgres `integer` is 32-bit — an id column that outgrows it is a classic production incident), and protobuf field types.

**Bitwise vocabulary** (Week 6 occasionally uses it): `&` and, `|` or, `^` xor, `~` not, `<<`/`>>` shifts. `x & (x-1)` clears the lowest set bit; `x & 1` tests parity — recognize these idioms rather than deriving them live.

---

## 3. Floating point: IEEE 754, and why money is never a float

**IEEE 754** represents a real number as sign × 1.mantissa × 2^exponent in a fixed budget (double: 1 + 11 + 52 bits). It is *binary scientific notation with limited precision*, and three standard consequences follow:

1. **Most decimal fractions are not representable.** 0.1 in binary is infinite (like 1/3 in decimal), so it's stored rounded — hence `0.1 + 0.2 == 0.30000000000000004`. This is not a Python bug; it's the representation.
2. **Precision is relative, not absolute.** Doubles hold ~15–16 significant decimal digits; above 2⁵³, adjacent integers become indistinguishable. Adding a tiny number to a huge one loses the tiny one entirely (catastrophic absorption); subtracting nearly-equal numbers amplifies relative error (cancellation).
3. **Special values exist by standard:** ±0, ±inf, and NaN — which is *unequal to everything including itself* (`nan != nan`), the property behind many a mystifying comparison bug and the reason `math.isnan` exists.

**The professional rules.** Never compare floats with `==` — compare within a tolerance (`math.isclose`). Never represent money in floats: money is *decimal* and *exact* by nature; use `decimal.Decimal` (exact decimal arithmetic with explicit rounding modes) or integer minor units (cents). Week 5's `Money` value object and every payment invariant at Bold stand on this rule; an interviewer who hears "float" near "payment" stops listening.

---

## 4. Text: Unicode and UTF-8

Text requires two separate decisions, and conflating them is *the* classic encoding bug:

1. **Character set — what are the characters?** **Unicode** assigns every character of every script an integer **code point** (á = U+00E1). Python 3's `str` is a sequence of code points — abstract text, no bytes involved.
2. **Encoding — how are code points stored as bytes?** **UTF-8** is the dominant answer: ASCII survives unchanged in 1 byte; other code points take 2–4 bytes. Self-synchronizing, no byte-order issues, and backward-compatible with the entire ASCII-era toolchain — the properties that won.

The Python 3 discipline is the *boundary rule*: **decode bytes → text at input, work in `str`, encode text → bytes at output** (`b.decode("utf-8")`, `s.encode("utf-8")`). Mojibake (Ã© for é) is bytes decoded with the wrong encoding; UnicodeDecodeError is bytes that aren't valid in the claimed encoding. When Week 2's palindrome uses `casefold()` and Unicode-aware `isalnum()`, and when HTTP headers declare `charset=utf-8`, this section is underneath.

Two refinements worth one sentence each: a code point is not a "character" perceived by users (é can be one code point or e + combining accent — normalization, `unicodedata.normalize`, exists for this); and string length/slicing in code points may not match what users count.

---

## 5. Structured data: serialization

**Serialization** turns in-memory structures into bytes for storage or transmission; deserialization reverses it. Every format answers three questions — human-readable? schema'd? compact? — and the trade-offs are standard interview material:

| Format | Readable | Schema | Traits |
|---|---|---|---|
| **JSON** | yes | no (conventions only) | Universal interchange; no ints-vs-floats distinction, no bytes, no comments; numbers silently become doubles in most parsers — *another* place money-as-float sneaks in |
| **YAML** | yes | no | Config files; whitespace-significant; its implicit typing surprises (`no` → false) |
| **CSV** | yes | no | Tabular exchange; quoting/escaping edge cases; no types at all |
| **Protocol Buffers** | no | **yes, versioned** | Compact binary; fields identified by *numbers*, enabling schema evolution — the tooling track's gRPC chapter builds on this |
| **pickle** | no | no | Arbitrary Python object graphs — and therefore **arbitrary code execution on load; never on untrusted input** (Week 7's A08) |

**Schema evolution** is the deep idea behind the protobuf row: systems at both ends of a wire (or both sides of a deploy) run different code versions, so formats must tolerate unknown fields (forward compatibility) and missing fields (backward compatibility). This is the same expand-and-contract reasoning as Week 3's rolling deployments — compatibility between adjacent versions, always.

**Endianness** completes the byte-level picture: multi-byte values can be stored least-significant-byte first (little-endian — x86/ARM) or most-first (big-endian — "network byte order", used by protocol headers). It matters exactly when raw bytes cross system boundaries, which is why binary formats and protocols specify it and why `struct.pack(">I", n)` has that `>`.

---

## 6. Hashing: fingerprints of data

A **hash function** maps arbitrary-size input to a fixed-size output, deterministically (equal input → equal output) and with outputs spread uniformly. Two *distinct* strength tiers serve two distinct worlds — keep them separate:

- **Fast, non-cryptographic hashing** for data structures: Python's `hash()` feeding `dict` and `set`. Requirements: speed and spread. The **hashable** contract (Week 2/Week 6): `a == b` ⟹ `hash(a) == hash(b)`, and hash must be stable over an object's lifetime — which is why mutable containers aren't hashable, and why defining `__eq__` without `__hash__` unhashes your class.
- **Cryptographic hashing** (SHA-256): adds *one-wayness* (given output, infeasible to find an input) and *collision resistance* (infeasible to find two inputs colliding). This is what makes hashes usable as integrity fingerprints (content-addressed storage — Git's object model in the tooling track is literally this), commit identity, and — with deliberate slowness added (argon2) — password storage in Week 7. MD5/SHA-1 are broken for collision resistance: fine as checksums, never for security.

**Collisions are mathematically necessary** (infinite inputs, finite outputs — pigeonhole); the engineering question is only how hard they are to *find* and how gracefully structures handle them. Week 6's hash-table chapter answers the handling; Week 7's HMAC answers "how do I prove the fingerprint came from me."

---

## 7. Self-check

1. Why do bytes have no intrinsic meaning? Give two interpretations of `0x41` and the general failure mode this implies.
2. Represent −5 in 8-bit two's complement. Why does hardware prefer this encoding, and what's the range asymmetry?
3. Python ints never overflow — where does fixed-width overflow still reach a Python system? (Three places.)
4. Why does `0.1 + 0.2 != 0.3`? State the three IEEE 754 consequences and both professional rules.
5. What exactly must you use for money, and why — in representation terms?
6. Distinguish character set from encoding. Define code point, UTF-8's key properties, and the boundary rule.
7. What is mojibake mechanically? What is normalization for?
8. Compare JSON and protobuf across the three format questions. What is schema evolution and which deployment practice mirrors it?
9. Why is `pickle.loads` on untrusted bytes code execution, categorically?
10. State the hashable contract, and the two extra properties that make a hash *cryptographic*. Why are collisions unavoidable, and what two questions remain?

**Q: "Why can't you use floats for money?"**
→ "Because IEEE 754 is binary scientific notation, and most decimal fractions — 0.1, 0.01 — have no exact binary representation, so every arithmetic step accumulates rounding error. Money is decimal and exact by definition: sums must balance to the cent, and 'approximately equal' is not a thing a ledger accepts. So I use decimal arithmetic with explicit rounding — Python's Decimal — or integers in minor units, and in domain code I wrap it in a Money value object so currency and rounding policy live in one place and illegal operations like adding dollars to euros can't be written at all."
