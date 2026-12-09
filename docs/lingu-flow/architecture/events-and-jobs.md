---
id: "events-and-jobs"
title: "Events and jobs"
sidebar_label: "Events and jobs"
sidebar_position: 3
description: "Outbox topics and payloads, consumers, job kinds and the server's background loops."
---

# Events, jobs and background loops

:::info[Synced from the repository]
Generated from `docs/architecture/events-and-jobs.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

Three kinds of asynchronous work run in LinguFlow, all on Postgres (ADR [0002](../adr/0002-postgres-as-queue.md)):

- **Outbox events:** a fact written by `outbox::publish` in the transaction of the change, delivered to every interested consumer at least once, unordered (ADR [0009](../adr/0009-outbox-relay.md)).
- **Jobs:** a unit of slow work in the `jobs` table, enqueued with `jobs::enqueue` in the transaction that caused it and claimed by the server or by the Python worker. A job may run more than once: handlers are idempotent.
- **Background loops:** timers inside every API process (`background.rs`). They are not jobs; with `RUN_BACKGROUND_TASKS=false` none of them (and no job runner) start.

Pinned at commit `6fb0595` (v1.0.0). Module details: [`modules.md`](./modules.md); tables: [`data-model.md`](./data-model.md).

## Outbox events

| Topic | Main payload fields | Publisher | Consumers |
|---|---|---|---|
| `access.grant_changed` | `resourceId`, `principalType`, `principalId`, `role` (null on revoke), `expiresAt`, `by` | access | `audit` |
| `access.settings_changed` | `resourceId`, `by`, `allowFork`, `allowReshare`, `hideAnswersUntilSubmit` | access | `audit` |
| `access.share_link_created` | `resourceId`, `linkId`, `maxRole`, `by` | access | `audit` |
| `access.share_link_revoked` | `resourceId`, `linkId`, `revokedJoined`, `by` | access | `audit` |
| `access.share_link_joined` | `resourceId`, `linkId`, `userId`, `role` | access | `audit` |
| `access.content_reported` | `resourceId`, `reportId`, `reason` (never the reporter) | moderation | `audit` |
| `access.moderation_appealed` | `resourceId`, `by` | moderation | `audit` |
| `access.resource_hidden`, `access.resource_removed`, `access.resource_restored`, `access.reports_dismissed` | `resourceId`, `by`, `reason`, `reportsClosed` | moderation (one `match` on the decision) | `audit` |
| `learning.answered` | `answerId`, `userId`, `correct`, `source`, `weight`, `reviewedAt` + source fields | learning (`flashcard`, 1.0), assessment (`exam`, 1.0 / 0.8), stats (`mistakes`, 1.0), game (`game`, 0.3) | `activity` |
| `learning.answer_undone` | `answerId`, `userId`, `cardId` | learning | `activity` |
| `assessment.attempt_graded` | `attemptId`, `userId`, `kind`, `blueprintId`, `blueprintVersionId`, `status`, `raw`, `max`, `scaled`, `items[]` (per-item evidence) | assessment | `exam_stats` |

Source-specific fields of `learning.answered`: flashcard `cardId`, `deckId`, `noteVersionId`, `rating`, `stateBefore`, `elapsedMs` (ADR [0010](../adr/0010-fsrs-study.md)); exam `attemptId`, `position`, `questionVersionId`, `mode`, `elapsedMs`; mistakes `questionVersionId`; game `noteVersionId`, `game`. `access.*` covers every topic above that starts with `access.`; the `audit` consumer subscribes to that pattern.

### Consumers

Registered in `outbox/consumers.rs`. The name is permanent: it keys `processed_events` and the job kind `event.<name>`.

| Consumer | Module | Topics | Timeout | Max attempts | Writes |
|---|---|---|---|---|---|
| `audit` | audit | `access.*` | 10 s | 10 | `audit_log` |
| `activity` | gamification | `learning.answered`, `learning.answer_undone` | 10 s | 10 | `activity_answers`, `activity_days` (10 XP × weight) |
| `exam_stats` | stats | `assessment.attempt_graded` | 10 s | 10 | `exam_results`, `exam_outcomes` |

Each consumer resolves the event's user with `identity::service::lock_live_user`, so an event of a guest merged meanwhile counts for the member (ADR [0027](../adr/0027-guest-progress-merge.md)).

### Delivery

```mermaid
sequenceDiagram
  participant S as service (any module)
  participant DB as Postgres
  participant R as relay (background.rs)
  participant J as job runner (server)
  participant C as consumer handler
  S->>DB: BEGIN, change rows, INSERT outbox, pg_notify('outbox')
  S->>DB: COMMIT
  DB-->>R: NOTIFY outbox (or 30 s poll)
  R->>DB: claim ≤ 200 unpublished rows (SKIP LOCKED)
  R->>DB: one jobs row event.<consumer> per interested consumer, set published_at
  DB-->>J: NOTIFY jobs
  J->>DB: claim event.<consumer>
  J->>C: handle_once(event), statement_timeout = timeout
  C->>DB: INSERT processed_events (consumer, event_id) ON CONFLICT DO NOTHING
  alt already there
    C-->>J: skip
  else new
    C->>DB: write consumer tables, COMMIT
  end
  Note over J,C: error or timeout: rollback, job retried with backoff up to max_attempts (10), then left failed
