---
id: "0014-public-library"
title: "ADR 0014: Public library: curated decks, pinned snapshots, reviewed AI drafts"
sidebar_label: "0014 Public library: curated decks, pinned snapshots, reviewed AI drafts"
sidebar_position: 14
description: "Architecture decision record 0014 of LinguFlow: Public library: curated decks, pinned snapshots, reviewed AI drafts."
---

# 0014 — Public library: curated decks, pinned snapshots, reviewed AI drafts

:::info[Synced from the repository]
Generated from `docs/adr/0014-public-library.md` in the LinguFlow repository at commit `37f3c9a` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted (2026-12-07). Written while the owner was away, on the recommended options (the choices once marked provisional); the owner accepted all of them the same day. Numbered 0014 / migration 0012 because 0012/0010 belong to the outbox consumers work and 0013/0011 are reserved by the learning line.

**Context.** BRAINSTORM §8 puts a minimal public library in the MVP (team-made TOEIC/IELTS-format decks), §10 fixes its source ("đội ngũ tự soạn + AI sinh rồi người duyệt") and adds the `editor_staff` role, §11 requires original content, no copyrighted text in prompts, and provenance. Design §4.3 says content is versioned and history pins versions; §4.7 describes the full marketplace (P5) with linked installs. Until now the web showed a sample catalogue and "Thêm vào bộ thẻ của tôi" copied sample notes.

## Decision

**Where library decks live.** A system user and a `group` workspace "LinguFlow Library" on the Team plan are seeded by migration 0012 with fixed ids (`library::LIBRARY_OWNER_ID`, `LIBRARY_WORKSPACE_ID`). Library decks are ordinary decks owned by them, so staff edit notes with the existing deck API and UI (CSV import included). A caller whose platform role is `editor_staff`, `moderator` or `admin` becomes a `teacher` member of that workspace on their first library call (editor on every library deck). Alternatives: staff own decks in their personal workspaces (ownership leaves with the person, plan limits and credits are the person's), or per-deck grants (one grant per staff member per deck).

**Listings and workflow.** `library_listings` (one per library deck) carries level (CEFR), topic, exam family (`exam_families` row, no exam enum) and status `draft → in_review → published → retired` (`withdraw` back to draft). Any staff member may publish; there is no second-reviewer rule yet, because the team is one person today. The review that BRAINSTORM asks for is enforced on AI output instead (below).

**Publishing pins a snapshot.** Publish writes the deck's live notes, at their current versions and with their templates, as the next `deck_versions` row and points `published_version_id` at it. Publish also copies the learner-facing facts (deck title and description, level, topic, exam family) into `published_*` columns. Learners only ever see that snapshot and those facts, so edits in progress never leak, and a republish is one atomic switch.

**Adding a deck copies the snapshot.** "Thêm vào bộ thẻ của tôi" copies the pinned version into a new deck in the learner's personal workspace (`decks.origin = 'library'`, `copied_from_version_id`; notes `origin = 'market'`), recorded in `library_installs`; adding again while that copy is live returns it. Linked installs that receive updates and keep SRS progress by card id are the marketplace's job (P5, design §4.7). Copying is simpler, works offline the same way as any deck, and keeps learning reading one kind of deck. Cost: a learner does not get fixes made after they added the deck (they can delete and add again).

**Catalogue reads.** The catalogue is small (team-made), so published listings are filtered in Rust (level, topic, exam, words of the query against title/description/topic). Postgres FTS (design §4.7) comes with the marketplace. Library reads titles through `access::service::live_titles` and deck facts through `content::service`, never their tables.

**AI drafts.** Staff ask for notes for a listing (`POST /library/manage/listings/{id}/generate`, at most 30 per request, either a word list or "choose N for this topic and level").
- The request (level, topic, exam family slug, words, count, meaning language) is hashed with the generator version (`library-notes/1`) into a cache key. A key already in `library_generation_cache` is answered at once, free. Otherwise the core API enqueues `ai.library_notes` and reserves `BillableTask::GenerateNotes { count }` from the **library workspace's** credits in the same transaction (ADR 0008): its Team pool is the content team's AI budget. Price: 2 credits per 10 notes.
- The Python worker calls the Claude Messages API with structured output validated by pydantic, effort `low`, and reports `usage`. Model from `LIBRARY_AI_MODEL`, default `claude-opus-5-5` *(Haiku 5.5 costs ~40× less per token and is likely enough for vocabulary; switch after a quality check)*. The prompt names format, topic, level and the word list only, never a source text, and asks for original sentences (BRAINSTORM §11.1).
- The core API's 10 s settle sweep also collects finished generation jobs: valid notes become `library_drafts` (flagged `duplicate` when the deck already has the term), and the validated output is cached. Failed jobs mark the generation failed; billing releases the hold.
- Nothing generated reaches learners unreviewed: a draft becomes a note (`origin = 'ai'`) only when a staff member accepts it, optionally corrected, and `content_provenance` records model, generator version, job, generation and reviewer for that note version. Rejected drafts stay for audit.

## Consequences
- Starter content: `content/library/starter.json` (5 decks, 52 notes, original sentences written for LinguFlow) is published by `cargo run --bin seed-library` (idempotent by title; run once per environment after migrations).
- New tables: `library_listings`, `library_installs`, `library_generations`, `library_generation_cache`, `library_drafts`, `content_provenance`; `decks.origin`, `decks.copied_from_version_id`; seeded system user/workspace and two exam families (`toeic`, `ielts-academic`).
- Losing the staff role revokes library edit rights: the background settle beat (`library::service::revoke_former_staff`, every 10 s) removes non-owner members of the library workspace who are no longer `editor_staff`, `moderator` or `admin` (or are guests or deleted) and recomputes their access. Roles change outside the API, so a sweep catches every path. The manage API also reads the role from the database, so a still-valid access token issued before the change cannot re-join.
- The worker needs `ANTHROPIC_API_KEY`; without it AI jobs fail and their credits are released.
- The worker renews a job's 120 s lease every 40 s while the handler runs (the SDK timeout, 90 s with one retry, is per network read, not a total deadline), and records a result or failure only while it still owns the job (`attempts` unchanged), so a run that outlived its lease cannot overwrite a re-claimed job. A generator answer with no notes fails the job, so it is not charged.
- Follow-ups: duplicate detection by embedding (BRAINSTORM §10), accuracy monitoring that sends notes back to review, community listings (public user decks), linked installs and update notifications (P5), audio pre-generation on publish (design §4.9), the legal pages required before opening the library publicly (BRAINSTORM §11.3).
