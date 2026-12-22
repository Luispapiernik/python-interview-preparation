# U0 · Foundations — Practice

> The foundations chapters explain what the machine, the bytes, the network and the database actually do. This unit makes you watch each of those things happen: cache misses you can time, money that floats lose, a TCP stall caused by two well-meaning algorithms, a "failed" request that charged the customer anyway. By the exam you'll answer from what you saw.

| | |
|---|---|
| **Chapters** | `foundations/01_how_computers_run_programs.md` … `foundations/07_python_execution_model.md` |
| **Exam** | `exams/EXAM_foundations.md` |
| **Practice day** | P0.1 Money, P0.2 Unknown outcome, P0.3 HTTP from sockets (short on time: P0.1 + P0.2) |
| **Feeds pypay** | ADR-002 (money representation), the acquirer client's timeout/retry policy |
| **Setup** | `practice-lab/` repo with `harness/` copied in. Standard library only — no Docker needed for this unit |

---

## Drills

**Before the first drill.** Set up `practice-lab/` as described in `practice/00_PRACTICE_SYSTEM.md` §4, open a terminal there and run `source .venv/bin/activate`. For every drill, create an evidence file first and write your prediction into it:

```bash
python harness/evidence.py new u00-d0-1 --drill --unit U0 --project D0.1 --title "The cache line you can time"
python harness/evidence.py add u00-d0-1 Hypothesis "shuffled order is 2 times slower at 10^7 elements"
```

Put your own code for the drill into the same folder (`u00-d0-1/`). Run all commands from `practice-lab/`. Several drills start servers on the same ports, so stop them at the end of each drill: `pkill -f flaky_server.py; pkill -f fault_proxy.py`.

**About the numbers in the "Expected results" blocks.** They come from real runs in a small Linux virtual machine with Python 3.10, unless a block says otherwise. Your Mac will show other absolute values. The *ratios* and the *reasons* should be similar.

### D0.1 — The cache line you can time
- **After:** `foundations/01_how_computers_run_programs.md`
- **Time:** 40 min · **Type:** measurement · **Tools:** `bench.py`
- **Question:** Does the order in which you touch memory matter in Python, where everything is a pointer?
- **Predict:** the ratio between summing a list of 10⁷ ints in order and in a shuffled index order.

**Background.** Main memory is slow compared with the CPU, so the CPU keeps recently used memory in small, fast **caches**. It loads memory in blocks of 64 or 128 bytes, called **cache lines**, and it also guesses which line you need next when you walk forward. Walking in order therefore finds most data in the cache. Random jumps wait for main memory almost every time. A Python list does not contain the integers. It contains pointers of 8 bytes, and each integer is a separate object somewhere else on the heap. An `array.array("q", …)` stores the 8-byte numbers themselves, side by side. (More: `foundations/01_how_computers_run_programs.md` §1.6.)

**Do**

1. In `cache.py` (in the folder `u00-d0-1/`) write `make(n, rng)`. It returns `(values, order)`: `values` is a list of `n` random integers, and `order` is `list(range(n))`. `rng` is a `random.Random` that the tool passes in; use it so that every run gets the same data. Use integers above 256, because CPython keeps the small ones as shared objects, and then they would not be spread over the heap.
2. Write `make_shuffled(n, rng)`. It is the same, but with `order` shuffled by `rng.shuffle`.
3. Add the function to measure. It does the same work for both inputs:

```python
from collections.abc import Sequence


def walk(values: Sequence[int], order: Sequence[int]) -> int:
    return sum(values[i] for i in order)
```

4. Measure both. `--gen` selects the function that builds the input, and its time is not counted. The largest size needs about 1 GB of free memory.

```bash
python harness/bench.py u00-d0-1/cache.py -f walk --gen make --sizes 1e5,1e6,1e7 --repeat 3
python harness/bench.py u00-d0-1/cache.py -f walk --gen make_shuffled --sizes 1e5,1e6,1e7 --repeat 3
```

5. Write `make_array` and `make_array_shuffled`, which return `array.array("q", …)` for both `values` and `order`, and measure them too.

**Record:** nanoseconds per element. Divide the time by the number of elements: 228 ms / 10,000,000 = 22.8 ns.

| Container | in order, 10⁵ | shuffled, 10⁵ | in order, 10⁷ | shuffled, 10⁷ | ratio at 10⁷ |
|---|---|---|---|---|---|
| list | | | | | |
| array | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Container | in order, 10⁵ | shuffled, 10⁵ | in order, 10⁷ | shuffled, 10⁷ | ratio at 10⁷ |
|---|---|---|---|---|---|
| list | 23 ns | 32 ns | 23 ns | 298 ns | 13× |
| array | 34 ns | 34 ns | 33 ns | 117 ns | 3.6× |

- **At 10⁵ elements the order hardly matters.** The whole structure is a few megabytes and fits into the caches.
- **At 10⁷ it dominates.** For the list, one step means several jumps: to the index object, to the pointer in the list, and to the integer object. Each jump may miss the cache.
- **The array is slower in order.** Python has to create an integer object for each value it reads. When shuffled it wins clearly, because there is only one jump per value.
- `bench.py` prints `time ∝ n^1.75 ≈ quadratic` for the shuffled list. The algorithm is still linear. The exponent is high because the cost *per element* grows when the data stops fitting into the cache. A fitted exponent describes a measurement and does not prove a complexity.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `make` returns a tuple, and `bench.py` unpacks it into the two arguments of `walk`.
2. `rng.randrange(1000, 10**9)` gives suitable integers.
3. `make_shuffled` can call `make`, shuffle the second part in place, and return both. `rng.shuffle` returns `None`, so don't return its result.

</details>

**If it doesn't work:** the process is killed or the computer becomes very slow → not enough memory; use `--sizes 1e5,1e6,5e6`. No difference between the orders → check that `order` is really shuffled (`print(order[:5])`).

**Conclude:** Python code can suffer from memory access too, but only for large structures and random access. This is one reason why NumPy and columnar formats, which store plain values side by side, are fast.

**Say it:** "Even in Python, random access over a large structure is slower because each int object lives somewhere else on the heap — I measured about N× at ten million elements."

### D0.2 — What a syscall costs
- **After:** `foundations/01_how_computers_run_programs.md`
- **Time:** 30 min · **Type:** measurement · **Tools:** `bench.py`, `strace -c` (Linux) or `dtruss` (macOS, optional)
- **Question:** Why is writing a log line per event with an unbuffered file so slow?
- **Predict:** µs per call for `os.write(fd, b"x")` vs `f.write("x")` on a buffered file object.

**Background.** Your program can't touch the disk itself. It asks the operating system through a **system call** (syscall): the CPU switches into kernel mode, the kernel does the work, and the CPU switches back. The switch has a fixed price, even for one byte. A **buffered** file object collects small writes in memory and makes one syscall when the buffer is full. `os.write` and `open(..., buffering=0)` make one syscall per write. (More: `foundations/01_how_computers_run_programs.md` §2.3 and §6.2.)

**Do**

1. In `writes.py` (in the folder `u00-d0-2/`) write three functions that take `n` and write `n` records of one byte to a file: `raw(n)` with `os.write`, `unbuffered(n)` with `open(path, "wb", buffering=0)`, and `buffered(n)` with a normal `open(path, "wb")`. Add this scaffolding:

```python
import random
import sys


def make(n: int, rng: random.Random) -> int:
    return n                               # bench.py passes the size on to the candidates


if __name__ == "__main__":                 # python u00-d0-2/writes.py raw
    globals()[sys.argv[1]](100_000)        # look up the function by name and call it
```

2. Measure the time:

```bash
python harness/bench.py u00-d0-2/writes.py -f raw -f unbuffered -f buffered --sizes 1e5 --repeat 3
```

With only one size, the exponent line shows `nan` ("not a number"). Ignore it.

3. Count the syscalls. `strace` is a Linux program that shows the syscalls of another program. `-c` prints a summary instead of each call, `-f` follows child processes, and `-e trace=write` limits it to `write`. On macOS, run it in a Linux container:

```bash
docker run --rm -it --cap-add=SYS_PTRACE -v "$PWD":/work -w /work python:3.14-slim bash
# inside the container:
apt-get update && apt-get install -y strace
for f in raw unbuffered buffered; do strace -c -f -e trace=write python u00-d0-2/writes.py $f; done
```

`--rm` deletes the container at the end, `-v "$PWD":/work` makes the current folder visible inside it, and `SYS_PTRACE` is the permission that `strace` needs. Read the column `calls`.

**Record**

| Variant | total for 100,000 | µs per record | `write` calls |
|---|---|---|---|
| `os.write` | | | |
| `buffering=0` | | | |
| buffered | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Variant | total for 100,000 | µs per record | `write` calls |
|---|---|---|---|
| `os.write` | 36.6 ms | 0.37 | 100,000 |
| `buffering=0` | 33.6 ms | 0.34 | 100,000 |
| buffered | 3.1 ms | 0.03 | 25 |

The buffered version is about ten times faster, although all three write the same bytes. Why 25 calls? The buffer had 4,096 bytes on this file system, and 100,000 / 4,096 = 24.4, so 25 writes. The buffer size depends on the Python version and the file system, so you may see fewer. A syscall on macOS or in a container with extra security filters often costs more, up to a few microseconds, and the ratio grows.

