# Day 7 — RPC and gRPC

> gRPC is a common default for internal service-to-service communication in microservice shops, so expect it. This chapter starts from the idea of a remote call, decodes a protobuf message byte by byte, builds a complete Python service with all four call types, and ends with the decision question: REST, gRPC or GraphQL?

You need HTTP/2 streams (`foundations/03_networks_from_scratch.md` §3.6) and the idea of serialization (`foundations/02_data_representation.md` §5).

---

## 1. What RPC is, and its central tension

### 1.1 The idea

Your checkout service needs data from the user service. With REST you choose a URL, a method and a JSON shape, write a client that builds the request, check the status, and parse the answer. The other team does the same work in mirror image. If they rename a field, you find out in production.

**Remote Procedure Call (RPC): make a network call look like a local function call.**

```python
result = user_service.get_user(user_id=42)      # looks local; crosses the network
```

Behind this line is generated code, called a **stub**. It has the same methods as the remote service. When you call one, it does the following:

```text
your code      stub (client)                    server library        their code
get_user(42) ─▶ arguments -> bytes ──network──▶ bytes -> arguments ─▶ get_user(42)
result       ◀─ bytes -> result    ◀──network── result -> bytes     ◀─ User(...)
```

Turning arguments into bytes is **serialization** (also "marshalling"). Both sides generate their code from one shared description of the service, the **interface definition**. So the types match, and an incompatible use is an error in your editor or type checker, not in production.

### 1.2 What the familiar syntax hides

A local function call either returns or raises. It takes nanoseconds. A remote call has more ways to go wrong:

| | Local call | Remote call |
|---|---|---|
| Duration | About 50 ns | 0.5 ms in one data centre: 10,000 times slower |
| Outcomes | Returns, or raises | Returns, fails, or **you never learn what happened** |
| If the other side crashes | You crash too | You are alive and must decide what to do |
| Repeating it | Harmless to reason about | May charge the customer twice |

The third outcome of the second row is the important one. The request arrived, the work was done, and the answer was lost. The caller sees only a timeout (`foundations/06_distributed_systems.md` §1).

The syntax also invites a specific performance bug. This loop looks innocent:

```python
for order in orders:                                      # 100 orders
    order.customer = user_service.get_user(order.user_id)  # a network round trip each time
```

At 5 ms per call it takes 500 ms, and one call for all users would take about 6 ms. This is the **N+1 problem** known from databases, now across a network.

> 🎯 **The critique that shows maturity — lead with this:**
>
> "RPC's premise is that a remote call should look like a local one, and that's simultaneously its main benefit and its main hazard. It's productive because you get a typed interface and don't hand-roll serialisation. It's dangerous because **local calls don't have partial failure, unbounded latency, or network partitions, and RPC hides all three behind familiar syntax.**
>
> That's the *Fallacies of Distributed Computing* — the network is reliable, latency is zero, bandwidth is infinite, and so on. A developer who forgets they're making a network call writes an N+1 across a service boundary and turns a 5ms page into 5 seconds.
>
> **So the practice I'd insist on is that every RPC has an explicit deadline and a retry policy, and that the interface is designed for batching.** A method that fetches one user invites a loop; a method that fetches a list of users doesn't."

The **Fallacies of Distributed Computing** are eight false assumptions, collected at Sun Microsystems in the 1990s: the network is reliable; latency is zero; bandwidth is infinite; the network is secure; the topology does not change; there is one administrator; transport cost is zero; the network is homogeneous.

---

## 2. gRPC

**Google's RPC framework, open source since 2015: Protocol Buffers for serialisation, HTTP/2 for transport, code generation for clients and servers.**

### 2.1 Protocol Buffers: the contract file

**Protocol Buffers** (protobuf) is a schema language plus a binary format. You describe messages and services in a `.proto` file:

```protobuf
syntax = "proto3";
package payments.v1;

service PaymentService {
  rpc Authorize(AuthorizeRequest) returns (AuthorizeResponse);
  rpc StreamEvents(StreamRequest) returns (stream PaymentEvent);
}

message AuthorizeRequest {
  string merchant_id = 1;            // ← field NUMBERS are the wire contract
  Money amount = 2;
  string idempotency_key = 3;
}

message Money {
  int64 amount_minor = 1;            // cents — never a float for money
  string currency = 2;               // ISO 4217
}
```

- `syntax = "proto3"` selects the language version. (Newer files may say `edition = "2023";` or later instead. "Editions" replace the proto2/proto3 split. The binary format is the same.)
- `package payments.v1` is the namespace. The version in the name lets you publish an incompatible `payments.v2` *next to* the old one.
- A `message` is a record with typed fields. `string merchant_id = 1` does **not** assign a value. The 1 is the **field number**.
- A `service` lists the methods. Each takes exactly one message and returns one, or a `stream` of them.

A compiler, `protoc`, reads this file and writes classes and stubs for Python, Go, Java and others.

### 2.2 The wire format, decoded by hand

What does this message look like as bytes?

```text
AuthorizeRequest(merchant_id="m1", amount=Money(amount_minor=4250, currency="CHF"), idempotency_key="k-42")
```

It is 20 bytes. The same data as compact JSON is 93.

```text
0a 02 6d 31 12 08 08 9a 21 12 03 43 48 46 1a 04 6b 2d 34 32
```

Two rules are enough to read it.

**Rule 1: varints.** Integers are written in groups of 7 bits, the lowest group first. The top bit of each byte says "another byte follows". So small numbers need one byte. The number 4250:

```text
4250 in binary              = 100001 0011010         (split into groups of 7 bits)
lowest group  0011010, more follows -> 1 0011010  = 9a
next group    0100001, last         -> 0 0100001  = 21
bytes on the wire: 9a 21
```

**Rule 2: every field starts with a tag.** The tag is a varint with the value `(field_number << 3) | wire_type`: the field number, moved three bits to the left, with the wire type in the free bits. The **wire type** tells the reader how long the value is:

| Wire type | Value | Used for |
|---|---|---|
| 0 | A varint | `int32`, `int64`, `bool`, enums |
| 1 | 8 bytes | `double`, `fixed64` |
| 2 | A length (varint), then that many bytes | `string`, `bytes`, nested messages, packed lists |
| 5 | 4 bytes | `float`, `fixed32` |

Now read the message:

