# Foundations 2 — Data Representation: Bits, Numbers, Text, and Bytes on the Wire

> Everything a computer stores or transmits is bytes. This chapter builds, from zero, the standard representations — integers, floats, text, structured data — and the failure modes each one carries. Payoffs downstream: why money never goes in a float (Week 5's `Money` object), why encoding bugs happen at boundaries, what serialization formats trade off (tooling track's protobuf), and what "hashing" precisely means before Week 6 builds hash tables on it and Week 7 builds security on its cryptographic cousin.
>
> **The organizing idea:** bits have no meaning without a *representation contract*. Every time data crosses a boundary — Python to a database, service to service, text to bytes — both sides must agree on what the bits mean. Bugs appear when an encoding can't represent a needed value, when the contract is implicit or inconsistent, or when an attacker exploits two readers interpreting the same bytes differently.
>
> **How to study it.** §1–§3 (bits, integers, floats) in one sitting, §4–§6 (text, serialization, hashing) in another, then the case study and the experiments. Predict each experiment's output before you run it.

## 1. Bits, bytes, and interpretation

### 1.1 Why do computers need representations?

A computer must physically store a state and allow another component to recover its meaning. The easiest robust abstraction for most digital hardware is a binary distinction: 0 or 1. A **bit** is one binary digit. Eight bits make a **byte**, capable of holding 2⁸ = 256 distinct bit patterns. Most modern general-purpose systems address memory by bytes; this is a platform convention, not a universal law of all computing devices.

Bits represent *distinctions*, not intrinsically integers, letters, or truths. The same byte `01000001` can be interpreted as an unsigned integer `65`, the ASCII/UTF-8 character `A`, an element of an image, or one byte within a larger value. Without a **type, encoding, or protocol**, the bits don't tell us what interpretation to choose.

A representation contract must explain some combination of: the domain of values, number of bits, encoding rules, order of bytes, validation rules, and what happens for impossible or unknown values. In Python this contract might be carried by a type; on a network it might be described by HTTP headers, JSON rules, or a Protobuf schema; in a database it might be a column type plus constraints.

An essential separation:

- **Value:** the conceptual thing, e.g., the integer sixty-five.
- **Representation:** the bit pattern chosen to represent the value, e.g., `01000001` as an unsigned 8-bit integer.
- **Interpretation:** the reader's decoding rule, which determines what value the bit pattern means.

A mismatch may cause truncation, garbled text, silent precision loss, wrong arithmetic, or a security vulnerability. Not *all* corruption is an interpretation mismatch—hardware failure or bugs can alter bits themselves—but interpretation mismatches are particularly common at software boundaries.

### 1.2 Positional number systems

In decimal, `347` means 3×10² + 4×10¹ + 7×10⁰. Binary uses base 2, so `101101₂` means 1×2⁵ + 0×2⁴ + 1×2³ + 1×2² + 0×2¹ + 1×2⁰ = 45.

One hexadecimal digit represents four binary bits (a **nibble**): hexadecimal `A` is decimal 10, `F` is 15. Thus `0x2D` corresponds to `0010 1101`, or decimal 45. Two hex digits compactly represent one byte: `0xFF` is binary `11111111` and unsigned decimal 255.

```python
n = 45
print(bin(n))   # 0b101101
print(hex(n))   # 0x2d
print(f"{n:08b}")  # 00101101
print(f"{n:02x}")  # 2d
```

Decimal storage prefixes use powers of 1000; binary prefixes use powers of 1024:

| Label | Bytes |
|---|---:|
| 1 KB | 1,000 |
| 1 KiB | 1,024 |
| 1 MB | 1,000,000 |
| 1 MiB | 1,048,576 |
| 1 GB | 1,000,000,000 |
| 1 GiB | 1,073,741,824 |

**Engineering connection:** Confusing GB and GiB can lead to incorrect disk sizing or memory budgets. The difference grows with scale.

### 1.3 A byte sequence still needs framing

Suppose you receive the bytes `01 02 03 04`. Are these four 8-bit integers? One 32-bit integer? A two-field record? Part of UTF-8 text? Nothing in the byte sequence alone settles the question. Network and file protocols need **framing**: a way to determine message boundaries and field structure, often using fixed lengths, delimiters, or length prefixes.

A TCP socket exposes a byte stream, not an inherent sequence of application messages. `recv(4096)` does not promise to return exactly one JSON message or one Protobuf message. You must frame messages explicitly or use an application protocol that does so. Foundations 3 builds exactly that framing, by hand.

**✅ Check yourself.**

Explain how `0x41` can simultaneously be “65” and “A” without contradiction. What information is missing from a raw byte stream?

### 1.4 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

A **bit** is one binary digit; a **byte** is 8 bits, the smallest addressable memory unit, holding one of 256 values. Crucially, **bytes have no intrinsic meaning** — `0x41` is the integer 65, the letter "A", or part of a pointer, *depending entirely on how the program interprets it*. Most "corrupted data" stories are an interpretation mismatch: reading good bytes with the wrong lens.

Counting conventions you must not fumble: 1 KB = 10³ bytes vs 1 KiB = 2¹⁰ = 1024 (storage marketing vs memory reality); hexadecimal as compact byte notation (one hex digit = 4 bits, `0xFF` = 255).

---

## 2. Integers: two's complement

### 2.1 Unsigned integers

If a field has n bits, there are 2ⁿ available patterns. As an **unsigned** integer they represent `0` through `2ⁿ−1`.

For 8 bits, that is `0...255`; for 16 bits, `0...65535`.

The range is a mathematical consequence of the finite number of patterns. You cannot put 300 into an unsigned 8-bit field without choosing some alternative behavior: reject the input, widen the field, or discard information.

### 2.2 Why negative integers are tricky

Humans use a minus sign on paper. Hardware needs a bit pattern. One possibility is sign-and-magnitude: reserve one bit for sign and the others for magnitude. But this creates both `+0` and `-0`, and complicates ordinary addition. Another historical option is one's complement. Modern mainstream integer architectures typically use **two's complement** because the same binary adder performs addition modulo 2ⁿ for both positive and negative encodings.

