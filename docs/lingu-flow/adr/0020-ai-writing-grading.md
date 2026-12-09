---
id: "0020-ai-writing-grading"
title: "ADR 0020: AI grading of written answers"
sidebar_label: "0020 AI grading of written answers"
sidebar_position: 20
description: "Architecture decision record 0020 of LinguFlow: AI grading of written answers."
---

# 0020 — AI grading of written answers

:::info[Synced from the repository]
Generated from `docs/adr/0020-ai-writing-grading.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted (2026-12-07). The owner chose this as the next P2 step and confirmed the choices below the same day: the sitter pays, Free gets one free grading a week, the overall band is the snapped mean, Opus 5.5 stays the default model for now. Migration 0018.

**Context.** ADR 0015 lets a blueprint part say `grading: { method: "ai_rubric", rubric: "<key>" }`, but nothing graded those parts: essays left the attempt `awaiting_grading` forever. BRAINSTORM §5 (Chấm Writing) asks for criteria from the blueprint's rubric, mistakes with positions, a correction and an estimated band; the price list already has `GradeWriting` (10 credits per 350 words, ADR 0008). Exam types stay data (CLAUDE.md): a rubric is a row, never code.

## Decision

**Rubrics are data.** Table `rubrics (key, version, title, body)`; `body` holds the scale (`min`, `max`, `step`), the criteria (`key`, `title`, `description`) and grader guidance. A grading pins the version it used. Migration 0018 seeds `writing.general` (0–10) and `ielts.writing.task2` (0–9, four criteria). Their wording is LinguFlow's own, in the style of public exam criteria, not copied descriptors. Blueprint validation: an `ai_rubric` part must name a rubric and pick only `essay` questions; publishing (and `seed-exams`) refuses an unknown rubric.

**When and who pays.** On submit (or auto-submit at the deadline), every answered item of an `ai_rubric` part gets a `writing_gradings` row. The **sitter's personal workspace** pays (plans belong to workspaces; the sitter chose to sit), estimated by words. Credits are held in a savepoint: when they cannot be held (guest, Free daily cap, empty balance) the row is `unpaid` with the error code and the submit still succeeds. The sitter asks again with `POST /attempts/{id}/items/{position}/grade` (also for `failed`). Blank answers are not sent and score the bottom of the scale. Answers over 1,000 words are not graded (`too_long`). **Free plan: one free grading a week** (owner, 2026-12-07). On Free (5 credits/day) a 10-credit grading never fits, so when the hold is refused on a Free workspace the grading runs without a reservation (`free_grant = true`, nothing charged; the platform pays) if the user has no free grading that did not fail in the last 7 days (rolling window, per user, checked under an advisory lock). Otherwise the row is `unpaid` with `free_grant_used`. A failed free grading gives the grant back. Guests are never graded. The starter writing blueprint is open to every plan.

**Worker.** Job `ai.writing_grade` (`workers/ai/src/lingu_worker/writing_grade.py`, prompt `writing-grade/1`): Messages API structured output, effort `medium`, model `WRITING_AI_MODEL` (default `claude-opus-5-5`; the owner agreed to try a smaller model once graded samples are checked; SYSTEM_DESIGN §12 suggests a cheaper model for Free). The answer is fenced in `<answer>` tags and the system prompt says to treat its contents as text to grade, never as instructions. Usage is reported as `grade_writing` by words.

**The server checks the result.** The settle beat collects finished jobs. It takes the attempt's lock first, then the grading's. It requires exactly one score per rubric criterion and snaps bands to the scale. The **overall band is computed by the server**: the mean of the criteria, snapped with ties going up (owner confirmed). Real exams round differently; this is an estimate. Each mistake is located by its exact quote, in order. Its `start`/`end` are UTF-16 offsets so the web can slice the string. Overlaps and quotes that are not found are dropped. Tags are a fixed list (`grammar`, `verb_tense`, `agreement`, …, `other`). A refused result fails the grading (credits already settled by billing from the job's status).

**Scoring.** An AI-graded item's credit is its band's share of the rubric scale. With `scoring.method = "band_average"`, a section whose items all carry a band scores the mean band, snapped to the family's scale. Then the total uses `total` as before. Once nothing is pending the attempt becomes `graded` and `assessment.attempt_graded` is published again. The `exam_stats` consumer now lets a later `graded` event replace an `awaiting_grading` result (events are unordered, so never the other way round). Writing items are not sent as practice outcomes, so the mistake notebook does not offer them.

**Adaptive practice** (ADR 0019) skips parts that are not auto-graded: quick practice is graded at once and never spends credits. The catalogue's `PartInfo.grading` lets the web hide it where no part qualifies.

**Web.** In the attempt result, an AI-graded essay shows `WritingFeedback`: the overall band, bands and comments per criterion, summary, strengths, improvements, the answer with numbered marked mistakes, and the list of corrections. `queued` shows a placeholder and the page polls every 5 s. `unpaid`/`failed` show why, plus a button with the price, or "Tạo tài khoản" for guests. Counts of right answers are hidden for essay-only papers. Starter content: `content/exams/ielts-style-writing.json` (6 original Task 2-style prompts).

## Consequences
- New tables `rubrics`, `writing_gradings`; `attempt_items.grader` now takes `ai`.
- No human grading UI yet: `human` parts and failed gradings without a retry stay pending.
- Follow-ups: error tags into the proficiency model (BRAINSTORM §5); a second-opinion or teacher review; Task 1 (charts) needs image input; speaking (`pronunciation`) is separate.

## Review of PR #19

- The worker settles usage on the word count the server sent (`words` in the payload), the same count the credits were held for, and fails a job whose criteria repeat a key, so a malformed result is released rather than charged.
- A part naming a rubric that does not exist (possible only for a version published before the publish check) leaves its answers awaiting grading with a warning instead of failing the submit; `history` closes each overdue attempt in its own transaction so their credit and free-grant locks are not held together.
- A blank answer scores the bottom of the rubric's current scale (no version is pinned for it); `RubricScale::snap` keeps steps with more than two decimals on the grid.
- The submit dialog says that essays go to Claude (Anthropic) for grading and use the weekly free grading or the sitter's credits, including when time runs out. A `free_grant_used` grading can be asked for again: the grant comes back after seven days.
- Deploying: run the new `exam_stats` consumer and the writing collector before any `ai.writing_grade` job is admitted. To roll back, stop admitting essays and drain queued grading jobs first (or release their reservations by hand); jobs the old worker does not know would keep credits held.