```text
0a                 tag: 0x0a = 1 010 -> field 1, wire type 2
02 6d 31           length 2: "m1"
12                 tag: 0x12 = 10 010 -> field 2, wire type 2
08                 length 8: the nested Money message
   08              tag: field 1, wire type 0
   9a 21           varint 4250
   12              tag: field 2, wire type 2
   03 43 48 46     length 3: "CHF"
1a                 tag: 0x1a = 11 010 -> field 3, wire type 2
04 6b 2d 34 32     length 4: "k-42"
```

**There is not a single field name in there.** The reader needs the `.proto` file to know that field 1 is `merchant_id`. A small decoder without any schema shows how much one can see from outside:

```python
"""wire.py: read a protobuf message without its schema (standard library only)."""


def read_varint(data: bytes, pos: int) -> tuple[int, int]:
    value = shift = 0
    while True:
        byte = data[pos]
        pos += 1
        value |= (byte & 0x7F) << shift          # 7 bits of the number, lowest group first
        if not byte & 0x80:                      # top bit 0: this was the last byte
            return value, pos
        shift += 7


def dump(data: bytes) -> None:
    pos = 0
    while pos < len(data):
        start = pos
        tag, pos = read_varint(data, pos)
        number, wire_type = tag >> 3, tag & 0b111
        if wire_type == 0:                       # varint
            value, pos = read_varint(data, pos)
        elif wire_type == 2:                     # length, then that many bytes
            length, pos = read_varint(data, pos)
            value, pos = data[pos:pos + length], pos + length
        else:
            raise ValueError(f"wire type {wire_type} is not handled here")
        print(f"{data[start:pos].hex(' '):36} field {number}, wire type {wire_type}: {value!r}")


message = bytes.fromhex("0a 02 6d 31 12 08 08 9a 21 12 03 43 48 46 1a 04 6b 2d 34 32")
dump(message)
print("inside field 2:")
dump(message[6:14])
```

Output:

```text
0a 02 6d 31                          field 1, wire type 2: b'm1'
12 08 08 9a 21 12 03 43 48 46        field 2, wire type 2: b'\x08\x9a!\x12\x03CHF'
1a 04 6b 2d 34 32                    field 3, wire type 2: b'k-42'
inside field 2:
08 9a 21                             field 1, wire type 0: 4250
12 03 43 48 46                       field 2, wire type 2: b'CHF'
```

A decoder can **skip a field it does not know**, because the wire type tells it how many bytes to jump over. This is the reason why old programs can read new messages.

> **A detail that shows you've read the encoding spec:** each field is prefixed by a varint key of `(field_number << 3) | wire_type`. **Field numbers 1–15 fit that key in a single byte; 16 and above need two.** So the convention is to **reserve 1–15 for the fields that appear most frequently** — in a repeated message that's a real size difference.

You can check it: field 1 as a varint gives `1 << 3 | 0 = 8`, one byte `08`. Field 16 gives `16 << 3 = 128`, which no longer fits into 7 bits, so it is `80 01`.

One surprise: a negative `int32` or `int64` always takes 10 bytes, because the sign fills all the high bits. If a field is often negative, declare it `sint32` or `sint64`, which use a compact encoding for negative numbers.

### 2.3 Protobuf against JSON, measured

| | Protobuf | JSON |
|---|---|---|
| Encoding | **Binary, field numbers not names** | Text, keys repeated per message |
| Size | Smaller, often 2–5× without compression | Verbose |
| Speed | **Faster**: no text scanning | Slower |
| Schema | **Mandatory, generates types** | Optional (JSON Schema, OpenAPI) |
| Human-readable | ❌ | ✅ |

For a list of 100 payments with 7 fields each, measured with Python 3.10 and the C-based `protobuf` library:

```text
                 protobuf     JSON (compact)
size             5,100 bytes  17,764 bytes     3.5 x smaller
size with gzip     887 bytes     995 bytes     almost equal
encode           0.006 ms     0.098 ms
decode           0.008 ms     0.068 ms
```

Read these numbers honestly. The library also postpones part of the decoding until you read a field. Protobuf is about 10 times faster here, but the difference is a tenth of a millisecond, and one database query takes more. The size advantage nearly disappears if you compress anyway, because gzip removes the repeated keys. **For most Python services the contract is the main benefit, and speed is the second.** Speed matters with very many small messages or very large ones.

### 2.4 Changing the contract without breaking anyone

You deploy the server and the clients at different times, so old and new versions of the `.proto` file always talk to each other. Two directions matter:

- **Backward compatible:** new code can read old messages. A field that did not exist yet has its default value (`""`, `0`, `false`, empty list).
- **Forward compatible:** old code can read new messages. It skips the numbers it does not know.

> **The field-number point is the one to make:** "The wire format encodes *field numbers*, not names, which is why protobuf is compact and why the numbers are the actual contract. **You can rename a field freely — the wire is unaffected. You can never reuse a field number**, because an old client will misinterpret new data as the old field. That's what `reserved 3;` is for. Understanding that is understanding protobuf's whole compatibility model."

Why is reuse so dangerous? Suppose field 4 was `int64 discount_minor`. You delete it, and months later someone adds `int64 tip_minor = 4`. An old service receives a tip of 500 and *subtracts* it as a discount. Both are varints, so there is no error anywhere. The money is wrong. `reserved` makes the compiler reject this:

```protobuf
message AuthorizeRequest {
  reserved 4;
  reserved "discount_minor";
  string merchant_id = 1;
  Money amount = 2;
  string idempotency_key = 3;
  int64 tip_minor = 5;
}
```

**Compatibility rules — know these cold:**

- ✅ **Add** a field with a new number.
- ✅ **Rename** a field: names aren't on the binary wire. (But they *are* in protobuf's JSON format and in your source code, so callers must still adapt.)
- ✅ **Remove** a field — but **`reserved` its number and name**.
- ❌ **Reuse or change a number.**
- ❌ **Change a field's type.** A few changes are readable on the wire (`int32` → `int64`), but the old side cuts off large values. Treat it as forbidden: add a new field instead.
- 🔁 **Test both directions** — old reader/new message and new reader/old message. Also check services in the middle: they must **preserve unknown fields** when they pass a message on. The official libraries do. Code that copies known fields one by one into a new message loses them.
- ⚠️ **The wire is not the meaning.** Changing `amount_minor` from cents to units of 1/1000 breaks everybody, and no tool notices.

Tools such as `buf breaking` compare the new `.proto` files with the previous version in CI and fail the build on an incompatible change.

### 2.5 Zero or absent?

