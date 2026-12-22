# Day 20 — Networking

> **Also marked N/A — never tested.** For a backend engineer working on distributed payment systems, networking questions are near-certain in a follow-up round. This is a one-day catch-up on the parts that actually get asked.

**What you need before starting.** `foundations/03_networks_from_scratch.md`. It explains packets, TCP, DNS and TLS from zero. This chapter doesn't repeat those explanations; it uses them. Here you learn the operational side: planning addresses, reading the output of the tools, load balancers and proxies, and finding out which part of a path is broken.

**About the outputs.** Most of them were captured on a small Linux test network: a client `10.0.1.10`, a router `10.0.1.1`, and a server `203.0.113.50`. The ones marked *illustrative* were not run. Addresses such as `203.0.113.x` and names under `example.com` are reserved for documentation.

**How to study it.** Two sittings: §1–§6, then §7–§10. If you have only one hour: §2, §7, §8 and §9.

---

## 1. The model

A request passes through several programs, each with one job, stacked on top of each other. A **layer** uses the one below and doesn't care how it works. The value for you is practical: **each layer fails in its own way**, so naming the layer cuts the search space (§9).

| Layer | Protocols | Its job | What you'll be asked about |
|---|---|---|---|
| **7 Application** | HTTP, gRPC, DNS, TLS* | The meaning of the data | Most questions live here |
| **4 Transport** | **TCP, UDP** | From program to program, with ports | Handshake, reliability trade-off |
| **3 Network** | IP, ICMP | From machine to machine across networks | Routing, CIDR |
| **2 Data Link** | Ethernet, ARP | To the next machine on the same network | Rarely |
| **1 Physical** | — | Signals on a cable or by radio | Never |

\* TLS technically sits between 4 and 7 — "layer 6-ish" is the honest answer. The numbers come from the OSI model, a reference model with seven layers. Real networks use the simpler TCP/IP model; layers 5 and 6 have no clear protocol in it.

(ICMP is the protocol for control messages such as "destination unreachable"; `ping` uses it. ARP finds the hardware address that belongs to an IP address on the local network.)

> **How this day relates to the tooling track:** TCP, HTTP and TLS each get a full day in `tooling/01_tcp_udp_quic.md`, `tooling/02_http.md` and `tooling/03_tls.md`, and resilience patterns get one in `tooling/11_scalability.md`. This day is the infrastructure view — addressing, DNS, load balancers — plus the condensed versions of the others that the Week 3 exam expects.

---

## 2. Addresses, subnets, NAT and ports

### 2.1 CIDR: which addresses belong together

An IPv4 address is a 32-bit number, written as four numbers from 0 to 255 (8 bits each). A network is a block of neighbouring addresses. **CIDR** notation (Classless Inter-Domain Routing) describes a block: `10.0.0.0/16` means "the first 16 bits are fixed, the other 16 are free".

```text
size of a block = 2^(32 − prefix)

/32   1 address          exactly one host
/24   256                2^8
/20   4,096              2^12
/16   65,536             2^16
/0    all addresses      "everywhere", written 0.0.0.0/0
```

A smaller number after the slash means a *bigger* network. Each step doubles or halves it.

### 2.2 Subnetting by hand

**Question: which range does `10.0.37.0/20` belong to, and is `10.0.48.1` in it?**

The prefix 20 is 8 + 8 + 4. So the first two numbers are fixed completely, the third is fixed in its first 4 bits, and the fourth is free.

```text
third number:   37  =  0010 0101
                       ││││ └┴┴┴── free (4 bits)
                       └┴┴┴─────── fixed (4 bits)

lowest:   0010 0000  =  32      →  10.0.32.0
highest:  0010 1111  =  47      →  10.0.47.255
```

The network is `10.0.32.0/20`, from `10.0.32.0` to `10.0.47.255`: 16 × 256 = 4,096 addresses. `10.0.48.1` is not in it.

**The fast method without binary.** The **block size** in the divided number is 2^(8 − fixed bits), here 2⁴ = 16. Blocks start at multiples of 16: 0, 16, 32, 48. 37 lies between 32 and 48, so the block is 32 to 47. Done.

Check yourself: `10.20.30.70/27`. 27 = 24 + 3, block size 2⁵ = 32, blocks at 0, 32, 64, 96. So `10.20.30.64` to `10.20.30.95`, 32 addresses.

Python confirms it:

```python
import ipaddress

network = ipaddress.ip_network("10.0.37.0/20", strict=False)   # strict=False: accept a host address
print(network, network.num_addresses, network[0], network[-1])
print(ipaddress.ip_address("10.0.48.1") in network)
print(ipaddress.ip_network("10.0.0.0/16").overlaps(ipaddress.ip_network("10.0.128.0/20")))
```

```text
10.0.32.0/20 4096 10.0.32.0 10.0.47.255
False
True
```

**Planning a cloud network.** A **VPC** (Virtual Private Cloud) is your private network inside a cloud provider. You choose a block, such as `10.0.0.0/16`, and cut it into **subnets**: `10.0.1.0/24` public, `10.0.2.0/24` private, and so on. Two practical rules:

- **Ranges must not overlap** if you may ever connect two networks (VPC peering, or a VPN to the office). If both sides use `10.0.0.0/16`, a machine that looks for `10.0.5.9` can't know which side is meant. The last line of the program tests this.
- **Plan more than you need.** On AWS five addresses of each subnet are reserved, so a `/24` gives 251. In Kubernetes on AWS each pod normally uses an address of the subnet; a `/26` (64) is full quickly, and new pods can't start.

### 2.3 Private ranges

Some blocks are reserved for internal use (RFC 1918; an RFC is a published internet standard document). Routers on the internet don't forward them:

- `10.0.0.0/8`: 10.anything
- `172.16.0.0/12`: from `172.16.0.0` to `172.31.255.255`
- `192.168.0.0/16`: 192.168.anything

Your laptop at home, your containers and your database have such addresses. Millions of networks use the same ones, which is fine because they never meet. `127.0.0.1` (localhost) is special too: it is always "this machine itself".

### 2.4 Routing: where does a packet go next?

Every machine has a **route table**. It sends packets for its own subnet directly and everything else to its **default gateway**, a router. On the test client:

```text
$ ip route
default via 10.0.1.1 dev c0                                    everything else: to the router
10.0.1.0/24 dev c0 proto kernel scope link src 10.0.1.10       my own subnet: directly

$ ip route get 203.0.113.50
203.0.113.50 via 10.0.1.1 dev c0 src 10.0.1.10                 which way for this address?
```

`dev c0` is the network interface, `src` the address that will be the sender. If several routes match, the **longest prefix**, the most specific one, wins.

In a VPC, a **public subnet** is one whose route table sends `0.0.0.0/0` to an *internet gateway*. A **private subnet** sends it to a *NAT gateway*, or has no such route. "Public" is not a property of the machine; it is one line in a table. (The machine also needs a public IP address to be reachable.)

⚠️ **A route is needed in both directions.** In the test network, `ping` failed at first with 100 % loss, although the client's route was right. The packets arrived, but the server had no route back to `10.0.1.0/24`. After adding one, it worked. A missing return path looks exactly like a firewall: silence.

### 2.5 NAT: many private machines, one public address

**The problem.** Your API in a private subnet has the address `10.0.1.10`. It calls the acquirer at `203.0.113.50`. The acquirer can't answer to `10.0.1.10`, because that address means nothing on the internet.

