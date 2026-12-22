# Workshop Project 6 — fleetpulse: An IoT Telemetry Platform

> **Mission:** build Drill 5 and your actual production domain — thousands of devices reporting over MQTT, a real-time dashboard and an archival analytics path — so that the "IoT Core is MQTT" story on your CV becomes a system you've run. **Portfolio pitch:** shows range beyond CRUD-and-payments — streaming, async at scale, the hot-path/cold-path split, and a protocol most engineers can't discuss. It's also your asyncio showcase: 2,000 concurrent simulated devices is where the event loop earns its keep.

**Stack:** Python asyncio, an MQTT broker (Mosquitto or EMQX in compose), `aiomqtt`, Redis, FastAPI + SSE, Parquet (pyarrow) + DuckDB, a small web dashboard. **Repo name:** `fleetpulse`. **Effort:** 2 weeks.

---

## Architecture (the hot/cold split is the whole idea)

```
2000× async device simulators ──MQTT QoS1──▶ broker ──▶ ingestion service (asyncio)
   (retained status, LWT)                                    │
                                          ┌─────────────────┴─────────────────┐
                                    HOT PATH                              COLD PATH
                              rolling aggregates → Redis            batch → Parquet (partitioned
                              → SSE → live dashboard                by date/device) → DuckDB queries
```

## Milestones

**M1 — The device fleet (Day 85).** 2,000 simulated devices as asyncio tasks (this is the point — one thread, thousands of concurrent connections, the event-loop model from Foundations 1/Week 2 at real scale): each connects with a **Last Will** message (retain set), publishes status every 30 s at **QoS 1**, and occasionally "dies" (drops without disconnecting) so LWT fires. Bounded with a semaphore; clean cancellation on shutdown. **Say the number: 2,000 devices × every 30 s ≈ 67 msg/s sustained** — compute it in the README before choosing anything.

**M2 — Ingestion (Day 86–87).** An async consumer: dedup by `(device_id, seq)` (at-least-once → idempotent, the five-costume idea in its MQTT costume), use **server receive time** for ordering (device clock skew — Foundations 6), update rolling aggregates in Redis. Backpressure: bounded queues, and a documented drop/shed policy when a burst exceeds capacity.

**M3 — Hot path + dashboard (Day 88, 92).** FastAPI **SSE** endpoint streaming fleet health; a live dashboard (fleet map/grid, per-device last-seen, online count). Argue SSE over WebSockets in the README (one-directional → simpler, auto-reconnect, plain HTTP — Week 7's exact reasoning). **Offline detection is an *absence* problem** (Drill 5): LWT gives instant ungraceful-disconnect signals; a sweep over Redis `last_seen` catches the rest; grace periods prevent flapping — implement all three.

**M4 — Cold path (Days 93–94).** Batch raw telemetry to **Parquet**, partitioned by date and device type; query 90 days of history with **DuckDB** (columnar analytics in-process — a data-engineering literacy checkbox the reading barely touched). One notebook of real analyses: fleet uptime, per-model failure rates, the daily heartbeat pattern.

**M5 — Load to failure (Day 92) + write-up (Day 98).** Scale simulators until ingestion falls behind; watch lag on the dashboard; find and name the bottleneck; fix one thing; re-measure. **Blog post 6:** *"2,000 devices, one event loop: an MQTT platform in Python."*

## Concepts exercised

MQTT QoS 0/1/2 and why 1+idempotency wins · retained messages, Last Will, session persistence · asyncio at scale (thousands of tasks, semaphores, cancellation, backpressure) · the hot-path/cold-path pattern · SSE vs WebSockets, chosen with reasons · absence-detection · clock skew and server-time ordering · columnar storage + Parquet partitioning + DuckDB (data-engineering literacy) · streaming ingestion and load analysis.

## Interview stories this buys

"You mention IoT Core on your CV — how does MQTT work?" → a running fleet with LWT and retained status, not a definition. · "Design a telemetry system" → you've built the hot/cold split. · "Real-time to the browser?" → SSE, with the trade-off argued. · "asyncio at scale?" → 2,000 concurrent devices on one loop, and the bottleneck you found. · "How do you detect a device is offline?" → the three-mechanism absence answer, implemented.

## Stretch

Per-device X.509 auth (the fleet-security answer, real) · a time-series DB (Timescale/Influx) as a third middle path, benchmarked against the Parquet cold path · anomaly alerts feeding gatekeeper-protected notifications · replay: reprocess a day of Parquet through the hot path (event-sourcing intuition).