In proto3 a plain scalar field (number, string, bool) **is not sent if it has its default value**. A tip of `0` and "nobody asked about a tip" are the same empty bytes. The reader sees `0` in both cases. This bites people constantly.

Mark the field `optional`, and the library tracks whether it was set:

```protobuf
message Receipt {
  int64 tip_plain = 1;
  optional int64 tip_minor = 2;
}
```

With both fields set to 0, the bytes are only `10 00`: field 2 with value 0. Field 1 is missing. In Python, `receipt.HasField("tip_minor")` is `True` if it was set, even to 0, and `False` if it was not. For the plain field `HasField` raises an error, because there is nothing to know.

Fields whose type is a message (such as `Money amount`) always know whether they were set. Older APIs use this and wrap numbers in small messages such as `google.protobuf.Int32Value`. In new files, use `optional`.

The same thinking applies to enums: the first value must be 0, and it is what readers see for "not set". Name it `PAYMENT_STATUS_UNSPECIFIED` and never give it a business meaning.

There are also **no required fields** in proto3. The server must check for missing values itself, as `Authorize` does in §4.

### 2.6 What a call looks like on HTTP/2

An HTTP/2 connection carries many independent **streams**, each one with header frames and data frames. **Each gRPC call is one stream.**

```text
client -> server
  HEADERS   :method = POST
            :path = /payments.v1.PaymentService/Authorize
            content-type = application/grpc
            grpc-timeout = 2S                         (2 seconds left)
            authorization = Bearer ...
  DATA      00 | 00 00 00 14 | 20 bytes of protobuf
            not compressed | length 20 | message

server -> client
  HEADERS   :status = 200
            content-type = application/grpc
  DATA      00 | 00 00 00 .. | the response message
  HEADERS   grpc-status = 0                         <- "trailers": headers after the body
```

Three things follow from this picture:

1. Each message has a 5-byte prefix with its length. So one stream can carry *many* messages, and streaming calls (§2.7) need no extra protocol.
2. **The real result is `grpc-status` in the trailers**, at the end, because a stream can fail halfway. The HTTP status is 200 even when the call failed. A monitoring tool that counts only HTTP 5xx shows a healthy service while every call fails.
3. **Browsers can't speak gRPC natively.** JavaScript in a page has no access to HTTP/2 frames and trailers. *gRPC-Web* is a variant that puts the trailers into the body. A proxy such as Envoy translates between it and real gRPC.

### 2.7 The four call types

| Type | Signature | Use |
|---|---|---|
| **Unary** | `rpc Get(Req) returns (Res)` | Normal request/response |
| **Server streaming** | `returns (stream Res)` | Push a feed, send a large result in pieces, tail events |
| **Client streaming** | `(stream Req) returns (Res)` | Upload chunks, batch ingest |
| **Bidirectional** | `(stream Req) returns (stream Res)` | Chat, live sync — **independent streams, not lockstep** |

```text
unary              client ──▶ server       server streaming   client ──▶      server
                   client ◀── server                          client ◀── ◀── ◀── server

client streaming   client ──▶ ──▶ ──▶ server    bidirectional      client ──▶    ──▶ ──▶ server
                   client ◀──          server                      client ◀── ◀──   ◀──  server
```

Within one stream, messages arrive in order. "Not lockstep" means that the server may answer three requests with one message, or send something without being asked.

Streams have flow control: if the reader is slow, HTTP/2 stops the writer. That is backpressure, and you get it for free.

Streams also have costs. A stream stays on one server for its whole life, so a deploy cuts it, and the client must reconnect and continue from a known position (a sequence number, as in `tooling/04_websockets.md` §5.5). A stream that has started delivering messages is not retried automatically. **Use unary calls by default**, and streams when the data is really a stream or too large for one message. The default limit for one received message is 4 MB.

> "Bidirectional streaming is the one people underuse. Both sides read and write independently over one HTTP/2 stream, so it's a genuine alternative to WebSockets for service-to-service real-time — with the advantage of a typed schema and generated clients. The reason you don't use it browser-to-server is that **browsers can't speak raw gRPC**, because they can't control HTTP/2 frames — which is what gRPC-Web and a proxy like Envoy exist to solve."

### 2.8 Deadlines, cancellation, metadata

**By default a gRPC call waits for ever.** So always set a limit. In Python it is the `timeout` argument, in seconds:

```python
response = stub.Authorize(request, timeout=2.0)
```

A *timeout* is a duration ("2 seconds"). A *deadline* is a point in time ("until 13:00:02"). gRPC converts one into the other and sends the **remaining time** in the `grpc-timeout` header. It sends a duration because the clocks of two machines never agree exactly.

What this gives you is **deadline propagation**: each service in a chain knows how much time is left.

```text
           budget 2.0 s
gateway ───────────────▶ payments (works 0.6 s)
                             └── 1.4 s left ───▶ risk (works 0.5 s)
                                                    └── 0.9 s left ───▶ database
```

Compare this with fixed timeouts of 2 seconds on every hop. The user's request dies after 2 seconds, but the risk service may start its work at 1.9 seconds and continue until 3.9. Under overload, the system spends its capacity on answers nobody waits for.

⚠️ **How automatic is it?** The time always reaches the *next* server. Whether that server passes the rest on to *its* calls depends on the language. In Java and Go it happens by default, because the context is handed on. **In Python you do it yourself:**

```python
def Authorize(self, request: pb.AuthorizeRequest, context: grpc.ServicerContext) -> pb.AuthorizeResponse:
    remaining = context.time_remaining()                      # seconds, or None without a deadline
    budget = 1.0 if remaining is None else min(1.0, remaining - 0.05)
    score = self.risk_stub.Score(risk_request, timeout=budget)   # the next service in the chain
    ...
```

The 0.05 keeps some time to send your own answer.

When the deadline passes, two things happen. The client gets the status `DEADLINE_EXCEEDED`. On the server, the call is marked as cancelled. But **Python does not stop a running handler function.** Long work must check `context.is_active()` and return by itself. The same happens when the client cancels or its connection breaks.

> 🎯 **"The feature I'd single out is deadline propagation.** When service A calls B with a 2-second deadline and B calls C, the remaining budget travels with the call — so C knows it has, say, 1.4 seconds left and can abandon work that will be thrown away anyway. Go and Java do that automatically; in Python I pass `time_remaining()` on. **That's a genuine improvement over HTTP, where each hop typically has its own independent timeout and a deep call chain can exceed the caller's patience by a large multiple.** It's the difference between a timeout that stops work and a timeout that just stops *waiting* for work."