**NAT** (network address translation) rewrites the sender on the way out and remembers the mapping:

```text
API                       NAT gateway                        acquirer
10.0.1.10:40558  ──────▶  198.51.100.7:62001  ────────────▶  203.0.113.50:443
                          table: 62001 ↔ 10.0.1.10:40558
10.0.1.10:40558  ◀──────  198.51.100.7:62001  ◀────────────  203.0.113.50:443
```

Consequences, all of them interview material:

1. **Nobody outside can open a connection to a private machine.** Without an entry in the table, the NAT device doesn't know where to send the packet. Good for databases. But NAT is not a security policy; use firewall rules as well.
2. **The other side sees the NAT's address.** If a partner has an allow list of IP addresses, you give them the address of the NAT gateway. All your services share it.
3. **Idle connections die.** The table has a limited size, so entries without traffic are removed. On an AWS NAT gateway this happens after 350 seconds. No message is sent at that moment. Later your pool takes this connection and sends a query: it fails with "connection reset", or hangs if the device only drops packets. The remedies are **TCP keepalive** (the kernel sends small empty packets on idle connections; set the interval below the timeout), a maximum idle time in the pool that is shorter than the timeout, or a check before use (`pool_pre_ping=True` in SQLAlchemy).
4. **Ports run out.** Each connection to one destination needs its own port on the NAT address. An AWS NAT gateway allows about 55,000 simultaneous connections per address to each destination.

### 2.6 Ports, sockets and firewalls

An IP address identifies a machine; a **port** (0–65535) identifies a program on it. A TCP connection is identified by four values: *(source IP, source port, destination IP, destination port)*. A server listens on a **well-known port** (443 HTTPS, 5432 PostgreSQL). The client gets a random free **ephemeral port** for each connection:

```text
$ sysctl net.ipv4.ip_local_port_range
net.ipv4.ip_local_port_range = 32768	60999            28,232 ports per destination
```

That range is finite, and §3.3 shows how it runs out.

**On which address does a server listen?** `ss` shows sockets; `-t` TCP, `-l` listening, `-n` numbers instead of names, `-p` the process:

```text
$ ss -tlnp
State  Recv-Q Send-Q Local Address:Port Peer Address:Port Process
LISTEN 0      5            0.0.0.0:8080      0.0.0.0:*     users:(("python3",pid=31,fd=3))
LISTEN 0      5          127.0.0.1:8081      0.0.0.0:*     users:(("python3",pid=44,fd=3))
```

The first server accepts connections on all addresses of the machine. The second only from the machine itself. From the client, port 8081 gives `Connection refused`, although the program is running. This is the classic mistake with containers and development servers.

A **firewall** decides which packets may pass. A **stateful** one remembers connections: if the request was allowed, the answer passes automatically. AWS security groups work like this. A **stateless** one judges each packet alone, so you must allow both directions, including the ephemeral ports of the answers. AWS network ACLs work like this (`week3_infra/02_aws.md` §2). A firewall can reject a packet with an answer, or **drop** it silently. Cloud firewalls drop. Remember this for §9: *refused* and *timeout* are different messages.

### 2.7 The section in one minute

A prefix `/n` leaves 32 − n free bits, so 2^(32−n) addresses: `/24` 256, `/20` 4,096, `/16` 65,536. Networks that will be connected must not overlap. Own subnet: directly; everything else: default gateway. A public subnet has a route to an internet gateway, a private one goes out through NAT. NAT hides private machines, gives them one common public address, and forgets idle connections, so use keepalive or validate connections. A connection is a 4-tuple, and the client's ephemeral ports are finite.

---

## 3. TCP vs UDP

### 3.1 The comparison

**TCP** gives a program an ordered, complete stream of bytes. **UDP** sends single messages and promises nothing.

| | TCP | UDP |
|---|---|---|
| Connection | Handshake first | Fire and forget |
| Reliability | Acknowledgements, retransmission, ordering | None |
| Flow/congestion control | Yes | No |
| Overhead | 20-byte header (minimum) + state | 8-byte header |
| Use | HTTP/1.1 and HTTP/2, SSH, databases | DNS, video, gaming, **QUIC/HTTP-3** |

*Flow control* protects a slow receiver from too much data. *Congestion control* protects the network between them.

### 3.2 A connection on the wire

`tcpdump` prints the packets that pass a network interface. This is one complete `curl http://203.0.113.50:8080/health`, with times and options removed and the client's port 40558 shown:

```text
$ tcpdump -i c0 -nn port 8080
10.0.1.10.40558 > 203.0.113.50.8080: Flags [S],  seq 2059481922             SYN
203.0.113.50.8080 > 10.0.1.10.40558: Flags [S.], seq 2689734697, ack …923   SYN-ACK
10.0.1.10.40558 > 203.0.113.50.8080: Flags [.],  ack 1                      ACK
10.0.1.10.40558 > 203.0.113.50.8080: Flags [P.], seq 1:88, length 87: GET /health HTTP/1.1
203.0.113.50.8080 > 10.0.1.10.40558: Flags [.],  ack 88                     "I have 87 bytes"
203.0.113.50.8080 > 10.0.1.10.40558: Flags [P.], seq 1:139, length 138: HTTP/1.1 200 OK
10.0.1.10.40558 > 203.0.113.50.8080: Flags [F.], seq 88, ack 142            FIN: client closes
203.0.113.50.8080 > 10.0.1.10.40558: Flags [F.], seq 142, ack 89            FIN: server closes
10.0.1.10.40558 > 203.0.113.50.8080: Flags [.],  ack 143                    last ACK
```

`-i c0` selects the interface (`any` for all), `-nn` keeps addresses and ports as numbers, `port 8080` is a filter. The letters are TCP flags: `S` SYN, `.` ACK, `P` push (contains data), `F` FIN, `R` reset. (Three lines, the second part of the answer and two acknowledgements, are left out.)

**The three-way handshake** is lines 1 to 3. It costs one **round trip** (RTT, the time to the other side and back) before any data flows. With TLS 1.3 comes one more round trip, with TLS 1.2 two. From Zurich to a server in the USA one round trip is about 100 ms, so a cold HTTPS connection costs 200 ms before the request even starts. **This is why connection reuse matters so much.**

### 3.3 TIME_WAIT and running out of ports

The side that closes *first* keeps the connection in the state **TIME_WAIT**: for 60 seconds on Linux, by the standard for 2 × MSL (maximum segment lifetime). After the test above:

```text
$ ss -tan
State     Recv-Q Send-Q Local Address:Port  Peer Address:Port
TIME-WAIT 0      0          10.0.1.10:49232 203.0.113.50:8080
```

There are two reasons. A delayed packet of the old connection must not be taken for data of a new one with the same four values. And if the last ACK is lost, somebody must be there to send it again.

One entry costs almost nothing. The problem is the port. A service that opens a new connection for each call to the same destination can use 28,232 ports, each blocked for 60 seconds:

```text
28,232 ports ÷ 60 s  ≈  470 new connections per second, to one destination address and port
```

Above that rate you get `Cannot assign requested address`. The fix is **connection pooling and keep-alive, not tuning kernel parameters**. With one shared HTTP client, 50 connections serve thousands of requests per second, and there are almost no closings.

Don't confuse it with **CLOSE_WAIT**: the *other* side has closed, and your program hasn't called `close()`. TIME_WAIT ends alone. CLOSE_WAIT stays until your program closes the socket, so a growing number is a bug in your code.

