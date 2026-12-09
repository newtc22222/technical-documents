---
id: "data-model"
title: "Data model"
sidebar_label: "Data model"
sidebar_position: 2
description: "Every PostgreSQL migration, the data invariants and ER diagrams per area."
---

# Data model

:::info[Synced from the repository]
Generated from `docs/architecture/data-model.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

PostgreSQL 18 is the only source of truth, and also the job queue and the event outbox (ADR [0002](../adr/0002-postgres-as-queue.md)). The schema is the SQLx migrations in `migrations/`: applied by the server when `RUN_MIGRATIONS=true` (local), by `/migrate` in deployed environments (`docs/DEPLOY.md`) and by CI. Migrations are never edited after merge and never rolled back, so each must work with the previous release's code. Which module owns which table: [`modules.md`](./modules.md).

Pinned at commit `6fb0595` (v1.0.0, schema version 24).

## Migrations

| Migration | Creates / changes | Owner | ADR |
|---|---|---|---|
| `0001_identity_workspaces.sql` | `users`, `user_identities`, `refresh_tokens`, `plans` (seeded Free/Pro/Team limits), `workspaces`, `workspace_members`, `subscriptions` | identity, billing | 0004 |
| `0002_sharing.sql` | `resources`, `resource_grants`, `share_links`, `effective_access` | access | 0004 |
| `0003_usage_jobs_outbox.sql` | `usage_ledger`, `jobs`, `outbox`, `processed_events` | billing, jobs, outbox | 0002, 0009 |
| `0004_content_blueprints.sql` | `exam_families`, `blueprints`, `blueprint_versions`, `decks`, `cards`, `card_versions` (dropped in 0006), `deck_versions`, `stimuli`, `stimulus_versions`, `questions`, `question_versions`, `question_keys` | content, bank | 0003 |
| `0005_identity_sessions.sql` | `refresh_tokens.replaced_by`, `last_used_at` (rotation chains) | identity | — |
| `0006_notes.sql` | `notes`, `note_versions`; drops `card_versions`; `cards.note_id` + `template`; `deck_versions.cards` → `notes` | content | 0005 |
| `0007_access.sql` | functions `access_role_rank`, `access_implied_role`; `resource_grants.via_link_id`; no `owner` grants | access | 0007 |
| `0008_billing.sql` | `credit_accounts`, `credit_reservations`; unique `(job_id, entry)` on the ledger | billing | 0008 |
| `0009_learning.sql` | view `study_cards`; `study_settings`, `card_states`, `review_logs`; `decks.description`, `updated_at` | learning (view: content) | 0010 |
| `0010_activity_audit.sql` | `activity_answers`, `activity_days`, `audit_log`, `outbox_consumers` (rows `audit`, `activity`); backfills from `review_logs` and `outbox` | gamification, audit, outbox | 0012 |
| `0011` | *not used* ([ADR index](../adr/index.md#gaps-in-the-numbering)) | — | — |
| `0012_library.sql` | `library_listings`, `library_installs`, `library_generations`, `library_generation_cache`, `library_drafts`, `content_provenance`; `decks.origin`, `copied_from_version_id`; seeds the library system user and workspace and the `toeic`, `ielts-academic` exam families | library | 0014 |
| `0013_exams.sql` | `attempts`, `attempt_items`, `attempt_scores`; snapshots (`skill`, `difficulty`, `tags`) on `question_versions`; `blueprints.published_version_id`; archive and position columns | assessment, bank | 0015 |
| `0014_question_drafts.sql` | `question_generations`, `question_generation_cache`, `question_drafts`, `question_provenance` | bank | 0016 |
| `0015_exam_stats.sql` | `exam_results`, `exam_outcomes`, `exam_mistake_dismissals`; consumer row `exam_stats` | stats | 0017 |
| `0016_media.sql` | `media_assets`; queues one `event.exam_stats` job per graded attempt published before the consumer existed | media, stats | 0018, 0017 |
| `0017_adaptive_practice.sql` | `attempts.kind` gains `adaptive`; only drills need `part_key` | assessment | 0019 |
| `0018_writing_grading.sql` | `rubrics` (seeds `writing.general`, `ielts.writing.task2`), `writing_gradings`; `attempt_items.grader` gains `ai` | assessment (rubrics read by bank) | 0020 |
| `0019_email_auth.sql` | `users.email_verified_at`, `email_tokens`; marks Google-only accounts verified | identity | 0022 |
| `0020_games.sql` | `game_sessions` | game | 0023 |
| `0021_fsrs_optimize.sql` | `study_settings.fsrs_personalize`, `fsrs_fitted_at`, `fsrs_fit_reviews`, `fsrs_log_loss`, `fsrs_default_log_loss` | learning | 0024 |
| `0022_passkeys.sql` | `passkeys`, `webauthn_challenges` | identity | 0025 |
| `0023_user_merges.sql` | `user_merges` | identity | 0027 |
| `0024_moderation.sql` | `resources.hidden_at`, `hidden_reason`, `hidden_note`; `content_reports`, `moderation_actions` | access, moderation | 0028 |

## Data invariants

- **Versions are immutable.** `note_versions`, `deck_versions`, `question_versions`, `stimulus_versions`, `blueprint_versions`: an edit inserts the next version and moves `current_version_id` (decks are the exception: `deck_versions` are snapshots taken when a library deck is published, recorded in `library_listings.published_version_id`, and `decks` has no current-version pointer); the content of a version row is never updated (only `created_by`, which a guest merge re-points to the member, ADR 0027). History pins version ids: `review_logs.note_version_id`, `attempt_items.question_version_id` / `stimulus_version_id`, `attempts.blueprint_version_id`, `library_listings.published_version_id`, `library_installs.deck_version_id`.
- **Answer keys** live only in `question_keys` (one per question version), read by grading code and by callers whose effective role allows `ViewAnswers`.
- **Credits** move only through the append-only `usage_ledger` (`grant`, `purchase`, `reserve`, `commit`, `release`, `expire`); `credit_accounts` is a snapshot written in the same transaction, so `sum(usage_ledger.credits) = monthly_balance + purchased_balance`. `plans.limits` seeded in `0001` must equal `PlanCode::default_limits` (a test enforces it).
- **Events** are written to `outbox` in the transaction of the change; `processed_events (consumer, event_id)` makes each consumer handle an event once; `outbox_consumers.enabled_at` bounds the backfill scan.
- **`study_cards`** (view owned by content) is the only way learning reads cards: live cards with their current note version.
- **`effective_access`** is a cache rebuilt by access in the transaction that changes a grant, link or membership; `public` grants are not cached.
- **Per-user progress** (`card_states`, `review_logs`, `attempts`, `activity_*`, `exam_*`, `game_sessions`) is never stored on a shared resource.
- **`user_merges`** maps a merged guest to the member; consumers resolve late events through `identity::service::lock_live_user`.
- **`resources.hidden_*`** is written only by `access::service::set_hidden`; `hidden_at` and `hidden_reason` are set or cleared together (check constraint).
- **Logs without foreign keys** (`audit_log`, `exam_results`, `exam_outcomes`) outlive deleted users and resources on purpose.
- Not used yet: `subscriptions` (payment, P3); `resources.kind` values `form` and `collection`; `resource_grants.principal_type = 'link'` (link joins write `user` grants, ADR 0007).

## Identity and workspaces

```mermaid
erDiagram
  users ||--o{ user_identities : "Google links"
  users ||--o{ refresh_tokens : sessions
  users ||--o{ passkeys : has
  users ||--o{ webauthn_challenges : ceremonies
  users ||--o{ email_tokens : "reset / verify"
  users ||--o{ workspace_members : joins
  users ||--o{ workspaces : owns
  workspaces ||--o{ workspace_members : has
  plans ||--o{ workspaces : "plan_code"
  plans ||--o{ subscriptions : "plan_code"
  workspaces ||--o{ subscriptions : "P3"
  users ||--o{ user_merges : "to_id"
  refresh_tokens ||--o| refresh_tokens : replaced_by
```

## Access and moderation

```mermaid
erDiagram
  workspaces ||--o{ resources : contains
  users ||--o{ resources : owner_id
  resources ||--o{ resources : parent_id
  resources ||--o{ resource_grants : grants
  resources ||--o{ share_links : links
  share_links ||--o{ resource_grants : via_link_id
  resources ||--o{ effective_access : "cache"
  users ||--o{ effective_access : role
  resources ||--o{ content_reports : reported
  users ||--o{ content_reports : reporter_id
  resources ||--o{ moderation_actions : decisions
  users ||--o{ moderation_actions : "actor_id / owner_id"
  resources ||--o{ audit_log : "resource_id (no FK)"
```

## Billing, jobs and events

```mermaid
erDiagram
  workspaces ||--o| credit_accounts : snapshot
  workspaces ||--o{ usage_ledger : entries
  workspaces ||--o{ credit_reservations : holds
  jobs ||--o| credit_reservations : "job_id"
  jobs ||--o{ usage_ledger : "job_id"
  outbox ||--o{ processed_events : "event_id"
  outbox_consumers ||--o{ processed_events : "consumer"
```

## Content and learning

```mermaid
erDiagram
  resources ||--o| decks : "kind = deck"
  decks ||--o{ notes : contains
  notes ||--o{ note_versions : versions
  notes ||--o{ cards : "one per template"
  decks ||--o{ deck_versions : snapshots
  users ||--o| study_settings : has
  users ||--o{ card_states : schedules
  cards ||--o{ card_states : state
  cards ||--o{ review_logs : reviews
  note_versions ||--o{ review_logs : pinned
  users ||--o{ activity_answers : answers
  users ||--o{ activity_days : "streak / XP"
  decks ||--o| library_listings : listed
  deck_versions ||--o{ library_listings : published_version_id
  library_listings ||--o{ library_installs : added
  decks ||--o{ library_installs : "copy"
  library_listings ||--o{ library_generations : "AI requests"
  library_generations ||--o{ library_drafts : drafts
  note_versions ||--o| content_provenance : provenance
```

## Banks, exams and statistics

```mermaid
erDiagram
  resources ||--o{ questions : "bank_id"
  resources ||--o{ stimuli : "bank_id"
  resources ||--o| blueprints : "kind = blueprint"
  exam_families ||--o{ blueprints : family_id
  blueprints ||--o{ blueprint_versions : versions
  stimuli ||--o{ stimulus_versions : versions
  stimuli ||--o{ questions : shared_by
  questions ||--o{ question_versions : versions
  question_versions ||--|| question_keys : key
  question_versions ||--o| question_provenance : provenance
  resources ||--o{ question_generations : "AI requests"
  question_generations ||--o{ question_drafts : drafts
  blueprint_versions ||--o{ attempts : pinned
  users ||--o{ attempts : sits
  attempts ||--o{ attempt_items : paper
  question_versions ||--o{ attempt_items : pinned
  attempts ||--o{ attempt_scores : sections
  attempt_items ||--o| writing_gradings : "AI grading"
  rubrics ||--o{ writing_gradings : "key, version"
  users ||--o{ exam_results : "per attempt (no FK)"
  users ||--o{ exam_outcomes : "per item"
  users ||--o{ exam_mistake_dismissals : dismissed
```

## Media and games

```mermaid
erDiagram
  jobs ||--o| media_assets : "tts.render"
  users ||--o{ game_sessions : plays
  decks ||--o{ game_sessions : "deck_id (no FK)"
```

`media_assets.key` is `tts/<sha256>.mp3`, the content hash of a script (the public URL ends in `<sha256>.mp3`), shared by every bank that uses the same script; the file itself is in R2 or `MEDIA_DIR`.
