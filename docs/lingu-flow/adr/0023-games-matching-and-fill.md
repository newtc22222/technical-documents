---
id: "0023-games-matching-and-fill"
title: "ADR 0023: Games: Matching and Fill in blank on the learner's decks"
sidebar_label: "0023 Games: Matching and Fill in blank on the learner's decks"
sidebar_position: 23
description: "Architecture decision record 0023 of LinguFlow: Games: Matching and Fill in blank on the learner's decks."
---

# 0023 — Games: Matching and Fill in blank on the learner's decks

:::info[Synced from the repository]
Generated from `docs/adr/0023-games-matching-and-fill.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted (2026-12-08). The owner picked these two games as the next step after the PR queue and accepted the choices below on 2026-12-08. Migration `0020_games.sql`.

**Context.** BRAINSTORM §4 defines one game engine over `GameItem {prompt, answer, distractors, media}` with evidence weighted 0.3, and §10 puts **2 games (Matching, Fill in blank)** in P2. SYSTEM_DESIGN §4.10 renders Matching / Linking / Fill blank in plain Svelte and lets the client shuffle and grade "with the server re-checking when XP is counted" (§9 cost rule 4). Games are free and unlimited on every plan. The `activity` consumer (ADR 0012) already counts any `learning.answered` with a `weight` and `source`.

**Options.**
1. **Server-dealt rounds, client play, server re-grade (chosen).** `POST /games/sessions` picks the notes and stores what it dealt; the client plays offline-fast; `POST /games/sessions/{id}/finish` re-grades and publishes evidence once.
2. Client-only games from the deck's notes, posting results freely. No table, but any script could post unlimited XP and items not from the deck.
3. One endpoint per answer (server grades each move). Most trustworthy, but a round trip per tap ruins a timed Matching board.

**Decision.**
- **Module `game`** (`crates/server/src/modules/game`). Reads notes only through content (`content::service::shuffled_notes`, `game_decks`); a round reads the deck in pages of 200 in an order shuffled per round until it is full or the deck runs out, so rare usable notes are still found. A deck is playable when the caller can `Study` it **and** see answers (`ViewAnswers`): a game shows both sides, so takers of answer-hidden decks (ADR 0010) cannot play them.
- **Matching:** 6, 8 or 12 pairs (default 8), at least 4; notes picked at random, skipping a note whose term or meaning repeats one already dealt. Two shuffled columns; tap a term and a meaning in either order. A wrong pair is one mistake for **both** items involved; an item is right when it was matched with no mistake. Timed from the first tap.
- **Fill in blank:** 5–20 sentences (default 10), at least 3. Only notes whose `example` contains the term as a whole word, allowing a common ending (`s`, `es`, `d`, `ed`, `ing`, `'s`): the blank is the word as written ("apples"). The meaning is shown; the first letter is a hint on request (Alt H). Answers compare trimmed, case-insensitive, spaces collapsed. Irregular forms ("studied" for "study") are not guessed; such notes are skipped.
- **Rounds** (`game_sessions`): the dealt items (both sides) are stored; a round is counted once, within 2 hours, only by its player while they can still `Study` and see answers of the deck (a deleted deck or lost grant refuses it), and only with items it dealt (`422 invalid` otherwise, `409 round_expired`); the first result is stored and a retried finish (its response lost) gets it again without counting anything twice. The server grades Fill answers itself; Matching mistakes are taken from the client (cheating there only costs the cheater). 60 rounds per hour per learner (`429`), one start at a time per learner (advisory lock; a concurrent start gets `429` at once), and a note is never dealt twice in a round.
- **Evidence:** finishing publishes one `learning.answered` per item, `source: "game"`, `weight: 0.3`, `noteVersionId`, right or wrong; with XP = 10 × weight (owner decision, ADR 0012) that is 3 XP per item, and any game counts toward the streak. Games do **not** change FSRS schedules (BRAINSTORM leaves that optional; it would let a 0.3-weight guess move a 1.0-weight review).
- **Best score:** per learner, deck, game and round size: most right, then fastest (Matching). Shown when a round starts and on the summary.
- **Web:** `/app/games` (pick a deck and a game; registry entry "Trò chơi", `G T`), `/app/games/matching` and `/app/games/fill` in focus mode; rules shared in `src/lib/games/grading.ts` (also used by the mock adapter).

**Consequences.** Learners get two short, free games on their own decks that feed XP and the streak. No AI, no credits, one small table (one row per round). Follow-ups: QnA and Linking reuse the same rounds; choosing due cards first (Adventure, P4); a "Chơi" shortcut from a deck page; audio for Matching tiles; retention of old `game_sessions` rows.