**Metadata** is the header equivalent: key/value pairs sent with a call, for things that do not belong to the business message, such as `authorization` or `traceparent` (the trace id for observability, `tooling/10_observability.md`). The client passes `metadata=(("authorization", "Bearer …"),)`, and the server reads `context.invocation_metadata()`.

**Interceptors** are gRPC's middleware: one function around every call, for authentication, logging, tracing and metrics. §4.5 has one.

### 2.9 Status codes and what to do with them

gRPC has 17 codes. These are the ones you use:

| Code | Meaning | Similar HTTP | Retry? |
|---|---|---|---|
| `OK` | Success | 200 | – |
| `INVALID_ARGUMENT` | The request is wrong, whatever the state of the system | 400 | No |
| `UNAUTHENTICATED` | I don't know who you are | 401 | Only with new credentials |
| `PERMISSION_DENIED` | I know you, and you may not | 403 | No |
| `NOT_FOUND` / `ALREADY_EXISTS` | Entity missing / already there | 404 / 409 | No |
| `FAILED_PRECONDITION` | The system is in the wrong state: refund of a payment that was never captured | 400 or 409 | **No**, until someone changes the state |
| `ABORTED` | Conflict with a concurrent change | 409 | **At a higher level**: read again, decide again, write again |
| `RESOURCE_EXHAUSTED` | Quota or rate limit | 429 | Later, slowly |
| `UNAVAILABLE` | The server cannot be reached or is restarting | 503 | **Yes, with backoff** |
| `DEADLINE_EXCEEDED` | Time is over. **The work may be done or not** | 504 | Only if idempotent |
| `INTERNAL` / `UNKNOWN` | Bug / unhandled exception in the handler | 500 | Usually no |
| `UNIMPLEMENTED` | The server does not have this method (older version?) | 501 | No |

**The distinction worth knowing:** `UNAVAILABLE` is retryable, `FAILED_PRECONDITION` is not, and `ABORTED` means retry at a higher level. A client can decide mechanically from the code. HTTP has similar codes, but services use them less consistently.

⚠️ Even `UNAVAILABLE` does not prove that nothing happened: the connection may have broken after the server did the work. **Automatic retries of a call that changes something need an idempotency key.**

A declined card is **not** an error status. The call worked, and the bank said no. That is a normal response with `approved = false`. Use statuses for failures of the call, and messages for business results.

### 2.10 The section in one minute

gRPC = **protobuf + HTTP/2 + generated code**. On the wire each field is a tag `(number << 3) | wire_type` plus a value; names are not sent. So numbers are the contract: add new ones, never reuse, `reserve` the deleted ones. Plain proto3 scalars cannot tell 0 from absent; `optional` can. One call is one HTTP/2 stream; the status is in the trailers, so browsers need gRPC-Web. Four call types; unary is the default. **Always set a deadline**, pass the rest on, and remember that `DEADLINE_EXCEEDED` does not mean "not done".

---

## 3. 🎯 REST vs gRPC vs GraphQL — the decision question

### 3.1 GraphQL in five minutes

You know REST, and §2 covered gRPC. GraphQL solves a different problem. A mobile app needs a payment's amount and the merchant's name. The web page needs 30 fields and the last 10 events. With REST you either return everything to everyone, or build one endpoint per screen.

With **GraphQL** the server publishes a typed schema, and **the client writes a query that names exactly the fields it wants**. There is one URL, usually `POST /graphql`:

```graphql
query {
  payments(last: 50) {
    amountMinor
    merchant { name }
  }
}
```

The answer is JSON with the same shape. On the server, each field is filled by a function called a **resolver**. That flexibility creates the three classic problems:

- **N+1 resolvers.** The `merchant` resolver runs once per payment. 50 payments mean 1 query for the list plus 50 for the merchants. The solution is **DataLoader** batching: the resolvers only register the ids they need, and one tick later a single query `WHERE id = ANY(…)` loads them all.
- **Unbounded query cost.** A client can ask for payments → merchant → payments → merchant, ten levels deep. You need limits on depth and cost, or an allow-list of known queries.
- **HTTP caching.** Caches use the URL and the method. A `POST` to one URL is not cacheable. (*Persisted queries* help: the client sends a `GET` with the hash of a registered query.) Errors also arrive with status 200 in the body, so monitoring needs extra work.

### 3.2 The comparison

| | **REST/JSON** | **gRPC** | **GraphQL** |
|---|---|---|---|
| Best for | **Public APIs**, browser clients | **Internal service-to-service** | **Varied client data needs** |
| Schema | Optional (OpenAPI) | **Mandatory** | **Mandatory** |
| Payload | Text | **Binary** | Text |
| Browser | ✅ native | ❌ needs gRPC-Web + proxy | ✅ |
| Streaming | SSE/WebSocket added separately | **First-class, four modes** | Subscriptions (usually over WebSocket) |
| Caching | **HTTP caching works** | Manual | **Hard** — POST to one endpoint |
| Deadlines, status codes | By convention | **Built in** | By convention |
| Tooling | curl, Postman, everything | grpcurl, needs the schema | GraphiQL |
| Main risk | Under-specified contracts | Hard to inspect, browser gap | **N+1 resolvers**, query cost |

> **The answer:**
>
> "**Public API → REST.** Every client can consume it, HTTP caching works, and you can debug it with curl. The ubiquity is the feature.
>
> **Internal service-to-service → gRPC.** The schema is mandatory and generates both sides, so contract drift is a build error rather than a production incident. It's faster on the wire, and deadlines and first-class streaming are real operational advantages. The costs are that you can't simply curl it, and browsers need a proxy.
>
> **GraphQL when clients genuinely have divergent data needs** — a mobile app wanting a thin slice and a web app wanting a fat one, without maintaining two endpoints. The costs are real though: N+1 resolver explosions unless you use DataLoader batching, HTTP caching mostly doesn't work because everything is a POST to one URL, and you need query depth and cost limiting or you've built a DoS endpoint.
>
> **The pattern I'd actually reach for is REST at the edge, gRPC internally** — a public REST/OpenAPI surface, with the services behind it talking gRPC. You get browser compatibility and cacheability where it matters and typed efficiency where it matters."

### 3.3 When gRPC is not worth it

