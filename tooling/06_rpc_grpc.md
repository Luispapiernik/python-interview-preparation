# Day 7 — RPC and gRPC

> Mentioned in passing four times in the program; never explained. gRPC is a common default for internal service-to-service communication in microservice shops, so expect it.

---

## 1. What RPC is, and its central tension

**Remote Procedure Call: make a network call look like a local function call.**

```python
result = user_service.get_user(user_id=42)      # looks local; crosses the network
```

> 🎯 **The critique that shows maturity — lead with this:**
>
> "RPC's premise is that a remote call should look like a local one, and that's simultaneously its main benefit and its main hazard. It's productive because you get a typed interface and don't hand-roll serialisation. It's dangerous because **local calls don't have partial failure, unbounded latency, or network partitions, and RPC hides all three behind familiar syntax.**
>
> That's the *Fallacies of Distributed Computing* — the network is reliable, latency is zero, bandwidth is infinite, and so on. A developer who forgets they're making a network call writes an N+1 across a service boundary and turns a 5ms page into 5 seconds.
>
> **So the practice I'd insist on is that every RPC has an explicit deadline and a retry policy, and that the interface is designed for batching.** A method that fetches one user invites a loop; a method that fetches a list of users doesn't."

---

## 2. gRPC

**Google's RPC framework: Protocol Buffers for serialisation, HTTP/2 for transport, code generation for clients and servers.**

### Protocol Buffers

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

**Why protobuf beats JSON on an internal path:**

| | Protobuf | JSON |
|---|---|---|
| Encoding | **Binary, field numbers not names** | Text, keys repeated per message |
| Size | Typically **3–10× smaller** | Verbose |
| Parse speed | **Much faster** — no string scanning | Slower |
| Schema | **Mandatory, versioned, generates types** | Optional (JSON Schema, often absent) |
| Human-readable | ❌ | ✅ |

> **The field-number point is the one to make:** "The wire format encodes *field numbers*, not names, which is why protobuf is compact and why the numbers are the actual contract. **You can rename a field freely — the wire is unaffected. You can never reuse a field number**, because an old client will misinterpret new data as the old field. That's what `reserved 3;` is for. Understanding that is understanding protobuf's whole compatibility model."

> **A detail that shows you've read the encoding spec:** each field is prefixed by a varint key of `(field_number << 3) | wire_type`. **Field numbers 1–15 fit that key in a single byte; 16 and above need two.** So the convention is to **reserve 1–15 for the fields that appear most frequently** — in a repeated message that's a real size difference. *(I verified this: field 1 encodes as `0x08`, field 16 as a two-byte varint.)*

**Compatibility rules — know these cold:**