### 3.4 When UDP?

> 🎯 **"When would you choose UDP?"** — "When timeliness beats completeness. In video or voice, a retransmitted packet arrives too late to be useful, so you'd rather drop it. DNS mostly uses UDP because a query and response normally fit in one packet each and retrying is cheaper than a handshake. And QUIC — which HTTP/3 runs on — is built on UDP specifically so it can implement its own connection and congestion logic in userspace, avoiding TCP head-of-line blocking and letting connections migrate across network changes."

**Head-of-line blocking** means that one delayed item stops everything behind it. HTTP/1.1 has it per connection: the second request waits for the first answer. HTTP/2 sends many requests over one connection, but TCP delivers bytes strictly in order, so one lost packet stops *all* of them. HTTP/3 over QUIC has independent streams, so a loss stops only its own stream.

---

## 4. HTTP

### 4.1 Methods: safe and idempotent

| Method | Safe | Idempotent | Notes |
|---|---|---|---|
| GET, HEAD | ✅ | ✅ | Cacheable |
| PUT, DELETE | ❌ | ✅ | **Idempotent — repeat is harmless** |
| POST | ❌ | ❌ | **Not idempotent — this is why you need idempotency keys** |
| PATCH | ❌ | ❌ | Partial update |

> **"Safe" means the client asks for no change. "Idempotent" means N identical requests have the same intended effect as one.** POST being non-idempotent is exactly why payment APIs need an `Idempotency-Key` header — the client retries after a timeout, and without a key you charge twice. **Connect this to your Bold and Headcount365 work; it's the same problem you solved at the database layer.**

`PUT /limits/42 {"max": 500}` sent twice leaves the limit at 500. `PATCH` with `{"add": 100}` sent twice adds 200. The *answers* may differ: the first DELETE returns 204, the second perhaps 404, and it is still idempotent, because the state on the server is the same.

Proxies and HTTP libraries use this: they repeat a failed GET on their own, but not a POST.

### 4.2 Status codes — know the meaningful ones

| Code | Meaning | Detail that shows experience |
|---|---|---|
| `200`, `201`, `204` | OK · created, with a `Location` header · OK without a body | |
| `202` | Accepted, will be processed later | Give the client a URL to ask for the state |
| `301` / `302` | Moved permanently / temporarily | Browsers cache a 301, possibly for a very long time, so a wrong one is hard to undo. `308`/`307` are the same but keep the method |
| `304` | Not modified, use your cached copy | The answer to `If-None-Match` |
| `400`, `422` | Malformed · well-formed but not valid | FastAPI uses 422 for validation errors |
| **`401`** / **`403`** | I don't know who you are / I know you, and you may not | 401 → log in again. 403 → logging in doesn't help |
| `404`, `409` | Not found · conflict with the current state | |
| **`429`** | Too many requests | Send `Retry-After` |
| `500` | The application had an unexpected error | Look at the application's log |

The three gateway codes come from the **proxy or load balancer**, not from your application:

- **`502 Bad Gateway`**: it reached the application and got no valid answer, or the connection was refused or broken. Typical: the process crashed or is restarting.
- **`503 Service Unavailable`**: there is nobody who could answer now. Typical: no healthy instance, or deliberate overload protection.
- **`504 Gateway Timeout`**: the application accepted the request and didn't answer in time. Typical: a slow query. ⚠️ Your code may still be working on it, and may still commit.

### 4.3 Headers that matter

- `Content-Type`: the format of the body. `Authorization`: the credentials, usually `Bearer <token>`.
- `Cache-Control`: who may store the answer and for how long (`max-age=60`, `no-store` for personal data).
- `ETag` / `If-None-Match`: the server labels a version of the resource; the client asks "still this version?", and gets a short 304 if yes.
- `Retry-After`: how many seconds to wait after 429 or 503.
- `X-Forwarded-For`: the client's address, added by proxies (§7.5).
- `Access-Control-Allow-Origin`: part of **CORS** (cross-origin resource sharing). By default, JavaScript from `shop.example` can't read answers from `api.example`. With this header the API allows it. **The browser enforces this, not the server.** `curl` or another backend ignores CORS completely, so it never replaces authentication.

### 4.4 Versions

- **HTTP/1.1**: text; the connection stays open (keep-alive), but carries one request at a time. Browsers open about six in parallel.
- **HTTP/2**: binary; many requests at the same time over one TCP connection (**multiplexing**), compressed headers. Its *server push* feature is practically dead: Chrome and Firefox removed it.
- **HTTP/3**: the same ideas over QUIC, which uses UDP. No TCP head-of-line blocking, TLS 1.3 built in, and a returning client can send its first request immediately (0-RTT; only for requests that are safe to repeat, because an attacker can replay them).

Between a load balancer and your Python application, HTTP/1.1 with keep-alive is still the normal case.

---

## 5. TLS — the minimum (full day: `tooling/03_tls.md`)