Say this too. For three Python services and one team, FastAPI with OpenAPI and a generated client gives you most of the typed contract, with tools everybody knows. gRPC adds a code generation step, a binary protocol that is harder to inspect, and load-balancing questions (§4.6). It pays off with many services, several languages, high call rates, or real streaming needs. And if the caller does not need an answer now, neither is right: publish an event to a queue (`week4_architecture/02_pubsub_messaging.md`).

---

## 4. Python implementation

A complete project with all four call types. §5 lists the commands; here is the code and what it does.

### 4.1 The contract

Save as `payments/v1/payments.proto`. The folder must match the package name, because the generated Python code imports itself by that path.

```protobuf
syntax = "proto3";
package payments.v1;

service PaymentService {
  rpc Authorize(AuthorizeRequest) returns (AuthorizeResponse);
  rpc StreamEvents(StreamRequest) returns (stream PaymentEvent);
  rpc ImportCaptures(stream CaptureRequest) returns (ImportSummary);
  rpc TerminalSession(stream TerminalMessage) returns (stream TerminalCommand);
}

message Money {
  int64 amount_minor = 1;
  string currency = 2;
}

message AuthorizeRequest {
  string merchant_id = 1;
  Money amount = 2;
  string idempotency_key = 3;
}

message AuthorizeResponse {
  string payment_id = 1;
  bool approved = 2;
}

message StreamRequest { string payment_id = 1; }

message PaymentEvent {
  int64 sequence = 1;
  string payment_id = 2;
  string name = 3;
}

message CaptureRequest {
  string payment_id = 1;
  int64 amount_minor = 2;
}

message ImportSummary {
  int64 count = 1;
  int64 total_minor = 2;
}

message TerminalMessage { string text = 1; }
message TerminalCommand { string text = 1; }
```

The generator writes `payments_pb2.py` (the message classes), `payments_pb2.pyi` (their types, for your editor and mypy) and `payments_pb2_grpc.py` (the client stub and the server base class). Never edit them.

### 4.2 The server

```python
"""server.py: all four call types."""
import threading
import time
from collections.abc import Iterator
from concurrent import futures

import grpc
from grpc_reflection.v1alpha import reflection

from payments.v1 import payments_pb2 as pb
from payments.v1 import payments_pb2_grpc as rpc


class PaymentService(rpc.PaymentServiceServicer):
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._by_key: dict[str, pb.AuthorizeResponse] = {}   # a database table in real life

    def Authorize(self, request: pb.AuthorizeRequest, context: grpc.ServicerContext) -> pb.AuthorizeResponse:
        if not request.idempotency_key:
            context.abort(grpc.StatusCode.INVALID_ARGUMENT, "idempotency_key required")
        remaining = context.time_remaining()
        if remaining is not None and remaining < 0.1:
            context.abort(grpc.StatusCode.DEADLINE_EXCEEDED, "not enough time left to call the bank")
        if request.merchant_id == "slow":
            time.sleep(0.5)                                  # pretend the bank is slow today
        with self._lock:
            response = self._by_key.get(request.idempotency_key)
            if response is None:
                response = pb.AuthorizeResponse(
                    payment_id=f"p_{len(self._by_key) + 1}",
                    approved=request.amount.amount_minor <= 100_000,
                )
                self._by_key[request.idempotency_key] = response
        print("authorized", response.payment_id, "| caller still waiting:", context.is_active())
        return response

    def StreamEvents(self, request: pb.StreamRequest, context: grpc.ServicerContext) -> Iterator[pb.PaymentEvent]:
        for number, name in enumerate(("AUTHORIZED", "CAPTURED", "SETTLED"), start=1):
            if not context.is_active():                      # the client hung up: stop working
                return
            yield pb.PaymentEvent(sequence=number, payment_id=request.payment_id, name=name)
            time.sleep(0.2)

    def ImportCaptures(self, request_iterator: Iterator[pb.CaptureRequest],
                       context: grpc.ServicerContext) -> pb.ImportSummary:
        count = total = 0
        for capture in request_iterator:                     # one message at a time, never all in memory
            count += 1
            total += capture.amount_minor
        return pb.ImportSummary(count=count, total_minor=total)

    def TerminalSession(self, request_iterator: Iterator[pb.TerminalMessage],
                        context: grpc.ServicerContext) -> Iterator[pb.TerminalCommand]:
        yield pb.TerminalCommand(text="welcome")             # before the client has said anything
        for message in request_iterator:
            if message.text.startswith("battery"):
                continue                                     # no answer needed
            yield pb.TerminalCommand(text=f"ack {message.text}")


def main() -> None:
    server = grpc.server(futures.ThreadPoolExecutor(max_workers=10))
    rpc.add_PaymentServiceServicer_to_server(PaymentService(), server)
    name = pb.DESCRIPTOR.services_by_name["PaymentService"].full_name
    reflection.enable_server_reflection((name, reflection.SERVICE_NAME), server)
    server.add_insecure_port("127.0.0.1:50051")              # production: add_secure_port with TLS
    server.start()
    print("listening on 50051")
    server.wait_for_termination()


if __name__ == "__main__":
    main()
```

What to notice:

- You inherit from the generated `PaymentServiceServicer` and implement one method per `rpc`.
- **The four types look like normal Python.** A streaming response is a generator (`yield`). A streaming request is an iterator that you loop over. The loop waits for the next message and ends when the client has finished.
- `context` is the call itself: the remaining time, whether the client is still there, metadata, and `abort`. **`context.abort(code, text)` raises an exception**, so nothing after it runs.
- `ImportCaptures` handles a million captures with constant memory, because it never collects them.
- `TerminalSession` sends `welcome` before the client has said anything and answers only some messages. That is "not lockstep".
- **Reflection** lets tools ask the server for its schema at runtime. Without it, `grpcurl` in §5 needs the `.proto` file. Many teams switch it off in production.
- `_by_key` stands for a database table with a unique key. In memory it is lost at a restart and not shared between instances.

⚠️ **Streams occupy threads.** `ThreadPoolExecutor(max_workers=10)` means that at most 10 calls run at once, and a streaming call holds its thread until it ends. Ten clients that watch `StreamEvents` for an hour block the whole server, and every `Authorize` waits until its deadline. For many long streams, use the asyncio version, where a waiting stream costs no thread:

```python
import grpc

from payments.v1 import payments_pb2_grpc as rpc


async def serve(servicer: rpc.PaymentServiceServicer) -> None:
    server = grpc.aio.server()
    rpc.add_PaymentServiceServicer_to_server(servicer, server)
    server.add_insecure_port("127.0.0.1:50051")
    await server.start()
    await server.wait_for_termination()
```

