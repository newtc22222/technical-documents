---
id: "modules"
title: "Server modules"
sidebar_label: "Server modules"
sidebar_position: 1
description: "Every module of the Rust core API: tables, events, jobs, guest merge and endpoints; the Python worker and the legacy import tool."
---

# Server modules

:::info[Synced from the repository]
Generated from `docs/architecture/modules.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

The core API is one Rust binary (`crates/server`); every domain module lives in `crates/server/src/modules/` and follows `api` (handlers, `#[utoipa::path]`) → `service` (owns the transaction) → `repo` (SQL). A module reaches another one only through its `service` (or a published event), never through its tables. Rules for adding a module: `CLAUDE.md`.

Endpoints are listed as the router serves them: every route is nested under `/api/v1` (`http/mod.rs`); `schemas/openapi.json` holds the same paths without the prefix (it is in `servers[].url`). Outside `/api/v1` there are only `GET /health` (process up) and `GET /ready` (database reachable). Tables are owned by the module named here; columns and migrations are in [`data-model.md`](./data-model.md), events and jobs in [`events-and-jobs.md`](./events-and-jobs.md).

Pinned at commit `6fb0595` (v1.0.0).

| Module | Purpose | ADR |
|---|---|---|
| [identity](#identity) | accounts, sessions, guests, passkeys, emails, guest merge | 0011, 0022, 0025, 0027 |
| [access](#access) | resources, grants, share links, `effective_access`, hiding | 0004, 0007, 0028 |
| [billing](#billing) | plans, credits, reservations, `/me/capabilities` | 0008 |
| [jobs](#jobs) | the Postgres job queue | 0002 |
| [outbox](#outbox) | transactional outbox, relay, consumers | 0009, 0012 |
| [audit](#audit) | sharing and moderation audit log | 0012 |
| [gamification](#gamification) | streak days and XP | 0012 |
| [content](#content) | decks, notes, cards, deck snapshots | 0005, 0010 |
| [learning](#learning) | FSRS study, reviews, offline batch, optimizer | 0010, 0021, 0024 |
| [library](#library) | curated public decks and AI note drafts | 0014 |
| [bank](#bank) | question banks, stimuli, blueprints, AI question drafts | 0003, 0015, 0016, 0018 |
| [assessment](#assessment) | attempts, papers, grading, adaptive practice, AI writing grading | 0015, 0019, 0020, 0026 |
| [stats](#stats) | exam statistics and the mistake notebook | 0017 |
| [media](#media) | TTS rendering and serving | 0018 |
| [game](#game) | Matching and Fill in blank rounds | 0023 |
| [moderation](#moderation) | reports, hide/remove/restore, appeals | 0028 |

```mermaid
flowchart LR
  identity --> access
  access --> moderation
  moderation --> access
  content --> access
  content --> learning
  learning --> content
  library --> content
  library --> billing
  bank --> media
  bank --> billing
  bank --> library
  assessment --> bank
  assessment --> stats
  assessment --> billing
  stats --> bank
  game --> content
  media --> billing
  learning -.->|learning.answered| gamification
  assessment -.->|attempt_graded| stats
  access -.->|access.*| audit
```

Solid arrows: `service` calls (main ones only; almost every module also calls `identity::service` and `access::service`). Dashed: outbox events.

## identity

Accounts (member, guest), email + password (Argon2id; bcrypt only for imported accounts, ADR 0011), Google ID tokens, passkeys (WebAuthn, `webauthn-rs`), refresh-token sessions, password reset and email verification, the personal workspace made at sign-up, the daily guest purge and merging a guest into an existing account.

- **Owns:** `users`, `user_identities`, `refresh_tokens`, `workspaces`, `workspace_members`, `email_tokens`, `passkeys`, `webauthn_challenges`, `user_merges`.
- **Numbers:** access token 15 min, refresh 30 days (`tokens.rs`); reset link 60 min, verification link 24 h (`email.rs`); at most 10 passkeys, WebAuthn challenge 5 min (`passkey.rs`); guests purged after 30 days without activity. In-process rate limits per IP (`identity/mod.rs`): login 10 / 15 min, register 5 / h, guest 5 / h, passkey 60 / 15 min, opening a reset or verification link 10 / 15 min, forgot password 10 / h per IP and 3 / h per address, verification email 3 / h per user.
- **Jobs:** enqueues and runs (server) `email.send`, `guest.purge`.
- **Calls:** `access::service::membership_changed`; every module's `merge_user` from `merge.rs`. Other modules call `identity::service` for `personal_workspace`, `user_summaries`, `current_role`, `share_lock`, `time_zone`, `live_user_id` and `lock_live_user`.
- **merge_user:** orchestrates the merge (ADR 0027); the guest row is deleted and `user_merges` records it.
- `POST /api/v1/auth/guest` — start as a guest (anonymous account)
- `POST /api/v1/auth/register` — email + password; with a guest session, upgrades the guest in place
- `POST /api/v1/auth/login` — email + password (`mergeGuest` merges a guest session)
- `POST /api/v1/auth/google` — Google ID token (`onAccountExists`: `merge_guest`, `discard_guest`)
- `POST /api/v1/auth/refresh` — rotate the refresh cookie (reuse revokes the chain)
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/password/forgot` — always `202`
- `POST /api/v1/auth/password/reset` — signs in, revokes other sessions, removes passkeys
- `POST /api/v1/auth/email/verification` — send a new verification link
- `POST /api/v1/auth/email/verify`
- `POST /api/v1/auth/passkey/options` — start a usernameless passkey sign-in
- `POST /api/v1/auth/passkey` — finish it (`401 unknown_passkey` for a credential the server does not hold)
- `GET /api/v1/me`, `PATCH /api/v1/me` — profile (display name, time zone)
- `GET /api/v1/me/passkeys`, `POST /api/v1/me/passkeys/options`, `POST /api/v1/me/passkeys`, `PATCH /api/v1/me/passkeys/{id}`, `DELETE /api/v1/me/passkeys/{id}`

## access

Every shareable thing (deck, bank, blueprint) is a `resources` row in a workspace. Access resolves platform role → workspace role → user and workspace grants into `effective_access`, rebuilt in the same transaction as each change (ADR 0007); `public` grants are not cached and are read alongside that row on each check. Also owns hiding (`resources.hidden_*`), written only through `set_hidden` (ADR 0028).

- **Owns:** `resources` (including `hidden_at`, `hidden_reason`, `hidden_note`), `resource_grants`, `share_links`, `effective_access`; SQL functions `access_role_rank`, `access_implied_role`.
- **Publishes:** `access.grant_changed`, `access.settings_changed`, `access.share_link_created`, `access.share_link_revoked`, `access.share_link_joined`.
- **Service used by others:** `register_resource`, `membership_changed`, `authorize` / `authorize_in`, `resolve`, `accessible`, `live_titles`, `set_hidden`, `archive_resource`, `seed_grant` (import tool).
- **Calls:** `billing::service::workspace_limits` (editors per resource, advanced links), `moderation::service::check_may_publish` (repeat offenders), `identity::service`.
- **merge_user:** yes (ownership, grants, `effective_access` rebuild).
- `GET /api/v1/resources/{id}/access` — caller's role and allowed actions
- `PUT /api/v1/resources/{id}/settings` — `allowFork`, `allowReshare`, `hideAnswersUntilSubmit` (managers)
- `GET /api/v1/resources/{id}/grants`, `PUT /api/v1/resources/{id}/grants`, `DELETE /api/v1/resources/{id}/grants/{principalType}/{principalId}`
- `GET /api/v1/resources/{id}/share-links`, `POST /api/v1/resources/{id}/share-links`, `DELETE /api/v1/resources/{id}/share-links/{linkId}`
- `POST /api/v1/share-links/preview` — what a link opens (no sign-in)
- `POST /api/v1/share-links/join` — guests may join, not share

## billing

Plans belong to workspaces. Every paid task is a `BillableTask` priced in credits (`billing/mod.rs`); credits move only through `usage_ledger` (reserve → commit/release), with `credit_accounts` as the snapshot. A 10 s settle sweep commits or releases reservations from the job's outcome (ADR 0008).

- **Owns:** `credit_accounts`, `credit_reservations`, `usage_ledger`; reads `plans` (seeded by `0001`, must equal `PlanCode::default_limits`), `workspaces`, `users`, `jobs`. `subscriptions` exists for the payment provider (P3) and has no writer yet.
- **Prices:** hint 1 (0 when cached), 10 generated questions 5, 10 library notes 2, writing grading 10 per 350 words, speaking 8 per minute, server TTS 1 per 1,000 uncached characters.
- **Plan limits:** Free 30 credits/month, 5/day cap, 1 offline deck, 3 editors per resource, no server TTS, 7-day statistics; Pro 1,000/month; Team 500 per seat in one pool (`billing/mod.rs`, `PlanCode::default_limits`).
- **Jobs:** enqueues and runs (server) `billing.renew_credits` (hourly); `service::enqueue_billable` / `reserve` hold credits for other modules' jobs.
- **merge_user:** yes (ledger `user_id`, reservations).
- `GET /api/v1/me/capabilities` — evaluated plan limits and credit summary (personal workspace, or `?workspaceId=`)

## jobs

`jobs.rs`: the queue on the `jobs` table (`FOR UPDATE SKIP LOCKED`, woken by `NOTIFY jobs`, leases, retries with backoff). `jobs::enqueue` / `enqueue_batch` run inside the caller's transaction. The server claims only `SERVER_JOB_KINDS` plus `event.<consumer>` (`background.rs`); the Python worker claims its own kinds. Catalogue: [`events-and-jobs.md`](./events-and-jobs.md#job-kinds).

- **Owns:** `jobs`. Collectors in `library`, `bank`, `assessment` and `media` read the status of their own jobs (`LEFT JOIN jobs`). No endpoints, no `merge_user`.

## outbox

`outbox::publish` writes an event in the caller's transaction; the relay turns each event into one `event.<consumer>` job per interested consumer; `handle_once` records `processed_events` so each consumer handles an event once (ADR 0009). A 5-minute backfill closes rolling-deploy gaps (ADR 0012).

- **Owns:** `outbox`, `processed_events`, `outbox_consumers`.
- **Consumers** (`consumers.rs`): `audit`, `activity`, `exam_stats`.
- No endpoints, no `merge_user`.

## audit

Consumer `audit` writes one `audit_log` row per `access.*` event (sharing changes and moderation steps), without foreign keys so the log outlives users and resources.

- **Owns:** `audit_log`. **Consumes:** `access.*` (timeout 10 s). Resolves merged guests with `identity::service::lock_live_user`.
- **merge_user:** yes (`actor_id`).
- `GET /api/v1/resources/{id}/audit` — managers; newest first (tagged `access` in OpenAPI)

## gamification

Consumer `activity` turns `learning.answered` / `learning.answer_undone` into `activity_answers` (one row per answer id) and `activity_days`: 10 XP × `weight` per answer, right or wrong; a day with ≥ 1 answer is a streak day (ADR 0012). `learning` reads the streak through `gamification::service::streak`. Levels, missions and badges are not built.

- **Owns:** `activity_answers`, `activity_days`. **Consumes:** `learning.answered`, `learning.answer_undone` (timeout 10 s), with `lock_live_user`.
- **merge_user:** yes (days summed, answers moved).
- `GET /api/v1/me/xp` — `{ total, today }`

## content

Decks, notes and cards. A note carries versioned content (`note_versions`, never updated); cards are `(note, template)` and carry no content (ADR 0005). Owns the `study_cards` view that `learning` reads.

- **Owns:** `decks`, `notes`, `note_versions`, `cards`, `deck_versions`; view `study_cards`.
- **Calls:** `access::service::register_resource` (a deck is a resource), `learning::service::reset_cards` / `deck_counts`. Used by `learning`, `library` and `game` (`study_decks`, `game_decks`, `shuffled_notes`).
- **merge_user:** yes.
- `GET /api/v1/decks`, `POST /api/v1/decks`
- `GET /api/v1/decks/{id}`, `PATCH /api/v1/decks/{id}`, `DELETE /api/v1/decks/{id}` (archive, owner only)
- `GET /api/v1/decks/{id}/notes` (needs `viewAnswers`), `POST /api/v1/decks/{id}/notes`
- `POST /api/v1/decks/{id}/notes/import` — CSV import, ≤ 5,000 notes, all or none
- `GET /api/v1/notes/{id}`, `PUT /api/v1/notes/{id}` — new version; `resetProgress` restarts the cards' schedules

## learning

FSRS-7 scheduling on the server (`scheduler.rs`), per-user `card_states`, append-only `review_logs`, undo of the latest review, the offline batch (≤ 200 reviews) and the per-learner optimizer (≥ 400 reviews, last 50,000, kept only when log loss improves; `optimizer.rs`). Defaults: retention 0.9, 20 new cards/day, goal 20, "Again" ≤ 10 min (migration `0009`, ADR 0010).

- **Owns:** `study_settings`, `card_states`, `review_logs`; reads cards only through `study_cards`.
- **Publishes:** `learning.answered` (`source: "flashcard"`, weight 1.0), `learning.answer_undone`.
- **Jobs:** enqueues and runs (server) `fsrs.optimize`; daily sweep in `background.rs`.
- **Calls:** `content::service` (`study_decks`, which lists decks through `access::service::accessible`; `note_version_body`), `gamification::service::streak`, `identity::service::time_zone`.
- **merge_user:** yes (the member's schedule wins on a card both studied).
- `GET /api/v1/study/today`, `GET /api/v1/study/queue`, `GET /api/v1/study/recent`
- `POST /api/v1/study/reviews` — idempotent on `clientReviewId`
- `POST /api/v1/study/reviews/batch` — offline reviews, 1–200, oldest first (ADR 0021)
- `DELETE /api/v1/study/reviews/{id}` — undo (latest review of the card only)
- `GET /api/v1/study/history`, `GET /api/v1/study/forecast`, `GET /api/v1/study/streak`
- `GET /api/v1/study/settings`, `PATCH /api/v1/study/settings`
- `POST /api/v1/study/settings/optimize` (once per 24 h), `DELETE /api/v1/study/settings/optimize` (back to defaults)

## library

Curated decks authored by staff (`editor_staff`, `moderator`, `admin`) in the seeded library workspace (Team plan); publishing pins a `deck_versions` snapshot; "add to mine" copies it into the learner's personal workspace. AI note drafts are reviewed by staff before they become notes (ADR 0014).

- **Owns:** `library_listings`, `library_installs`, `library_generations`, `library_generation_cache`, `library_drafts`, `content_provenance`. Seeded system user and workspace: `library::LIBRARY_OWNER_ID`, `LIBRARY_WORKSPACE_ID` (migration `0012`).
- **Jobs:** enqueues `ai.library_notes` (worker) through `billing::service::enqueue_billable`, 2 credits per 10 notes, ≤ 30 per request, from the library workspace; collects results on the settle beat; `revoke_former_staff` on the same beat.
- **Calls:** `content::service`, `access::service::live_titles`, `billing::service::enqueue_billable`, `identity::service::ensure_workspace_member`. Filters hidden decks itself (its catalogue does not go through `resolve`).
- **merge_user:** yes (installs).
- `GET /api/v1/library`, `GET /api/v1/library/facets`, `GET /api/v1/library/{id}`, `POST /api/v1/library/{id}/add`
- Staff: `GET /api/v1/library/manage/families`, `GET /api/v1/library/manage/listings`, `POST /api/v1/library/manage/listings`, `PATCH /api/v1/library/manage/listings/{id}`, `POST /api/v1/library/manage/listings/{id}/actions` (submit, withdraw, publish, retire)
- Staff AI drafts: `POST /api/v1/library/manage/listings/{id}/generate`, `GET /api/v1/library/manage/listings/{id}/drafts`, `POST /api/v1/library/manage/drafts/{id}/accept`, `POST /api/v1/library/manage/drafts/{id}/reject`

## bank

Question banks (a bank is a `resources` row of kind `bank`), stimuli and questions with versions and separate keys, blueprints (draft → publish → retire) validated against `blueprint.v1.schema.json`, coverage checks and AI question drafts (ADR 0015, 0016). Scripted audio blocks get their TTS URL here (ADR 0018).

- **Owns:** `blueprints`, `blueprint_versions`, `stimuli`, `stimulus_versions`, `questions`, `question_versions`, `question_keys`, `question_generations`, `question_generation_cache`, `question_drafts`, `question_provenance`; reads `exam_families` and `rubrics` (seeded data).
- **Jobs:** enqueues `ai.exam_questions` (worker, 5 credits per 10 questions, ≤ 20 per request, from the bank's workspace); calls `media::service::render_speech` for scripts (`tts.render`).
- **Service used by others:** candidates and pinned versions for papers, `grading_keys`, `pinned_questions` / `pinned_stimuli` (`stats`), `is_open_blueprint` (`moderation`).
- **merge_user:** yes (authorship columns).
- Banks: `GET /api/v1/banks`, `POST /api/v1/banks`
- Questions: `GET /api/v1/banks/{id}/questions`, `POST /api/v1/banks/{id}/questions`, `PUT /api/v1/questions/{id}` (`409 question_changed` when stale), `DELETE /api/v1/questions/{id}` (archive)
- Stimuli: `GET /api/v1/banks/{id}/stimuli`, `POST /api/v1/banks/{id}/stimuli`, `PUT /api/v1/stimuli/{id}`
- Blueprints: `GET /api/v1/blueprints`, `POST /api/v1/blueprints`, `GET /api/v1/blueprints/{id}`, `PUT /api/v1/blueprints/{id}`, `POST /api/v1/blueprints/{id}/publish` (`409 bank_too_small`), `POST /api/v1/blueprints/{id}/retire`, `GET /api/v1/blueprints/{id}/coverage`
- AI drafts: `POST /api/v1/banks/{id}/generate`, `GET /api/v1/banks/{id}/drafts`, `POST /api/v1/question-drafts/{id}/accept`, `POST /api/v1/question-drafts/{id}/reject`

## assessment

Attempts of kind `test` (whole paper, one deadline), `drill` (one part) and `adaptive` (10–20 questions picked by the learner's history, `adaptive.rs`). Seeded paper generation (`paper.rs`), pinned question and stimulus versions, auto-grading (`grading.rs`), scaling snapped to the family's `score_scale`, AI writing grading (`writing.rs`) and the overdue sweep (60 s past the deadline, ADR 0026).

- **Owns:** `attempts`, `attempt_items`, `attempt_scores`, `writing_gradings`.
- **Publishes:** `assessment.attempt_graded`; `learning.answered` (`source: "exam"`, weight 1.0 in tests and for AI/human-graded items, 0.8 in drills and adaptive sessions) when an attempt closes.
- **Jobs:** enqueues `ai.writing_grade` (worker; paid from the sitter's personal workspace, 10 credits per 350 words; Free: one free grading per 7 days; answers over 1,000 words are not graded) and collects it on the settle beat.
- **Calls:** `bank::service` (candidates, keys), `stats::service::signals` (adaptive), `billing::service::reserve` / `workspace_plan`.
- **merge_user:** yes (attempts, gradings re-pointed to the member's workspace).
- `GET /api/v1/exams` — catalogue of blueprints the caller can sit
- `GET /api/v1/attempts` (history), `POST /api/v1/attempts` (`mode`: `test`, `drill`, `adaptive`)
- `GET /api/v1/attempts/{id}` — no keys or transcripts while open
- `PUT /api/v1/attempts/{id}/items/{position}` — save one answer (`409 time_up`, `409 item_locked`)
- `POST /api/v1/attempts/{id}/submit`
- `POST /api/v1/attempts/{id}/items/{position}/grade` — retry an `unpaid` or `failed` writing grading

## stats

Consumer `exam_stats` copies graded attempts into `exam_results` and auto-graded items into `exam_outcomes`; statistics are SQL over those rows at read time. The mistake notebook is derived from outcomes: a question leaves after 2 right answers at least a day apart (ADR 0017).

- **Owns:** `exam_results`, `exam_outcomes`, `exam_mistake_dismissals`.
- **Consumes:** `assessment.attempt_graded` (timeout 10 s), with `lock_live_user`. **Publishes:** `learning.answered` (`source: "mistakes"`, weight 1.0) for a counted notebook answer.
- **Calls:** `bank::service` (pinned versions, keys), `billing::service::workspace_limits` (Free window 7 days). `assessment` reads it through `stats::service::signals`.
- **merge_user:** yes.
- `GET /api/v1/exams/stats?days=` (1–365)
- `GET /api/v1/exams/mistakes`, `POST /api/v1/exams/mistakes/{questionId}/answer`, `DELETE /api/v1/exams/mistakes/{questionId}`

## media

Renders scripted audio once per content hash and serves it. The first save of a script reserves `BillableTask::Tts` from the bank's workspace and enqueues `tts.render` (Free workspaces get `402 plan_limit`, ADR 0018).

- **Owns:** `media_assets`. **Jobs:** enqueues `tts.render` (worker), collects it on the settle beat.
- **Calls:** `billing::service::reserve` / `workspace_limits`. Config: `MEDIA_DIR` (local files) or `MEDIA_PUBLIC_URL` (redirect to R2).
- No per-user rows, no `merge_user`.
- `GET /api/v1/media/tts/{file}` — public; `404` until rendered

## game

Server-dealt rounds of Matching (6, 8 or 12 pairs) and Fill in blank (5–20 sentences) on the learner's decks; the client plays, finish re-grades typed answers. Rounds live 2 hours; 60 rounds per hour per learner. Games do not move FSRS (ADR 0023).

- **Owns:** `game_sessions`. **Publishes:** `learning.answered` (`source: "game"`, weight 0.3) per item at finish.
- **Calls:** `content::service::game_decks` / `shuffled_notes`, `gamification::consumer::xp_for`.
- **merge_user:** yes.
- `GET /api/v1/games/decks`, `POST /api/v1/games/sessions`, `POST /api/v1/games/sessions/{id}/finish`

## moderation

Reports (copyright, incorrect, spam, inappropriate; ≤ 20 per reporter per 24 h), the moderator queue (≤ 100 rows), hide / remove / restore / dismiss decisions, one appeal per hide, and the repeat-offender block (3 removals in 365 days blocks share links and public grants) (ADR 0028). Moderators are platform `moderator` or `admin`, re-read from the database on each call.

- **Owns:** `content_reports`, `moderation_actions`. Hides through `access::service::set_hidden`, never by writing `resources`.
- **Publishes:** `access.content_reported`, `access.moderation_appealed`, `access.resource_hidden`, `access.resource_removed`, `access.resource_restored`, `access.reports_dismissed` (audited by `audit`).
- **Calls:** `access::service` (`resolve`, `set_hidden`, `archive_resource`, `moderation_targets`), `library::service::is_listed`, `bank::service::is_open_blueprint`, `identity::service::share_lock`.
- **merge_user:** yes (reports and actions).
- `POST /api/v1/resources/{id}/reports`, `GET /api/v1/resources/{id}/moderation`, `POST /api/v1/resources/{id}/appeal`
- Moderators: `GET /api/v1/moderation/queue?status=open|hidden`, `POST /api/v1/moderation/resources/{id}/decisions` (`hide`, `remove`, `restore`, `dismiss`)

## workers/ai

The Python worker (`workers/ai/src/lingu_worker/`) has no HTTP surface: it claims jobs from `jobs` (`queue.py`), dispatches by kind (`main.py` `HANDLERS`) and writes the result. It never touches credits: a handler reports `result.usage` as a tagged `BillableTask` and the server settles on its 10 s beat (ADR 0008).

| Job kind | Handler | Provider / model env | Usage reported |
|---|---|---|---|
| `ai.library_notes` | `library_notes.py` | Claude Messages API, structured output, effort low; `LIBRARY_AI_MODEL` (default `claude-opus-5-5`) | `generate_notes {count}` |
| `ai.exam_questions` | `exam_questions.py` | effort medium; `EXAM_AI_MODEL` (default `claude-opus-5-5`) | `generate_questions {count}` |
| `ai.writing_grade` | `writing_grade.py` | effort medium; `WRITING_AI_MODEL` (default `claude-opus-5-5`) | `grade_writing {words}` (the count the server sent) |
| `tts.render` | `tts.py` | Google Cloud TTS (`GOOGLE_TTS_API_KEY`, `TTS_VOICES`); file to R2 (`MEDIA_S3_*`) or `MEDIA_DIR` | `tts {chars, cached}` |

- **Idempotency:** a job may run twice. A claim is leased for 120 s and renewed every 40 s while the handler runs; a result is written only while the worker still owns the lease. `tts.render` finds an existing file and reports `cached`.
- **Without keys:** the worker starts, and logs a warning when `ANTHROPIC_API_KEY` is absent from the environment (an empty value, as in `.env.example`, logs none); AI jobs then fail and the server releases their credits. A missing `GOOGLE_TTS_API_KEY` logs nothing at startup: each `tts.render` job fails with that message and its credits are released. TTS also needs `MEDIA_S3_BUCKET` or `MEDIA_DIR` to store the file, else the job fails with `set MEDIA_S3_BUCKET or MEDIA_DIR`.
- **Health:** `health.py` touches `WORKER_ALIVE_FILE` (default `/tmp/lingu-worker.alive`); the container check fails when it is older than 120 s.

## tools/import-legacy

One-shot import from the old LinguFlow database (accounts with their bcrypt hashes, Google links, decks, cards as notes, deck sharing, SM-2 progress seeded as FSRS states). It writes identity, content and learning rows with its own SQL and goes through `access::service` for every grant. Ran on production on 2026-12-09. Usage and what is not imported: `tools/import-legacy/README.md`, ADR [0011](../adr/0011-legacy-import.md).