None of the variants waits for the disk. The kernel puts the bytes into its **page cache** and writes them later. Forcing them to the disk is a different and much larger cost; drill D0.8 measures it.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o644)` returns the file descriptor for `os.write`: open for writing, create if missing, empty it first; `0o644` are the permissions.
2. Close the descriptor in a `finally` block, or `bench.py` may run out of descriptors when you repeat often.

</details>

**Conclude:** small writes are expensive because of the number of syscalls, not because of the number of bytes. The price of buffering is that the last records are lost if the process crashes before it empties the buffer. So a service flushes at useful moments, for example after an error message, and not after every line.

**Say it:** "A syscall is a switch into the kernel that costs a fraction of a microsecond to a few microseconds; buffering turned 100,000 of them into 25 and made the loop ten times faster. That's why `flush()` after every line in a hot loop hurts. The trade-off is that a crash loses what is still in the buffer."

### D0.3 — Lose money with floats
- **After:** `foundations/02_data_representation.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `datagen.py money`
- **Question:** How wrong does a float total get, and what does Decimal cost?
- **Predict:** the absolute error of `sum(float(x))` over 1 000 000 CHF amounts, and the slowdown of Decimal vs integer cents.

**Background.** A `float` stores a number in binary with 53 significant bits. 0.10 has no finite binary form, so the nearest representable value is stored. Each addition rounds again, and the small errors can add up. `Decimal` stores decimal digits, so 0.10 is exact. Integer **minor units** (rappen for CHF, cents for EUR) are exact too, because they are whole numbers. (More: `foundations/02_data_representation.md` §3.2 and §3.6.)

**Do**

1. Create the data:

```bash
python harness/datagen.py money --n 1000000 --out data/money
```

It writes three files. `amounts.csv` has the columns `id,amount,currency`, with amounts as text such as `4206.18`. `fx.csv` holds the exchange rates. `expected.json` holds the exact totals; `total_by_currency` → `CHF` is the one you need.

2. In `totals.py` (in the folder `u00-d0-3/`) read the CHF rows with `csv.DictReader` and compute the total four ways:
    - a float loop: `total += float(text)`
    - the built-in `sum(float(text) for …)`
    - `Decimal(text)`
    - integer rappen, with your own `to_minor("12.34") -> 1234` that never creates a float
3. Print each result with `repr()`, which shows all digits, and compare it with `expected.json`.
4. Time each method with `time.perf_counter()` before and after. Measure two things separately: parsing plus adding, and only adding values that are already parsed.
5. Convert every row of all three currencies to CHF with floats: `round(float(text) * float(rate), 2)`, and add them. Compare with `total_in_chf_round_each_half_even`.
6. In the REPL (the interactive prompt), try `round(2.675, 2)`, `Decimal(2.675)` and `Decimal("2.675").quantize(Decimal("0.01"))`. `quantize` rounds to the given number of decimals, here two.

**Record**

| Method | result | error in rappen | parse + add | add only |
|---|---|---|---|---|
| float loop | | | | |
| float `sum()` | | | | |
| Decimal | | | | |
| int rappen | | | | |
| float, converted and rounded per row | | | – | – |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

The data is the same for everybody, because the generator uses a fixed seed. There are 600,485 CHF rows.

| Method | result | error in rappen | parse + add | add only |
|---|---|---|---|---|
| float loop | 1050472326.5695229 | −0.05 | 34 ms | 2 ms |
| Decimal | 1050472326.57 | 0 | 70 ms | 17 ms |
| int rappen | 105047232657 | 0 | 107 ms | 2 ms |
| float, converted and rounded per row | ≈ 1820487164.90 instead of 1820487166.78 | **−188** | – | – |

Three surprises:

- **Adding floats was almost right.** The error is 0.05 rappen, and after rounding to two decimals the total is correct. Still, `total == expected` is false, so a check that compares with `==` fails.
- **`sum()` hides even that.** Since Python 3.12, `sum()` corrects the rounding error of floats while it adds. On your version it very probably prints exactly 1050472326.57. A test that uses `sum()` can pass while a loop in production fails, or the same code gives different results after an upgrade.
- **The real money was lost at rounding.** With floats, CHF 1.88 disappeared in the conversion. A product such as 2.675 is stored as 2.67499999…, so it is rounded down although the decimal rule says up. This happens in one direction or the other on every row that ends in exactly half a rappen.

Parsing integers was slow because `to_minor` is Python code, while `Decimal(text)` is implemented in C. Once the values are parsed, integers add about eight times faster than Decimals. In a real service, both are far cheaper than one database query.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `to_minor`: split the text at the dot, then `int(whole) * 100 + int(fraction)`. What does your function do with `"12.3"`, `"12"` and `"-0.50"`? The data has none of them, but production has.
2. `sum()` starts with the integer 0. For Decimals pass `Decimal(0)` as the second argument to keep the type clear.
3. For the error use `(Decimal(result) - Decimal(expected)) * 100`. `Decimal(some_float)` shows the exact stored value.

</details>

**Conclude:** the argument against floats is not "the sum is far off". It usually isn't. The argument is that equality checks fail and that rounding at a half goes wrong without any error message, so two systems disagree by a few rappen and nobody can say why.

**Say it:** "Binary floats can't represent 0.10 exactly. In my test the plain sum of 600,000 amounts was only 0.05 rappen off, but it already failed an equality check, and rounding converted amounts with floats lost CHF 1.88. I use integer minor units in storage and arithmetic, and Decimal where I need decimal rounding."

### D0.4 — Three rounding policies, three totals
- **After:** `foundations/02_data_representation.md`
- **Time:** 40 min · **Type:** decision · **Tools:** `datagen.py money` output
- **Question:** When converting EUR to CHF row by row, where and how do you round?
- **Predict:** whether HALF_EVEN and HALF_UP totals differ on 1 000 000 rows, and by roughly how much.

**Background.** A converted amount such as 19.99 EUR × 1.065 = 21.28935 has more decimals than CHF allows, so somebody must round.

- **HALF_UP** rounds an exact half away from zero: 0.125 → 0.13.
- **HALF_EVEN** rounds an exact half to the even neighbour: 0.125 → 0.12, and 0.135 → 0.14. Over many rows the ups and downs cancel, which is why it is also called banker's rounding.
- You can also **round once at the end**, on the sum.

**Allocation** is the related problem: split CHF 100.00 into three equal parts. Rounding each gives 3 × 33.33 = 99.99, and one rappen is missing. The **largest-remainder method** solves it:

```text
allocate(10000, [1, 1, 1])
ideal shares        3333.33…   3333.33…   3333.33…
1. round all down   3333       3333       3333        sum 9999, 1 rappen left
2. give the leftover units, one each, to the parts with the largest remainder
                    3334       3333       3333        sum 10000
```

**Do**

1. Use the data of D0.3. With `Decimal`, convert each row to CHF (amount × rate), and reproduce the three totals of `expected.json`: `total_in_chf_round_each_half_even`, `total_in_chf_round_each_half_up` and `total_in_chf_round_once_at_end_half_even`. The rounding modes are constants in the `decimal` module and are passed to `quantize` as the second argument.
2. In `allocate.py` (in the folder `u00-d0-4/`) write the function with this interface:

```python
from collections.abc import Sequence


def allocate(total_minor: int, weights: Sequence[int]) -> list[int]:
    """Split total_minor in proportion to weights. The parts always sum to total_minor.

    Raises ValueError if weights is empty, contains a negative number, or sums to zero.
    """
    raise NotImplementedError              # your code
```

3. Check it with this test. A **property test** does not compare with known answers. It checks a rule on many random inputs:

```python
import random
from fractions import Fraction                 # exact fractions, no float error

from allocate import allocate

rng = random.Random(1)
worst = Fraction(0)
for _ in range(10_000):
    weights = [rng.randint(0, 100) for _ in range(rng.randint(1, 8))]
    if sum(weights) == 0:
        continue
    total = rng.randint(0, 10_000_000)
    parts = allocate(total, weights)
    assert sum(parts) == total, (total, weights, parts)
    for weight, part in zip(weights, parts, strict=True):
        worst = max(worst, abs(Fraction(total * weight, sum(weights)) - part))
assert worst < 1
print("ok, largest deviation from the ideal share:", float(worst))
```

Save it as `check_allocate.py` (in the folder `u00-d0-4/`) and run `python u00-d0-4/check_allocate.py`.

**Record:** the three totals and their differences; the largest deviation of your allocation; what your function returns for a zero weight and for a negative total (a refund).

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

```text
round each row, HALF_EVEN     1820487166.78
round each row, HALF_UP       1820487174.35     + 7.57
round once at the end         1820487165.13     − 1.65
```

Of the 1,000,000 rows, 1,478 land exactly on half a rappen. HALF_UP moves all of them up. HALF_EVEN moves about half of them up. The other half, about 740 rows, makes a difference of 1 rappen each, so roughly CHF 7.40. That matches the measured 7.57.

None of the three totals is "the correct one". Rounding each row makes the total equal to the sum of the lines on the statement. Rounding once is closest to the exact mathematical sum, but then the lines don't add up to the total.

The largest deviation of the allocation in the test above was 0.83 of a rappen, and it can never reach 1. Each part is either rounded down or gets one extra unit.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Don't use floats, not even for the shares. `divmod(total * weight, sum_of_weights)` gives the rounded-down share and the remainder.
2. The number of units left over is `total - sum(shares)`. It is always smaller than the number of parts.
3. Sort the *indexes* by remainder, largest first, and add one unit to the first ones. Decide what happens on a tie, so that the result is the same on every run. Python's sort keeps the original order of equal items.
4. For a negative total, Python's `//` rounds towards minus infinity, and the remainder is still not negative. Check whether your code already works.

</details>