The handlers are then `async def`, use `await asyncio.sleep(…)` and `async for`, and must never call blocking code (`week2_python/02_asyncio.md`).

### 4.3 The client

```python
"""client.py: one call of each type, with deadlines, retries and error handling."""
import json
from collections.abc import Iterator

import grpc

from payments.v1 import payments_pb2 as pb
from payments.v1 import payments_pb2_grpc as rpc

SERVICE_CONFIG = json.dumps({"methodConfig": [{
    "name": [{"service": "payments.v1.PaymentService", "method": "Authorize"}],
    "retryPolicy": {
        "maxAttempts": 4,
        "initialBackoff": "0.1s", "maxBackoff": "1s", "backoffMultiplier": 2,
        "retryableStatusCodes": ["UNAVAILABLE"],
    },
}]})


def authorize(stub: rpc.PaymentServiceStub, merchant: str, key: str, timeout: float) -> None:
    request = pb.AuthorizeRequest(
        merchant_id=merchant,
        amount=pb.Money(amount_minor=4250, currency="CHF"),
        idempotency_key=key,
    )
    try:
        response = stub.Authorize(request, timeout=timeout)
        print("unary:", response.payment_id, "approved" if response.approved else "declined")
    except grpc.RpcError as error:
        print("unary failed:", error.code().name, "|", error.details())


def captures() -> Iterator[pb.CaptureRequest]:
    for n in range(1, 1_001):
        yield pb.CaptureRequest(payment_id=f"p_{n}", amount_minor=100)


def terminal_messages() -> Iterator[pb.TerminalMessage]:
    for text in ("battery 80", "receipt printed", "battery 79", "drawer opened"):
        yield pb.TerminalMessage(text=text)


def main() -> None:
    options = [("grpc.service_config", SERVICE_CONFIG)]
    with grpc.insecure_channel("localhost:50051", options=options) as channel:
        stub = rpc.PaymentServiceStub(channel)

        authorize(stub, "m1", "k-1", timeout=2.0)
        authorize(stub, "m1", "k-1", timeout=2.0)            # same key: same payment
        authorize(stub, "m1", "", timeout=2.0)
        authorize(stub, "slow", "k-2", timeout=0.2)
        authorize(stub, "m1", "k-2", timeout=2.0)            # what happened to k-2?

        for event in stub.StreamEvents(pb.StreamRequest(payment_id="p_1"), timeout=5.0):
            print("server stream:", event.sequence, event.name)

        summary = stub.ImportCaptures(captures(), timeout=10.0)
        print("client stream:", summary.count, "captures,", summary.total_minor, "minor units")

        for command in stub.TerminalSession(terminal_messages(), timeout=10.0):
            print("both ways:", command.text)


if __name__ == "__main__":
    main()
```

What to notice:

- A **channel** is the long-lived connection (or several) to a service. Creating one costs a TCP and TLS handshake. **Create it once per process and share it**; it is thread-safe. One channel per call is the most common gRPC performance mistake.
- Every call has a `timeout`. For the streams it covers the *whole* stream, not one message.
- Errors arrive as `grpc.RpcError`, with `code()` and `details()`.

### 4.4 The output, and what happened to `k-2`

Client:

```text
unary: p_1 approved
unary: p_1 approved
unary failed: INVALID_ARGUMENT | idempotency_key required
unary failed: DEADLINE_EXCEEDED | Deadline Exceeded
unary: p_2 approved
server stream: 1 AUTHORIZED
server stream: 2 CAPTURED
server stream: 3 SETTLED
client stream: 1000 captures, 100000 minor units
both ways: welcome
both ways: ack receipt printed
both ways: ack drawer opened
```

Server:

```text
listening on 50051
authorized p_1 | caller still waiting: True
authorized p_1 | caller still waiting: True
authorized p_2 | caller still waiting: True
authorized p_2 | caller still waiting: False
```

(Expected output. The order of the lines may differ slightly.)

The first two calls have the same idempotency key and return the same payment. The fourth call had 0.2 seconds, and the handler needed 0.5. The client got `DEADLINE_EXCEEDED`. **But look at the last server line: the handler finished and authorized the payment, although nobody was waiting.** The client then asked again with the same key `k-2` and got `p_2`, one payment and not two.

> ⚠️ **This is important and worth saying in an interview: a `DEADLINE_EXCEEDED` on the client does not mean the server didn't do the work. Retrying without an idempotency key can double-charge. Same lesson as HTTP POST and MQTT QoS 1 — the transport can't save you.**

### 4.5 Retries and interceptors

`SERVICE_CONFIG` in the client is a JSON document that tells the gRPC library how to retry:

- `name`: for which service and method. Only `Authorize` is listed, because it is safe to repeat: it has an idempotency key.
- `maxAttempts: 4`: the first try plus three retries. The library allows 5 at most.
- `initialBackoff`, `backoffMultiplier`, `maxBackoff`: wait about 0.1 s, 0.2 s, 0.4 s. The library adds ±20 % jitter.
- `retryableStatusCodes`: only `UNAVAILABLE`. Do not add `DEADLINE_EXCEEDED`: the deadline covers all attempts together, so no time is left. Be careful with `RESOURCE_EXHAUSTED`: the server is asking for *less* traffic.

If every layer retries four times, three layers make up to 4 × 4 × 4 = 64 calls out of one. Retry in one layer only.

An **interceptor** wraps every call on the server. This one logs method, status and duration of unary calls:

```python
import time
from collections.abc import Callable
from typing import Any

import grpc


class TimingInterceptor(grpc.ServerInterceptor):
    def intercept_service(
        self,
        continuation: Callable[[grpc.HandlerCallDetails], grpc.RpcMethodHandler | None],
        details: grpc.HandlerCallDetails,
    ) -> grpc.RpcMethodHandler | None:
        handler = continuation(details)                      # finds the method, e.g. Authorize
        if handler is None or handler.unary_unary is None:
            return handler                                   # unknown method, or a streaming one
        inner = handler.unary_unary

        def timed(request: Any, context: grpc.ServicerContext) -> Any:
            started = time.perf_counter()
            outcome = "UNKNOWN"                              # an unhandled exception becomes UNKNOWN
            try:
                response = inner(request, context)
                outcome = "OK"
                return response
            finally:
                name = context.code().name if context.code() else outcome
                print(f"{details.method} {name} {(time.perf_counter() - started) * 1000:.1f} ms")

        return grpc.unary_unary_rpc_method_handler(
            timed,
            request_deserializer=handler.request_deserializer,
            response_serializer=handler.response_serializer,
        )
```

