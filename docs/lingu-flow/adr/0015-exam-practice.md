---
id: "0015-exam-practice"
title: "ADR 0015: Exam practice: question bank, blueprint papers, pinned attempts"
sidebar_label: "0015 Exam practice: question bank, blueprint papers, pinned attempts"
sidebar_position: 15
description: "Architecture decision record 0015 of LinguFlow: Exam practice: question bank, blueprint papers, pinned attempts."
---

# 0015 — Exam practice: question bank, blueprint papers, pinned attempts

:::info[Synced from the repository]
Generated from `docs/adr/0015-exam-practice.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted (2026-12-07). Written while the owner was away; the owner accepted the choices marked *(provisional)* below on 2026-12-07. They stay marked so later changes know which were defaults rather than requirements. Numbered 0015 / migration 0013 because 0012/0010 belong to the outbox consumers work, 0013/0011 are reserved by the learning line and 0014/0012 is the library.

**Context.** P2 (design §4.4–4.5, BRAINSTORM §2.3, §3.2–3.3, §11) adds practice tests and drills. ADR 0003 already says exam formats are blueprints, not exam-type flags, and migration 0004 created `exam_families`, `blueprints`, `blueprint_versions`, `stimuli`, `questions`, `question_versions` and `question_keys`. Nothing used them yet. Content must be original and scores are estimates ("điểm ước tính", "đề mô phỏng định dạng TOEIC®").

## Decision

**Two modules.** `modules/bank` owns banks, stimuli, questions, keys and blueprints (authoring, catalogue facts). `modules/assessment` owns attempts, paper generation, grading and scoring; it reads the bank only through `bank::service` (candidates, pinned versions, keys for grading).

**Question DSL v1.** `question_versions.body` is `{schemaVersion: "1", prompt: Block[], interaction, …config}` with `interaction` ∈ choice, multi_choice, text, cloze, order, match, essay, audio_record (`bank::model::QuestionBody`). Blocks are text, image (URL) and audio (URL + transcript). Keys (`question_keys.key`) are a flat object whose field depends on the interaction (`correct`, `accepted`, `blanks`, `order`, `pairs`, `sample`); a key with another interaction's field is rejected. Adding an interaction is a new variant and a grader arm, never a DB change. Edits insert a new version and key; `PUT /questions/{id}` takes `baseVersionId` and answers `409 question_changed` when stale.

**Who authors.** Any registered user can make banks and blueprints in their personal workspace, a group workspace where they are teacher or above, or (content staff) the library workspace from ADR 0014, where they are auto-joined as teacher. Guests cannot author (`registration_required`) *(provisional)*. A blueprint created in the library workspace is a **system** blueprint (`blueprints.is_system`).

**Blueprint lifecycle.** Saving validates the body against the schema rules plus what JSON Schema cannot say (unique section/part keys, difficulty shares summing to 1, tables naming real sections) and writes a new `blueprint_versions` row; the draft keeps moving. Publish pins `published_version_id` (the version learners sit) and is refused with `409 bank_too_small` (details: per-part coverage) unless the bank can fill every part (BRAINSTORM §2.3 "kiểm tra độ đủ"; also `GET /blueprints/{id}/coverage`). Retire hides it; past attempts keep their pinned version. Publishing needs `publish` on the blueprint, or content staff for system blueprints.

**Where questions come from.** A part draws from the banks it names in `pick.banks`, which must belong to the blueprint's own workspace, or from every bank of that workspace when omitted. *(provisional)* The schema's "plus banks shared with the sitter" is not implemented: an author could otherwise pull questions (and, after submit, keys) out of a bank they were only allowed to sit.

**Who may sit.** A published system blueprint is open to everyone, guests included (BRAINSTORM §12: practice tests with auto-grading are free). Any other needs `study` on the blueprint through the access module, so `taker` is enough. `requirements.plans` gates `mode = test` by the plan of the sitter's **personal** workspace *(provisional; group-assigned tests would use the class workspace when forms/assignments arrive)*; drills stay open (`402 plan_limit`).

**Paper generation.** Pure and seeded (`assessment::paper`, SplitMix64, stable across crate versions): same published version + seed = same paper, for asynchronous challenges. Per part: drop questions already on the paper; with `groupByStimulus`, passages stay together in bank order, whole groups first, and the last gap is cut from the smallest group that covers it; otherwise difficulty quotas by largest remainder, and a difficulty that runs short is filled from the others *(provisional: fill rather than fail)*. Parts that compete for the same questions pick in order of least slack (pool minus count) and are laid out in blueprint order afterwards; when that still leaves a part short although distinct questions exist for all, the paper comes from a maximum matching of parts to questions over the seed-shuffled pools (complete, but without the difficulty mix and passage grouping) *(provisional)*; publish coverage checks all parts together (a maximum matching of part slots to questions, `jointShortfall`). Too few questions → `409 bank_too_small`. The attempt pins every `question_version_id` and the current `stimulus_version_id`, so later edits never change a past paper. A question version snapshots `skill`, `difficulty` and `tags`, so reports and events about past attempts use the facts the sitter saw.

**Test vs drill.** `test` = the whole paper with a deadline (sum of section limits; a section without one makes the paper untimed). `drill` = one part (`partKey`), untimed, no scaled score. *(provisional)* One overall deadline instead of a timer per section; saves up to 30 s late are accepted; a later save, read or history call submits the attempt (`409 time_up`). Sections with `allowRevisit: false` make an answered item final in test mode (`409 item_locked`) *(provisional: forward-only navigation is the web's job)*. Audio "play once" is left to the web.

**Grading.** Only `response`, `answered_at` and `time_spent_ms` are written by the sitter; `credit` (0..1) is derived on submit and can be recomputed. Text answers match after normalising case, spaces, curly quotes and trailing punctuation. *(provisional)* multi_choice and order are all-or-nothing; cloze and match give a share per blank/pair. Essay and audio_record stay ungraded: the attempt becomes `awaiting_grading` with no scaled score until AI rubric grading (`BillableTask::GradeWriting/GradeSpeaking`, credits) or a teacher arrives; recordings are not accepted yet, so a blueprint part may not pick `audio_record` until the web has a recorder.

**Scoring.** Per section raw/max. `sum` → scaled = raw; `table` → highest row whose `minRaw ≤ raw`; `band_average` → same table lookup when given, otherwise left to AI/human grading. Total `sum`/`average`/`none`, then snapped to the family's `score_scale` (`step` + clamp, or nearest band) — data, not exam code. `passMark` sets `passed`. Drills and attempts with pending items get no scaled score. The UI must call it "điểm ước tính".

**Keys.** While an attempt is open its view never contains keys, explanations or audio transcripts. After submit the sitter's own attempt shows the key and explanation of the pinned versions (this is what `hideAnswersUntilSubmit` promises). Bank listings give keys and audio transcripts (stimuli and question prompts) only to callers allowed `view_answers` (never takers); an open attempt never shows prompt transcripts either.

**Events.** Each grading publishes `assessment.attempt_graded` through the outbox with per-item evidence (question, skill, difficulty, tags, credit, time), for the statistics, proficiency and mistake-notebook consumers (BRAINSTORM §1, §3.2) that come next. No consumer is added here.

**Starter content.** `content/exams/toeic-style-reading.json` (36 original questions in TOEIC® Reading Part 5–7 format and the "Đề mô phỏng định dạng TOEIC® Reading — rút gọn" blueprint from `schemas/examples/toeic-reading-mini.json`) is published by `cargo run --bin seed-exams` (idempotent by title, serialised by an advisory lock). A starter blueprint's parts name the seeded bank in `pick.banks`, so banks staff add later never change its papers; the same seed gives the same paper only while the candidate pool is unchanged.

## Consequences

- No exam name appears in code: TOEIC is a family row, a blueprint and tagged questions.
- History is stable: attempts pin blueprint, question and stimulus versions.
- Known limits *(provisional, follow-ups)*: papers draw from the bank's **current** question versions, so edits after publish change later papers of the same blueprint version (a publish-time snapshot of the pool, or forms, would fix it); the exam family is read from the blueprint row, not pinned per version; coverage at publish does not lock the bank, so a concurrent archive can leave a just-published blueprint short (sitting then fails with `bank_too_small` rather than giving a short paper).
- Known limit *(follow-up)*: publishing checks `publish` on the blueprint and that its banks belong to the same workspace, not `view_answers` on each bank, so a delegated blueprint manager could release keys of a bank they could only sit; a per-bank check at publish is the follow-up.
- Not yet: form builder (fixed papers), AI question drafts (`BillableTask::GenerateQuestions`, same review flow as ADR 0014), AI/human grading, listening content (needs audio/TTS), statistics consumer and mistake notebook, adaptive drills, importing the old app's question bank and attempts (tools/import-legacy, later step).