**Conclude:** write down who decides the rounding rule (contract, scheme or accounting), and in which single place your code applies it.

**Say it:** "Rounding is a business rule, not a technicality: I showed three defensible totals for the same data. I fix the policy in one place — the Money type — and allocation uses largest remainder so nothing is lost."

### D0.5 — Zürich is not Zürich
- **After:** `foundations/02_data_representation.md`
- **Time:** 30 min · **Type:** failure-first · **Tools:** Python REPL
- **Question:** Why can two identical-looking strings fail an equality check and break a fixed-width field?
- **Predict:** `len()` and `len(s.encode())` for "Zürich" in NFC and NFD form.

**Background.** Unicode gives a number, the **code point**, to each character. Some characters can be written in two ways. "ü" is either one code point (`U+00FC`), or a plain "u" followed by a combining mark that puts two dots on it (`U+0308`). Both look the same on the screen. **Normalization** converts text to one agreed form. **NFC** uses the composed characters, **NFD** the decomposed ones. **UTF-8** then turns code points into bytes: one byte for ASCII letters, two for "ü" and for the combining mark. `len(s)` counts code points, `len(s.encode())` counts bytes. (More: `foundations/02_data_representation.md` §4.4.)

The byte count matters because many payment formats have fields with a fixed size. ISO 8583, the message format between terminals and card networks, has for example a field of 40 characters for the merchant's name and location. If the limit counts bytes and your code counts characters, you can cut a character in the middle.

**Do**

1. Build both forms with `unicodedata.normalize("NFC", "Zürich")` and `"NFD"`. Print `len` and the byte length of each. Compare them with `==`. Store one as the key of a dictionary and look it up with the other. Print the name of each code point with `unicodedata.name(c)`.
2. Truncate the UTF-8 bytes of "Müller-Lüdenscheidt" (in NFC form) to 10 bytes with a slice, `data[:10]`, and call `.decode()`. Read the error.
3. In `fit_field.py` (in the folder `u00-d0-5/`) write a function that never splits a character:

```python
def fit_field(name: str, n_bytes: int) -> str:
    """Return the longest beginning of `name`, in NFC, that needs at most n_bytes in UTF-8."""
    raise NotImplementedError              # your code


name = "Müller-Lüdenscheidt"
for limit in (10, 11, 1, 0, 100):
    result = fit_field(name, limit)
    assert len(result.encode()) <= limit
    print(limit, repr(result), len(result.encode()))
```

**Record:** the four lengths; the result of `==` and of the lookup; the exception text; the output of your function for 10 and 11 bytes.

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

| Form | code points | bytes |
|---|---|---|
| NFC | 6 | 7 |
| NFD | 7 | 8 |

`==` is `False` and the dictionary lookup finds nothing, because Python compares code points, not pictures.

```text
UnicodeDecodeError: 'utf-8' codec can't decode byte 0xc3 in position 9: unexpected end of data
```

Byte 9 is the first half of the second "ü" (`0xC3 0xBC`). The cut removed the second half.

`fit_field` returns `'Müller-L'` for 10 bytes and `'Müller-Lü'` for 11. The first one needs only 9 bytes: the tenth would be half a character. If the format needs exactly 10 bytes, you fill the rest with spaces *after* truncating.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `bytes.decode` has a parameter `errors`. With `"ignore"` it drops bytes that don't form a complete character.
2. That is safe here because only the end can be broken: the input was valid UTF-8 before the cut. Never use `"ignore"` on data from outside, because it hides corruption.
3. Why normalize first? Cut `"Zü"` in NFD form to 2 bytes. You get `"Zu"`, which is valid text and the wrong name.

</details>

**Conclude:** the same customer name can arrive as NFC from a web form and as NFD from a file name on macOS. Without normalization, a unique constraint accepts both, and a search finds only one.

**Say it:** "Characters, code points and bytes are three different counts. I normalize to NFC at the boundary and truncate on character boundaries when a protocol gives me a byte budget."

### D0.6 — The handshake tax
- **After:** `foundations/03_networks_from_scratch.md`
- **Time:** 40 min · **Type:** measurement · **Tools:** `flaky_server.py`, `fault_proxy.py`, `hammer.py`
- **Question:** What does keep-alive save when the network is 25 ms away?
- **Predict:** p50 with and without keep-alive through a proxy adding 25 ms each way. Then the same for HTTPS.

**Background.** Before HTTP can send a request, TCP must open a **connection** with its three-way handshake (SYN, SYN-ACK, ACK). The client can send data after one **round trip** (RTT): the time for a message to the server and an answer back. TLS, the encryption of HTTPS, needs its own handshake on top: one more round trip with TLS 1.3, two with TLS 1.2. **Keep-alive** means that the client leaves the connection open and uses it for the next request, so the handshakes are paid only once. (More: `foundations/03_networks_from_scratch.md` §7.3.)

`fault_proxy.py` simulates distance. It accepts your connection, opens a second one to the real server, and delays every piece of data by 25 ms in each direction. One request with its answer therefore costs 50 ms, like a server in another country.

**Do**

1. Start a server and the proxy, then measure with and without keep-alive. `-c 10` means ten clients at the same time, `-n 500` means 500 requests in total, and `--new-conn` opens a new TCP connection for each request:

```bash
python harness/flaky_server.py --port 8099 &
python harness/fault_proxy.py --listen 18099 --target 127.0.0.1:8099 --latency-ms 25 &
python harness/hammer.py http://127.0.0.1:18099/x -c 10 -n 500
python harness/hammer.py http://127.0.0.1:18099/x -c 10 -n 500 --new-conn
```

2. Compare the two p50 values. The result will probably surprise you. Explain it before you go on: *who* answers your SYN?
3. Now HTTPS. Create a certificate for your own machine. `-x509` makes it self-signed, `-nodes` leaves the key without a password, and `subjectAltName` lists the addresses for which it is valid:

```bash
mkdir -p u00-d0-6/tls
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=localhost" \
  -keyout u00-d0-6/tls/key.pem -out u00-d0-6/tls/cert.pem \
  -addext "subjectAltName=IP:127.0.0.1,DNS:localhost" \
  -addext "keyUsage=critical,digitalSignature,keyCertSign"
```

4. Save this server, which is `flaky_server` behind TLS, as `tls_server.py` (in the folder `u00-d0-6/`):

```python
"""flaky_server behind TLS. Usage: python u00-d0-6/tls_server.py [1.2|1.3]"""
import ssl
import sys
from http.server import ThreadingHTTPServer

sys.path.insert(0, "harness")
from flaky_server import Handler  # noqa: E402

version = ssl.TLSVersion.TLSv1_2 if sys.argv[1:] == ["1.2"] else ssl.TLSVersion.TLSv1_3
context = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)      # settings for the server side
context.load_cert_chain("u00-d0-6/tls/cert.pem", "u00-d0-6/tls/key.pem")
context.minimum_version = context.maximum_version = version

server = ThreadingHTTPServer(("127.0.0.1", 8443), Handler)
server.daemon_threads = True
server.socket = context.wrap_socket(server.socket, server_side=True, do_handshake_on_connect=False)
print(f"https://127.0.0.1:8443 {version.name}", flush=True)
server.serve_forever()
```

5. Run it behind a second proxy, and measure both ways. `SSL_CERT_FILE` tells Python's TLS library to trust your certificate:

```bash
python u00-d0-6/tls_server.py 1.3 &
python harness/fault_proxy.py --listen 18443 --target 127.0.0.1:8443 --latency-ms 25 &
export SSL_CERT_FILE="$PWD/u00-d0-6/tls/cert.pem"
python harness/hammer.py https://127.0.0.1:18443/x -c 10 -n 500
python harness/hammer.py https://127.0.0.1:18443/x -c 10 -n 500 --new-conn
```

6. Stop the TLS server with `pkill -f tls_server.py`, start it again with `1.2` instead of `1.3`, and repeat the last command. Run `unset SSL_CERT_FILE` when you have finished, or other Python programs in this terminal will reject every normal website.
7. See a real TCP handshake. `curl -w` prints the time in seconds at which each phase was complete. With two URLs on the same host, the second request reuses the connection:

```bash
curl -s -o /dev/null -o /dev/null \
  -w 'dns %{time_namelookup}  tcp %{time_connect}  tls %{time_appconnect}  first byte %{time_starttransfer}\n' \
  https://www.python.org/ https://www.python.org/about/
```

`tcp − dns` is one round trip for the TCP handshake, and `tls − tcp` is the TLS handshake.

**Record**

| Run | p50 | p99 | extra round trips (difference / 50 ms) |
|---|---|---|---|
| HTTP, keep-alive | | | – |
| HTTP, `--new-conn` | | | |
| HTTPS 1.3, keep-alive | | | – |
| HTTPS 1.3, `--new-conn` | | | |
| HTTPS 1.2, `--new-conn` | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Run | p50 | p99 |
|---|---|---|
| HTTP, keep-alive | 58 ms | 62 ms |
| HTTP, `--new-conn` | 59 ms | 66 ms |
| HTTPS 1.3, keep-alive | 57 ms | 155 ms |
| HTTPS 1.3, `--new-conn` | 145 ms | 179 ms |
| HTTPS 1.2, `--new-conn` | 189 ms | 202 ms |