- **What it gives you:** *confidentiality* (nobody on the way can read it), *integrity* (nobody can change it unnoticed) and *server authentication* (the certificate proves who you're talking to).
- **Handshake:** client and server agree on the algorithms. The server presents a certificate, signed by a **certificate authority (CA)** that the client trusts. An ephemeral Diffie-Hellman exchange (ECDHE) lets both sides calculate the same secret without sending it.
- **Why two kinds of cryptography?** *Asymmetric* cryptography (a public and a private key) can prove identity and agree on a key with a stranger, but it is slow and made for small inputs. *Symmetric* cryptography (one shared key; AES-GCM, ChaCha20) is very fast. So the first sets up the key, and the second encrypts the data.
- **Forward secrecy:** the key exchange uses fresh random values for each connection and throws them away. If someone records your traffic today and steals the server's private key next year, they still can't decrypt it. TLS 1.3 makes this mandatory for its certificate-based handshakes and needs only one round trip.
- **mTLS** (mutual TLS): the client also presents a certificate. Common between internal services and with banks.

**In production,** "certificate error" is nearly always one of three things. The first two messages were captured from the test server; the third is the usual text for an expired one:

```text
curl: (60) SSL certificate problem: unable to get local issuer certificate
       → the signing CA is unknown, or the server doesn't send its intermediate certificate
curl: (60) SSL: no alternative certificate subject name matches target host name 'pay.example.com'
       → right server, wrong name in the certificate
curl: (60) SSL certificate problem: certificate has expired
       → renewal failed
```

An *intermediate certificate* connects the server's certificate to the CA that is installed on the client. Browsers often repair a missing one, `curl` and Python don't. So "it works in my browser" proves little.

This command shows what a server really presents:

```bash
openssl s_client -connect api.example.com:443 -servername api.example.com </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates -ext subjectAltName
```

```text
subject=CN = api.example.com
issuer=CN = Lab CA
notBefore=Dec 22 19:56:57 2026 GMT
notAfter=Jan 21 19:56:57 2027 GMT
X509v3 Subject Alternative Name:
    DNS:api.example.com
```

`-servername` sends the wanted name in the handshake (**SNI**, Server Name Indication), because one address can serve many names. `</dev/null` closes the input, so the program ends. The second part prints the fields. The name must appear under *Subject Alternative Name* (SAN); clients ignore `CN`. `notAfter` is the date to monitor.

---

## 6. DNS

### 6.1 A lookup, traced

**DNS** translates names into addresses. Your program asks a **recursive resolver**, usually run by the cloud or the internet provider. The resolver does the walk and caches the result. `dig` shows an answer (illustrative):

```text
$ dig api.example.com A
;; ->>HEADER<<- opcode: QUERY, status: NOERROR, id: 51544
;; QUESTION SECTION:
;api.example.com.               IN      A
;; ANSWER SECTION:
api.example.com.        300     IN      CNAME   lb-7f3.eu-central-2.example.net.
lb-7f3.eu-central-2.example.net. 60 IN  A       203.0.113.50
;; Query time: 23 msec
;; SERVER: 10.0.0.2#53(10.0.0.2) (UDP)
```

- `status: NOERROR`: the question was answered. `NXDOMAIN`: this name does not exist. `SERVFAIL`: the resolver couldn't find out. NOERROR with an *empty* answer: the name exists, but not with this record type.
- Each answer line has: name, **TTL** in seconds, class (always IN), type, value. Here the name is an alias of the load balancer, which has the address.
- Ask twice: if the TTL counts down (300, then 288), the answer comes from the resolver's cache.
- `SERVER`: who answered. A wrong answer on one machine only? Compare with `dig @1.1.1.1 api.example.com`, which asks another resolver. `dig +short` prints only the values.

`dig +trace` does the resolver's walk itself, from the top (illustrative, shortened):

```text
$ dig +trace api.example.com
.                 518400  IN  NS  a.root-servers.net.     1. who are the root servers?
com.              172800  IN  NS  a.gtld-servers.net.     2. root: "for .com ask these"
example.com.      172800  IN  NS  ns1.example.net.        3. .com: "for example.com ask these"
api.example.com.  300     IN  CNAME lb-7f3.…              4. the authoritative server: the answer
```

A server that says "ask those" makes a **delegation**. The **authoritative** server holds the real data of a zone. Use `+trace` after a change: if step 4 shows the new value and the normal `dig` shows the old one, everything is right and a cache hasn't expired yet.

**Resolution order on a client:** browser cache → operating system (`/etc/hosts` file, then its cache) → recursive resolver → root → TLD (top-level domain, `.com`) → authoritative server. ⚠️ `dig` skips the first two. If `dig` is right and the program is wrong, check `/etc/hosts` with `getent hosts api.example.com`, which asks the way programs do.

### 6.2 Record types

| Type | Contains |
|---|---|
| `A` / `AAAA` | IPv4 / IPv6 address |
| `CNAME` | Alias: "this name is really that name" |
| `MX` | Mail servers of the domain |
| `TXT` | Free text: proof of domain ownership, e-mail rules (SPF, DKIM) |
| `NS` | The authoritative servers of a zone |
| `SOA` | Administrative data of the zone; also how long "does not exist" may be cached |
| `SRV` | Host *and port* of a service |

**Why can't a `CNAME` live at the zone apex?** The *apex* is the bare domain, `example.com`. A CNAME means "everything about this name is found over there", so **no other record may exist beside it**. But the apex must have `NS` and `SOA` records. Contradiction. The practical problem: you want `example.com` to point to a load balancer that has only a name. Providers solve it with their own record, called ALIAS in Route 53: the DNS server looks up the target's addresses itself and answers with a normal `A` record.

### 6.3 TTL, migrations and failover

You move the API to a new load balancer next Tuesday. The TTL is 86,400 seconds, one day. If you change the record on Tuesday at 10:00, some clients use the old address until Wednesday at 10:00. So:

```text
Sunday          lower the TTL to 60 s     (at least one old TTL before the move)
Tuesday 10:00   change the record         most clients follow within a minute or so
                keep the OLD system running and watch its traffic
Wednesday       old traffic is zero → switch it off, raise the TTL again
```

**DNS-based failover is slow and unreliable**, for three reasons. Resolvers and clients cache the old address until the TTL ends. Some software ignores TTLs and keeps an address for as long as the process lives. And open connections, such as those in a pool, never ask again. That is why failover between machines is done by a **load balancer with health checks** behind one stable address, and DNS is used for the coarse level, between regions.

Also remember **negative caching**: "this name does not exist" is cached too. If you test a name *before* you create it, you may see NXDOMAIN for some minutes afterwards.

---

## 7. Load balancing and proxies

### 7.1 The problem

One instance of your API is not enough, and it must be replaceable without anybody noticing. So several identical instances run, and clients get *one* address. A **load balancer** listens there and distributes the traffic. It solves three problems at once: capacity, failure of one instance, and deployments (§3 of `week3_infra/04_cicd.md`).

### 7.2 L4 and L7: how much does it read?

**L4 (transport)** — it sees addresses and ports. It picks a server when a *connection* starts, and then all bytes of this connection go there. It doesn't know that they are HTTP. It is fast and works with every TCP protocol, for example PostgreSQL. AWS NLB.

**L7 (application)** — it speaks HTTP. It ends the client's connection, reads each *request*, and sends it over its own connection to a server. So it can choose by path, host or header, end TLS, retry, and change headers. AWS ALB, nginx, Envoy.

```text
L4   client ═══════ one TCP connection, forwarded ═══════▶ instance 2

L7   client ═══ connection A ═══▶ [ L7 ] ═══ connection B ═══▶ instance 1   GET  /payments
                (TLS ends here)          ═══ connection C ═══▶ instance 3   POST /refunds
```

**Where the difference hurts.** HTTP/2 and gRPC clients open one connection and keep it for hours. An L4 load balancer distributes connections, so all requests of this client go to one instance, while a new instance gets nothing. You need L7, or a client that balances itself.

| | L4 | L7 |
|---|---|---|
| Unit of distribution | Connection | Request |
| Can route by path or host | No | Yes |
| TLS | Usually passed through | Usually ended here |
| Protocols | Any TCP/UDP | HTTP, WebSocket, gRPC |
| Own error answers | None: the connection just fails | 502, 503, 504 |

### 7.3 Algorithms

- **Round-robin**: one after another. Good if all requests cost about the same.
- **Weighted**: a server with weight 3 gets three times as many as one with weight 1. Used for canary releases and unequal machines.
- **Least connections**: the server with the fewest open requests. Better when durations vary: a server stuck with three slow exports gets no more work.
- **Least response time**: also considers how fast each server answered recently. ⚠️ A broken server that returns errors in 1 ms looks very fast.
- **Hash of the client's IP or a key**: the same client always reaches the same server (**session affinity**, "sticky sessions"). With plain `hash % N`, a change of N moves almost all clients. **Consistent hashing** moves only about 1/N of them.

You rarely want sticky sessions. If an instance keeps session data in memory, those users lose it at every deployment. Keep state in Redis or the database, so that any instance can serve any request.

### 7.4 Health checks: liveness and readiness

The load balancer calls a path such as `/health/ready` every few seconds. After some failures in a row it stops sending traffic to the instance; after some successes it starts again.

Two different questions exist:

- **Liveness**: "Is the process broken beyond repair?" If yes, **restart** it.
- **Readiness**: "Can it take traffic *right now*?" If not, **remove it from the pool**, but let it live.

**Conflating them causes restart loops.** Suppose the liveness check queries the database. The database is slow for 30 seconds. All instances fail the check, and all are restarted at once. They come up with empty caches and open all their connections at the same time, against a database that was just recovering. A short problem has become an outage. So a liveness check tests only the process itself.

A shared dependency in the *readiness* check is a decision too: if the database is down, all instances become "not ready" and clients get 503 for everything, including the paths that need no database. (That is the behaviour in Kubernetes. An AWS ALB does the opposite: if *all* targets are unhealthy, it sends traffic to all of them, which is called *fail open*.)

### 7.5 Forward and reverse proxies

A **proxy** is a program that makes requests on behalf of someone else. The question is: on whose side is it?

```text
forward proxy    [ your services ] ──▶ proxy ──▶ internet       works for the CLIENTS
reverse proxy    internet ──▶ proxy ──▶ [ your services ]       works for the SERVERS
```

- **Forward proxy**: controls what goes out (egress). A bank may allow its servers to reach only listed domains, and logs each request.
- **Reverse proxy**: ends TLS, caches, compresses, limits request rates, serves static files, and protects the application from slow clients. An L7 load balancer is a reverse proxy with several servers behind it.

A minimal reverse proxy with load balancing in nginx:

```nginx
upstream payments_api {
    least_conn;
    server 10.0.2.11:8000 max_fails=3 fail_timeout=10s;
    server 10.0.2.12:8000 max_fails=3 fail_timeout=10s;
    keepalive 32;
}

server {
    listen 443 ssl;
    server_name api.example.com;
    ssl_certificate     /etc/nginx/tls/fullchain.pem;
    ssl_certificate_key /etc/nginx/tls/key.pem;

    location / {
        proxy_pass http://payments_api;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 2s;
        proxy_read_timeout 15s;
    }
}
```

- `upstream` is the pool. `least_conn` is the algorithm. After 3 failures within 10 s a server is left out for 10 s. `keepalive 32` keeps up to 32 idle connections to the servers for reuse; it needs HTTP/1.1 and an empty `Connection` header. Since nginx 1.29.7 (March 2026) keep-alive to the servers is the default; older versions need these three lines.
- `server` handles requests for one name. `fullchain.pem` contains the certificate *and* the intermediate one (§5).
- `proxy_set_header` passes on information that would be lost, because the application sees only the proxy's connection: the original host, the client's address, and whether it was HTTPS.
- `proxy_connect_timeout` limits the connection attempt, `proxy_read_timeout` the wait between two reads. If it expires, nginx tries the next server for a GET, but not for a POST that was already sent, because repeating it could charge twice. If no server answers in time, the client gets 504.

⚠️ **`X-Forwarded-For` can be forged.** Any client can send this header, and proxies *append* to it. `X-Forwarded-For: 1.2.3.4, 198.51.100.23` means: your proxy saw `198.51.100.23`, and that client *claimed* to come from 1.2.3.4. Trust only the entries added by your own proxies, counted from the right. For uvicorn, `--forwarded-allow-ips` lists the proxies whose headers it believes.

⚠️ **Random 502 errors with no log in the application?** Often the keep-alive times don't fit together. The load balancer reuses an idle connection at the moment when the application closes it. An ALB keeps idle connections for 60 s by default, uvicorn only for 5 s. The rule: **the server behind keeps idle connections longer than the proxy in front**, here `uvicorn --timeout-keep-alive 75`.

### 7.6 The section in one minute

L4 distributes connections by address and port, for any protocol. L7 distributes requests, can route by path, ends TLS and produces 502, 503 and 504. Least connections is a good default when durations vary. Liveness decides about a restart and readiness about traffic; never test a shared dependency in liveness. A forward proxy works for clients, a reverse proxy for servers. Believe only the forwarding headers of your own proxies.

---

## 8. Resilience patterns — where networking meets architecture

### 8.1 The problem: slow is worse than down

Your API has 40 worker threads. It handles 200 requests per second, and each takes 0.1 s. On average 200 × 0.1 = 20 threads are busy. (This rule, number in progress = rate × duration, is **Little's law**.)

One call in the path goes to a fraud service. It normally takes 20 ms. Today it takes 5 s. Now each request takes about 5 s, and you would need 200 × 5 = 1,000 threads. You have 40. After 0.2 seconds all are waiting, and *every* endpoint is dead, including those that never call the fraud service. The load balancer sees failing health checks. Your callers wait for you, and *their* threads run out.

This is a **cascading failure**. A service that is *down* answers "refused" immediately and costs little. A **slow** one takes your threads with it.

### 8.2 The patterns

| Pattern | Purpose |
|---|---|
| **Timeouts** | **Always set them.** Many clients wait forever by default (`requests`, `urllib`); `httpx` uses 5 s. Without a limit, one slow dependency exhausts your thread or connection pool. |
| **Retries with exponential backoff + jitter** | Recover from transient failures. **Jitter is essential** — synchronized retries create a thundering herd that keeps the dependency down. |
| **Circuit breaker** | After N failures, fail fast without calling. Closed → Open → Half-Open. Stops cascading failure and gives the dependency room to recover. |
| **Bulkhead** | Isolate resource pools per dependency, so one slow service can't consume every connection. |
| **Idempotency keys** | Make retries safe. |
| **Rate limiting** | Protect a service from too many requests: token bucket, sliding window, leaky bucket. |
| **Backpressure** | Signal upstream to slow down rather than queueing unboundedly. |

**Timeouts.** There are at least two: *connect* (short, 1 s or less inside one region) and *read* (derived from the dependency's normal p99, the time that 99 % of its answers stay below, plus a margin). In most clients the read timeout counts between two pieces of data, so it is not a limit for the whole request.

**Backoff and jitter.** *Exponential backoff* means waiting 0.1 s, 0.2 s, 0.4 s between attempts. But if 1,000 clients fail at the same moment, they all come back at the same moment. *Jitter* is a random part. A simulation with 1,000 clients that wait 2 s: without jitter all 1,000 return in the same tenth of a second. With a random wait between 0 and 2 s, the busiest tenth has 67.

**Circuit breaker.** Named after the fuse in a house:

```text
           N failures in a row                 after the cool-down
 CLOSED ───────────────────────▶ OPEN ───────────────────────▶ HALF-OPEN
 calls pass, failures            no calls: fail at once         one trial call
 are counted ◀───────────────────────────────────────────────── success
                                 OPEN ◀──────────────────────── failure
```

In the state *open*, you give a prepared answer: a cached value, a default, or an honest error in 1 ms instead of 5 s.

**Bulkhead.** The walls that divide a ship, so that one hole doesn't sink it. At most 10 of the 40 threads may call the fraud service at the same time (a semaphore). When they are all waiting, 30 are still there for the rest.

**Rate limiting.** A *token bucket* gets 10 tokens per second and holds at most 50. Each request takes one, and without a token it gets 429. This allows a short burst of 50, and 10 per second on average. A *leaky bucket* lets requests out at a constant speed, so it smooths bursts. A *sliding window* counts the requests of the last 60 seconds.

**Backpressure.** If work arrives faster than you can finish it, a queue without a limit only hides this, until memory is full. Use a queue with a limit, and when it is full, say so (429 or 503).

The lab (§10) contains a small client with timeout, retries, jitter and circuit breaker. Each pattern is measured in a simulator and a practice project in `tooling/11_scalability.md` §6b and `practice/U00_foundations.md` (P0.2).

### 8.3 🎯 The answer

> 🎯 **"How do you make a service resilient to a slow dependency?"**
>
> "Timeouts first, and aggressive ones — a request I'll abandon at 2 seconds shouldn't hold a connection for 30. Then retries with exponential backoff *and jitter*, because without jitter every client retries at the same instant and you've built a self-inflicted DDoS on a service that was just recovering. Then a circuit breaker so that once a dependency is clearly down, I fail fast instead of queuing requests against it — that's what stops one slow service from cascading into total failure, because the real failure mode is thread pool exhaustion propagating upstream. And bulkheads to keep the pools separate so one dependency can't consume all of them.
>
> And critically: **retries require idempotency.** Retrying a non-idempotent POST is how you charge a customer twice. That's why payment APIs use idempotency keys — the client generates one, the server deduplicates on it, and the retry is safe."

---

## 9. Troubleshooting: diagnose in layers

When users report 'the API is down,' avoid immediately blaming the framework. Inspect the path from naming to application behavior.

### 9.1 The error message already tells you the layer

A request must pass five gates in order. An error at gate 3 proves that gates 1 and 2 worked.

```text
1. name → address      2. route + firewall      3. port open?        4. TLS            5. HTTP
   "Name or service       "timed out"              "Connection          "certificate      4xx, 5xx,
    not known"                                      refused"             problem"          slow
```

**Refused and timeout are different facts.** This is the most useful distinction in the whole chapter. Here are both on the wire.

*Refused:* a machine answers "nobody listens here", with a reset packet (`R`). It takes less than a millisecond:

```text
$ curl http://203.0.113.50:9999/
curl: (7) Failed to connect to 203.0.113.50 port 9999 after 0 ms: Connection refused

10.0.1.10.52896 > 203.0.113.50.9999: Flags [S]
203.0.113.50.9999 > 10.0.1.10.52896: Flags [R.]
```

So the address is right, the route works in both directions, and usually no firewall drops the packets. The program is not running, listens on another port, or only on `127.0.0.1`. (A few firewalls also reject with a reset.)

*Timeout:* nobody answers. The client repeats its SYN and then gives up:

```text
$ curl --connect-timeout 4 http://203.0.113.60:7000/
curl: (28) Connection timeout after 4000 ms

19:57:49.49  10.0.1.10.46358 > 203.0.113.60.7000: Flags [S]
19:57:50.52  10.0.1.10.46358 > 203.0.113.60.7000: Flags [S]      same packet again
19:57:51.55  10.0.1.10.46358 > 203.0.113.60.7000: Flags [S]
19:57:52.57  10.0.1.10.46358 > 203.0.113.60.7000: Flags [S]
```

The packets disappear. In a cloud the first suspect is a security group, then a missing route (also the one back), a wrong address, or a machine that is off.

| Symptom | Potential layer(s) | Useful checks |
|---|---|---|
| `Name or service not known` | DNS/config | Resolver settings, A/AAAA records, search domains, negative cache |
| DNS resolves, connection times out | Routing/firewall/transport | Reachability, destination port, security groups, load balancer, return path |
| `Connection refused` | Transport/listener | Is service listening? Correct port and interface? Is a firewall rejecting? |
| TLS certificate error | TLS/trust | SAN hostname, certificate validity, chain, trust roots, SNI |
| Tiny requests work; large ones hang | MTU/path | Tunnels, PMTUD, ICMP handling, TCP retransmits |
| Many `CLOSE_WAIT` sockets | Application socket lifecycle | Unclosed sockets, resources, shutdown paths |
| Slow but no packet loss | App, DNS, network queue, dependencies | Distributed traces, request phases, queueing, CPU, DB timing |
| Retry causes duplicate action | Application semantics | Idempotency key, transaction boundaries, durable operation identity |
| Clients run out of local ports | Endpoint/NAT connection lifecycle | Ephemeral range, connection reuse, TIME_WAIT, pool limits, proxy/NAT state |

(*Search domains* are endings from `/etc/resolv.conf` that the system adds to short names. A *distributed trace* records the time spent in each service for one request.)

### The diagnostic ladder

```bash
# Name resolution (depending on installed tools):
dig api.example.com A

# Observe HTTP, TLS and timing breakdown:
curl -v --connect-timeout 5 --max-time 15 https://api.example.com/health

# On Linux, inspect TCP sockets:
ss -tanp

# On Linux, inspect route selection:
ip route get 203.0.113.10

# Observe hop behavior (availability and permissions vary):
traceroute api.example.com
```

Do not assume the commands are universally installed or that every network allows ICMP/traceroute. When capturing traffic, avoid leaking authorization headers, cookies or personal data.

**Is the port reachable?** `nc` (netcat) only opens a connection. `-z` sends nothing, `-v` prints the result, `-w2` waits at most 2 s. The three possible answers:

```text
$ nc -zv -w2 203.0.113.50 8080
Connection to 203.0.113.50 8080 port [tcp/http-alt] succeeded!
$ nc -zv -w2 203.0.113.50 9999
nc: connect to 203.0.113.50 port 9999 (tcp) failed: Connection refused
$ nc -zv -w2 203.0.113.60 7000
nc: connect to 203.0.113.60 port 7000 (tcp) timed out: Operation now in progress
```

⚠️ Test from the machine that has the problem. Your laptop has other routes and other firewall rules than the container.

**Reading `curl -v`.** Lines with `*` are information, `>` is sent, `<` is received (shortened):

```text
*   Trying 203.0.113.50:443...                                 DNS is done, here is the address
* SSL connection using TLSv1.3 / TLS_AES_256_GCM_SHA384        TCP worked, TLS worked
*  subjectAltName: host "api.example.com" matched cert's "api.example.com"
*  SSL certificate verify ok.
> GET /health HTTP/1.1                                         the request
< HTTP/1.1 200 OK                                              the answer
```

The last line that you see shows how far it came. If it stops after `Trying`, it is a timeout at gate 2. Two helpful options: `--resolve api.example.com:443:203.0.113.50` uses this address without asking DNS, so you can test one server with the right name and certificate. `-k` ignores certificate errors: only for a diagnosis, never in code.

**Where does the time go?** `-w` prints times since the start, `-o /dev/null` throws the body away, `-s` hides the progress bar:

```text
$ curl -so /dev/null -w 'dns %{time_namelookup}  tcp %{time_connect}  tls %{time_appconnect}  ttfb %{time_starttransfer}  total %{time_total}\n' https://api.example.com/slow
dns 0.000007  tcp 0.000039  tls 0.002636  ttfb 0.512324  total 0.512432
```

The values are **cumulative**, so subtract. TLS: 0.0026 − 0.00004 ≈ 2.6 ms. The server: 0.5123 − 0.0026 ≈ 510 ms. **TTFB** (time to first byte) minus the TLS time is one round trip plus the work of the server, so here the application is slow, not the network. (The test server really waits 0.5 s.) If `tcp − dns` is large, the distance or the network is the reason; if `dns` is large, the resolver.

**`traceroute` and `mtr`** show the routers on the way. `mtr -n -r -c 3` sends three packets to each and prints a report:

```text
HOST: client                      Loss%   Snt   Last   Avg  Best  Wrst StDev
  1.|-- 10.0.1.1                   0.0%     3    0.0   0.2   0.0   0.3   0.1
  2.|-- 203.0.113.50               0.0%     3    0.1   0.1   0.1   0.1   0.0
```

Loss at a router in the middle, but not at the end, is normal: many routers don't care to answer. Only loss that continues to the last line is real.

### 9.2 Small requests work, large ones hang

This one looks like magic. The **MTU** (maximum transmission unit) is the largest packet that a link carries, usually 1,500 bytes. A VPN or tunnel adds its own header, so less remains, for example 1,400. A router that gets a packet that is too big, marked "don't fragment", drops it and sends an ICMP message: "too big, my limit is 1400". The sender then uses smaller packets. This is **PMTUD** (path MTU discovery).

If a firewall blocks all ICMP, the message never arrives. The handshake works, because its packets are small. A short request works. The first big answer disappears, is sent again, and disappears again. Test with a packet of a given size that must not be divided:

```text
$ ping -c1 -M do -s 1472 203.0.113.50          1472 + 28 bytes of headers = 1500
From 10.0.1.1 icmp_seq=1 Frag needed and DF set (mtu = 1400)
$ ping -c1 -M do -s 1372 203.0.113.50          1372 + 28 = 1400
1380 bytes from 203.0.113.50: icmp_seq=1 ttl=63 time=0.019 ms
```

(`-M do` means "do not fragment", in Linux `ping`.) Repair: allow the ICMP type "fragmentation needed", or set a smaller MTU on the tunnel.

### 9.3 A worked case

*"Since this morning the API can't reach the database. Nothing changed in the code."* From inside the API container:

1. `getent hosts db.internal` → `10.0.3.25`. The name works. Gate 1 is passed.
2. `nc -zv -w2 db.internal 5432` → `timed out`. Not refused. So the packets are dropped, and PostgreSQL itself is not the suspect.
3. Same command from another service → `succeeded`. So the database runs, and the path from *this* service is the problem.
4. What differs? The security group. The database allows port 5432 from the group `sg-api`. The API was moved to a new service yesterday evening, with the group `sg-api-v2`.

Add the rule, and `nc` succeeds. Four commands, and no look at the code. If step 2 had said *refused*, you would have checked whether PostgreSQL runs and on which address it listens. If it had *succeeded*, you would have continued upwards: password, number of connections, slow queries.

> 🎯 **The principle to state:** "I never infer a guarantee from the wrong layer. DNS resolving doesn't mean the host is reachable, a TCP handshake doesn't mean the certificate is valid, a TCP ACK doesn't mean the application committed, and a timeout doesn't mean nothing happened. So I walk up the layers and stop at the first one that fails."

---

## 10. Lab

**Setup.** A Linux container with the tools. `NET_ADMIN` allows changing firewall rules inside the container, `NET_RAW` capturing packets:

```bash
docker run -it --rm --name net --cap-add NET_ADMIN --cap-add NET_RAW python:3.14 bash
apt-get update && apt-get install -y curl dnsutils iproute2 iptables netcat-openbsd openssl tcpdump
```

Open a second terminal with `docker exec -it net bash`. You need internet access for exercises 1 to 3. Time: about 90 minutes. Drill D3.7 in `practice/U03_infrastructure.md` continues exercise 2.

**1. Subnets, on paper.** (a) How many addresses has a `/22`? (b) Which range contains `172.16.77.5/21`? (c) Do `10.1.0.0/16` and `10.1.200.0/24` overlap? (d) Cut `10.0.8.0/22` into four equal subnets.

<details markdown="1">
<summary><strong>Solution</strong></summary>

(a) 2^(32−22) = 2¹⁰ = 1,024. (b) 21 = 16 + 5, so the block size in the third number is 2³ = 8; multiples of 8: 72, 80. The range is `172.16.72.0` to `172.16.79.255`. (c) Yes, the second lies inside the first. (d) Four subnets need 2 more bits, so `/24`: `10.0.8.0/24`, `10.0.9.0/24`, `10.0.10.0/24`, `10.0.11.0/24`. Check with `ipaddress` as in §2.2.

</details>

**2. The phases of a request.**

```bash
curl -v https://example.com 2>&1 | head -40
curl -so /dev/null -w 'dns %{time_namelookup}  tcp %{time_connect}  tls %{time_appconnect}  ttfb %{time_starttransfer}  total %{time_total}\n' https://example.com
```

Run the second command three times. Calculate the duration of each phase. How long is one round trip?

<details markdown="1">
<summary><strong>What you should see</strong></summary>

`tcp − dns` is about one round trip, because the handshake takes one. With TLS 1.3, `tls − tcp` is about one more, plus some calculation. `ttfb − tls` is one round trip plus the server's work. DNS is often faster in the second run, because the resolver has cached the answer.

</details>

**3. DNS and certificate.**

```bash
dig example.com A                          # run it twice and compare the TTL
dig +trace example.com
openssl s_client -connect example.com:443 -servername example.com </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates -ext subjectAltName
```

<details markdown="1">
<summary><strong>What you should see</strong></summary>

The TTL is smaller in the second answer if both came from the same cache. (Behind a big resolver with many machines it can jump.) The trace shows the root servers, then those of `.com`, then those of `example.com`, then the address. If `+trace` gives a timeout, your network allows DNS only to its own resolver; then use the first command. The certificate lists its names under "Subject Alternative Name", with the date when it ends.

</details>

**4. Refused or timeout?** Terminal 1:

```bash
python3 -m http.server 8080 &                       # listens on all addresses
python3 -m http.server --bind 127.0.0.1 8081 &      # listens on localhost only
iptables -A INPUT -p tcp --dport 7000 -j DROP       # drop packets for port 7000 silently
ss -tlnp
ip=$(hostname -i); echo "$ip"
for port in 8080 8081 9999 7000; do nc -zv -w2 "$ip" "$port"; done
```

Predict the four results first.

<details markdown="1">
<summary><strong>Solution</strong></summary>

8080 succeeds. 8081 is **refused**: the server listens on `127.0.0.1`, not on the container's address. 9999 is **refused**: nobody listens. 7000 **times out** after 2 s: the firewall drops the packet. Remove the rule with `iptables -D INPUT -p tcp --dport 7000 -j DROP`, and 7000 is refused as well. So refused means "reached, but closed", and a timeout means "no answer".

</details>

**5. The handshake.** Terminal 1: `tcpdump -i any -nn port 8080`. Terminal 2: `curl -s http://127.0.0.1:8080/ > /dev/null`, then `ss -tan state time-wait`.

<details markdown="1">
<summary><strong>What you should see</strong></summary>

`[S]`, `[S.]`, `[.]`, then the data with `[P.]`, then `[F.]` from both sides, as in §3.2. The connection is then in TIME-WAIT for 60 seconds. Look at the local port to see which side holds it: normally the one that sent the first FIN. Python's simple server speaks HTTP/1.0 and closes by itself after the answer, and `curl` closes at almost the same moment. If the two FINs cross, both sides go to TIME-WAIT, and you see two entries.

</details>

**6. A resilient client.** Save this as `client.py` and run it with `python3 client.py`. It needs only the standard library and contains its own fake bank, which is too slow at first and healthy from call 5 on. Before you run it, predict how long call 1 and call 2 take.

```python
"""Timeout, retries with jittered backoff, and a small circuit breaker. Standard library only."""
import random
import threading
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class CircuitOpen(Exception):
    """The breaker refused the call without trying it."""


class CircuitBreaker:
    def __init__(self, max_failures: int = 3, reset_after: float = 1.0) -> None:
        self.max_failures = max_failures
        self.reset_after = reset_after
        self.failures = 0
        self.opened_at: float | None = None

    def call(self, func: Callable[[], str]) -> str:
        if self.opened_at is not None and time.monotonic() - self.opened_at < self.reset_after:
            raise CircuitOpen
        try:                                    # closed, or half-open: one trial call
            result = func()
        except OSError:
            self.failures += 1
            if self.failures >= self.max_failures:
                self.opened_at = time.monotonic()
            raise
        self.failures, self.opened_at = 0, None
        return result


def get(url: str, timeout: float) -> str:
    with urllib.request.urlopen(url, timeout=timeout) as response:
        return response.read().decode()


def call_with_retry(breaker: CircuitBreaker, url: str, attempts: int = 3) -> str:
    for attempt in range(attempts):
        try:
            return breaker.call(lambda: get(url, timeout=0.3))
        except OSError:
            if attempt == attempts - 1:
                raise
            time.sleep(random.uniform(0, 0.1 * 2**attempt))   # full jitter
    raise AssertionError("unreachable")


class Bank(BaseHTTPRequestHandler):
    healthy = False

    def do_GET(self) -> None:
        if not Bank.healthy:
            time.sleep(1)                       # too slow for the client's timeout
        try:
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"rate 0.93")
        except OSError:                         # the client has already gone
            pass

    def log_message(self, format: str, *args: object) -> None:
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), Bank)
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/rates"
breaker = CircuitBreaker()

for number in range(1, 7):
    if number == 5:
        Bank.healthy = True
        time.sleep(1.1)                         # longer than reset_after
    start = time.monotonic()
    try:
        outcome = call_with_retry(breaker, url)
    except CircuitOpen:
        outcome = "refused by the breaker"
    except OSError as error:
        outcome = f"failed: {error}"
    print(f"call {number}: {outcome:32} {time.monotonic() - start:5.2f} s")
```

<details markdown="1">
<summary><strong>Output and explanation</strong></summary>

```text
call 1: failed: timed out                 1.01 s
call 2: refused by the breaker            0.00 s
call 3: refused by the breaker            0.00 s
call 4: refused by the breaker            0.00 s
call 5: rate 0.93                         0.00 s
call 6: rate 0.93                         0.00 s
```

Call 1 makes three attempts of 0.3 s, with two short random waits between them, so between 0.9 and 1.2 s. The third failure opens the breaker. Calls 2 to 4 fail in no time and the bank gets no traffic. Before call 5, more than one second has passed: the breaker allows a trial (half-open), it succeeds, and the breaker closes.

`except OSError` catches timeouts and refused connections, because `TimeoutError`, `ConnectionError` and `URLError` are all subclasses. ⚠️ `HTTPError` is one too, so this example would also retry a 404. A real client retries only 429, 502, 503, 504 and connection problems, and only for idempotent requests. It also needs a lock around the breaker if several threads use it. Libraries: `tenacity` for retries, `pybreaker` for the breaker.

</details>

---

## 11. Self-check

1. TCP vs UDP — three differences and when you'd pick UDP.
2. What is TIME_WAIT, why does it exist, and how do you avoid exhausting ports?
3. Safe vs idempotent. Which methods are which? Why does POST need idempotency keys?
4. 401 vs 403. 502 vs 503 vs 504.
5. Why is asymmetric crypto only used for the handshake?
6. What is forward secrecy and why does it matter?
7. Why can't a CNAME live at the zone apex?
8. Why is DNS-based failover unreliable?
9. L4 vs L7 load balancing. Liveness vs readiness probes.
10. Why must retries have jitter?
11. Describe the circuit breaker states and what problem it solves.
12. How many addresses are in a `/20`? What makes a VPC subnet "public"?
13. What does NAT do, and why do idle connections through NAT die?
14. Small requests work and large ones hang. Which layer, and what do you check?
15. "Name or service not known", "connection timed out", "connection refused", certificate error — what does each one already rule out?
16. Which range contains `10.0.37.9/20`? Do it without a tool.
17. Your load balancer returns occasional 502s and the application logs nothing. What do you suspect?
18. Why can't you trust `X-Forwarded-For`?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** TCP has a connection with a handshake, delivers bytes completely and in order, and controls its speed; UDP sends single messages with none of that. UDP when late data is worthless (voice, video), when a question and answer fit in one packet (DNS), or as the base for a protocol with its own rules (QUIC).

**2.** The side that closes first keeps the connection for 2 × MSL, 60 s on Linux. Late packets can't be taken for data of a new connection, and a lost last ACK can be repeated. Each entry blocks an ephemeral port for that destination, so about 470 new connections per second are the limit. Reuse connections with a pool and keep-alive.

**3.** Safe: the client asks for no change (GET, HEAD). Idempotent: repeating has the same intended effect as once (GET, HEAD, PUT, DELETE). POST is neither, and PATCH isn't by definition. After a timeout the client doesn't know whether the POST was executed; with the same key, the server recognises the repetition and returns the first result.

**4.** 401: not authenticated, log in. 403: authenticated, but not permitted. 502: the proxy got no valid answer from the application. 503: no capacity or no healthy instance now. 504: the application didn't answer in time, and may still be working.

**5.** It is slow and only suited to small inputs. It proves the identity and helps to agree on a shared key; then fast symmetric encryption protects the data.

**6.** Each connection uses a fresh key exchange whose secrets are thrown away. Someone who records traffic today and steals the server's private key later still can't decrypt it.

**7.** A CNAME says that everything about this name is found elsewhere, so no other record may exist beside it. The apex must have NS and SOA records. Use the provider's ALIAS record, which answers with addresses.

**8.** Caches keep the old address until the TTL ends, some clients ignore the TTL, and open connections don't ask again. Use a load balancer with health checks behind a stable address.

**9.** L4 distributes connections by address and port, for any protocol. L7 understands HTTP, distributes requests, routes by path or host and ends TLS. Liveness: restart if it fails. Readiness: no traffic while it fails. A database check in liveness causes restart loops.

**10.** Clients that failed at the same moment would all come back at the same moment and overload the service again. A random wait spreads them.

**11.** Closed: calls pass, failures are counted. Open: after N failures, calls fail at once without being sent. Half-open: after a cool-down one trial decides between closed and open. It stops a slow dependency from occupying all threads and gives it time to recover.

**12.** 2¹² = 4,096. Its route table sends `0.0.0.0/0` to an internet gateway.

**13.** It rewrites the private source address and port to a public one and remembers the mapping, so that answers come back. The table is limited, so mappings without traffic are deleted (after 350 s on an AWS NAT gateway). Use TCP keepalive, a shorter idle limit in the pool, or a check before use.

**14.** The network layer: MTU. A tunnel carries only smaller packets, and the ICMP message "fragmentation needed" is blocked. Check with `ping -M do -s <size>`; allow this ICMP type or lower the MTU.

**15.** Name error: nothing further has been tried; look at DNS. Timed out: the name was resolved; packets or answers are lost on the way. Refused: name and route work and the machine answered, but nothing listens on this port and address. Certificate error: name, route and port work, and TLS has started.

**16.** 20 = 16 + 4, so blocks of 2⁴ = 16 in the third number: 32, 48. The range is `10.0.32.0` to `10.0.47.255`.

**17.** The application closes idle keep-alive connections earlier than the load balancer, which then sends a request on a closed connection. Set the application's keep-alive timeout above the load balancer's idle timeout. Also check restarts of instances at those times.

**18.** Every client can send the header, and proxies append to it. Only the entries that your own proxies added, at the right end, are reliable. Configure the list of trusted proxies.

</details>

**Tomorrow: Week 3 exam.**
