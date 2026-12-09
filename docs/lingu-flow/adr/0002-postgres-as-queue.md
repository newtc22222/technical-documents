---
id: "0002-postgres-as-queue"
title: "ADR 0002: Postgres as the first job queue"
sidebar_label: "0002 Postgres as the first job queue"
sidebar_position: 2
description: "Architecture decision record 0002 of LinguFlow: Postgres as the first job queue."
---

# 0002 — Postgres as the first job queue

:::info[Synced from the repository]
Generated from `docs/adr/0002-postgres-as-queue.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted

**Context.** A separate broker (NATS, RabbitMQ) is one more paid, operated service, and early traffic is small.

**Decision.** `jobs` table claimed with `FOR UPDATE SKIP LOCKED`, woken by `pg_notify('jobs')`; `outbox` table for domain events. All access goes through `modules/jobs.rs` (Rust) and `lingu_worker.queue` (Python).

**Consequences.** Jobs commit atomically with the change that caused them. Move to NATS JetStream when sustained load exceeds ~50 jobs/s or many independent consumers need fan-out; only the two queue modules change.