- **Plain HTTP shows no difference, and that is a limit of the tool.** The proxy runs on your machine. Your SYN is answered at once by your own kernel, so the TCP handshake is not delayed. A proxy can only delay data. On a real network you pay one round trip here, as step 7 shows.
- **The TLS handshake is data for the proxy**, so it is delayed. TLS 1.3 needs one extra round trip and TLS 1.2 needs two. The difference between the two, 44 ms, is about one round trip.
- The step from 57 to 145 ms is more than the 50 ms you may have calculated. The proxy delays pieces one after another. At the end of the handshake, several small messages follow each other directly and wait in line.
- The high p99 with keep-alive comes from the first request of each of the ten clients, which had to open the connection. They are 10 of 500 requests, so 2%, and p99 sees them.
- A maximum of about 1,000 ms with `--new-conn` can appear as well. The small test server has a short queue for new connections. When it is full, the kernel drops the SYN, and the client repeats it after one second.

On a real network at 50 ms RTT, a new HTTPS connection costs one round trip for TCP, one for TLS 1.3 and one for the request itself: about 150 ms instead of 50.

</details>

**If it doesn't work:** `CERTIFICATE_VERIFY_FAILED` → `SSL_CERT_FILE` isn't set in this terminal, or the path is wrong. `unknown option -addext` → your `openssl` is too old; create the files with `uv run --with trustme python -m trustme -d u00-d0-6/tls -i 127.0.0.1 localhost`, use `server.pem` and `server.key` in the script, and set `SSL_CERT_FILE` to `client.pem`. `Address already in use` → an old process is still running; see `practice/00_PRACTICE_SYSTEM.md` §4.

**Conclude:** in Python, use one `httpx.Client` (or a `requests.Session`) for the whole life of the process. A call to `httpx.get(...)` in each request opens a new connection every time and pays all handshakes again.

**Say it:** "A new TCP connection costs a round trip before the first byte; TLS adds one more with 1.3, or two with 1.2. With 50 ms round trips my HTTPS p50 went from 57 to 145 ms without connection reuse, which is why clients pool connections."

### D0.7 — The 40-millisecond mystery
- **After:** `foundations/03_networks_from_scratch.md`
- **Time:** 30 min · **Type:** failure-first · **Tools:** `flaky_server.py --nagle`, `hammer.py`
- **Question:** Why does a server that "does nothing" answer in ~40 ms?
- **Predict:** p50 for `--latency-ms 0` with and without `--nagle`.

**Background.** Two old optimisations of TCP each make sense alone:

- **Nagle's algorithm** (in the sender): if some data is still unacknowledged, hold back a small packet until the acknowledgement (ACK) arrives or there is enough data for a full packet. It avoids thousands of tiny packets.
- **Delayed ACK** (in the receiver): don't send an ACK alone at once. Wait a little, about 40 ms on Linux, because an answer may follow that can carry the ACK.

Together they wait for each other when one side writes a message in two small pieces:

```text
server                                          client
  │── headers (small, sent at once) ────────────▶ │  incomplete response, nothing to answer
  │   body is ready, but the headers are           │  delayed ACK: "I'll wait a moment"
  │   not acknowledged → Nagle holds the body      │
  │                    … about 40 ms …             │
  │ ◀──────────────────────────────────── ACK ─────│  timer expired
  │── body ──────────────────────────────────────▶ │  response complete
```

The socket option **TCP_NODELAY** switches Nagle's algorithm off.

**Do**

1. Start the server with `--nagle` and measure with one client:

```bash
python harness/flaky_server.py --port 8099 --nagle &
python harness/hammer.py http://127.0.0.1:8099/x -c 1 -n 200
python harness/hammer.py http://127.0.0.1:8099/x -c 1 -n 200 --new-conn
```

2. Stop it (`kill %1`), start it without `--nagle`, and repeat the first measurement.
3. Read `setup()` and `_send()` in `harness/flaky_server.py` and find the two differences between the modes.

⚠️ The 40 ms are the behaviour of **Linux**. The macOS kernel delays ACKs by other rules, so you may see another value or no stall at all. Production servers normally run Linux, so do the measurement there:

```bash
docker run --rm -v "$PWD":/work -w /work python:3.14-slim sh -c \
  'python harness/flaky_server.py --port 8099 --nagle & sleep 1; python harness/hammer.py http://127.0.0.1:8099/x -c 1 -n 200'
```

Remove `--nagle` for the second run.

**Record**

| Run | p50 | requests per second |
|---|---|---|
| `--nagle`, keep-alive | | |
| `--nagle`, `--new-conn` | | |
| without `--nagle` | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Run (Linux) | p50 | requests per second |
|---|---|---|
| `--nagle`, keep-alive | 45.2 ms | 23 |
| `--nagle`, `--new-conn` | 0.2 ms | – |
| without `--nagle` | 0.1 ms | – |

The server does nothing, uses no CPU, and still answers only 23 requests per second for each connection. That is the sign of this problem: a constant delay near 40 ms, with idle machines.

With `--new-conn` the stall disappears. At the start of a connection Linux sends ACKs immediately, and only later delays them. So the bug may be invisible in a short test with `curl` and appear with a connection pool.

The two differences in the code: `setup()` sets `TCP_NODELAY` unless the flag is on, and `_send()` writes headers and body with one write instead of two. Either one is enough to remove the stall.

</details>

**Conclude:** most HTTP servers and clients set `TCP_NODELAY` for you. You meet the problem in your own socket protocols, for example a payment terminal that writes the length and the message separately.

**Say it:** "Nagle's algorithm holds back a small segment until the previous one is acknowledged, and the receiver delays its ACK hoping to piggyback it — together that's a ~40 ms stall for a response written in two pieces. Fix: one write, or TCP_NODELAY."

### D0.8 — fsync and group commit
- **After:** `foundations/04_database_internals.md`
- **Time:** 40 min · **Type:** measurement · **Tools:** `bench.py` or plain timing
- **Question:** Why can a database commit thousands of transactions per second when one fsync takes milliseconds?
- **Predict:** records/second with an fsync after every record vs one fsync per 100 records.

**Background.** Data that you write passes through three places:

```text
f.write()   → buffer in your process      lost if the process crashes
f.flush()   → page cache in the kernel    survives a process crash, lost in a power failure
os.fsync()  → stable storage              survives a power failure
```

A database may answer "committed" only after the third step for its log, the **WAL** (write-ahead log). **Group commit** makes this affordable: transactions that commit at about the same time share one fsync. (More: `foundations/01_how_computers_run_programs.md` §6.3 and `foundations/04_database_internals.md` §4.)

**Do**

1. In `log.py` (in the folder `u00-d0-8/`) write a function that appends 2,000 JSON records and calls fsync after every `every` records:

```python
def append_records(path: str, n: int, every: int | None) -> float:
    """Write n JSON lines; flush + fsync after each `every` lines (None = never). Return records/s."""
    raise NotImplementedError              # your code
```

2. Run it for `every=1`, `every=100` and `every=None`, three times each, and note the middle value.
3. On macOS, `os.fsync` hands the data to the drive, but the drive may keep it in its own cache. The stronger request is `fcntl.fcntl(f.fileno(), fcntl.F_FULLFSYNC)`, from the module `fcntl`. Measure it as a fourth variant.

**Record**

| Variant | records per second | time per fsync |
|---|---|---|
| fsync after each record | | |
| fsync after 100 records | | |
| no fsync | | – |
| `F_FULLFSYNC` after each (macOS) | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Variant (virtual machine with an SSD) | records per second |
|---|---|
| fsync after each record | 6,000 |
| fsync after 100 records | 224,000 |
| no fsync | 892,000 |

One fsync took about 1 / 6,000 s = 0.17 ms here, on a fast virtual disk. Laptop SSDs often need 0.5 to 5 ms for a real flush, and a spinning disk about 10 ms. The absolute values depend completely on the hardware. The pattern doesn't: with a group of 100, the flush costs almost nothing per record.

On macOS, the plain `os.fsync` often looks surprisingly fast and `F_FULLFSYNC` is many times slower. The difference is the durability that the first one did not give you.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Always call `f.flush()` before `os.fsync(f.fileno())`. Without the flush, the data is still in your process, and fsync has nothing to write.
2. Open the file with mode `"ab"` (append, binary) and a new file name for each run.
3. `if every and (i + 1) % every == 0:` covers all three cases.

</details>

**Conclude:** calculate the other direction too. If one flush takes 2 ms, one connection that commits after each insert can't exceed 500 commits per second. To load many rows, put them in one transaction. For many clients, group commit does the work for you.

**Say it:** "Durability costs a flush to stable storage. Databases amortize it — many transactions share one WAL flush (group commit), and `synchronous_commit = off` trades the last few hundred ms of commits for speed."

### D0.9 — NOT IN and the NULL that ate the report
- **After:** `foundations/05_relational_model_sql.md`
- **Time:** 30 min · **Type:** failure-first · **Tools:** `sqlite3` (standard library)
- **Question:** Why does `WHERE id NOT IN (SELECT payment_id FROM refunds)` suddenly return nothing?
- **Predict:** the row count before and after one refund with `payment_id = NULL` is inserted.

**Background.** `NULL` means "unknown". A comparison with an unknown value is neither true nor false but **unknown**, and `WHERE` keeps only rows whose condition is *true*. `x NOT IN (2, 5, NULL)` is short for `x <> 2 AND x <> 5 AND x <> NULL`. (More: `foundations/05_relational_model_sql.md` §3.4.)

**Do**

1. Start with this program:

```python
import sqlite3

db = sqlite3.connect(":memory:")                       # a database that lives only in RAM
db.execute("CREATE TABLE payments (id INTEGER PRIMARY KEY)")
db.execute("CREATE TABLE refunds (payment_id INTEGER)")
db.executemany("INSERT INTO payments VALUES (?)", [(i,) for i in range(1, 11)])
db.executemany("INSERT INTO refunds VALUES (?)", [(2,), (5,)])

NOT_IN = "SELECT count(*) FROM payments WHERE id NOT IN (SELECT payment_id FROM refunds)"
print("not in:", db.execute(NOT_IN).fetchone()[0])
```

