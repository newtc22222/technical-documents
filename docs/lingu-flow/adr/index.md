---
id: "adr-index"
title: "Architecture decision records"
sidebar_label: "Index"
sidebar_position: 0
description: "Every LinguFlow ADR with its status, date, migration and module, and how ADRs are numbered."
---

# Architecture decision records

:::info[Synced from the repository]
Generated from `docs/adr/README.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

One file per technical decision, numbered in the order the number was taken. Product decisions live in `docs/BRAINSTORM.md`; what is built and what is next lives in [`docs/STATUS.md`](../status.md).

**Status values.** *accepted*: the owner accepted every choice. *accepted with provisional choices*: choices marked *(provisional)* in the ADR still wait for the owner's review; [`docs/STATUS.md`](../status.md#provisional-decisions-to-review) lists them. Some accepted ADRs (0014, 0015, 0028) keep a *(provisional)* or *(accepted)* label on choices the owner already accepted, only to show which were defaults. *superseded*: replaced by a later ADR (none so far).

| ADR | Title | Status | Date | Migration | Module / area |
|---|---|---|---|---|---|
| [0001](./0001-rust-core-python-workers.md) | Rust core API, Python workers | accepted | 2026-12-06 | — | `crates/server`, `workers/ai` |
| [0002](./0002-postgres-as-queue.md) | Postgres as the first job queue | accepted | 2026-12-06 | `0003` | `jobs`, `outbox` |
| [0003](./0003-blueprint-driven-exams.md) | Exams are defined by blueprints, not exam-type flags | accepted | 2026-12-06 | `0004` | `bank`, `assessment` |
| [0004](./0004-workspace-plans-and-sharing.md) | Plans on workspaces, three-layer permissions | accepted | 2026-12-06 | `0001`, `0002`, `0003` | `access`, `billing` |
| [0005](./0005-note-card-model.md) | Notes carry content, cards carry progress | accepted | 2026-12-07 | `0006` | `content` |
| [0006](./0006-api-versioning.md) | API versioning: one `/api/v1` surface, additive by default | accepted | 2026-12-07 | — | `http` |
| [0007](./0007-access-resolution.md) | Resolving access: `effective_access`, link joins, who may grant what | accepted | 2026-12-07 | `0007` | `access` |
| [0008](./0008-credit-accounting.md) | Credit accounting: snapshot accounts, held reservations, a settle sweep | accepted | 2026-12-07 | `0008` | `billing` |
| [0009](./0009-outbox-relay.md) | Outbox relay: events become per-consumer jobs | accepted | 2026-12-07 | — (tables in `0003`) | `outbox` |
| [0010](./0010-fsrs-study.md) | Flashcard study: FSRS-7 on the server, per-user card state, append-only review log | accepted | 2026-12-07 | `0009` | `content`, `learning` |
| [0011](./0011-legacy-import.md) | One-shot import from the old LinguFlow | accepted | 2026-12-07 | — | `tools/import-legacy` |
| [0012](./0012-activity-and-audit-consumers.md) | First outbox consumers: learner activity (streak, XP) and the audit log | accepted | 2026-12-07 | `0010` | `gamification`, `audit` |
| 0013 | *Not used* (reserved for a learning branch that did not need it) | — | — | — | — |
| [0014](./0014-public-library.md) | Public library: curated decks, pinned snapshots, reviewed AI drafts | accepted | 2026-12-07 | `0012` | `library` |
| [0015](./0015-exam-practice.md) | Exam practice: question bank, blueprint papers, pinned attempts | accepted | 2026-12-07 | `0013` | `bank`, `assessment` |
| [0016](./0016-ai-question-drafts.md) | AI question drafts with human review | accepted with provisional choices | 2026-12-07 | `0014` | `bank`, worker |
| [0017](./0017-exam-stats-and-mistakes.md) | Exam statistics and the mistake notebook | accepted with provisional choices | 2026-12-07 | `0015` (backfill in `0016`) | `stats` |
| [0018](./0018-listening-and-speech.md) | Listening content: scripted audio rendered by TTS | accepted with provisional choices | 2026-12-07 | `0016` | `media`, `bank`, worker |
| [0019](./0019-adaptive-practice.md) | Adaptive practice ("Luyện nhanh") | accepted with provisional choices | 2026-12-07 | `0017` | `assessment` |
| [0020](./0020-ai-writing-grading.md) | AI grading of written answers | accepted | 2026-12-07 | `0018` | `assessment`, worker |
| [0021](./0021-offline-review.md) | Offline review: kept decks, reviews held on the device, one batch to sync | accepted | 2026-12-07 | — | `learning`, web |
| [0022](./0022-password-reset-and-email-verification.md) | Forgot password and email verification | accepted with provisional choices | 2026-12-07 | `0019` | `identity` |
| [0023](./0023-games-matching-and-fill.md) | Games: Matching and Fill in blank on the learner's decks | accepted | 2026-12-08 | `0020` | `game` |
| [0024](./0024-fsrs-per-learner-optimizer.md) | Fitting FSRS to each learner (`fsrs.optimize`) | accepted | 2026-12-08 | `0021` | `learning` |
| [0025](./0025-passkeys.md) | Passkeys (WebAuthn) as a second sign-in method | accepted with provisional choices | 2026-12-08 | `0022` | `identity` |
| [0026](./0026-overdue-attempt-sweep.md) | Overdue timed attempts are closed by a background sweep | accepted | 2026-12-08 | — | `assessment` |
| [0027](./0027-guest-progress-merge.md) | A guest's progress can be merged into an existing account | accepted | 2026-12-08 | `0023` | `identity` + every module with per-user rows |
| [0028](./0028-content-reports-and-moderation.md) | Content reports, hiding and the moderation queue | accepted | 2026-12-08 | `0024` | `moderation`, `access` |
| [0029](./0029-deployment-vps-and-vercel.md) | Deployment: API and worker on the shared VPS, web on Vercel, releases from tags | accepted | 2026-12-09 | — | deploy (`docs/DEPLOY.md`) |

ADRs 0001–0004 carry no date in their status line; the date above is the commit that added them (`f14b162`).

## Gaps in the numbering

- **ADR 0013** and **migration `0011`** were reserved for a learning/settings branch that ran in parallel and never needed them. They stay unused so that no number means two things.

## Numbering when branches run in parallel

ADR and migration numbers are taken when a branch starts, not when it merges, so two branches never pick the same number. The ADR's **Status** line says which numbers it holds and why (for example "Numbered 0012 because the legacy import holds ADR 0011"). A reserved number that ends up unused is left as a gap and listed above. Never take a migration number lower than one already merged on `main`: deployed databases have applied the higher one, and a migration must not depend on running before it.

## Template

```markdown
# NNNN — Title in a few words

**Status:** accepted (YYYY-MM-DD). Who decided, which choices are provisional, which numbers this holds. Migration `NNNN_name.sql`.

**Context.** What forces the decision; links to BRAINSTORM / SYSTEM_DESIGN sections and earlier ADRs.

**Options.** (optional) 2–3 options, the chosen one marked.

**Decision.** What was decided, with the numbers (limits, lifetimes, prices) a reader needs. Mark open defaults *(provisional)*.

**Consequences.** Costs, known limits, follow-ups, how to deploy and roll back.
```

Never rewrite an accepted decision: write a new ADR and add `**Superseded by:** NNNN` under the old one's status line.