- ✅ **Add** a field with a new number
- ✅ **Rename** a field (names aren't on the wire)
- ✅ Remove a field — but **`reserved` its number and name**
- ❌ **Change a field's type** or **reuse a number**
- 🔁 **Test both directions** — old reader/new message and new reader/old message — and make sure services in the middle **preserve unknown fields** instead of dropping them
- **proto3 has no required fields and no field presence for scalars by default** — everything is optional, and an unset `int32` is indistinguishable from `0`. Use `optional` (reintroduced in proto3) or wrapper types (`google.protobuf.Int32Value`, `StringValue`, …) when you need to tell "zero" from "absent." **This bites people constantly.**

### The four call types

| Type | Signature | Use |
|---|---|---|
| **Unary** | `rpc Get(Req) returns (Res)` | Normal request/response |
| **Server streaming** | `returns (stream Res)` | Push a feed, paginate a large result, tail events |
| **Client streaming** | `(stream Req) returns (Res)` | Upload chunks, batch ingest |
| **Bidirectional** | `(stream Req) returns (stream Res)` | Chat, live sync — **independent streams, not lockstep** |

> "Bidirectional streaming is the one people underuse. Both sides read and write independently over one HTTP/2 stream, so it's a genuine alternative to WebSockets for service-to-service real-time — with the advantage of a typed schema and generated clients. The reason you don't use it browser-to-server is that **browsers can't speak raw gRPC**, because they can't control HTTP/2 frames — which is what gRPC-Web and a proxy like Envoy exist to solve."

### Deadlines, cancellation, metadata

```python
# Deadline propagates through the whole call chain — this is the important bit
response = stub.Authorize(request, timeout=2.0)
```

> 🎯 **"The feature I'd single out is deadline propagation. When service A calls B with a 2-second deadline and B calls C, the remaining budget travels with the call — so C knows it has, say, 1.4 seconds left and can abandon work that will be thrown away anyway. **That's a genuine improvement over HTTP, where each hop typically has its own independent timeout and a deep call chain can exceed the caller's patience by a large multiple.** It's the difference between a timeout that stops work and a timeout that just stops *waiting* for work."

**Status codes:** gRPC has its own — `OK`, `INVALID_ARGUMENT`, `NOT_FOUND`, `ALREADY_EXISTS`, `PERMISSION_DENIED`, `UNAUTHENTICATED`, `RESOURCE_EXHAUSTED`, `FAILED_PRECONDITION`, `ABORTED`, `UNAVAILABLE`, `DEADLINE_EXCEEDED`, `INTERNAL`.

**The distinction worth knowing:** **`UNAVAILABLE` is retryable; `FAILED_PRECONDITION` is not.** `ABORTED` means retry at a higher level (e.g. after re-reading state). Getting retry semantics from the status code is exactly why a typed error space beats HTTP's overloaded 4xx/5xx.

**Interceptors** are gRPC's middleware — auth, logging, tracing, retries, metrics. **Metadata** is the header equivalent (`authorization`, `traceparent`).

---

## 3. 🎯 REST vs gRPC vs GraphQL — the decision question

| | **REST/JSON** | **gRPC** | **GraphQL** |
|---|---|---|---|
| Best for | **Public APIs**, browser clients | **Internal service-to-service** | **Varied client data needs** |
| Schema | Optional (OpenAPI) | **Mandatory** | **Mandatory** |
| Payload | Text | **Binary** | Text |
| Browser | ✅ native | ❌ needs gRPC-Web + proxy | ✅ |
| Streaming | SSE/WS bolted on | **First-class, four modes** | Subscriptions |
| Caching | **HTTP caching works** | Manual | **Hard** — POST to one endpoint |
| Tooling | curl, Postman, everything | grpcurl, needs the proto | GraphiQL |
| Main risk | Under-specified contracts | Opacity, browser gap | **N+1 resolvers**, query cost |

> **The answer:**
>
> "**Public API → REST.** Every client can consume it, HTTP caching works, and you can debug it with curl. The ubiquity is the feature.
>
> **Internal service-to-service → gRPC.** The schema is mandatory and generates both sides, so contract drift is a compile error rather than a production incident. It's meaningfully faster on the wire, and deadline propagation and first-class streaming are real operational advantages. The costs are that you can't curl it, and browsers need a proxy.
>
> **GraphQL when clients genuinely have divergent data needs** — a mobile app wanting a thin slice and a web app wanting a fat one, without maintaining two endpoints. The costs are real though: N+1 resolver explosions unless you use DataLoader batching, HTTP caching essentially doesn't work because everything is a POST to one URL, and you need query depth and cost limiting or you've built a DoS endpoint.
>
> **The pattern I'd actually reach for is REST at the edge, gRPC internally** — a public REST/OpenAPI surface, with the services behind it talking gRPC. You get browser compatibility and cacheability where it matters and typed efficiency where it matters."

---

## 4. Python implementation

```python
# server.py
from concurrent import futures
import grpc
from payments.v1 import payments_pb2, payments_pb2_grpc

class PaymentService(payments_pb2_grpc.PaymentServiceServicer):
    def Authorize(self, request, context):
        if not request.idempotency_key:
            context.abort(grpc.StatusCode.INVALID_ARGUMENT, "idempotency_key required")
        # honour the caller's deadline
        if context.time_remaining() is not None and context.time_remaining() < 0.1:
            context.abort(grpc.StatusCode.DEADLINE_EXCEEDED, "not enough budget")
        return payments_pb2.AuthorizeResponse(payment_id="p_123", approved=True)

    def StreamEvents(self, request, context):
        for event in event_source(request.payment_id):
            if not context.is_active():        # client hung up — stop working
                return
            yield event

server = grpc.server(futures.ThreadPoolExecutor(max_workers=10))
payments_pb2_grpc.add_PaymentServiceServicer_to_server(PaymentService(), server)
server.add_insecure_port("[::]:50051")         # use TLS creds in production
server.start(); server.wait_for_termination()
```

```python
# client.py — with deadline and retry policy
import grpc, json
RETRY_POLICY = json.dumps({"methodConfig": [{
    "name": [{"service": "payments.v1.PaymentService"}],
    "retryPolicy": {
        "maxAttempts": 4,
        "initialBackoff": "0.1s", "maxBackoff": "2s", "backoffMultiplier": 2,
        "retryableStatusCodes": ["UNAVAILABLE", "RESOURCE_EXHAUSTED"],  # NOT invalid-argument
    }}]})

with grpc.insecure_channel("localhost:50051",
                           options=[("grpc.service_config", RETRY_POLICY)]) as ch:
    stub = payments_pb2_grpc.PaymentServiceStub(ch)
    try:
        resp = stub.Authorize(req, timeout=2.0)
    except grpc.RpcError as e:
        if e.code() == grpc.StatusCode.DEADLINE_EXCEEDED:
            ...   # note: the call may still have SUCCEEDED server-side — idempotency matters
```

> ⚠️ **The comment on that last line is important and worth saying in an interview: a `DEADLINE_EXCEEDED` on the client does not mean the server didn't do the work. Retrying without an idempotency key can double-charge. Same lesson as HTTP POST and MQTT QoS 1 — the transport can't save you.**

**Load balancing gotcha:** gRPC keeps long-lived HTTP/2 connections, so **an L4 load balancer balances *connections*, not *requests*** — one client can pin all its traffic to one backend. You need client-side load balancing (with a resolver), an L7 proxy that understands HTTP/2 (Envoy), or a service mesh. **This is a classic production surprise and a strong thing to know.**

---

## 5. Lab

```bash
pip install grpcio grpcio-tools
python -m grpc_tools.protoc -I. --python_out=. --grpc_python_out=. payments.proto

brew install grpcurl
grpcurl -plaintext localhost:50051 list                      # reflection
grpcurl -plaintext -d '{"merchant_id":"m1"}' localhost:50051 payments.v1.PaymentService/Authorize
```

**Build:** unary → server streaming → bidirectional. Then add an interceptor that logs latency and status. Then set a 100ms deadline on a handler that sleeps 500ms and observe `DEADLINE_EXCEEDED` on both ends. Then **compare payload sizes**: serialise the same object as protobuf and as JSON and print `len()` of each. **That number is your talking point.**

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

---

# ➡️ End of T-Week 1. Take `exams/EXAM_tooling.md` Part 1 before starting T-Week 2.
