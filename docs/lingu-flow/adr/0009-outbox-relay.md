---
id: "0009-outbox-relay"
title: "ADR 0009: Outbox relay: events become per-consumer jobs"
sidebar_label: "0009 Outbox relay: events become per-consumer jobs"
sidebar_position: 9
description: "Architecture decision record 0009 of LinguFlow: Outbox relay: events become per-consumer jobs."
---

# 0009 — Outbox relay: events become per-consumer jobs

:::info[Synced from the repository]
Generated from `docs/adr/0009-outbox-relay.md` in the LinguFlow repository at commit `37f3c9a` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted (2026-12-07; the owner accepted the design: unordered events, empty consumer registry for now, retention as a follow-up). Numbered 0009; the FSRS/study work running in parallel takes ADR 0010 and migration 0009.

**Context.** Design §1 rules 2–3: domain events go to `outbox` in the same transaction as the change, a relay forwards them, consumers record `processed_events` so a redelivery is a no-op. ADR 0002 keeps Postgres as the only queue until ~50 jobs/s; NATS JetStream comes later. `access.*` events were already written but nothing read them, and P1 adds `learning.answered` (streak, XP, statistics). Open points: what the relay hands events to without NATS, how a failing consumer retries without blocking the others, and how `processed_events` is used.

**Options.**
1. The relay calls in-process consumers directly and sets `published_at` when all succeed. Keeps order, but one failing consumer blocks every event behind it (or needs its own per-consumer cursor and retry state).
2. A cursor per consumer (`consumer_offsets`), each consumer reading the outbox in order. Ordered and isolated, but rebuilds retries, leases and backoff that `jobs` already has.
3. **The relay turns each event into one job per interested consumer** (`event.<consumer>`, payload = the event) in the transaction that sets `published_at`; the existing job runner handles them. (Chosen.)

**Decision.**
- `outbox::publish(tx, topic, payload)` is the only producer API. It also runs `pg_notify('outbox', topic)`, which fires on commit, so the relay wakes immediately; it still polls every 30 s for anything missed.
- `outbox::relay::relay_batch` claims up to 200 unpublished rows (`FOR UPDATE SKIP LOCKED`, oldest first), enqueues the jobs with one `jobs::enqueue_batch` and sets `published_at`, in one transaction. Every API instance can run it. Events no consumer wants are just marked published.
- A consumer is `outbox::Consumer { name, topics, handler, max_attempts }`, listed in `outbox::consumers::ALL`. Topic patterns: exact, `prefix.*`, or `*`. `name` is permanent: it keys `processed_events` and the job kind.
- `outbox::handle_once` runs the handler in a transaction that first inserts `(consumer, event_id)` into `processed_events` (`ON CONFLICT DO NOTHING`). Already there → skip. Handler error → both roll back and the job retries with the queue's backoff until `max_attempts`, then stays `failed` with the error. Two concurrent runs serialize on the primary key, so the handler commits once. `mark_processed(conn, consumer, event_id)` is the same guard for code that manages its own transaction. Side effects outside Postgres (email, push) must be idempotent by `event_id` themselves.
- The job runner now also wakes on `NOTIFY jobs` instead of only polling every 30 s, so a consumer runs within a moment of the event's commit.

**Consequences.**
- No ordering between events, even for one consumer. Consumers must be commutative or compare a version/timestamp carried in the payload (e.g. `reviewedAt`).
- Retries are per consumer (job kind), but execution is not isolated: one runner per process takes jobs one at a time, so a slow handler delays `guest.purge` and `billing.renew_credits` too. The first real consumer must come with a per-handler timeout.
- `NOTIFY` fails the commit if Postgres' notify queue (8 GB) is full, which only happens when a listening session is stuck in a transaction; `jobs::enqueue` already carries the same risk. If it ever bites, drop the notify from `publish` and poll more often.
- One extra `jobs` row per (event, consumer). Fine at P0–P1 volumes; the jobs table already needs a retention job (follow-up, together with `processed_events`, which grows one row per handled event).
- **Enabling a consumer:** during a rolling deploy an older relay can mark events published without the new consumer's job. Deploy, then backfill `event.<name>` jobs from `outbox` for events since the deploy began (`handle_once` makes overlap harmless). **Removing a consumer:** delete its queued `event.<name>` jobs, since no runner claims them any more.
- A consumer added later does not see events published before it existed. Published rows stay in `outbox` (no retention yet), so a backfill is a one-off `INSERT INTO jobs … SELECT … FROM outbox`. The audit log (BRAINSTORM §1) will be such a consumer over `access.*`.
- Only Rust consumers for now. A Python consumer would be registered by name and topics here and claim its `event.<name>` jobs, using the same `processed_events` insert.
- Moving to NATS JetStream: `relay_batch` publishes to a stream instead of enqueuing jobs, consumers become durable subscriptions, `handle_once` stays. Producers do not change.