2. Insert a refund with `payment_id = NULL` and run the query again.
3. Write the same question with `NOT EXISTS` and with `LEFT JOIN … IS NULL`, and count again.
4. Run `SELECT 3 NOT IN (2, 5, NULL), 2 NOT IN (2, 5, NULL)` and explain both results. SQLite prints true as 1, false as 0 and unknown as `None`.

**Record:** the four counts and the two values of step 4.

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

`NOT IN` gives 8 before the NULL and **0** after it. `NOT EXISTS` and the `LEFT JOIN` give 8 with the NULL present.

Step 4 prints `(None, 0)`:

- `3 <> 2 AND 3 <> 5 AND 3 <> NULL` = true AND true AND unknown = **unknown**. The row is dropped, although 3 has no refund.
- `2 <> 2 AND …` = false AND … = **false**. This row is dropped correctly.

So with one NULL in the list, the result is never true, for any row. PostgreSQL behaves in the same way, because this is standard SQL.

`NOT EXISTS (SELECT 1 FROM refunds r WHERE r.payment_id = p.id)` asks another question: is there a matching row? A NULL never matches, so it changes nothing.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. The subquery of `NOT EXISTS` must refer to the outer row, so give `payments` an alias: `FROM payments p`.
2. For the `LEFT JOIN`, test the column of the *right* table in `WHERE`: `r.payment_id IS NULL` keeps payments without a partner.

</details>

**Conclude:** the query was correct for months and broke when somebody inserted one row. No error appeared, only an empty report. A `NOT NULL` constraint on `refunds.payment_id` would have refused that row.

**Say it:** "`x NOT IN (…, NULL)` is never true under three-valued logic, so one NULL empties the result. I use `NOT EXISTS`, and I make columns NOT NULL unless absence means something."

### D0.10 — The GIL doesn't make your code atomic
- **After:** `foundations/07_python_execution_model.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `dis`, `threading`
- **Question:** Can two threads lose increments of a shared counter in CPython?
- **Predict:** lost increments for 8 threads × 100 000 `counter += 1`, then for a version that calls a function between read and write.

**Background.** The **GIL** (global interpreter lock) allows only one thread at a time to run Python bytecode. It does not make a *sequence* of bytecodes indivisible. `counter += 1` is a read, an addition and a write. If the interpreter switches threads between the read and the write, two threads read the same old value, and one increment is lost. A thread that waits for the GIL asks for it after the **switch interval**, 5 ms by default, and the running thread gives it up only at certain points in the bytecode. (More: `week2_python/01_gil_threading_multiprocessing.md` §5.2.)

**Do**

1. Look at the bytecode with `dis.dis(version_a)`, where `version_a` is the function that contains `counter += 1`. Find the separate load, add and store.
2. Complete this program with the three versions:

```python
import sys
import threading
import time
from collections.abc import Callable

N, THREADS = 100_000, 8
counter = 0


def noop() -> None:
    pass


def version_a() -> None:                   # counter += 1, N times
    raise NotImplementedError


def version_b() -> None:                   # v = counter; noop(); counter = v + 1, N times
    raise NotImplementedError


def version_c() -> None:                   # like A, inside `with lock:`
    raise NotImplementedError


def run(work: Callable[[], None]) -> tuple[int, float]:
    """Return (lost increments, nanoseconds per increment)."""
    global counter
    counter = 0
    threads = [threading.Thread(target=work) for _ in range(THREADS)]
    start = time.perf_counter()
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    elapsed = time.perf_counter() - start
    return THREADS * N - counter, elapsed * 1e9 / (THREADS * N)


for interval in (0.005, 1e-6):
    sys.setswitchinterval(interval)        # 1e-6 asks for a switch every microsecond
    for work in (version_a, version_b, version_c):
        print(interval, work.__name__, [run(work) for _ in range(3)])
```

**Record**

| Version | lost, interval 5 ms | lost, interval 1 µs | ns per increment |
|---|---|---|---|
| A `counter += 1` | | | |
| B with a call in between | | | |
| C with a lock | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

| Version | lost, interval 5 ms | lost, interval 1 µs | ns per increment |
|---|---|---|---|
| A | 0 | 0 | 32 |
| B | 0 / 209,030 / 392,827 | about 640,000 of 800,000 | 58 |
| C | 0 | 0 | 105 |

- **A loses nothing, and that proves nothing.** Since version 3.10, CPython gives up the GIL only at a few points, mainly at the jump back to the start of a loop and when a Python function starts. In this loop no such point lies between the load and the store. That is a detail of the implementation, not a promise of the language. In the free-threaded build, which has no GIL, version A loses increments too.
- **B has a function call in the middle**, so a switch can happen there. Look at the three runs: the first one lost **nothing**. That is typical for races. A test can pass 20 times and fail once.
- **The lock** costs about 75 ns per increment here, with threads that mostly don't wait for each other. A lock that many threads want at the same time costs far more.

Real code looks like version B. Between "read the balance" and "write the balance" there is always a call: a check, a log line or a query.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Each version needs `global counter`, because it assigns to a module variable.
2. The lock must be **one** object shared by all threads, created at module level with `threading.Lock()`. A lock created inside the function protects nothing.
3. In version C, the read and the write must be inside the same `with` block.

</details>

**If it doesn't work:** B loses nothing → check that the variable is read *before* the call to `noop()`. Everything is lost or an exception appears → look for a missing `global`.

**Conclude:** "it worked in my test" is no evidence for thread safety. The argument must be structural: which lock, or which single owner, protects this data?

**Say it:** "The GIL protects the interpreter's internals, not my read-modify-write. A plain `counter += 1` happened to survive in my test, but with one function call between the read and the write I lost up to 390,000 of 800,000 increments. So shared mutable state needs a lock, a queue, or no sharing."

### D0.11 — "It failed" doesn't mean it didn't happen
- **After:** `foundations/06_distributed_systems.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `flaky_server.py --drop-response-rate`, `hammer.py`
- **Question:** If a request times out, did the charge happen?
- **Predict:** with a 20 % drop rate on 1 000 requests: how many client errors, and how many effects on the server.

**Background.** When no answer arrives, the client can't know which of three things happened: the request was lost, the server is still working, or the work is done and only the *answer* was lost. This is the **unknown outcome**. (More: `foundations/06_distributed_systems.md` §5.1.) `flaky_server.py --drop-response-rate 0.2` creates the third case on purpose. It counts an **effect**, which stands for a charge on a card, and in 20% of the cases it then closes the connection without an answer.

**Do**

1. Start the server, send 1,000 charges, and read the server's counters:

```bash
python harness/flaky_server.py --port 8099 --drop-response-rate 0.2 &
python harness/hammer.py http://127.0.0.1:8099/charge -X POST -d '{}' -c 10 -n 1000
curl -s localhost:8099/stats | python -m json.tool
```

`-X POST` sets the method and `-d '{}'` the body. `hammer.py` reports an error `disconnected` when the connection closes without an answer. `python -m json.tool` prints JSON with one value per line.

2. Reset the counters: `curl -X POST localhost:8099/reset`.
3. Write a client of about 15 lines that sends 1,000 charges one after another and retries **once** when the connection breaks. Count the payments that succeeded and those that are still unknown. Then look at `effects` again.

**Record**

| Client | payments | client errors | `effects` | `dropped_responses` |
|---|---|---|---|---|
| no retry (hammer) | 1,000 | | | |
| one blind retry | 1,000 | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

| Client | payments | client errors | `effects` | `dropped_responses` |
|---|---|---|---|---|
| no retry (hammer) | 1,000 | 213 | **1,000** | 213 |
| one blind retry | 1,000 | 53 still unknown | **1,199** | 252 |

The drops are random, so your numbers will be close to these but not equal.

- Without a retry, the client believes that 213 payments failed. **All 213 were charged.** Marking them as "failed" is wrong for every one of them.
- With one retry, each of the roughly 200 broken requests was charged a second time. About 199 customers paid twice. And 20% of the retries lost their answer too: 1,000 × 0.2 × 0.2 = 40 is the expected number, and 53 was the value in this run.

`duplicate_effects` in `/stats` stays 0. The server can only recognise a duplicate if the client sends an `Idempotency-Key` header, and this client doesn't. The server can't know either that the customers paid twice.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. With the standard library: `urllib.request.Request(url, data=b"{}", method="POST")` and `urllib.request.urlopen(request, timeout=5)`.
2. The broken connection appears as `http.client.RemoteDisconnected` or `ConnectionResetError`. With `httpx` it is `httpx.RemoteProtocolError`.
3. A loop `for attempt in range(2):` with `break` after a success and an `else:` branch counts the payments that failed twice. The `else` of a loop runs only if there was no `break`.

</details>

**Conclude:** "failed" needs two different words in your code: *declined* (the server said no) and *unknown* (nobody said anything). Project P0.2 builds the client that handles both.

**Say it:** "A timeout is an unknown outcome, not a failure. In my test 20 % of the requests looked failed to the client, and every one of them had been executed; a blind retry charged them again. The fix is an idempotency key the server honours, or asking the server what happened before retrying."

---

## Practice day

Plan about six hours: one project in the morning, one in the afternoon. For each project, first create the evidence file **without** `--drill`, then write Question and Hypothesis, and only then the code:

