---
id: "0008-credit-accounting"
title: "ADR 0008: Credit accounting: snapshot accounts, held reservations, a settle sweep"
sidebar_label: "0008 Credit accounting: snapshot accounts, held reservations, a settle sweep"
sidebar_position: 8
description: "Architecture decision record 0008 of LinguFlow: Credit accounting: snapshot accounts, held reservations, a settle sweep."
---

# 0008 — Credit accounting: snapshot accounts, held reservations, a settle sweep

:::info[Synced from the repository]
Generated from `docs/adr/0008-credit-accounting.md` in the LinguFlow repository at commit `37f3c9a` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted (2026-12-07; the owner confirmed anniversary periods and no refund of monthly credits across a renewal). Numbered 0008 because 0007 is taken by the access/share-links work running in parallel.

**Context.** Design §9.2 fixes the rules: plans belong to workspaces, everything that costs money is a `BillableTask` priced in credits, credits move only through the append-only `usage_ledger` (reserve → commit/release), "balance = sum of the ledger, with a snapshot for fast reads". It leaves open where the snapshot lives, how monthly and bought credits differ, who settles a job, when a period starts, and what guests get (BRAINSTORM §12.4: three trial hints).

**Options for settling a job.**
1. The Python worker writes commit/release itself when it finishes. Puts pricing and ledger rules in two languages.
2. The worker only reports usage in `jobs.result.usage`; the Rust server sweeps finished jobs and settles their reservations. (Chosen.)
3. A Postgres trigger on `jobs`. Hides business rules in SQL and is hard to test.

**Decision.**
- **Snapshot:** `credit_accounts` (one row per workspace, created on first use) holds `monthly_balance` and `purchased_balance`. Every change writes the account and a ledger row in the same transaction, so `sum(usage_ledger.credits) = monthly_balance + purchased_balance` always holds (tests assert it). Reads never sum the ledger.
- **Two buckets:** the monthly grant expires at `period_end` (an `expire` row), purchased credits never expire. Spending takes monthly first; refunds go back to purchased first.
- **Periods keep the account's anniversary** (`anchor_at + k months`, each boundary computed from the anchor so a 31st stays a month end), not the calendar month, so renewals spread over the day and line up with a future subscription's `period_end`. Accounts renew lazily on first use and through the hourly `billing.renew_credits` job, so idle accounts are current too.
- **Team** grants `monthlyCredits × seats` into one workspace pool, per §9.2.
- **Reservations:** `service::enqueue_billable` enqueues the job and holds the estimate in the caller's transaction, so a rejected reservation rolls the job back. A `credit_reservations` row per job is the idempotency key (plus a unique `(job_id, entry)` index on the ledger): settling twice is a no-op, which a job that runs more than once needs.
- **Settlement:** every API instance runs a 10 s sweep (`FOR UPDATE SKIP LOCKED`) over held reservations whose job has `succeeded` (commit the actual `result.usage`, priced by `BillableTask::credits`; the estimate if the worker reported none) or `failed`/vanished (release). An overrun is charged as far as the balance allows and logged; estimates should be upper bounds. Monthly credits held across a renewal are not refunded (they expired with their period).
- **Daily cap** (Free: 5) counts what reservations made since midnight in the workspace owner's time zone hold or were charged; released ones do not count.
- **Guests** get a one-off 3-credit trial usable only for hints, never renewed; other AI answers `403 registration_required`. On registration the next use expires the trial and makes the first monthly grant.
- **Errors:** `402 insufficient_credits`, `402 daily_credit_cap` (with `details.resetsAt`).
- `GET /api/v1/me/capabilities[?workspaceId=]` returns the evaluated plan limits and credit summary of the caller's personal workspace, or of a workspace they belong to (`404` otherwise). Feature flags join this payload when a flag table exists.

**Consequences.** One place (Rust) prices and settles; workers stay simple and idempotent. Up to ~10 s pass between a job finishing and its refund showing. Billing reads `workspaces`/`plans`/`users` (plan, seats, owner kind and time zone) and `jobs` status directly; workspace membership moves to the access module's service once it exists. No payment provider yet: `service::add_purchased_credits` is the hook a P3 payment webhook will call.
