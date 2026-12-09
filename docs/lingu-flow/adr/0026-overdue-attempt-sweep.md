---
id: "0026-overdue-attempt-sweep"
title: "ADR 0026: Overdue timed attempts are closed by a background sweep"
sidebar_label: "0026 Overdue timed attempts are closed by a background sweep"
sidebar_position: 26
description: "Architecture decision record 0026 of LinguFlow: Overdue timed attempts are closed by a background sweep."
---

# 0026 — Overdue timed attempts are closed by a background sweep

:::info[Synced from the repository]
Generated from `docs/adr/0026-overdue-attempt-sweep.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted (2026-12-08). The owner picked "Tự chốt bài thi quá hạn" as the next step after passkeys. No migration.

**Context.** A timed attempt (ADR 0015) has one deadline plus 30 s of grace. Until now it closed only when the sitter's own request touched it after the deadline (`GET /attempts/{id}`, a save, `GET /attempts` history). A learner who closed the tab got no score, no statistics or mistake-notebook entries (ADR 0017), no AI writing grading (ADR 0020) and no XP or streak day (exam XP, BRAINSTORM §0) until they came back, possibly days later, and the streak day was then missed for good.

## Decision

- `assessment::service::close_overdue` runs every **60 s** from the server's background tasks (`background::close_overdue_attempts`). It repeatedly locks the open attempt whose deadline passed longest ago, at least **60 s** ago with `FOR UPDATE SKIP LOCKED` (index `attempts_open`), and runs the same `finish` as a late read, each attempt in its own transaction: writing gradings are requested and paid as on submit, the attempt is scored, `assessment.attempt_graded` and the `learning.answered` events (dated at the deadline) are published.
- Why 60 s and not the 30 s grace: a save counts as on time by when it **arrived**, but it takes the attempt's row lock later. The router drops a request after 15 s, so 30 s of grace plus more than 15 s means every save that arrived within the grace has finished (or been dropped) before the sweep can lock the attempt. A sitter's own late read still closes it after 30 s, as before.
- At most **200** closures per pass; the rest wait for the next beat. An attempt whose close or commit fails is rolled back, logged and skipped for the rest of the pass (failures do not count toward the 200, so a pass always reaches the attempts behind them); the next beat retries it. Each close runs with `lock_timeout = 2s`: if the sitter's own request holds a lock it needs (their workspace's credits), the sweep moves on instead of stalling everyone else.
- Safe on every instance: `SKIP LOCKED` leaves an attempt that a sitter's own request (or another instance) is closing to that transaction; `finish` only runs on `in_progress` rows.
- The lazy close on read stays: it covers the gap between the deadline and the next beat.

## Consequences

- Scores, statistics and XP appear within about a minute of the deadline, whether or not the sitter returns; the streak day counts on the day of the deadline.
- An abandoned attempt with essays now spends the sitter's writing grading (credits or the weekly free grading) without a visit, exactly as a late visit would have. Unpaid gradings stay retryable (ADR 0020).
- Untimed attempts (drills without a time limit, adaptive sessions) have no deadline and stay open until submitted.