```

A 5-minute backfill per consumer queues `event.<consumer>` jobs for published events the consumer has neither handled nor got a job for (ADR [0012](../adr/0012-activity-and-audit-consumers.md)). It scans from `outbox_consumers.enabled_at` while the consumer was enabled less than 2 days ago, otherwise only the last hour (`BACKFILL_WINDOW`, `BACKFILL_ROLLOUT` in `background.rs`); an older gap is not recovered by itself. A job that ended `failed` after its last attempt counts as a job: the backfill skips that event, and the job is requeued by hand. Events published before a consumer existed are backfilled by the migration that adds it.

## Job kinds

| Kind | Enqueued by | Claimed by | Credits (`BillableTask`) | When |
|---|---|---|---|---|
| `event.<consumer>` | outbox relay, backfill | server | — | per event and consumer |
| `guest.purge` | `background.rs` scheduler | server (`identity/service.rs`) | — | daily; deletes guests inactive 30 days, 500 per batch |
| `billing.renew_credits` | `background.rs` scheduler | server (`billing/service.rs`) | — | hourly; renews credit periods |
| `email.send` | identity (sign-up, forgot password, resend verification) | server (`identity/email.rs`) | — | on request; Resend, `Idempotency-Key` per job |
| `fsrs.optimize` | learning (daily sweep, `POST /api/v1/study/settings/optimize`) | server (`learning/optimizer.rs`) | — | ≥ 400 reviews; refit after 30 days; ≤ 500 learners per sweep |
| `ai.library_notes` | library (`generate`) | worker `library_notes.py` | `GenerateNotes` (2 per 10 notes), library workspace | on request, cached by params |
| `ai.exam_questions` | bank (`generate`) | worker `exam_questions.py` | `GenerateQuestions` (5 per 10), bank's workspace | on request, cached per workspace |
| `ai.writing_grade` | assessment (submit, overdue close, retry) | worker `writing_grade.py` | `GradeWriting` (10 per 350 words), sitter's personal workspace or the weekly free grant | per answered essay |
| `tts.render` | media (first save of a script in a bank) | worker `tts.py` | `Tts` (1 per 1,000 characters), bank's workspace | once per content hash |

The server claims `SERVER_JOB_KINDS` (`guest.purge`, `billing.renew_credits`, `email.send`, `fsrs.optimize`) plus one `event.<name>` per consumer; the worker claims the kinds in its `HANDLERS`. A kind nobody claims stays `queued` (and keeps any credit hold), so a worker for a new kind must be deployed before (or with) the API that enqueues it. `BillableTask::Hint` and `GradeSpeaking` are priced but have no job yet.

Paid jobs: `billing::service::enqueue_billable` (or `reserve`) holds the estimate in the caller's transaction; the worker reports `result.usage`; the settle loop commits the actual usage or releases the hold when the job failed (ADR [0008](../adr/0008-credit-accounting.md)).

## Background loops

| Loop | Every | Does |
|---|---|---|
| relay | `NOTIFY outbox` or 30 s | outbox → `event.<consumer>` jobs |
| backfill | 5 min | missed `event.<consumer>` jobs (≤ 1000 per call) |
| job runner | `NOTIFY jobs` or 30 s | claims and runs server job kinds, one at a time |
| guest purge scheduler | 24 h | enqueues `guest.purge` unless one is pending |
| credit renewal scheduler | 1 h | enqueues `billing.renew_credits` |
| FSRS scheduler | 24 h | enqueues `fsrs.optimize` for learners due a fit |
| settle beat | 10 s | settles credit reservations; collects finished `ai.library_notes`, `ai.exam_questions`, `ai.writing_grade`, `tts.render` results; removes former staff from the library workspace |
| overdue attempts | 60 s | closes timed attempts 60 s past their deadline, ≤ 200 per pass, so an attempt closes up to about 2 minutes after its deadline (more under a backlog); its score follows when grading and consumers run, and an essay whose grading fails stays pending (ADR [0026](../adr/0026-overdue-attempt-sweep.md)) |

Every loop is safe on several instances (`SKIP LOCKED`, advisory locks), but the in-process rate limits are not: run one API instance per environment until they move to Valkey ([`STATUS.md`](../status.md#known-technical-debt)).
