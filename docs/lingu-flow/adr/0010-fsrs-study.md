---
id: "0010-fsrs-study"
title: "ADR 0010: Flashcard study: FSRS-7 on the server, per-user card state, append-only review log"
sidebar_label: "0010 Flashcard study: FSRS-7 on the server, per-user card state, append-only review log"
sidebar_position: 10
description: "Architecture decision record 0010 of LinguFlow: Flashcard study: FSRS-7 on the server, per-user card state, append-only review log."
---

# 0010 — Flashcard study: FSRS-7 on the server, per-user card state, append-only review log

:::info[Synced from the repository]
Generated from `docs/adr/0010-fsrs-study.md` in the LinguFlow repository at commit `37f3c9a` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted (2026-12-07; the owner approved the defaults below: 20 new cards/day, daily goal 20, retention 0.9, "again" ≤ 10 minutes, one new card per note per day, a streak day = at least one review). Numbered 0010 because 0009 is taken by the outbox relay work running in parallel; the migration is `0009_learning.sql`.

**Context.** Design §0 picks FSRS over SM-2 and §4.6 sets the shape: a due index on `(user_id, due_at)`, an append-only `review_logs` that FSRS can be replayed from, per-user parameter fitting later (`fsrs.optimize`), offline reviews made idempotent by a client id. ADR 0005 put content on notes and left `card_states`/`review_logs` to the learning module (P1). BRAINSTORM §0 asks every answer, anywhere, to emit one `learning.answered` evidence event. The web review screen (PR #2) already runs on a mock with a local interval estimate.

**Options for the scheduler.**
1. `fsrs` crate 7.x (open-spaced-repetition/fsrs-rs): FSRS-6 and FSRS-7, scheduler and optimizer, pure Rust (ndarray, rayon). (Chosen.)
2. `rs-fsrs` 1.2: scheduler only, older model, no optimizer, so `fsrs.optimize` would need a second implementation.
3. Port the formulas by hand. Cheap to compile, but we would own the maths and the parameter migrations.

**Decision.**
- **Model:** FSRS-7 with its default parameters (`study_settings.fsrs_params = NULL`); a stored 17/19/21-value set selects FSRS-6, 34 values FSRS-7. FSRS-7 models same-day reviews, so there are no fixed learning steps: elapsed time is passed in fractional days. Intervals under a day are kept in whole minutes (≥ 1), longer ones are rounded to whole days (≤ 100 years). "Again" is capped at 10 minutes (one relearning step), because a mature card's post-lapse stability can be days and a forgotten card should return in the same sitting. The four outcomes are forced monotonic. No fuzz yet.
- **States:** no `card_states` row = `new`; `learning` (next review < 1 day), `review` (≥ 1 day), `relearning` (forgot a `review` card; counts a lapse).
- **Tables (`migrations/0009`):** `card_states (user_id, card_id)` with stability, difficulty, the FSRS-7 fast trace, `due_at`, reps, lapses and `last_review_id`; `review_logs` append-only, pinning `note_version_id` (ADR 0005), with `state_after` and `state_prev` snapshots; `study_settings` (desired retention 0.9, 20 new cards/day, daily goal 20).
- **Idempotency:** `UNIQUE (user_id, client_review_id)`; a replay returns the stored result, the same id on another card is `409 client_review_id_reused`. Reviews of one card by one user serialize on an advisory lock (a new card has no row to lock). Offline answers may carry `reviewedAt` (≤ 30 days old); one older than the card's last review is `409 review_out_of_order`.
- **Undo** restores `state_prev` (or deletes the row for a first review) and sets `review_logs.undone_at`: the only update on the log, and every count and replay skips undone rows. Only the card's latest review can be undone (`409 undo_not_latest`).
- **Queue:** due cards (most overdue first), then new cards up to `newPerDay` minus the new cards started today, at most one card per note and none from a note already reviewed today (sibling burying). Each card carries `intervals` (minutes per grade) so the buttons show the server's numbers.
- **Hidden answers** (owner, 2026-12-07): a caller who can `study` a deck but not `viewAnswers` (a Taker, or a role below Editor when `hideAnswersUntilSubmit` is on) gets queue cards with `answerHidden: true` and only the question side of the note (en-vi: term; vi-en: meaning; listen: term, which is played; cloze: the example with the term blanked). Every review result carries `answer`, the card's current note version (never the older version id the client sent, so a known id cannot fetch superseded content), so a hidden card shows its answer once graded. A replay returns the stored receipt whatever access is now, but carries `answer` only while the review is not undone and the learner can still study the deck. Every occurrence of the term is blanked in a hidden cloze; a cloze card whose example lacks the term is sent like en-vi. The web shows such cards in flip mode only.
- **Note saves:** every change, template-only ones included, makes a new version; `baseVersion` (required with `resetProgress`) turns a stale save into a no-op when it matches the current note and into `409 note_changed` otherwise.
- **Module boundary:** learning reads cards only through the `study_cards` view, which content owns (live cards with their current note version and deck title). Content calls `learning::service::reset_cards` when a note version has `resets_progress`, and `learning::service::deck_counts` for deck summaries. Which decks a user studies comes from `access::service::accessible` (owned, workspace, granted; public-only access is not listed until the user joins or adds the deck).
- **Days** (new-card allowance, history, forecast, streak) use `users.time_zone`; a streak day is any day with at least one review; "at risk" from 18:00 local time.
- **Events:** each review publishes `learning.answered` `{answerId, userId, cardId, deckId, noteVersionId, rating, correct, stateBefore, elapsedMs, source: "flashcard", weight: 1.0, reviewedAt}` through the outbox in the same transaction; undo publishes `learning.answer_undone`. Consumers (streak/XP, proficiency) come later through the outbox relay (ADR 0009).
- **API:** `/api/v1/decks`, `/decks/{id}`, `/decks/{id}/notes`, `/decks/{id}/notes/import` (≤ 5000 notes, one all-or-nothing request), `/notes/{id}`; `/api/v1/study/{today,queue,reviews,reviews/{id},history,forecast,streak,recent,settings}`. Listing notes needs `viewAnswers`; studying needs `study`; editing needs `edit`; deleting a deck (archive) is owner-only.

**Consequences.** Grading costs one transaction of a handful of primary-key statements, well inside the 30 ms p95 budget (design §5); no AI or paid service is involved, so study is unlimited on every plan. The optimizer job, Valkey caching of the day's queue, fuzz, the client-side offline queue (IndexedDB) and a batch review endpoint are follow-ups. `fsrs` adds ndarray and rayon to the server build. Library decks are still sample data on the web; "add to mine" copies them into a real deck until the library module exists.
