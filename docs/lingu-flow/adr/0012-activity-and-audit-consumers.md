---
id: "0012-activity-and-audit-consumers"
title: "ADR 0012: First outbox consumers: learner activity (streak, XP) and the audit log"
sidebar_label: "0012 First outbox consumers: learner activity (streak, XP) and the audit log"
sidebar_position: 12
description: "Architecture decision record 0012 of LinguFlow: First outbox consumers: learner activity (streak, XP) and the audit log."
---

# 0012 — First outbox consumers: learner activity (streak, XP) and the audit log

:::info[Synced from the repository]
Generated from `docs/adr/0012-activity-and-audit-consumers.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted (2026-12-07; the owner approved the XP rule below: 10 XP per answer, right or wrong). Numbered 0012 because the legacy import (PR #7) holds ADR 0011; the migration is `0010_activity_audit.sql`, and the parallel learning/settings work reserves migration 0011 and ADR 0013.

**Context.** ADR 0009 delivers each outbox event as one job per consumer, unordered, at least once, and leaves `consumers::ALL` empty with two consumers lined up: the audit log of sharing changes (BRAINSTORM §1.2: "teachers need to know who changed the test") and streak/XP from `learning.answered` (design §4.11, BRAINSTORM §5). It also asks the first real consumer to bring a per-handler timeout and a story for rolling deploys. ADR 0010 already computes a streak, on every request, by scanning `review_logs` (flashcards only, at most 400 days back). BRAINSTORM §0 wants every answer from every source (flashcards now, drills and games later) to feed the same evidence stream, so the streak should not stay tied to the flashcard log.

**Options for the streak.**
1. Keep ADR 0010's scan and add a separate gamification streak. Two streaks that can disagree.
2. **One activity table fed by `learning.answered`, read by `/study/streak`** (chosen). Source-agnostic and O(active days), at the cost of being a moment behind the answer.
3. Learning writes the activity row in the review transaction. Always current, but every future source (drills, games) would have to know about gamification, which is what events are for.

**Decision.**
- **`activity` consumer** (`modules/gamification`) on `learning.answered` and `learning.answer_undone`. `activity_answers` keeps one row per `answerId`: the learner's local day (from `reviewedAt` in `users.time_zone` at handling time), the XP and `counted`. A new answer inserts its row (`ON CONFLICT DO NOTHING`) and adds 1 answer and its XP to `activity_days (user_id, day)`. An undo flips `counted` and subtracts the same day and XP; an undo that arrives **before** its answer inserts a tombstone, so the late answer never counts. The answer id, not the event id, is the key, so a re-published answer also counts once.
- **XP** (owner-approved): 10 per answer × `weight` (clamped 0–1, default 1), right or wrong. XP measures effort (BRAINSTORM §5.1); paying more for "correct" would reward pressing Good without knowing. `GET /api/v1/me/xp` → `{ total, today }`. Levels, missions and badges stay P2/P4.
- **Streak:** `GET /study/streak` keeps its shape, now computed from `activity_days` over the whole history (no 400-day cap). A day counts with at least one answer (ADR 0010); at-risk from 18:00 local is unchanged. `/study/history` and `/study/today` still read `review_logs` (flashcard counts, always current).
- **`audit` consumer** (`modules/audit`) on `access.*`: one `audit_log` row per event (`event_id` primary key): resource, actor (`by`, or `userId` for a join), action (topic without `access.`), the payload as `details`, and the event's `createdAt`. No foreign keys, so the log outlives purged guests and deleted resources and an event never fails on a missing subject. `GET /api/v1/resources/{id}/audit?before=&limit=` lists it newest first by the event's `createdAt` (events arrive unordered). That is the change's transaction start, so two overlapping changes can list in a different order than they committed; exact commit order would need a commit-sequence column on `outbox` (follow-up), for managers only (the same check as the grant list), with the actor's display name.
- **Timeout:** `Consumer.timeout` (10 s for both). `handle_once` sets `statement_timeout` for the transaction and wraps the run in a Tokio timeout one second longer; a run past it rolls back, is not marked processed and retries with the queue's backoff.
- **Missed events:** the migration backfills both tables from `review_logs` and `outbox` (history before the consumers existed). At startup and then every 5 minutes, every instance runs `relay::backfill` for each consumer. It scans from the consumer's `outbox_consumers.enabled_at` (set by its migration) for two days after enabling, so a rollout of up to two days needs no manual step (a longer one still needs ADR 0009's manual backfill from the deploy start), and the last hour after that. The scan uses a partial index on `outbox.published_at`. A new consumer's migration inserts its own `outbox_consumers` row. Backfills take one advisory lock, so two instances never give an event two jobs; each call queues at most 1000 jobs and a pass repeats until a call returns less, so a backlog drains in that pass instead of aging out of the window: it queues the consumer's job for published events it has neither handled nor got any job for (a job that ended `failed` was given up on purpose and is requeued by hand), closing the rolling-deploy gap ADR 0009 describes. Accounts that no longer exist are skipped (their rows were deleted with them).

**Consequences.**
- The streak and XP lag an answer by the relay plus one job (normally well under a second; the runner wakes on `NOTIFY`). A screen that shows "reviewed today" right after grading should read `/study/today` (log) rather than `/study/streak`.
- A day belongs to the time zone the learner had when the answer was handled. Changing time zone later does not move past days; at worst the current streak counts a day "after" today as part of the longest run only.
- `activity_answers` grows one small row per answer and `audit_log` one per sharing change; both join the retention follow-up with `jobs` and `processed_events` (ADR 0009). Imported legacy users start at streak 0 (ADR 0011 imports no review history).
- Streak freeze, group streaks and the daily goal as the threshold for a streak day (design §4.11 says "minimum goal"; ADR 0010 chose ≥ 1 review) remain product decisions for later; they change only `gamification::service`.