For n-bit two's complement, signed values range from −2ⁿ⁻¹ through +2ⁿ⁻¹−1. In 8 bits: −128...+127.

To encode −5 in 8 bits:

1. Write +5: `00000101`.
2. Flip every bit: `11111010`.
3. Add one: `11111011`.

As an unsigned value `11111011` is 251. Interpreted as signed two's complement, it is 251−256 = −5.

The formula `2ⁿ−x` for encoding −x applies modulo 2ⁿ. The top bit has negative place value: for `11111011`, −128 + 64 + 32 + 16 + 8 + 0 + 2 + 1 = −5.

Why the range is asymmetric: zero occupies one pattern, positive 1..127 occupy 127, and negatives −1..−128 occupy 128. There is no +128 in signed 8-bit storage.

### 2.3 Addition works because arithmetic wraps modulo 2ⁿ

Consider `5 + (−5)` in 8-bit arithmetic:

```text
  00000101   (+5)
+ 11111011   (-5)
-----------
1 00000000
```

Discarding the ninth carry bit yields zero. The ordinary binary adder worked without a special “subtract negative number” circuit.

However, **overflow behavior is language- and type-specific**, not universally “wraps silently.” Unsigned C integers have well-defined modular arithmetic; C signed overflow is undefined behavior. Java's fixed-width signed integer arithmetic wraps. Python `int` expands to arbitrary precision. NumPy fixed-width integer arrays often wrap in arithmetic but may issue warnings or raise on some conversions, depending on operation and version. SQL column types usually reject out-of-range values rather than wrap silently.

```python
import struct

print(127 + 1)                 # Python int: 128
try:
    struct.pack('b', 128)      # 'b' = signed 8-bit
except struct.error as exc:
    print("struct.error:", exc)   # out of signed-byte range
```

### 2.4 Why Python can use huge integers

CPython's `int` is an arbitrary-precision representation. It stores the number using multiple internal “digits” and grows as necessary (subject to memory/resource limits). That makes its numeric semantics different from a hardware `int32`.

```python
x = 2**1000
print(x.bit_length())    # 1001
```

But data boundaries restore fixed widths:

- PostgreSQL `integer`/`int4`: signed 32-bit range (−2,147,483,648 to +2,147,483,647).
- PostgreSQL `bigint`/`int8`: signed 64-bit range.
- `struct.pack('>i', x)`: big-endian, signed 32-bit integer (range checked).
- Native C APIs, NumPy integer dtypes, and Protobuf integer field types have specified widths and interpretations.

A primary key that outgrows its database column is a design problem even if Python happily handles the resulting ID.

### 2.5 Bitwise operations: where they come from

Bitwise operations act on the binary representation of integers:

- `&` AND: a bit is set only if both corresponding bits are set.
- `|` OR: set if at least one corresponding bit is set.
- `^` XOR: set if bits differ.
- `~` NOT: in Python, `~x == -x-1`, reflecting an unbounded two's-complement-style model.
- `<<` left shift: `x << k` equals `x * 2**k` in Python.
- `>>` right shift: for nonnegative values this corresponds to division by `2**k`, rounding down; Python negative shifts are arithmetic shifts.

Useful identities:

```python
x, k = 0b1011000, 3
x & 1               # 1 if x is odd, 0 if even
x & (x - 1)         # clear lowest set bit for positive x
x & -x              # isolate lowest set bit for positive x
(x >> k) & 1        # test bit k
```

Example: `x=0b1011000`. Then `x-1=0b1010111`; their AND is `0b1010000`, removing the lowest set `1`.

**Production use:** protocol flags, permission masks, packed fields, Bloom filters, hash-table internals, and some algorithms. Prefer straightforward code unless bit manipulation gives a genuine correctness or performance benefit.

**✅ Check yourself.**

Why does −128 exist in signed 8-bit storage while +128 does not? What happens if an out-of-range Python integer is inserted into a PostgreSQL `integer` column?

### 2.6 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

