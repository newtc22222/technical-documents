---
id: "0016-ai-question-drafts"
title: "ADR 0016: AI question drafts with human review"
sidebar_label: "0016 AI question drafts with human review"
sidebar_position: 16
description: "Architecture decision record 0016 of LinguFlow: AI question drafts with human review."
---

# 0016 — AI question drafts with human review

:::info[Synced from the repository]
Generated from `docs/adr/0016-ai-question-drafts.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted with provisional choices (2026-12-07). The owner asked to continue on the recommended options; every choice marked *(provisional)* below is listed for review. Migration 0014.

**Context.** BRAINSTORM §10 says exam content comes from the team plus AI drafts that a person reviews; §11 requires original content (no official test items, no source texts in prompts) and provenance. ADR 0014 built that flow for library notes; ADR 0015 added question banks and blueprints but only hand-written questions. `BillableTask::GenerateQuestions` (5 credits per 10 questions) already exists in the price list (ADR 0008).

## Decision

**Who and who pays.** *(provisional)* Anyone who can edit a bank (`Action::Edit` on it) may ask for drafts; guests cannot. Credits come from the **bank's owning workspace** (plans belong to workspaces), so staff writing in the library workspace spend its Team pool and a learner writing their own bank spends their own credits. On the Free plan (30 credits/month, daily cap 5) that is one request of up to 10 questions per day.

**Request.** `POST /api/v1/banks/{id}/generate` with `format` (`sentence`: standalone gap-fill questions; `passage`: a short original text with 2–5 questions each), `count` (≤ 20 questions in total, ≤ 4 passages), CEFR `level`, `topic`, optional exam family slug (`exam_families`, no exam enum), `difficulty` 1–5 and tags. The request, with the generator version (`exam-questions/1`) and the bank's workspace, is hashed into a cache key: a hit is answered at once and free. Output is reused only inside the workspace that paid for it, because the topic is free text and a hit would tell another workspace that someone asked it (CodeRabbit review of PR #13). The same request for the same bank while one is still running returns that generation (serialized by an advisory lock on the key), so a retry is not charged twice. An overlapping identical request for another bank (even of the same workspace) runs its own job, because its drafts belong to that bank. Otherwise the API reserves credits and enqueues `ai.exam_questions` in the same transaction. The worker and the server both cap the output at what was asked (one question per sentence item, `questionsPerPassage` per passage, `count` items); options must be four distinct texts.

**Output shape.** *(provisional)* Only `choice` questions with 4 options and skill `reading` for now (TOEIC-format Parts 5–7 style). Other interactions (cloze, order, match) and listening need their own prompts; the draft format (`DraftItem` = optional stimulus + questions with key and explanation) already carries them.

**Worker.** `workers/ai/src/lingu_worker/exam_questions.py` calls the Messages API with structured output (pydantic), effort `medium` because distractors need some care. Model from `EXAM_AI_MODEL`, default `claude-opus-5-5` *(provisional: try Haiku 5.5 after a quality check)*. The prompt gives format, level, topic and the exam family's name only, asks for original sentences and Vietnamese explanations, and never includes a source text.

**Review.** The 10 s settle sweep collects finished jobs: each valid item becomes a `question_drafts` row; items with a bad letter, duplicate options or missing text are dropped *(provisional: usage reported by the worker is still charged, as in the library)*. `GET /banks/{id}/drafts` lists generations and pending drafts. `POST /question-drafts/{id}/accept` (optionally with a corrected item) adds the stimulus and questions to the bank with `origin = 'ai'` and writes `question_provenance` (model, generator version, job, generation, reviewer) per question version; `reject` keeps the draft for audit. A draft is decided once (409 after).

**Web.** `/app/exams/banks` (list, create) and `/app/exams/banks/[id]` (generation form with a credit estimate, recent requests, draft cards where the reviewer can change the correct option and explanation, questions in the bank). Registry entry "Ngân hàng câu hỏi" (palette), linked from the exams page.

## Consequences
- New tables: `question_generations`, `question_generation_cache`, `question_drafts`, `question_provenance`.
- Accepted AI questions are ordinary bank questions: blueprints draw them like any other, and editing one creates a new version (provenance stays on the AI version).
- Deploying: ship the worker that handles `ai.exam_questions` before (or with) the API, and keep it and the collector until queued work drains; a job nobody claims keeps its credits held. When the cache key gained the bank's workspace (after PR #13), a request still queued under the old key is not recognised as in flight: stop the old API from accepting `POST /banks/{id}/generate` (route off or a retryable error), then drain queued `ai.exam_questions` jobs, then switch the API; otherwise expect one extra charge per retry of such a request. Results completed under the old key are not reused after the switch either, so repeating such a request is charged again. No environment had run the old key when this changed, so this applies only to a deployment made between those PRs.
- The topic is free text sent to the model provider before review: the form says it must not contain source texts or personal data.
- Follow-ups: other interaction types and listening prompts; duplicate detection against the bank; a stricter quality gate (second reviewer) for system blueprints; a refund when every item of a job is invalid.
