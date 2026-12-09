---
id: "0017-exam-stats-and-mistakes"
title: "ADR 0017: Exam statistics and the mistake notebook"
sidebar_label: "0017 Exam statistics and the mistake notebook"
sidebar_position: 17
description: "Architecture decision record 0017 of LinguFlow: Exam statistics and the mistake notebook."
---

# 0017 — Exam statistics and the mistake notebook

:::info[Synced from the repository]
Generated from `docs/adr/0017-exam-stats-and-mistakes.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted with provisional choices (2026-12-07). The owner asked to continue on the recommended options; every choice marked *(provisional)* is listed for review. Migration 0015.

**Context.** BRAINSTORM §3.2–3.3 asks for statistics (by section/part, time per question, score trend) computed from evidence without AI, and a mistake notebook ("mọi câu sai tự vào; ôn lại theo SRS; trả lời đúng 2 lần liên tiếp thì tốt nghiệp"). SYSTEM_DESIGN §4.6 puts statistics in tables updated by a consumer of `AttemptGraded`; §9.2 gives Free basic statistics (7 days) and Pro the full view. ADR 0015 already emits `assessment.attempt_graded` with per-item evidence.

## Decision

**Module `stats`, fed by the outbox.** Consumer `exam_stats` copies each graded attempt into `exam_results` (keyed by attempt: a second delivery is a no-op) and every auto-graded item into `exam_outcomes` (skill, difficulty, tags, part, credit, time, pinned question/stimulus version). Items waiting for a person (essays) are skipped. The event now also carries `stimulusVersionId` per item (additive). Statistics are SQL over these rows at read time; no materialized aggregates yet *(provisional: fine at today's volume; add rollups when a user has tens of thousands of outcomes)*.

**Statistics.** `GET /api/v1/exams/stats?days=N` (1–365, default 30): attempts, overall accuracy (mean credit) and time per answered item, accuracy by skill, part, difficulty, the 5 weakest tags (≥ 3 items), graded full tests (score trend, raw/max/scaled) and the notebook size. *(provisional)* The Free plan's window is capped at 7 days (`PlanLimits.full_statistics` of the personal workspace), answered with `limited: true`. Score prediction and "points needed for the target" wait for a target score in the profile.

**Notebook.** Derived, not stored: a question is in the notebook while its latest wrong answer (credit < 1, a blank counts as wrong *(provisional)*) is followed by fewer than 2 right answers and was not dismissed after it. Because state comes from the outcomes' timestamps, event order does not matter.
- *(provisional, instead of full SRS)* After a right answer the question rests a day (`dueAt`); answering earlier is graded and shown but not counted. Two right answers in a row, a day apart, graduate it. A later wrong answer in any attempt brings it back.
- `GET /exams/mistakes` shows the pinned version answered wrong (no key); `POST /exams/mistakes/{questionId}/answer` grades with that version's key and returns key and explanation (the learner already saw them in the attempt review). Another version id answers `409 question_changed`. `DELETE /exams/mistakes/{questionId}` dismisses it until the next wrong answer.
- A counted notebook answer emits `learning.answered` (`source: "mistakes"`, weight 1), so it earns XP and keeps the streak like a flashcard review.
- Notebook answers are left out of the statistics so re-practice does not inflate accuracy.

**Web.** `/app/stats` (tiles, accuracy bars, test scores) and `/app/mistakes` (due today, resting; answer, check, dismiss) on the real API; both registry entries are now available.

**Follow-ups from the review of PR #14.** Answers to one mistake by one learner take a transaction lock (per user and question) before the notebook is read, so two right answers at once cannot both count; two wrong answers to a due question both count (as two sequential ones do), which is accepted for now. The streak is derived at read time from every source (exam, drill, notebook): a right answer counts only when it is at least a day after the previous counted one, so same-day retries in exams cannot graduate a question. The notebook list is no longer cut at 200 questions (pagination later if it grows). Migration 0016 queues the `exam_stats` job once for every graded attempt published before the consumer existed, so older attempts reach statistics and the notebook with their pinned versions.

## Consequences
- New tables `exam_results`, `exam_outcomes`, `exam_mistake_dismissals`; consumer row `exam_stats` in `outbox_consumers` (the 5-minute backfill covers events since it was enabled).
- Follow-ups: notebook items as SRS cards in the flashcard queue (BRAINSTORM §1), adaptive drills from weak tags, score prediction, group statistics for Team, retention of outcomes.