```bash
python harness/evidence.py new p0-1-money --unit U0 --project P0.1 --title "A Money type that can't lose a rappen"
```

The numbers in the "Expected results" blocks come from small reference programs, run in a Linux virtual machine. Use them to see whether your result is plausible, not as a target.

### P0.1 — A Money type that can't lose a rappen
- **Type:** failure-first + build · **Time:** 150 min · **Tools:** `datagen.py money`, `bench.py`, `evidence.py`
- **Question:** "How do you represent money in code and in the database?"
- **Hypothesis to write first:** how far off a float implementation is on 1 000 000 rows; how much slower Decimal is than int.

**Background.** Drills D0.3 and D0.4 showed the two problems: floats fail equality checks and round halves wrongly, and the rounding rule changes the total. Here you put the solution into one type. A **value object** is a small immutable object that is defined by its values: two `Money(1050, "CHF")` are equal and interchangeable. Its job is to make wrong operations impossible: CHF + EUR, a price with three decimals, a split that loses a rappen. (More: `foundations/02_data_representation.md` §3.6.)

**The interface** that both versions implement, so that the same tests run against both:

```python
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Self


@dataclass(frozen=True, slots=True)
class Money:
    amount_minor: int                      # money_float.py uses `amount: float` instead
    currency: str                          # ISO 4217 code, for example "CHF"

    @classmethod
    def from_str(cls, text: str, currency: str) -> Self: ...
    @classmethod
    def from_minor(cls, amount_minor: int, currency: str) -> Self: ...
    def __add__(self, other: Self) -> Self: ...          # ValueError if the currencies differ
    def __sub__(self, other: Self) -> Self: ...
    def __mul__(self, factor: int) -> Self: ...
    def allocate(self, weights: Sequence[int]) -> list[Self]: ...
    def to_str(self) -> str: ...
```

`frozen=True` makes the object immutable, and `slots=True` saves memory. `...` stands for the code that you write.

**Build the wrong way** (30 min)

1. Create the data with `python harness/datagen.py money --n 1000000 --out data/money` (unless you have it from D0.3).
2. In `money_float.py` (in the folder `p0-1-money/`) write a `Money` that stores a `float` and rounds with `round(x, 2)` when printing. `allocate` rounds each share separately. Don't add a currency check: many first versions have none.
3. Add a main part that takes the data folder as an argument, sums `amounts.csv` for each currency, converts each row to CHF with `fx.csv`, rounds it, sums the result, and prints everything next to the values of `expected.json`.
4. Commit it and tag it `p0.1-wrong`.

**Break it** (30 min)

```bash
python harness/evidence.py run p0-1-money --label float -- python p0-1-money/money_float.py data/money
```

Then save these tests as `test_money.py` (in the folder `p0-1-money/`), and add your own until you have at least ten. `importlib.import_module` loads the module whose name is in the environment variable, so one file tests both versions:

```python
"""Tests for Money. Choose the module with MONEY_MODULE=money_float or MONEY_MODULE=money."""
import importlib
import os
import random

import pytest

Money = importlib.import_module(os.environ.get("MONEY_MODULE", "money")).Money


def chf(text: str):
    return Money.from_str(text, "CHF")


def test_simple_sum() -> None:
    assert chf("0.10") + chf("0.20") == chf("0.30")


def test_many_small_amounts() -> None:
    total = chf("0.00")
    for _ in range(1000):
        total = total + chf("0.10")
    assert total == chf("100.00")


def test_adding_and_subtracting_gives_the_start_value() -> None:
    rng = random.Random(2)
    for _ in range(1000):
        a = chf(f"{rng.randint(0, 10**7) / 100:.2f}")
        b = chf(f"{rng.randint(0, 10**7) / 100:.2f}")
        assert a + b - b == a


def test_text_round_trip_of_a_large_amount() -> None:
    assert chf("123456789012345678.90").to_str() == "123456789012345678.90"


def test_allocation_loses_nothing() -> None:
    rng = random.Random(3)
    for _ in range(1000):
        amount = chf(f"{rng.randint(1, 10**6) / 100:.2f}")
        total = chf("0.00")
        for part in amount.allocate([rng.randint(1, 9) for _ in range(rng.randint(1, 6))]):
            total = total + part
        assert total == amount


def test_currencies_do_not_mix() -> None:
    with pytest.raises(ValueError):
        chf("1.00") + Money.from_str("1.00", "EUR")
```

Run them against the float version, and save the output:

```bash
MONEY_MODULE=money_float python harness/evidence.py run p0-1-money --label "tests float" -- python -m pytest -q p0-1-money/test_money.py
```

**Decisions you make live** (in `## Decisions`, before the fix)

1. Storage: integer minor units, `Decimal`, or a (units, exponent) pair? What about currencies with 0 or 3 decimals (JPY, BHD)?
2. Where rounding happens and which mode — and who owns that decision.
3. Allocation algorithm for splits and fees.
4. What happens on `CHF + EUR`: exception, implicit conversion, or impossible by type?
5. JSON representation (`"42.50"` string, `4250` int with currency, or both) and why not a float.

**Fix and re-measure** (60 min). In `money.py` (in the folder `p0-1-money/`), implement the interface with integers. Add the conversion as a separate function that receives the rate as a `Decimal` and the rounding mode as an argument. Run the same totals and the same tests with `MONEY_MODULE=money`. Then compare integer and Decimal arithmetic with `bench.py`: write a file whose `make(n, rng)` returns a list of `n` amounts, and two functions that sum them, each converting what it needs beforehand.

**Failure cases to provoke:** `Money.from_str("1.005")` in CHF (reject or round?), negative zero (`"-0.00"`), `allocate` with a zero weight, a 3-decimal currency, a 20-digit amount. For each, write down what your type does and add a test for it.

**Record**

| Version | total CHF, error in rappen | converted total, difference to HALF_EVEN | tests passed | sum of 1 M values |
|---|---|---|---|---|
| float | | | | |
| int | | | | |
| Decimal | | | – | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

- The float totals per currency differ from the exact ones by less than a rappen, as in D0.3. The converted total is about **CHF 1.88 too low**: 1820487164.90 instead of 1820487166.78.
- The float version **fails all six tests** above. `0.1 + 0.2` is 0.30000000000000004. The 18-digit amount comes back with other digits, because a float has only 15 to 17 significant decimal digits. The allocation test fails because each share is rounded separately. The currency test fails because nobody checks.
- The integer version passes all of them, and its converted total equals `expected.json` exactly, if you round with HALF_EVEN.
- Speed for one million values that are already parsed: `sum()` over integers 2.6 ms, over floats 2.5 ms, over Decimals 29 ms. So Decimal is about 11 times slower for pure addition. Converting with a rate and rounding was much closer: 125 ms for Decimal against 93 ms for integers. If you add `Money` objects instead of numbers, creating the objects costs far more than the arithmetic.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. **Integer minor units.** They are exact, fast, and map to `bigint` in PostgreSQL. The number of decimals comes from a table for each currency (ISO 4217: CHF 2, JPY 0, BHD 3), never from a fixed `100`. `Decimal` with `numeric` in the database is a correct alternative. It is a good choice when prices per unit need more decimals than the currency has.
2. **Round at one named point:** where an amount becomes real, for example a line on a statement or a posting in the ledger. The mode is an argument or a constant of the domain. Finance or the contract decides it, not the developer.
3. **Largest remainder**, with a fixed rule for ties. The alternative "the last part takes the rest" also sums correctly, but it can put several rappen on one part.
4. **An exception.** An implicit conversion would need a rate and a date, and it would hide both. Making it impossible by type (`Money[CHF]`) works for constants, but currencies usually arrive as data at runtime.
5. `{"amount_minor": 4250, "currency": "CHF"}` or the string `"42.50"`. Many JSON parsers, JavaScript among them, turn every number with a decimal point into a float. Integers are safe there up to 2⁵³.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `from_str`: let `Decimal(text)` do the parsing. Then multiply by 10 to the power of the currency's decimals, and check that the result is a whole number. If it isn't, the input had too many decimals: raise `ValueError`.
2. `Decimal` accepts texts that you don't want: `"NaN"`, `"Infinity"`, `"1e3"`. Check with a regular expression or with `is_finite()`.
3. `to_str` with integers: `divmod(abs(amount_minor), 100)` gives units and cents. Handle the sign separately. `divmod(-5, 100)` is `(-1, 95)`, which would print `-1.95` instead of `-0.05`.
4. The default context of `Decimal` keeps 28 significant digits. Test your 20-digit amount after a multiplication with a rate.

</details>

**Done when**

- [ ] Float and int totals table in Measurements, with the error in rappen
- [ ] ≥ 10 property tests (Hypothesis or a seeded loop) pass on the fixed version and ≥ 3 fail on the float one
- [ ] int vs Decimal timing on 1 M rows
- [ ] `evidence.py check` passes

*Hypothesis* here is the name of a Python library for property tests. It generates the inputs and reduces a failing one to the smallest example. The seeded loops above are the simple version of the same idea.

**If it doesn't work:** `ModuleNotFoundError: money_float` → run `python -m pytest` with the path of the test file, so that pytest adds the file's folder to the import path. `evidence.py run` ends with exit code 1 for the float tests: that is correct, because the tests fail.

**Feeds the lab:** ADR-002 "Money representation" — paste your numbers into its Consequences.

