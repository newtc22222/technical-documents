---
id: "0005-note-card-model"
title: "ADR 0005: Notes carry content, cards carry progress"
sidebar_label: "0005 Notes carry content, cards carry progress"
sidebar_position: 5
description: "Architecture decision record 0005 of LinguFlow: Notes carry content, cards carry progress."
---

# 0005 — Notes carry content, cards carry progress

:::info[Synced from the repository]
Generated from `docs/adr/0005-note-card-model.md` in the LinguFlow repository at commit `37f3c9a` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted (2026-12-07)

**Context.** BRAINSTORM §2.1 settled the Note → Card model: one note (term, meaning, phonetic, example, media) produces several cards through templates (EN→VI, VI→EN, listen→type, cloze), editing a note once updates all its cards, and SRS progress is per card. `migrations/0004` versioned cards directly (`card_versions`, front/back body) and had no `notes` table. The web UI (PR #2, `docs/ui/SCREENS.md`) is built on notes.

**Decision.** `migrations/0006_notes.sql`:
- `notes` + immutable `note_versions` follow the versioned-content pattern (design §4.3). `note_versions.resets_progress` marks a large edit (meaning changed); cards made from that version restart their SRS state, a small edit keeps it.
- `cards` keep identity only: `(note_id, template)` is unique, `template` is a short slug stored as data (no enum in code; a new template is a renderer plus a value). `card_versions` is dropped: card content is `render(template, note_version)`.
- `deck_versions.notes` pins `[{noteId, noteVersionId, templates}]`, so a marketplace snapshot still freezes content.
- Anything historical (review logs, evidence) pins `card_id` + `note_version_id`.

**Consequences.** One edit updates every card; progress survives small edits because card ids do not change. Rendering a card needs the note version, so the review queue joins `cards → notes → note_versions` (index `notes_deck`). Card types that are not note-shaped (e.g. a free cloze sentence) are still notes with a `cloze` template and a body field. SRS tables (`card_states`, `review_logs`) are not part of this migration; they come with the learning module (P1).