Activate it with `grpc.server(pool, interceptors=(TimingInterceptor(),))`. Example line: `/payments.v1.PaymentService/Authorize INVALID_ARGUMENT 0.1 ms`. For real systems, the OpenTelemetry package for gRPC provides interceptors for traces and metrics.

### 4.6 Load balancing gotcha

You run three server instances behind a normal TCP load balancer. One instance is at 95 % CPU and two are idle. Why?

**An L4 load balancer** works at the TCP level ("layer 4"). It chooses a server when a *connection* opens. HTTP/1.1 clients open many connections, so the traffic spreads. A gRPC client opens **one HTTP/2 connection, keeps it for hours, and sends all calls over it.** So all its calls go to one server. New instances after a scale-up receive nothing, because no new connections are opened.

```text
L4:  client ══ one connection, 1,000 calls/s ══▶ LB ══▶ server 1    (servers 2 and 3 are idle)
L7:  client ══ one connection ══▶ Envoy ──call──▶ server 1
                                        ──call──▶ server 2
                                        ──call──▶ server 3
```

In Kubernetes, a normal `Service` balances connections, so it has the same problem. The solutions:

| Solution | How |
|---|---|
| **L7 proxy** | Envoy, or an AWS ALB with gRPC enabled. It understands HTTP/2 and distributes single calls |
| **Client-side balancing** | The client gets *all* server addresses from DNS and rotates. Target `dns:///payments:50051` and `{"loadBalancingConfig": [{"round_robin": {}}]}` in the service config. In Kubernetes this needs a *headless* Service, whose DNS name returns all pod addresses. The default policy, `pick_first`, uses only one |
| **Service mesh** | A proxy next to every pod (Istio, Linkerd) does the L7 balancing without code changes |
| **Limit the connection age** | The server option `grpc.max_connection_age_ms` makes clients reconnect now and then. A helper, not a full solution |

**This is a classic production surprise and a strong thing to know.** A related one for long streams: ALB closes a stream that is silent for 60 seconds, and HTTP/2 PING frames do not count as traffic there. Send a small heartbeat *message*.

### 4.7 For production

- **TLS**: `add_secure_port` with server credentials, and `grpc.secure_channel` in the client. Between services, often mutual TLS.
- **Health checks**: gRPC defines a standard service, `grpc.health.v1.Health`. Kubernetes has a probe type `grpc` that calls it.
- **Graceful stop**: `server.stop(grace=20)` refuses new calls and gives running ones 20 seconds.
- **Message size**: 4 MB per received message by default. Before raising the limit, ask whether it should be a stream or a file in S3.

### 4.8 The section in one minute

Write the `.proto`, generate code, inherit from the servicer, `yield` for streaming responses, iterate over streaming requests. One shared channel per process, a timeout on every call, retries only for `UNAVAILABLE` and only for idempotent methods. The thread pool limits concurrent streams; use `grpc.aio` for many. A handler continues after the deadline, so a timeout means "unknown". An L4 balancer pins a client to one server: balance per call, with an L7 proxy or in the client.

---

## 5. Lab

**Goal:** run the service, look at it from outside, watch a deadline expire on both sides, and measure payload sizes. About 75 minutes.

**Step 1. Create the project.**

```bash
uv init rpc-lab && cd rpc-lab
uv add grpcio grpcio-tools grpcio-reflection
mkdir -p payments/v1
```

Save the `.proto` file from §4.1 as `payments/v1/payments.proto`. Then generate the code:

```bash
uv run python -m grpc_tools.protoc -I. --python_out=. --pyi_out=. --grpc_python_out=. payments/v1/payments.proto
ls payments/v1
```

`-I.` is the folder in which imports start. The three `_out` options choose where each kind of generated file goes. Expected files: `payments.proto  payments_pb2.py  payments_pb2.pyi  payments_pb2_grpc.py`. If Python later says `No module named 'payments'`, you are not in the `rpc-lab` folder.

**Step 2. Run it.** Save `server.py` (§4.2) and `client.py` (§4.3). In two terminals:

```bash
uv run python server.py
uv run python client.py
```

Compare the output with §4.4. Find the server line that belongs to the call that "failed".

**Step 3. Look from outside.** `grpcurl` is curl for gRPC (`brew install grpcurl`). `-plaintext` means no TLS, and `-d` gives the request as JSON, which the tool converts:

```bash
grpcurl -plaintext localhost:50051 list
grpcurl -plaintext localhost:50051 describe payments.v1.AuthorizeRequest
grpcurl -plaintext -d '{"merchant_id":"m1"}' localhost:50051 payments.v1.PaymentService/Authorize
```

`list` prints the services, including `payments.v1.PaymentService`. The last command fails on purpose:

```text
ERROR:
  Code: InvalidArgument
  Message: idempotency_key required
```

Add `"idempotency_key":"k-9"` to the JSON and it returns a payment.

**Step 4. Call a server that is not there.** Stop the server and run the client. Each `Authorize` prints `unary failed: UNAVAILABLE | …` after a short delay, which is the backoff between the four attempts. `StreamEvents` has no retry policy and no `try` around it, so the program ends there with a traceback. Four attempts in under a second do not survive a server restart. For that, gRPC has another switch: change the call to `stub.Authorize(request, timeout=timeout, wait_for_ready=True)`. Now the call waits for a connection until its deadline. Run the client and start the server within two seconds: the call succeeds.

**Step 5. Block the server with streams.** Set `max_workers=1` in the server, and in `StreamEvents` change `time.sleep(0.2)` to `time.sleep(5)`, so that one stream lasts 15 seconds. Save this as `watch.py`:

```python
import grpc

from payments.v1 import payments_pb2 as pb
from payments.v1 import payments_pb2_grpc as rpc

with grpc.insecure_channel("localhost:50051") as channel:
    for event in rpc.PaymentServiceStub(channel).StreamEvents(pb.StreamRequest(payment_id="p_1"), timeout=60):
        print(event.name)
```

Start `watch.py` in one terminal and, right after it, the client in another. `Authorize` now fails with `DEADLINE_EXCEEDED`, although the server has nothing to calculate. The client then ends with a traceback, because its own `StreamEvents` call also waits for the only thread until its deadline. This is the thread problem of §4.2. Undo both changes afterwards.

**Step 6. Add the interceptor** from §4.5 and check that every unary call prints its status and duration.

