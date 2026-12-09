---
id: "status"
title: "Status"
sidebar_label: "Status"
sidebar_position: 1
description: "What LinguFlow has built, what is next per roadmap phase, provisional decisions and known technical debt."
---

# Status

:::info[Synced from the repository]
Generated from `docs/STATUS.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

What is built, what is in progress and what is next, against the roadmap in `BRAINSTORM.md` §9. Technical decisions: [ADR index](./adr/index.md). Production: `v1.0.0` on `lingu.phivo.dev` since 2026-12-09 (`DEPLOY.md`).

**Baseline:** commit `6fb0595` on `main` (PR #38, 2026-12-09). Every statement below is about that commit. Update this file in the PR that changes it.

## Roadmap

### MVP (P0–P1) — done

| Item | PR | ADR |
|---|---|---|
| Guests, email + password, Google sign-in, sessions | [#1](https://github.com/newtc22222/lingu-flow-next/pull/1) | — |
| UI SDK, feature registry, command palette, style packs, mock data | [#2](https://github.com/newtc22222/lingu-flow-next/pull/2) | — |
| Credits (reserve / commit / release), monthly renewal, `/me/capabilities` | [#3](https://github.com/newtc22222/lingu-flow-next/pull/3) | 0008 |
| Workspace permissions, grants, share links | [#4](https://github.com/newtc22222/lingu-flow-next/pull/4) | 0007 |
| Outbox relay and `processed_events` | [#5](https://github.com/newtc22222/lingu-flow-next/pull/5) | 0009 |
| Decks / notes / cards, CSV import, FSRS study; hidden answers for takers | [#6](https://github.com/newtc22222/lingu-flow-next/pull/6), [#9](https://github.com/newtc22222/lingu-flow-next/pull/9) | 0005, 0010 |
| Legacy import (ran on production 2026-12-09) | [#7](https://github.com/newtc22222/lingu-flow-next/pull/7) | 0011 |
| Streak and XP, audit log (first consumers) | [#8](https://github.com/newtc22222/lingu-flow-next/pull/8) | 0012 |
| Public library with staff review and AI drafts | [#10](https://github.com/newtc22222/lingu-flow-next/pull/10), [#12](https://github.com/newtc22222/lingu-flow-next/pull/12) | 0014 |
| Offline review (PWA) | [#20](https://github.com/newtc22222/lingu-flow-next/pull/20) | 0021 |
| Forgot password, email verification | [#21](https://github.com/newtc22222/lingu-flow-next/pull/21) | 0022 |
| Passkeys; reset removes passkeys | [#26](https://github.com/newtc22222/lingu-flow-next/pull/26), [#27](https://github.com/newtc22222/lingu-flow-next/pull/27) | 0025 |
| Guest progress merge | [#29](https://github.com/newtc22222/lingu-flow-next/pull/29) | 0027 |
| Legal pages (terms, privacy, copyright, trademarks) | [#30](https://github.com/newtc22222/lingu-flow-next/pull/30) | — |
| Content reports and moderation queue | [#31](https://github.com/newtc22222/lingu-flow-next/pull/31) | 0028 |
| Staging and production deploy, `v1.0.0`, cutover from the old app | [#35](https://github.com/newtc22222/lingu-flow-next/pull/35)–[#38](https://github.com/newtc22222/lingu-flow-next/pull/38) | 0029 |

Not done from the MVP list: `navigator.storage.persist()` and Web Push reminders (BRAINSTORM §8, §12.1), milestone nudges of §12.3 (the guest banner nudges at most once a day, not at the first session, a 3-day streak or 50 reviews).

### P2 — mostly done

| Item | PR | ADR |
|---|---|---|
| Question bank, blueprints, practice tests and drills, auto-grading | [#11](https://github.com/newtc22222/lingu-flow-next/pull/11) | 0015 |
| AI question drafts with review | [#13](https://github.com/newtc22222/lingu-flow-next/pull/13) | 0016 |
| Exam statistics, mistake notebook | [#14](https://github.com/newtc22222/lingu-flow-next/pull/14) | 0017 |
| Listening with TTS-rendered scripts | [#17](https://github.com/newtc22222/lingu-flow-next/pull/17) | 0018 |
| Adaptive practice ("Luyện nhanh") | [#18](https://github.com/newtc22222/lingu-flow-next/pull/18) | 0019 |
| Games: Matching, Fill in blank | [#23](https://github.com/newtc22222/lingu-flow-next/pull/23) | 0023 |
| XP from exam answers | [#24](https://github.com/newtc22222/lingu-flow-next/pull/24) | — |
| Overdue timed attempts closed by a sweep | [#28](https://github.com/newtc22222/lingu-flow-next/pull/28) | 0026 |

Not started: levels and daily missions (XP exists), form builder (fixed papers).

### P3 — started

Done ahead of P3: AI writing grading ([#19](https://github.com/newtc22222/lingu-flow-next/pull/19), ADR 0020), per-learner FSRS optimizer ([#25](https://github.com/newtc22222/lingu-flow-next/pull/25), ADR 0024), credits (above). Not started: Pro plan purchase and a payment provider (`subscriptions` has no writer; `billing::service::add_purchased_credits` is the hook), AI hints, deck generation from a word list for learners (staff-only today), Speaking test and grading.

### P4, P5, P6 — not started

QnA and Linking games, badges, weekly/monthly missions, study groups and group leaderboards, asynchronous challenges, Adventure (P4); full marketplace with linked installs, Anki import, teacher features and the Team plan in practice, avatars (P5); Chinese/Japanese, castle build, realtime multiplayer, AI speaking practice, chat, app stores (P6).

## In progress

No pull request is open at the baseline.

## Provisional decisions to review

Choices that ADRs with the status *accepted with provisional choices* still mark *(provisional)*. Each waits for the owner; changing one is a new ADR or an amendment noted in that ADR.

| ADR | Provisional choice |
|---|---|
| [0016](./adr/0016-ai-question-drafts.md) | Anyone who can edit a bank may request AI drafts; credits come from the bank's workspace. |
| [0016](./adr/0016-ai-question-drafts.md) | Drafts are only `choice` questions with 4 options, skill `reading`. |
| [0016](./adr/0016-ai-question-drafts.md) | `EXAM_AI_MODEL` defaults to `claude-opus-5-5`; try Haiku 5.5 after a quality check. |
| [0016](./adr/0016-ai-question-drafts.md) | Invalid items are dropped but the reported usage is still charged. |
| [0017](./adr/0017-exam-stats-and-mistakes.md) | Statistics are computed at read time, no rollups. |
| [0017](./adr/0017-exam-stats-and-mistakes.md) | Free plan statistics are capped at a 7-day window. |
| [0017](./adr/0017-exam-stats-and-mistakes.md) | A blank answer counts as wrong for the notebook. |
| [0017](./adr/0017-exam-stats-and-mistakes.md) | Notebook: rest a day after a right answer, graduate after 2 right answers in a row (instead of full SRS). |
| [0018](./adr/0018-listening-and-speech.md) | Free workspaces get `402 plan_limit` for scripted audio. |
| [0018](./adr/0018-listening-and-speech.md) | Google Cloud TTS WaveNet voices, one request per turn, 700 ms pauses. |
| [0018](./adr/0018-listening-and-speech.md) | The server does not enforce the audio play limit. |
| [0019](./adr/0019-adaptive-practice.md) | Adaptive practice is offered on every blueprint that offers drills. |
| [0019](./adr/0019-adaptive-practice.md) | No plan limit on adaptive practice. |
| [0019](./adr/0019-adaptive-practice.md) | All selection weights (due mistakes ≤ half a session, recency, weakness, difficulty target). |
| [0022](./adr/0022-password-reset-and-email-verification.md) | Resend as the email provider. |
| [0022](./adr/0022-password-reset-and-email-verification.md) | Link lifetimes: reset 60 minutes, verification 24 hours. |
| [0022](./adr/0022-password-reset-and-email-verification.md) | A Google claim of an unverified account removes its password and revokes its sessions. |
| [0022](./adr/0022-password-reset-and-email-verification.md) | Nothing is gated on a verified email except adding a passkey (ADR 0025). |
| [0025](./adr/0025-passkeys.md) | Usernameless passkey sign-in only (no email-first flow; discoverable credentials required). |
| [0025](./adr/0025-passkeys.md) | Only members with a verified email add passkeys, at most 10. |
| [0025](./adr/0025-passkeys.md) | Adding a passkey does not ask for the password again. |

ADRs [0014](./adr/0014-public-library.md), [0015](./adr/0015-exam-practice.md) and [0028](./adr/0028-content-reports-and-moderation.md) keep *(provisional)* / *(accepted)* labels on choices the owner already accepted; they are defaults, not open questions.

## Known technical debt

Collected from the "Next" notes formerly in `CLAUDE.md` and the follow-ups of the ADRs.

| Item | Source |
|---|---|
| Move the in-process auth rate limits to Valkey before running more than one API instance | ADR 0022, 0025, 0029; `rate_limit.rs` |
| Recompute existing card memory states after an FSRS fit | ADR 0024 |
| Speaking grading (`BillableTask::GradeSpeaking` is priced, no job) and a recorder for `audio_record` | ADR 0015, 0020 |
| Form builder (fixed papers); a publish-time snapshot of the question pool | ADR 0015 |
| Import the old question bank, exams, attempts and card images | ADR 0011 |
| Payment provider and purchase flow | ADR 0008 |
| Retention for `jobs`, `processed_events`, `outbox`, `activity_answers`, `audit_log`, `game_sessions` | ADR 0009, 0012, 0023 |
| Access tokens stay valid up to 15 minutes after a password reset (no session-version check) | ADR 0022 |
| Move email off Resend once sending outgrows its free tier | `CLAUDE.md` (former *Deploy* note), ADR 0022 |
| Cross-tab coordination of offline review (Web Locks, sign-out broadcast); a local scheduler for multi-day offline use | ADR 0021 |
| Duplicate and leaked-content detection by embeddings | ADR 0014, 0028 |
| Children of a hidden collection are not hidden; a moderator's restore does not lower the removal count | ADR 0028 |
| Per-bank `view_answers` check when publishing a blueprint | ADR 0015 |
| Exact commit order in the audit log (commit-sequence column on `outbox`) | ADR 0012 |
| Notebook items as SRS cards; tag-level weakness in adaptive practice | ADR 0017, 0019 |
| Games: QnA, Linking, due cards first, audio on Matching tiles | ADR 0023 |
| `access::service` rebuilds serialize on one advisory lock; key it by resource tree if it shows contention | ADR 0007, 0027 |