Unsigned n-bit integers cover 0 … 2ⁿ−1 by positional binary. Signed integers use **two's complement**: −x is represented as 2ⁿ − x. Why this and not a sign bit: addition hardware becomes *identical* for signed and unsigned, there's a single zero, and comparison is cheap. Consequences: the asymmetric range (−128…127 in 8 bits — there's one more negative number), and **overflow at a fixed width**: Java wraps silently, C leaves signed overflow undefined, SQL databases reject the value.

Python's exemption: `int` is arbitrary-precision — CPython grows the representation as needed, so Python integers never overflow (they slow down instead). But the fixed-width reality returns wherever Python touches the outside: NumPy dtypes (`int32` overflows exactly like C), struct packing, databases (Postgres `integer` is 32-bit — an id column that outgrows it is a classic production incident), and protobuf field types.

**Bitwise vocabulary** (Week 6 occasionally uses it): `&` and, `|` or, `^` xor, `~` not, `<<`/`>>` shifts. `x & (x-1)` clears the lowest set bit; `x & 1` tests parity — recognize these idioms rather than deriving them live.

---

## 3. Floating point: IEEE 754, and why money is never a float

### 3.1 The problem that floating point solves

Fixed-point representation can be excellent when a predictable unit exists, such as cents. But scientific and engineering computations may need values spanning huge ranges: microscopic probabilities, astronomical distances, or measured physical quantities.

If we chose one fixed unit fine enough for tiny values, we'd need an enormous integer to also represent huge values. Instead we use **scientific notation** with a moving scale.

Decimal example: `6.022 × 10²³`. Binary floating-point uses a significand and a power of two.

For ordinary finite *normal* IEEE 754 binary64 values:

`(-1)^sign × (1 + fraction/2^52) × 2^(stored_exponent−1023)`.

The 64 bits are divided into: one sign bit, eleven exponent bits, and 52 stored fraction bits. The leading 1 for normal values is implicit, giving 53 bits of precision. Subnormal numbers, infinities, and NaNs use special cases.

Python's normal `float` on mainstream CPython platforms corresponds to IEEE 754 binary64.

### 3.2 Why 0.1 is not exact

A rational number has a finite base-2 fractional expansion only when, after reduction, its denominator is a power of two. For 0.1 = 1/10, the denominator contains a factor of five, so its binary expansion repeats infinitely.

This is analogous to `1/3 = 0.3333...` in base 10.

`0.1` is therefore rounded to a nearby representable binary64 number. Common Python output:

```python
print(0.1 + 0.2)        # 0.30000000000000004
print(0.1 + 0.2 == 0.3) # False
print((0.1).as_integer_ratio())  # exact ratio of stored binary float
```

An important nuance: **some fractions are exactly representable**, including `0.5`, `0.25`, and `0.125`, because their denominators are powers of two. The rule isn't “floating point is always wrong”; it's “a finite representation cannot encode every real or decimal number exactly.”

### 3.3 Precision is finite and depends on magnitude

Binary64 provides approximately 15–17 significant decimal digits of precision, not a fixed number of digits after the decimal point. Representable numbers are more widely spaced as magnitude grows.

All integers through 2⁵³ are exactly representable by binary64, but **not every consecutive integer beyond that is distinguishable**. For example:

```python
big = float(2**53)
print(big == big + 1)   # True on IEEE binary64
print(big == big + 2)   # False
```

Two important numerical failure modes:

- **Absorption:** `1e20 + 1.0 == 1e20` because the small increment is below the spacing at that scale.
- **Cancellation:** subtracting nearly equal approximate values can erase useful significant digits, leaving a result with large relative error.

```python
print((1e20 + 1.0) - 1e20)  # 0.0, not 1.0
```

The order of arithmetic operations may change floating-point results due to rounding, even though exact real-number arithmetic would be associative. Algorithms, reductions, and distributed aggregation must account for this.

### 3.4 Special values

IEEE 754 includes positive and negative infinity, signed zero, and NaN (“not a number”). NaN is unordered under normal numerical comparisons:

```python
import math
x = float('nan')
print(x == x)        # False
print(math.isnan(x)) # True
print(float('inf') > 10**100) # True
```

NaN can propagate through calculations and disrupt ordering or validation. Validate external numerical inputs instead of assuming all values are ordinary finite numbers. `math.isfinite(x)` is helpful for rejecting NaN and infinities when a domain requires finite values.

### 3.5 When should floats be compared for equality?

The blanket statement “never compare floats using `==`” is too strong. Equality is valid when exact equality is the intended semantics—for example, checking against a precisely represented sentinel or testing bit-derived invariants. But if comparing *results of approximate calculations*, exact equality often isn't the intended notion.

For approximate comparisons, choose tolerance based on domain error bounds:

```python
import math
math.isclose(0.1 + 0.2, 0.3, rel_tol=1e-9, abs_tol=0.0)
```

`math.isclose(a,b)` is roughly `abs(a-b) <= max(rel_tol * max(abs(a),abs(b)), abs_tol)`. Near zero, an appropriate `abs_tol` often matters; choosing tolerance arbitrarily can hide real errors. For exact binary representations or monetary values, a tolerance may be inappropriate.

### 3.6 Why money normally should not use binary float

Money has domain invariants: amounts, currencies, settlement units, mandated rounding, and ledger balances. Binary floating point introduces a representation mismatch for common decimal fractions and encourages accidental approximate comparison.

Two common designs are:

1. **Integer minor units** (for example cents): represent USD 12.34 as integer 1234; explicitly handle currencies with different minor-unit conventions.
2. **Decimal arithmetic**: use `Decimal('12.34')` and explicit precision/rounding rules.

```python
from decimal import Decimal, ROUND_HALF_EVEN

price = Decimal('19.99')
tax_rate = Decimal('0.075')
tax = (price * tax_rate).quantize(Decimal('0.01'), rounding=ROUND_HALF_EVEN)
print(tax)          # 1.50  (19.99 × 0.075 = 1.49925, rounded once, explicitly)
```

Construct `Decimal` from strings or integers, not imprecise floats: `Decimal(0.1)` accurately captures the already-rounded binary float, **not** the intended exact decimal 0.1. Decimal arithmetic also has a precision context and may round; it isn't magically exact for arbitrary operations such as 1/3. Monetary correctness requires explicit policy for rounding, allocation, currency conversion, and tax treatment.

#### Example Money value object

```python
from dataclasses import dataclass

@dataclass(frozen=True)
class Money:
    minor_units: int
    currency: str

    def __add__(self, other: 'Money') -> 'Money':
        if self.currency != other.currency:
            raise ValueError('Currencies do not match')
        return Money(self.minor_units + other.minor_units, self.currency)

amount = Money(1234, 'USD')
```

This type prevents accidentally adding dollars and euros and keeps the representation explicit. Real implementations must additionally validate currency codes, account for varying currency scales, and supply clear conversion and rounding policies.

**Senior-level perspective:** “No floats for money” is a valuable default for accounting and payment ledgers. More generally the rule is **choose a representation that preserves your domain invariants**, rather than believing the representation alone ensures correctness.

**✅ Check yourself.**

Explain why binary64 can exactly store 0.5 but not 0.1. How does `Decimal('0.1')` differ from `Decimal(0.1)`? Why can even Decimal produce rounded results?

### 3.7 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

**IEEE 754** represents a real number as sign × 1.mantissa × 2^exponent in a fixed budget (double: 1 + 11 + 52 bits). It is *binary scientific notation with limited precision*, and three standard consequences follow:

1. **Most decimal fractions are not representable.** 0.1 in binary is infinite (like 1/3 in decimal), so it's stored rounded — hence `0.1 + 0.2 == 0.30000000000000004`. This is not a Python bug; it's the representation.
2. **Precision is relative, not absolute.** Doubles hold ~15–16 significant decimal digits; above 2⁵³, adjacent integers become indistinguishable. Adding a tiny number to a huge one loses the tiny one entirely (catastrophic absorption); subtracting nearly-equal numbers amplifies relative error (cancellation).
3. **Special values exist by standard:** ±0, ±inf, and NaN — which is *unequal to everything including itself* (`nan != nan`), the property behind many a mystifying comparison bug and the reason `math.isnan` exists.

**The professional rules.** Don't compare *computed* floats with `==` — compare within a justified tolerance (`math.isclose`). Never represent money in floats: money is governed by exact decimal accounting rules; use `decimal.Decimal` (exact decimal arithmetic with explicit rounding modes) or integer minor units (cents). Week 5's `Money` value object and every payment invariant at Bold stand on this rule; an interviewer who hears "float" near "payment" stops listening.

---

## 4. Text: Unicode and UTF-8

### 4.1 Why text requires two models

A string is not a universal array of one-byte characters. Languages use far more symbols than ASCII's original repertoire, including accented letters, non-Latin scripts, emoji, and combining marks. A character encoding must assign a byte representation to text.

Separate:

- **Unicode repertoire and code points:** integer identifiers such as `U+0041` (A) and `U+00E1` (á).
- **Character encoding:** the mapping from code points to bytes, e.g., UTF-8, UTF-16, UTF-32.

Python `str` is a Unicode text sequence; `bytes` is an immutable sequence of integer byte values (0–255).

```python
text = 'café'
wire = text.encode('utf-8')
print(wire)           # b'caf\xc3\xa9'
print(len(text))      # 4 code points
print(len(wire))      # 5 bytes
assert wire.decode('utf-8') == text
```

The `str` object doesn't literally promise one uniform code-point-per-four-byte memory layout: CPython uses an optimized internal representation. Treat `str` as text and `bytes` as encoded data rather than depending on implementation storage details.

### 4.2 Why UTF-8 became so widespread

UTF-8 represents Unicode scalar values using one to four bytes. ASCII characters (U+0000 to U+007F) keep their original one-byte values; other code points use multibyte patterns that make boundaries identifiable. It avoids byte-order concerns for its encoded byte sequences and remains interoperable with much ASCII-based software.

An example:

```text
'A'   U+0041  -> 41
'é'   U+00E9  -> C3 A9
'€'   U+20AC  -> E2 82 AC
'😀'  U+1F600 -> F0 9F 98 80
```

**Important distinction:** UTF-8 has variable byte length per code point. Even Unicode code points are not identical to user-perceived characters.

### 4.3 Encoding bugs, step by step

Suppose the correct UTF-8 for `é` is `C3 A9`. If a program incorrectly decodes those bytes as Latin-1, the first byte becomes `Ã` and the second becomes `©`, resulting in `Ã©`—a common form of **mojibake**.

```python
correct = 'é'
utf8 = correct.encode('utf-8')
wrong = utf8.decode('latin-1')
print(wrong)  # Ã©
```

Here, the bytes were not damaged. The wrong decoding rule was applied.

A `UnicodeDecodeError` occurs when a byte sequence is invalid under the claimed encoding (unless a permissive error handler is used).

The useful **boundary rule**:

**Decode external bytes into text at a known boundary, process text as `str`, and encode to bytes at an explicit output boundary.**

The boundary should specify the encoding rather than rely on system defaults when correctness matters. Don't repeatedly decode/encode between layers without knowing who owns each boundary.

### 4.4 Why a “character” is not always one code point

Two visually identical strings may use different Unicode sequences:

```python
s1 = '\u00e9'         # one code point: é
s2 = 'e\u0301'        # e + combining acute accent
print(s1 == s2)       # False
print(len(s1), len(s2)) # 1, 2
```

Unicode normalization can make canonically equivalent sequences comparable:

```python
import unicodedata

s1, s2 = '\u00e9', 'e\u0301'
assert unicodedata.normalize('NFC', s1) == unicodedata.normalize('NFC', s2)
```

Text rendering works in **grapheme clusters** (approximately what users perceive as characters), and one grapheme cluster may contain multiple code points. Emoji with skin-tone modifiers and zero-width joiners are a common example. Slicing a Python string by code points can split a user-visible character.

For an identifier, username, search key, or database uniqueness rule, you must make a deliberate normalization policy. Case-insensitive handling often uses `casefold()` rather than `lower()`, but casefolding and normalization alone do not resolve every language-specific comparison rule or security issue.

### 4.5 Security and operational consequences

Unicode differences affect search, indexing, validation, display, and even security. Two strings can look the same but differ byte-for-byte (canonical equivalence); different scripts can contain visually confusable characters (homoglyphs). A code-point length check is not the same as a byte-size limit on a database field or protocol payload.

**Engineering lesson:** Define whether your system compares raw bytes, code points, normalized strings, locale-sensitive text, or grapheme clusters. This depends on the operation; no one interpretation is universally correct.

**✅ Check yourself.**

Why can `len('é')` be 1 while `len('é'.encode('utf-8'))` is 2? Why can two visually identical names fail Python equality?

### 4.6 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

Text requires two separate decisions, and conflating them is *the* classic encoding bug:

1. **Character set — what are the characters?** **Unicode** assigns every character of every script an integer **code point** (á = U+00E1). Python 3's `str` is a sequence of code points — abstract text, no bytes involved.
2. **Encoding — how are code points stored as bytes?** **UTF-8** is the dominant answer: ASCII survives unchanged in 1 byte; other code points take 2–4 bytes. Self-synchronizing, no byte-order issues, and backward-compatible with the entire ASCII-era toolchain — the properties that won.

The Python 3 discipline is the *boundary rule*: **decode bytes → text at input, work in `str`, encode text → bytes at output** (`b.decode("utf-8")`, `s.encode("utf-8")`). Mojibake (Ã© for é) is bytes decoded with the wrong encoding; UnicodeDecodeError is bytes that aren't valid in the claimed encoding. When Week 2's palindrome uses `casefold()` and Unicode-aware `isalnum()`, and when HTTP headers declare `charset=utf-8`, this section is underneath.

Two refinements worth one sentence each: a code point is not a "character" perceived by users (é can be one code point or e + combining accent — normalization, `unicodedata.normalize`, exists for this); and string length/slicing in code points may not match what users count.

---

## 5. Structured data: serialization

### 5.1 Why memory objects cannot simply be shipped

Your Python dictionary may hold object references, allocation addresses, and values tied to one process's virtual address space. Sending a raw pointer to a service on another machine is meaningless. Even copying raw in-memory bytes would be fragile because process layout, object format, byte order, runtime version, and alignment may differ.

**Serialization** maps application values into a documented external representation; **deserialization** reconstructs values from that representation. This is not merely compression or JSON formatting. It creates an interoperability contract between independently running systems.

A good format must define structure, types, compatibility, validation, and framing. Performance considerations include size, CPU cost, allocation, streaming, and inspectability.

### 5.2 The major formats

| Format | Representation | Typical strengths | Common hazards |
|---|---|---|---|
| JSON | Text (usually UTF-8 on the wire) | Broad interoperability, human-readable | Numeric precision across runtimes, absent typing, schema by convention or external specification |
| YAML | Text | Readable configuration, comments | Complex parser features, schema/version differences, ambiguous implicit typing in some implementations |
| CSV | Text records | Easy interchange of tabular data | Quoting, delimiters, newlines, encodings, no inherent column types |
| Protocol Buffers | Schema-driven binary | Compact messages, generated clients, field-number compatibility | Schema discipline, unknown fields, evolving semantics, debugging less direct |
| `pickle` | Python-specific binary/protocol | Serializes many Python object graphs | Unsafe with untrusted input; tightly coupled to Python code/runtime |

#### JSON nuance

JSON has a single **number** syntactic category and doesn't prescribe a universal IEEE 754 numeric model. Implementations differ. Python's `json.loads('123')` normally produces an `int` and `json.loads('1.23')` normally produces a `float`, but parsing can be customized:

```python
import json
from decimal import Decimal
payload = json.loads('{"amount": 12.34}', parse_float=Decimal)
assert payload['amount'] == Decimal('12.34')
```

Other platforms (especially JavaScript) commonly use IEEE 754 doubles for JSON numeric values, creating precision hazards for very large integers. A payment API should specify how amounts are represented—often integer minor units or decimal strings—not trust consumers to infer monetary semantics from JSON numbers.

#### YAML nuance

The notorious example `no` being parsed as a boolean is primarily associated with YAML 1.1 implicit typing and some parser defaults; YAML 1.2 differs. Choose an explicit parser/schema and quote ambiguous string values where appropriate.

#### CSV nuance

A CSV cell like `00123` may represent a postal code, SKU, or string identifier, not the number 123. Spreadsheet programs can silently rewrite it. As with bytes, **interpretation** must be specified separately from the representation.

#### Pickle security

`pickle` can reconstruct objects through operations that import or invoke Python functions/classes. Deserializing malicious pickle data can execute attacker-controlled code. Don't call `pickle.loads()` on untrusted data, even if it appears to represent an innocuous dictionary. JSON is not executable in the same way, though JSON parsers and application handlers still require normal input validation and resource limits.

### 5.3 Protobuf: a schema makes a binary contract explicit

Example `.proto` definition:

```protobuf
syntax = "proto3";

message Order {
  string order_id = 1;
  int64 total_minor_units = 2;
  string currency = 3;
}
```

The field number, not just the field name, identifies a field on the wire. This enables schema evolution when both peers don't upgrade simultaneously.

If a new version adds:

```protobuf
  string coupon_code = 4;
```

an older client can usually ignore the unknown field while parsing the other fields. New clients must also be prepared for the field to be missing in old messages. Compatibility is more complicated when changing meaning, cardinality, presence, numeric type, or default semantics.

**Safe schema evolution habits:** Never recycle an old field number; reserve retired numbers and names; prefer additive changes; verify language-specific generated code behavior and wire compatibility; test both old-to-new and new-to-old cases; understand that preserving unknown fields across intermediate services can be important.

This is directly analogous to **expand-and-contract** database migrations during rolling deployments: old and new code must coexist temporarily.

### 5.4 Endianness: the order of bytes within a multi-byte number

Consider 32-bit value `0x12345678`. It occupies four bytes:

- Big-endian: `12 34 56 78` (most significant byte first).
- Little-endian: `78 56 34 12` (least significant byte first).

**Endianness is a property of a particular representation of multi-byte values**, not a universal property that every file or protocol inherits from the CPU. Many network protocol fields traditionally specify big-endian (network byte order), but other protocols can specify different encodings. Protobuf integers commonly use varints or defined fixed-width encodings; don't assume all Protobuf data is big-endian.

```python
import struct
value = 0x12345678
assert struct.pack('>I', value).hex() == '12345678'
assert struct.pack('<I', value).hex() == '78563412'
assert struct.unpack('>I', bytes.fromhex('12345678'))[0] == value
```

Here `>` is big-endian, `<` little-endian, and `I` an unsigned 32-bit integer in standard-size mode.

### 5.5 The full chain: structured data to wire bytes

```text
Python values / domain objects
     ↓ validate schema and invariants
Serialization: JSON / Protobuf / etc.
     ↓ encode text if needed, frame message
Byte sequence
     ↓ socket (OS transports bytes)
Network
     ↓ receiver identifies boundaries and representation
Deserialization and validation
     ↓ reconstruct domain values
Receiver's application
```

Any disagreement along the chain can produce a bug. Transport guarantees that bytes arrive according to a protocol's semantics; it does not make those bytes semantically valid business data.

**✅ Check yourself.**

How can a JSON API accidentally corrupt a 64-bit identifier in JavaScript? Why can an older Protobuf consumer read a message with a newly added field? What makes field-number reuse dangerous?

### 5.6 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

**Serialization** turns in-memory structures into bytes for storage or transmission; deserialization reverses it. Every format answers three questions — human-readable? schema'd? compact? — and the trade-offs are standard interview material:

| Format | Readable | Schema | Traits |
|---|---|---|---|
| **JSON** | yes | no (conventions only) | Universal interchange; one "number" syntax and the parser decides the type (JavaScript makes everything a double; Python splits int/float) — *another* place money-as-float sneaks in; no bytes, no comments |
| **YAML** | yes | no | Config files; whitespace-significant; its implicit typing surprises (`no` → false in YAML 1.1 parsers) |
| **CSV** | yes | no | Tabular exchange; quoting/escaping edge cases; no types at all |
| **Protocol Buffers** | no | **yes, versioned** | Compact binary; fields identified by *numbers*, enabling schema evolution — the tooling track's gRPC chapter builds on this |
| **pickle** | no | no | Arbitrary Python object graphs — and therefore **arbitrary code execution on load; never on untrusted input** (Week 7's A08) |

**Schema evolution** is the deep idea behind the protobuf row: systems at both ends of a wire (or both sides of a deploy) run different code versions, so formats must tolerate unknown fields (forward compatibility) and missing fields (backward compatibility). This is the same expand-and-contract reasoning as Week 3's rolling deployments — compatibility between adjacent versions, always.

**Endianness** completes the byte-level picture: multi-byte values can be stored least-significant-byte first (little-endian — x86/ARM) or most-first (big-endian — "network byte order", used by protocol headers). It matters exactly when raw bytes cross system boundaries, which is why binary formats and protocols specify it and why `struct.pack(">I", n)` has that `>`.

---

## 6. Hashing: fingerprints of data

### 6.1 What problem does hashing solve?

Imagine needing to determine quickly whether a customer ID already exists in a collection. Scanning a list takes O(n) comparisons. A hash table uses a **hash function** to compute where to look, targeting expected O(1) operations when its implementation, table size, and key distribution behave well.

A hash function maps values to a fixed-width or bounded representation. Because there are more possible inputs than outputs, **collisions are unavoidable**: different inputs can share a hash.

The essential hash-table contract is *not* “there are no collisions.” Rather, the table must detect/resolve collisions correctly using stored keys and equality checks or another collision-handling method.

### 6.2 Python hashability and equality

Python hash-based containers include `dict` and `set`. A key must have a stable hash for its effective lifetime as a key and obey the contract:

`a == b  ⇒  hash(a) == hash(b)`.

The converse is false: equal hashes do not imply equal objects. For most mutable built-in containers like `list` and `dict`, hashing is disabled because mutation could change equality/hash-relevant state after insertion.

```python
print(hash((1, 2)))
# hash([1, 2])      # TypeError: unhashable type: 'list'
```

When you define `__eq__` without an appropriate `__hash__`, Python normally makes instances unhashable. A frozen dataclass with hashable fields often makes a good immutable value-object key, provided its fields themselves maintain appropriate equality/hash invariants.

**Two cautions:** Python's `hash()` is not a stable cross-process persistent identifier; some hashes are deliberately randomized between runs. Also, `hash()` is not a cryptographic digest.

### 6.3 Cryptographic hashes need stronger properties

A cryptographic hash such as SHA-256 produces a 256-bit digest and is designed to resist deliberate attacks.

Three security properties are often discussed:

1. **Preimage resistance:** given digest h, it's computationally infeasible to find an input m with H(m)=h.
2. **Second-preimage resistance:** given m, it's difficult to find a different m' with H(m')=H(m).
3. **Collision resistance:** it's difficult to find *any* pair m≠m' with matching hashes.

These are distinct guarantees. With an ideal n-bit hash, brute-force preimage search takes roughly 2ⁿ work, while birthday-style collision search takes roughly 2ⁿ/² work.

```python
import hashlib
payload = b'hello'
digest = hashlib.sha256(payload).hexdigest()
print(digest)
```

Two different inputs can always theoretically collide because the input space is larger than the digest space. The security question is whether an adversary can feasibly find collisions or exploit other structural weaknesses.

SHA-1 and MD5 no longer meet modern collision-resistance expectations and must not be used as a secure basis for collision-sensitive security decisions. Even when used as accidental-corruption checksums, newer or faster purpose-built checksums may be more appropriate.

### 6.4 Integrity is not authenticity

Suppose an attacker replaces a downloaded file and also replaces its publicly displayed SHA-256 digest. The digest still matches! A plain unkeyed hash cannot prove **who created or approved the data**.

To authenticate a message from parties holding a secret, use a keyed MAC such as HMAC. Digital signatures serve another trust model involving public/private keys. These are distinct from merely hashing content.

Password storage is different again: a fast hash like raw SHA-256 allows attackers to try guesses rapidly. Password hashing should use a deliberately expensive password KDF such as Argon2id with unique salts and appropriate parameters. HMAC is also not, by itself, a password-storage KDF.

### 6.5 Hash tables vs cryptographic hashes

| Concern | Data-structure hashing | Cryptographic hashing |
|---|---|---|
| Goal | Efficient lookup and distribution | Security properties of digests |
| Typical priority | Speed, spread, stable behavior for key lifetime | Attack resistance |
| Collision handling | Equality checks/table implementation | Security reasoning assumes infeasible chosen collisions |
| Python example | `hash(key)`, `dict` | `hashlib.sha256(data)` |
| Stable identifier across processes? | Not necessarily | Usually deterministic for same exact bytes/algorithm |

**Security nuance:** some languages or runtimes incorporate keyed/randomized algorithms in hash tables to limit adversarial collision denial-of-service. This doesn't turn the exposed `hash()` function into a general-purpose cryptographic hash.

**✅ Check yourself.**

Why does a Python dictionary still work if two keys have the same hash? Why is SHA-256 inappropriate as a password-storage strategy without a password KDF? Why doesn't a matching file hash alone prove the file is authentic?

### 6.6 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

A **hash function** maps arbitrary-size input to a fixed-size output, deterministically (equal input → equal output) and with outputs spread uniformly. Two *distinct* strength tiers serve two distinct worlds — keep them separate:

- **Fast, non-cryptographic hashing** for data structures: Python's `hash()` feeding `dict` and `set`. Requirements: speed and spread. The **hashable** contract (Week 2/Week 6): `a == b` ⟹ `hash(a) == hash(b)`, and hash must be stable over an object's lifetime — which is why mutable containers aren't hashable, and why defining `__eq__` without `__hash__` unhashes your class.
- **Cryptographic hashing** (SHA-256): adds *one-wayness* (given output, infeasible to find an input) and *collision resistance* (infeasible to find two inputs colliding). This is what makes hashes usable as integrity fingerprints (content-addressed storage — Git's object model in the tooling track is literally this), commit identity, and — with deliberate slowness added (argon2) — password storage in Week 7. MD5/SHA-1 are broken for collision resistance: fine as checksums, never for security.

**Collisions are mathematically necessary** (infinite inputs, finite outputs — pigeonhole); the engineering question is only how hard they are to *find* and how gracefully structures handle them. Week 6's hash-table chapter answers the handling; Week 7's HMAC answers "how do I prove the fingerprint came from me."

---

## 7. Case study: creating a payment

Consider an API receiving:

```json
{
  "order_id": "9007199254740993",
  "amount_minor_units": 1999,
  "currency": "USD",
  "customer_name": "José"
}
```

Every field reflects a representation decision:

1. `order_id` is a string. Why? Its numeric value is greater than 2⁵³, so representing it as a generic JavaScript number can lose precision. Treating it as an identifier rather than a number avoids numeric arithmetic and leading-zero problems.
2. `amount_minor_units` is an integer, avoiding binary floating-point representations of cents. A production contract must define valid ranges, currency semantics, and whether negative amounts are permitted.
3. `currency` is an explicit string. You need to reject incompatible currency arithmetic and define conversion operations separately.
4. `customer_name` is Unicode text. The request must have a defined encoding (normally UTF-8), and search/uniqueness may require normalization policies.
5. The JSON bytes still need transport framing and safe parsing. The request body may be incomplete or intentionally malicious.
6. If serialized to Protobuf internally, versions of producers and consumers must remain compatible. The schema identifies fields by number.
7. A deduplication key or checksum might be hashed, but a fast Python hash must not be used as a durable external identifier; a security signature/HMAC needs a stronger contract.
8. Database persistence adds its own column types, transaction guarantees, and durable write behavior (Foundations 1 §6).

#### Example: validating monetary input

```python
from dataclasses import dataclass

@dataclass(frozen=True)
class PaymentRequest:
    order_id: str
    amount_minor_units: int
    currency: str

    def __post_init__(self):
        if not isinstance(self.order_id, str) or not self.order_id:
            raise ValueError('order_id must be a non-empty string')
        if type(self.amount_minor_units) is not int:  # reject bool as well
            raise TypeError('amount must be an integer')
        if not (0 < self.amount_minor_units <= 10**12):
            raise ValueError('amount outside permitted range')
        if self.currency != 'USD':
            raise ValueError('unsupported currency')
```

The 10¹² ceiling is an illustrative business-rule limit, not a universal payment standard. Validation needs to be tied to actual product, compliance, and persistence constraints.

**Design principle:** Start from invariants. Then choose representations and boundary validation that make violating them difficult or impossible.

---

## 8. Six experiments

Standard library only. Predict, then run. The measured drills on the same ideas (money types, encodings, framing) are in `practice/U00_foundations.md`.

### 8.1 The same byte, different meanings

```python
b = bytes([0x41])
print(b[0])                # 65
print(b.decode('ascii'))  # A
print(b.hex())            # 41
```

Explain why none of these interpretations is “more correct” without a contract.

### 8.2 Signed bytes and overflow

```python
import struct
print(struct.pack('b', -5).hex())
print(struct.unpack('b', bytes.fromhex('fb'))[0])
for n in (-129, -128, 127, 128):
    try:
        print(n, struct.pack('b', n).hex())
    except struct.error as exc:
        print(n, type(exc).__name__)
```

Predict the results before running them.

### 8.3 Floating point and domain precision

```python
from decimal import Decimal
import math
print(0.1 + 0.2)
print(Decimal('0.1') + Decimal('0.2'))
print(Decimal(0.1))
print(math.isclose(0.1 + 0.2, 0.3))
```

Why can the Decimal constructor expose more digits than expected? What is the intended use of tolerance here?

### 8.4 Unicode and normalization

```python
import unicodedata
one = '\u00e9'
two = 'e\u0301'
print(len(one), len(two))
print(one == two)
print(one.encode('utf-8').hex(), two.encode('utf-8').hex())
print(unicodedata.normalize('NFC', one) == unicodedata.normalize('NFC', two))
```

Discuss whether a username uniqueness policy should normalize, and why this is a product decision.

### 8.5 JSON parsing and exact decimals

```python
import json
from decimal import Decimal
s = '{"amount": 12.34, "id": 9007199254740993}'
normal = json.loads(s)
exact = json.loads(s, parse_float=Decimal)
print(type(normal['amount']), normal['amount'])
print(type(exact['amount']), exact['amount'])
print(type(normal['id']), normal['id'])
```

Python preserves the integer in this example; what could happen if a JavaScript consumer parses the same JSON number?

### 8.6 Endianness and cryptographic hashes

```python
import struct, hashlib
n = 0x12345678
print(struct.pack('>I', n).hex())
print(struct.pack('<I', n).hex())
print(hashlib.sha256(b'hello').hexdigest())
print(hashlib.sha256(b'Hello').hexdigest())
```

Why is a tiny difference in input associated with a dramatically different digest? Why is `hash('hello')` not a portable storage format?

---

## 9. Precision notes: the shortcut and the accurate version

1. **“Everything is bytes.”** Better: digital systems manipulate bit patterns; bytes are the common unit for storage and transmission interfaces. Meaning requires a representation contract.
2. **“Fixed-width overflow silently wraps in most languages.”** This is not portable: C signed overflow is undefined behavior, Python `int` grows, and SQL types often reject out-of-range values.
3. **“Never compare floats with equality.”** Too absolute. Use exact equality when exact equality is intended, and domain-justified tolerances for approximate computations.
4. **“Money is decimal and exact by nature.”** Money is governed by discrete accounting and rounding conventions. Decimal or integer representations support those conventions but don't automatically solve policy questions.
5. **“JSON has no ints-versus-floats distinction; numbers become doubles.”** JSON has one number syntax; interpreters choose numeric representations. Python's JSON parser normally distinguishes integers from fractional numbers; JavaScript commonly uses binary64 numbers.
6. **“YAML parses `no` as false.”** Depends on YAML version and parser/schema behavior; historical YAML 1.1 is a common source.
7. **“Unicode gives every character one code point.”** Unicode code points are not the same as user-visible grapheme clusters.
8. **“Hash functions must be uniformly distributed.”** Good distribution is a design objective for many applications, not an unconditional property of every hash function over every conceivable input distribution.
9. **“SHA-256 proves integrity.”** It detects changes relative to a *trusted* digest; it doesn't prove who supplied the digest.
10. **“Protobuf versioning is automatic.”** Field numbers and forward/backward compatibility require disciplined schema evolution and testing.

---

## 10. The model to keep

```text
Domain value (e.g., USD 12.34, customer 'José')
       ↓ Choose invariant-preserving internal type
Python values (Money, int, str)
       ↓ Select serialization contract
JSON / Protobuf / CSV / etc.
       ↓ Encoding and framing
Bytes on disk or wire
       ↓ Decode, deserialize, and validate
Receiver's typed domain values
```

For every arrow, ask:

1. **What information could be lost?** (precision, leading zeros, Unicode normalization, missing fields)
2. **What information is ambiguous?** (type, endian, encoding, monetary unit, timezone)
3. **What limits apply?** (width, range, byte size, validation rules)
4. **What can an adversary control?** (untrusted serialization, collisions, parsing ambiguities)
5. **How do we evolve the contract?** (schema versions, rolling deployments, compatibility tests)

When you can answer these five questions for data crossing a boundary, you are reasoning about data representation at a senior-engineering level.

---

## 11. Self-check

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

### 11.1 Exercises, from foundational to senior

1. **Interpretation:** Can the byte `0x41` be “wrong”? Describe how representation contracts prevent mistakes.
2. **Two's complement:** Show −5 as an 8-bit bit pattern and explain why addition works with the same hardware.
3. **Overflow boundary:** Python accepts an extremely large integer. Why might a database insert still fail?
4. **Floating point:** Prove why binary fractions with denominator containing a factor of five cannot have finite base-2 expansions.
5. **Monetary model:** Compare minor-unit integers with Decimal for multi-currency settlement and tax computation.
6. **Equality:** When is comparing floats with `==` reasonable? Why might `math.isclose()` be dangerous for a ledger?
7. **Unicode:** Why can two identical-looking strings fail an equality comparison? Explain code points versus grapheme clusters.
8. **Wire contract:** Why isn't copying a Python object's in-memory bytes a valid protocol between services?
9. **JSON:** How can a JavaScript client silently alter a very large ID while a Python server appears correct?
10. **Protobuf deployment:** How do you add and later retire a field without breaking rolling deployments?
11. **Security:** Why can't a bare SHA-256 digest authenticate the author of a file?
12. **Hashable:** What must be true when Python keys are equal? Can two unequal keys share a hash?
13. **Protocol design:** How does a TCP receiver know where one serialized message ends and the next begins?
14. **Production incident:** A CSV import converted customer IDs `00123` to `123`; what failed and how would you redesign the import?
15. **System design:** Define a robust representation contract for price, quantity, currency, order ID, customer name, idempotency key, and timestamps in a payment API.

<details markdown="1"><summary><strong>Answer sketches for selected questions</strong></summary>

**Q2:** −5 in 8-bit two's complement is `11111011`; arithmetic modulo 256 allows the same binary adder to implement signed and unsigned addition. Signed overflow policy depends on language/type.

**Q4:** A reduced fraction has a terminating expansion in base b only if its denominator's prime factors divide b. Since b=2 contains no factor 5, 1/10 repeats.

**Q5:** Minor units provide exact discrete quantities for known currency scales. Decimal helps express fractional rates and controlled rounding. Currency-specific scale and allocation rules must still be modeled.

**Q6:** Exact equality is appropriate when exact representation/equality is the intended contract; tolerance is appropriate for approximate numerical algorithms with justified error bounds. A ledger should not settle “almost equal” balances.

**Q10:** Add a new field with a new unique number; deploy consumers tolerant of absent/new fields; migrate producers; never reuse retired field numbers; reserve them and test old/new compatibility.

**Q11:** An attacker may replace both a file and an unkeyed digest. Authenticity requires a trusted authentication mechanism (e.g., HMAC with secret key or a verified digital signature).

**Q13:** TCP supplies bytes, not application message boundaries. Use explicit length prefixes, delimiters, fixed records, or a higher-level framed protocol.

</details>

### 11.2 The interview answer

**Q: "Why can't you use floats for money?"**
→ "Because IEEE 754 is binary scientific notation, and most decimal fractions — 0.1, 0.01 — have no exact binary representation, so every arithmetic step accumulates rounding error. Money is decimal and exact by definition: sums must balance to the cent, and 'approximately equal' is not a thing a ledger accepts. So I use decimal arithmetic with explicit rounding — Python's Decimal — or integers in minor units, and in domain code I wrap it in a Money value object so currency and rounding policy live in one place and illegal operations like adding dollars to euros can't be written at all."

### 11.3 Going further (optional — official documentation)

- Python floating point: https://docs.python.org/3/tutorial/floatingpoint.html
- Python Decimal: https://docs.python.org/3/library/decimal.html
- Python Unicode HOWTO: https://docs.python.org/3/howto/unicode.html
- Python JSON: https://docs.python.org/3/library/json.html
- Python struct: https://docs.python.org/3/library/struct.html
- Python hashlib: https://docs.python.org/3/library/hashlib.html
- Python pickle security warning: https://docs.python.org/3/library/pickle.html
- Protobuf schema evolution: https://protobuf.dev/programming-guides/proto3/
- Protobuf best practices: https://protobuf.dev/programming-guides/dos-donts/