### P0.2 — Timeouts, retries and the unknown outcome
- **Type:** failure-first + strategy comparison · **Time:** 150 min · **Tools:** `flaky_server.py`, `fault_proxy.py`, `hammer.py`
- **Question:** "Your call to the payment provider timed out. What do you do?"
- **Hypothesis to write first:** duplicate charges per 1 000 payments with a naive "retry 3 times on any error" client when 20 % of responses are lost.

**Background.** The **acquirer** is the bank or company that processes card payments for a merchant. Your service calls it over HTTP, and the call can end in four ways:

| What you see | What it means | Safe to retry? |
|---|---|---|
| Connection refused, DNS error, connect timeout | The request never left | Yes |
| `4xx` | The acquirer understood and said no | No, the answer won't change (except `429`: later) |
| `503`, `500` | Usually nothing was charged, but you can't be sure | Only with an idempotency key |
| Read timeout, broken connection | **Unknown outcome** | Only with an idempotency key |

An **idempotency key** is a unique value for one logical payment, sent in the header `Idempotency-Key`. A server that supports it stores the first result under this key and returns the same result for every repetition. **Backoff** means waiting longer before each new attempt. **Jitter** makes the waiting time random, so that many clients don't come back at the same moment. (More: `foundations/06_distributed_systems.md` §5.1.)

**Build the wrong way** (30 min)

1. `client_naive.py` (in the folder `p0-2-timeouts/`) has `authorize(amount_minor: int) -> str`. It POSTs to `BASE_URL + "/charge"` with a timeout, makes up to **three attempts in total** on *any* exception, and sends no key. It returns `"ok"` or `"failed"`.
2. Write a driver that both client versions can use. It gets the client as an argument, calls it `N` times from 20 threads, and prints the results next to the server's counters. The counting part:

```python
import json
import urllib.request
from collections import Counter
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

STATS_URL = "http://127.0.0.1:8099/stats"          # always ask the server itself, not the proxy


def drive(authorize: Callable[[int], str], payments: int, threads: int = 20) -> None:
    with ThreadPoolExecutor(threads) as pool:
        results = Counter(pool.map(authorize, [4250] * payments))
    with urllib.request.urlopen(STATS_URL) as response:
        stats = json.load(response)
    print("client:", dict(results))
    print("server:", {k: stats[k] for k in ("requests", "effects", "duplicate_effects", "replayed")})
    print("charges minus payments:", stats["effects"] - payments)
```

3. Make the base URL, the number of payments and the timeout configurable from the command line. Commit and tag it `p0.2-wrong`.

⚠️ `duplicate_effects` counts only repeated *keys*. The naive client sends no key, so this counter stays 0 even when customers pay twice. For the naive client, use "charges minus payments".

**Break it** (30 min). Run four scenarios. Start the server fresh for each one, with `Ctrl-C` and the next command:

```bash
# A: lost answers — 1,000 payments, client timeout 10 s
python harness/flaky_server.py --port 8099 --drop-response-rate 0.2
# B: transient errors — 1,000 payments, client timeout 10 s
python harness/flaky_server.py --port 8099 --error-rate 0.3 --error-status 503
# C: slow tail — 300 payments, client timeout 1 s
python harness/flaky_server.py --port 8099 --latency-ms 50 --jitter-ms 2000
# D: hung dependency — 40 payments, client timeout 1 s, base URL http://127.0.0.1:18099
python harness/flaky_server.py --port 8099
python harness/fault_proxy.py --listen 18099 --target 127.0.0.1:8099 --blackhole      # second terminal
```

In scenario C, `--jitter-ms 2000` adds a random time between −2,000 and +2,000 ms, and negative results count as 0. So half of the answers are almost immediate and the rest take up to 2 s. A client timeout of 1 s is needed to see failures. In scenario D the proxy accepts the connection and never answers. Calculate before you start: with a 10-second timeout, three attempts, 1,000 payments and 20 threads, it would run for 10 × 3 × 1,000 / 20 = 1,500 s. That is why it has only 40 payments and 1 s, and the calculation is a lesson in itself.

**Decisions you make live**

1. Which failures are *safe* to retry (connection refused before sending) vs *unknown* (timeout after sending, disconnect) vs *definitive* (4xx)?
2. Timeout values: derive them from the dependency's measured p99, not a round number. Connect vs read timeouts.
3. Retry policy: max attempts, exponential backoff with jitter, total deadline.
4. For unknown outcomes: idempotency key + retry, or query-then-decide, or reverse?
5. What the caller sees while the outcome is unknown.

For decision 2, measure the dependency first: `python harness/hammer.py http://127.0.0.1:8099/x -c 20 -n 500 --hist` in scenario C.

**Fix and re-measure** (60 min). `client.py`, as pseudocode:

```text
authorize(payment_id, amount):
    key      = one key for this payment, created once, stored with the payment
    deadline = now + total time budget
    unknown  = false
    for attempt in 0, 1, 2 …:
        send the request with the key; timeout = min(read timeout, time left)
        2xx                      → return ok
        4xx except 429           → return declined
        5xx, 429                 → may be tried again       (decide: is a final 500 "failed" or "unknown"?)
        connection refused       → may be tried again
        timeout, disconnected    → unknown = true, may be tried again
        if no attempts left, or the next wait would pass the deadline: stop
        sleep random(0, min(cap, base × 2^attempt))
    return "unknown" if unknown else "failed"
```

Start the server with `--dedupe` in all scenarios, so that it honours the key. Target: `duplicate_effects == 0`, and "charges minus payments" is 0 or less.

**Record**

| Scenario | client | ok | failed | unknown | attempts | `effects` | charges − payments |
|---|---|---|---|---|---|---|---|
| A lost answers | naive | | | – | | | |
| A lost answers | fixed | | | | | | |
| B errors | naive / fixed | | | | | | |
| C slow tail | naive / fixed | | | | | | |
| D hung | naive / fixed | | | | | | |

**The outage experiment** (30 min). Start the server with `--latency-ms 20 --outage 5:35 --dedupe`: it returns 503 from second 5 to second 35 after the start. Let 20 threads create a new payment every 100 ms for 45 s. `/stats` contains `per_second`, a list of `[second, requests]`. Compare three clients:

1. three attempts without any wait,
2. backoff with jitter,
3. a **retry budget**: retries are allowed only while a counter has tokens. Each retry takes one token, and each success returns a tenth of a token. During an outage the counter is soon empty and the retries stop.

A **circuit breaker** is the related pattern: after several failures in a row, the client stops calling for some seconds and fails at once. The hub's retry-storm simulator shows the same effect; `tooling/11_scalability.md` §6b explains it.

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Scenario | client | ok | failed | unknown | attempts | `effects` | charges − payments |
|---|---|---|---|---|---|---|---|
| A, 1,000 | naive | 991 | 9 | – | 1,219 | 1,219 | **+219** |
| A, 1,000 | fixed | 1,000 | 0 | 0 | 1,198 | 1,000 | 0 |
| B, 1,000 | naive | 971 | 29 | – | 1,383 | 971 | −29 |
| B, 1,000 | fixed (6 attempts) | 998 | 2 | 0 | 1,440 | 998 | −2 |
| C, 300 | naive | 298 | 2 | – | 390 | 388 | **+88** |
| C, 300 | fixed | 300 | 0 | 0 | 390 | 300 | 0 |
| D, 40 | naive | 0 | 40 | – | 120 | 0 | – |
| D, 40 | fixed (6 attempts) | 0 | 0 | 40 | 240 | 0 | – |

- **A.** The expected number of charges with three attempts is 1 + 0.2 + 0.04 = 1.24 for each payment, so about 240 extra. The 9 payments reported as "failed" are the worst case: they were charged three times.
- **B.** No duplicates, because this server fails *before* the effect. You can't know that about a real acquirer, so the key is still necessary. More attempts help here: three failures in a row happen in 0.3³ = 2.7% of the payments.
- **C.** The server finished the work after the client had stopped waiting. Every timeout that is too short creates a possible duplicate.
- **D.** Nothing was charged, but the client can't know it. "Failed" is a lie here and "unknown" is the honest answer. Resolve it later: ask the acquirer for the status, or send a reversal (a message that cancels the authorization if it exists).

Requests per second during a (shortened) outage. Normal traffic was about 150 per second:

| Client | during the outage | payments that failed |
|---|---|---|
| three attempts, no wait | about 330 | 1,078 |
| backoff with jitter | about 105 | 198 |
| retry budget | about 150 | 1,512 |

The naive client more than doubles the load exactly when the server is weak. The budget keeps the load at the normal level, but more payments fail quickly. Backoff looks best here for a special reason: the 20 threads are busy waiting, so they create fewer new payments. Real customers don't wait for each other. With new payments arriving at a fixed rate, backoff alone still multiplies the load, and you need the budget or the breaker as well.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. As in the table of the Background section. The test is one question: could the server have received the complete request?
2. Read timeout: a little above the measured p99 or p99.9, for example p99 = 2.0 s → 2.5 s. Every normal request that you cut off becomes an unknown outcome. Connect timeout: much shorter, about 1 s or less, because connecting needs only one round trip.
3. Three to five attempts, base 100 ms, cap 2 s, full jitter, and a total deadline that is shorter than the timeout of *your* caller. Otherwise you work for somebody who has already gone.
4. Key + retry, if the acquirer supports keys. If not, ask for the status by your own reference. If that is impossible too, send a reversal and start again.
5. A state of its own, for example `202 Accepted` with status `pending`, and later a webhook or polling. Never "declined": the customer would pay again.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Create the key **outside** the retry loop. A new key for each attempt gives you all the duplicates back.
2. In `httpx`: `ConnectError` and `ConnectTimeout` mean that the request was not sent. `ReadTimeout` and `RemoteProtocolError` mean unknown. Order your `except` clauses from specific to general.
3. `urllib` raises `HTTPError` for 4xx and 5xx, a subclass of `URLError`. A read timeout is a `TimeoutError`, and a refused connection is a `URLError` whose `reason` is a `ConnectionRefusedError`.
4. For time budgets use `time.monotonic()`. It never jumps when the clock of the computer is corrected.
5. The retry budget is shared by all threads, so protect it with a lock.

