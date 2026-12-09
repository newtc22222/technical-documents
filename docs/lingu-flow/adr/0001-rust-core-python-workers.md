---
id: "0001-rust-core-python-workers"
title: "ADR 0001: Rust core API, Python workers"
sidebar_label: "0001 Rust core API, Python workers"
sidebar_position: 1
description: "Architecture decision record 0001 of LinguFlow: Rust core API, Python workers."
---

# 0001 — Rust core API, Python workers

:::info[Synced from the repository]
Generated from `docs/adr/0001-rust-core-python-workers.md` in the LinguFlow repository at commit `37f3c9a` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted

**Context.** The rewrite optimises for speed and hosting cost. Hot paths are many concurrent SSE/WebSocket connections, card reviews, paper generation and scoring. AI/speech tooling is strongest in Python.

**Decision.** Core API in Rust (Axum + SQLx, deliberately plain code: few macros, few generics). AI, TTS and speech in a Python worker that only consumes jobs.

**Consequences.** Low RAM/CPU per instance and stable tail latency; the team must learn Rust. Fallback if that proves too costly: Go (chi + sqlc) with the same schema and job contract.