**Step 7. Compare payload sizes.** Save as `sizes.py`:

```python
import json

from payments.v1 import payments_pb2 as pb

request = pb.AuthorizeRequest(
    merchant_id="m1",
    amount=pb.Money(amount_minor=4250, currency="CHF"),
    idempotency_key="k-42",
)
as_json = {"merchant_id": "m1", "amount": {"amount_minor": 4250, "currency": "CHF"}, "idempotency_key": "k-42"}
binary = request.SerializeToString()
print(binary.hex(" "))
print("protobuf", len(binary), "bytes, JSON", len(json.dumps(as_json, separators=(",", ":"))), "bytes")
```

Expected:

```text
0a 02 6d 31 12 08 08 9a 21 12 03 43 48 46 1a 04 6b 2d 34 32
protobuf 20 bytes, JSON 93 bytes
```

These are the bytes you decoded in §2.2. **That number is your talking point**, together with the honest second half: after gzip, large lists are almost equal in size.

**Step 8. Exercise: evolve the contract.** Add `string terminal_id = 4;` to `AuthorizeRequest`. Regenerate the code *only for the client* (copy the project folder). Does the old server still work? Then, in the client's copy, change field 3 from `string idempotency_key` to `int64 idempotency_key` and send `42`. What does the server say?

<details markdown="1">
<summary><strong>Solution to step 8</strong></summary>

With the added field, the old server works. It skips field 4, because the wire type tells it the length. If it passed the message on, the unknown field would still be inside.

With the changed type, the client sends field 3 as a varint (wire type 0), and the server expects wire type 2. The server does not crash. It treats the field as unknown and sees an empty `idempotency_key`, so it answers `INVALID_ARGUMENT: idempotency_key required`, a misleading message. Without that check, the payment would run without protection against duplicates. This is why a type change counts as forbidden.

</details>

---

## 6. Self-check

1. What is RPC's central tension?
2. Name three of the Fallacies of Distributed Computing.
3. Why are protobuf field *numbers* the contract? What can and can't you change?
4. What is `reserved` for?
5. Why is an unset `int32` indistinguishable from 0 in proto3, and how do you fix it?
6. Name the four gRPC call types with a use case each.
7. Why can't browsers speak gRPC natively?
8. What is deadline propagation and why is it better than per-hop HTTP timeouts?
9. Which gRPC status codes are retryable?
10. Does `DEADLINE_EXCEEDED` mean the server didn't act? What follows from that?
11. Why does an L4 load balancer handle gRPC badly?
12. REST vs gRPC vs GraphQL — when each? What's GraphQL's main risk?
13. Decode these bytes: `08 96 01 12 02 68 69`.
14. Your dashboard counts HTTP 5xx responses and shows zero errors, but clients of a gRPC service complain. Why?
15. A Python gRPC server with 10 workers stops answering, although CPU usage is near zero. What do you suspect?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** It makes a network call look like a local call. That is productive (typed interface, generated code) and dangerous, because a network call can be slow, can fail, and can leave you without knowing the outcome. So use explicit deadlines, retry rules, idempotency and methods that work on batches.

**2.** Any three of: the network is reliable; latency is zero; bandwidth is infinite; the network is secure; the topology does not change; there is one administrator; transport cost is zero; the network is homogeneous.

**3.** The bytes contain the number and the wire type, not the name. You can rename a field (the binary format does not notice), add fields with new numbers, and remove fields if you reserve the number. You can never change or reuse a number, and you should treat a type change as forbidden.

**4.** It blocks the numbers and names of deleted fields. The compiler rejects a later attempt to use them. Otherwise an old program would read the new data as the old field, without any error.

**5.** Plain proto3 scalars are not sent when they have the default value, so "0" and "not set" produce the same bytes. Declare the field `optional` and check with `HasField`, or use a wrapper message such as `Int32Value`.

**6.** Unary: authorize a payment. Server streaming: a feed of payment events, or a large result in pieces. Client streaming: upload a batch of captures. Bidirectional: a terminal session in which both sides send whenever they want.

**7.** gRPC needs control over HTTP/2 frames and reads the final status from the trailers. Browser JavaScript has access to neither. gRPC-Web puts the trailers into the body, and a proxy translates.

**8.** The remaining time travels with each call, so each service knows how long an answer is useful, stops hopeless work, and passes on the rest. Fixed timeouts per hop let deeper services work long after the user has gone. Go and Java propagate it automatically. In Python you pass `context.time_remaining()` to the next call.

**9.** `UNAVAILABLE`: yes, with backoff, if the method is idempotent. `RESOURCE_EXHAUSTED`: later and slowly. `ABORTED`: repeat the whole read-decide-write sequence, not only the call. `DEADLINE_EXCEEDED`: only for idempotent operations, with a new time budget. Not `INVALID_ARGUMENT`, `FAILED_PRECONDITION`, `PERMISSION_DENIED` or `NOT_FOUND`.

**10.** No. The server may have finished after the client stopped waiting, or its answer was lost. The outcome is unknown. So every changing method needs an idempotency key, and the client repeats with the *same* key or asks for the state.

**11.** It distributes connections. A gRPC client keeps one HTTP/2 connection and sends all calls over it, so they all reach one server, and new servers get nothing. Balance per call: an L7 proxy such as Envoy, client-side `round_robin` with all addresses, or a service mesh.

**12.** REST for public APIs and browsers: universal, cacheable. gRPC between internal services: strict contract, deadlines, streaming. GraphQL if different clients need very different parts of the data. Its main risk is N+1 queries in the resolvers, together with unlimited query cost.

**13.** `08` is field 1, wire type 0. `96 01` is a varint: the low 7 bits of `96` are 22, then `01` counts 128, together 150. `12` is field 2, wire type 2, `02` is the length, and `68 69` is "hi". So field 1 = 150 and field 2 = "hi".

**14.** gRPC answers with HTTP status 200 and sends the real result as `grpc-status` in the trailers. Collect metrics by gRPC status, with an interceptor or a proxy that understands gRPC.

**15.** All ten threads are occupied: long streaming calls, or handlers that wait for something without a deadline. New calls wait in the queue. Look at the number of open streams and at a thread dump, which shows the line where each thread waits (`py-spy dump --pid <pid>` prints one for a running Python process). Use `grpc.aio` for streams, and set timeouts on all calls that the handlers make.

</details>

---

# ➡️ End of T-Week 1. Take `exams/EXAM_tooling.md` Part 1 before starting T-Week 2.