</details>

**Failure cases to provoke:** the 30 s outage above; a client that creates the key inside the loop (what do `effects` show?); the server stopped completely (`Ctrl-C`), which gives "connection refused".

**Done when**

- [ ] A table: scenario × client version → successes, client-visible failures, server effects, duplicates
- [ ] Your timeout numbers justified from measured latency
- [ ] Requests/s during the outage, before and after the retry budget
- [ ] `evidence.py check` passes

**Say it:** "First I classify: refused is safe to retry, 4xx is final, and a timeout is an unknown outcome. For unknown outcomes I retry with the same idempotency key, with backoff, jitter and a deadline. In my experiment the naive client charged 219 customers too often in 1,000 payments when 20% of the answers were lost. With keys it was zero."

**Feeds the lab:** the pypay acquirer client and proof P5 (unknown outcome).

### P0.3 — HTTP from sockets
- **Type:** build + failure-first · **Time:** 150 min · **Tools:** `hammer.py`, `fault_proxy.py`
- **Question:** "What happens when a request reaches a server? How does a server handle many clients?"
- **Hypothesis to write first:** throughput of a single-threaded blocking server with 50 concurrent clients and 20 ms of work per request.

**Background.** An HTTP server is a program that reads text from a TCP socket and writes text back. Four calls open the door: `socket()` creates the socket, `bind()` reserves the address and port, `listen(backlog)` lets the kernel accept connections into a queue, and `accept()` takes one connection out of this queue. A request looks like this. Each line ends with `\r\n`, and an empty line ends the headers:

```text
GET / HTTP/1.1\r\n
Host: 127.0.0.1:8080\r\n
\r\n
```

TCP delivers a **stream of bytes**, not messages. One `recv()` may return half a request, or two requests at once. You must find the end of each request yourself: the empty line for the headers, and `Content-Length` for the body. (More: `foundations/03_networks_from_scratch.md` §3.4 and §5.)

**Slowloris** is an attack, and also an everyday accident: a client opens a connection and sends its request extremely slowly. A server that waits for it can't serve anybody else.

**Build the wrong way** (30 min). `server_v1.py` (in the folder `p0-3-http/`) listens on port 8080 and handles one client at a time:

```text
create, bind, listen(128)
loop forever:
    accept a connection
    recv until b"\r\n\r\n" has arrived
    parse the request line and the headers
    sleep 0.02 s                                    # stands for the database query
    send "HTTP/1.1 200 OK", Content-Length, Connection: close, empty line, body
    close the connection
```

⚠️ `Connection: close` in the answer is necessary. HTTP/1.1 connections stay open by default. If you close without saying so, `hammer.py` sends its next request into a dead connection and reports `disconnected`. Try it once without the header: about half of the requests fail.

**Break it** (30 min). Run the server in one terminal and these commands in others:

```bash
# 1. many clients
python harness/hammer.py http://127.0.0.1:8080/ -c 50 -n 1000 --timeline

# 2. one slow client: its request needs 5 s to arrive
python harness/fault_proxy.py --listen 18080 --target 127.0.0.1:8080 --latency-ms 5000 &
curl -s -o /dev/null http://127.0.0.1:18080/ &
python harness/hammer.py http://127.0.0.1:8080/ -c 10 -n 100 --timeout 20

# 3. a request that arrives in two parts
python - <<'EOF'
import socket
import time

with socket.create_connection(("127.0.0.1", 8080)) as s:
    s.sendall(b"GET / HTTP/1.1\r\nHost: loc")
    time.sleep(0.5)
    s.sendall(b"alhost\r\n\r\n")
    print(s.recv(4096))
EOF
```

`<<'EOF'` starts a text that ends at the line `EOF`; the shell gives it to Python as the program. The proxy connects to your server at once and forwards the request only after 5 s, so your server waits inside `recv()`. (With `--bandwidth-kbps 1` instead of the latency you get a milder version: curl's small request needs about 0.6 s.)

**Decisions you make live**

1. Concurrency model: thread per connection, thread pool, or `selectors`/asyncio event loop?
2. Timeouts: header read timeout, idle keep-alive timeout, max header size.
3. Keep-alive support and how you know where one request ends (Content-Length).
4. What to do when you're overloaded: queue, reject with 503, or stop accepting?

**Fix and re-measure** (60 min)

- **v2:** a `ThreadPoolExecutor` with 20 workers. The main thread accepts and submits each connection. Each connection has a read timeout of 1 s (`conn.settimeout(1.0)`) and a limit for the header size, for example 16 KB.
- **v3:** one thread with an event loop. Use `asyncio.start_server`, or `selectors` if you want to see the mechanism. Here support keep-alive: after an answer, read the next request from the same connection. Use `asyncio.sleep(0.02)` for the work.

For keep-alive, test two requests in one packet: send `b"GET /a HTTP/1.1\r\nHost: x\r\n\r\nGET /b HTTP/1.1\r\nHost: x\r\n\r\n"` with one `sendall` and expect two answers.

**Record**

| Version | req/s at `-c 50` | p50 | p99 | p99 with one slow client (`-c 10`) |
|---|---|---|---|---|
| v1 one at a time | | | | |
| v2 thread pool, 20 | | | | |
| v3 event loop | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Version | req/s at `-c 50` | p50 | p99 | p99 with one slow client (`-c 10`) |
|---|---|---|---|---|
| v1 one at a time | 45 | 1,132 ms | 1,216 ms | **5,011 ms** |
| v2 thread pool, 20 | 889 | 52 ms | 74 ms | 31 ms |
| v3 event loop | 1,996 | 24 ms | 33 ms | 34 ms |

- **v1:** 1 / 0.020 s = 50 requests per second at most, minus some overhead. A client waits for the 49 others in front of it: 50 × 22 ms ≈ 1.1 s. The server is idle almost all of this time, because sleeping isn't work.
- **v2:** 20 workers / 0.020 s = 1,000 per second at most. With 50 clients and 20 workers, requests still queue, so the p50 is 2.5 times the work time.
- **v3:** all 50 requests wait at the same time in one thread: 50 / 0.025 s = 2,000 per second. This works only because the work is *waiting*. With 20 ms of calculation, v3 would fall back to 50 per second, and it would block every client.
- **The slow client** stops v1 completely for 5 s. In v2 it occupies one of 20 workers, and only until the read timeout. But 20 slow clients would block v2, which is why the timeout is necessary and not a detail. In v3 a waiting connection costs only some memory.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. A bounded pool for blocking code such as a synchronous database driver; an event loop for many connections that mostly wait. A new thread for each connection has no limit, so an attack or a traffic peak exhausts the memory.
2. Header timeout of a few seconds, idle keep-alive timeout from 5 to 75 s, maximum header size 8 to 16 KB. Behind a load balancer, the server's keep-alive timeout must be **longer** than the balancer's. Otherwise the server closes a connection at the moment when the balancer sends a request, and users see random 502 errors.
3. Read the headers up to the empty line, then exactly `Content-Length` bytes. What comes after that belongs to the next request, so keep it in the buffer.
4. A short queue, then `503` with `Retry-After`. A `ThreadPoolExecutor` has an *unlimited* queue inside: under overload every request is accepted, and each waits longer than its client does.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `socket.create_server(("127.0.0.1", 8080), backlog=128)` does create, bind and listen in one call, and it avoids `Address already in use` after a restart.
2. `recv()` returns `b""` when the client has closed the connection. Without this check, your loop runs forever.
3. Keep one buffer for each connection. `buffer.partition(b"\r\n\r\n")` gives you the headers, the separator and the rest.
4. In asyncio, `await reader.readuntil(b"\r\n\r\n")` inside `asyncio.timeout(...)` gives framing and timeout together. The limit for the header size is the `limit` argument of `start_server`.
5. To reject under overload in v2, count the connections in progress with `threading.BoundedSemaphore` and `acquire(blocking=False)`.

</details>

**Done when**

- [ ] v1/v2/v3 table: throughput and p99 at -c 50, and with one slowloris client
- [ ] Your parser survives requests split across reads and two requests in one read
- [ ] `evidence.py check` passes

**Say it:** "The kernel completes the TCP handshake and queues the connection; my server accepts it, reads bytes until the headers end, and answers. One blocking thread gave me 45 requests per second at 20 ms each. A pool of 20 gave 890, an event loop 2,000, because the work was waiting. And one slow client stopped the first version for five seconds, so read timeouts are not optional."

**Feeds the lab:** your answer to "what happens when you type a URL" and the reason uvicorn/gunicorn are configured the way they are in pypay.

---

## Exam gate

To see your state, run `python harness/evidence.py status .` in `practice-lab/`. It lists every evidence file with ✓ or the number of gaps. The 60-second answers belong in the section "Interview answer" of the evidence file first, in your own words, and then you say them aloud without reading.

- [ ] At least 7 of the 11 drills done, each with its number in an evidence file
- [ ] Two practice-day projects pass `python harness/evidence.py check`
- [ ] Your 60-second answers for P0.1 and P0.2 recorded once in the interview simulator
- [ ] Then: `exams/EXAM_foundations.md`
