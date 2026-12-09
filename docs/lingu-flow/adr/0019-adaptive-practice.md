---
id: "0019-adaptive-practice"
title: "ADR 0019: Adaptive practice (\"Luyện nhanh\")"
sidebar_label: "0019 Adaptive practice (\"Luyện nhanh\")"
sidebar_position: 19
description: "Architecture decision record 0019 of LinguFlow: Adaptive practice (\"Luyện nhanh\")."
---

# 0019 — Adaptive practice ("Luyện nhanh")

:::info[Synced from the repository]
Generated from `docs/adr/0019-adaptive-practice.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted with provisional choices (2026-12-07). The owner picked this as the next P2 step; every choice marked *(provisional)* is listed for review. Migration 0017.

**Context.** BRAINSTORM §3.2 asks for an adaptive drill: "chọn item theo proficiency thấp + đến hạn ôn, mỗi phiên 10–20 câu, không tính giờ", and §1 links weak tags to it. ADR 0015 gives blueprint drills of one part; ADR 0017 records every graded answer (`exam_outcomes`) and derives the mistake notebook. Nothing here costs money: no AI, no new content.

## Decision

**An attempt kind, not a new module.** `POST /api/v1/attempts` takes `mode: "adaptive"` and an optional `count` (10–20, default 15). It reuses everything of an attempt: pinned question and stimulus versions, saving, auto-grading, review, `assessment.attempt_graded` (so its answers feed statistics and the notebook like any other). It is untimed, every section allows revisiting, and no scaled score is given (like a drill). `attempts.kind` gains `adaptive`; `part_key` stays empty.
- Adaptive practice is offered on every blueprint that offers `drill` *(provisional)*. `adaptive` is not a value a blueprint may list in `modes`, so the blueprint schema does not change.
- No plan limit: it costs nothing to run *(provisional)*.
- The seed adds variety but does not reproduce a session: the choice also depends on the sitter's history at that moment.

**What gets picked** (`assessment::adaptive`, pure and unit-tested). Candidates are the same as for a full paper of that blueprint (every part's filters, the blueprint workspace's banks). Each question is weighted *(all weights provisional)*:
- due in the mistake notebook: highest, but due mistakes fill at most half of the session;
- resting in the notebook (right less than a day ago): low;
- answered right in the last 7 days: near zero; right earlier: low;
- unseen: 1 + weakness of its part (1 − accuracy over the last 90 days of this blueprint, 0.5 with fewer than 5 answers) + how close its difficulty is to a target (2 below 50 % accuracy, 3 below 75 %, else 4; 3 with no history).
Parts with `groupByStimulus` keep passages whole: a passage is one unit weighing as its heaviest question. Units are ranked by weight with ±25 % seeded jitter and taken while they fit `count`; the session may end a little short when only large passages are left. Fewer than 5 questions answers `409 bank_too_small`. Items come in blueprint order.

**Review of PR #18.** Only auto-graded parts are drawn from, and only interactions the server grades (no `essay`, `audio_record`), so a session never waits for grading. When parts overlap, a question may sit in several units; a unit is skipped if any of its questions is already taken, so passages stay whole and nothing is asked twice. The half-session cap on due mistakes applies to every unit (a passage over the cap is skipped whole) and to the returned session: when too few other questions exist, the lightest units holding mistakes are dropped until mistakes are at most half, which can end in `bank_too_small` (the notebook page is where only-mistakes practice happens). `count` is a maximum; "Làm đề mới" after a short session asks for 10. In the OpenAPI schema a blueprint's `modes` lists only `test` and `drill`.
Deploying: a server older than this ADR cannot read `adaptive` attempts. No environment has been deployed yet; once one is, ship readers before enabling adaptive starts.

**Module boundary.** Assessment reads the learner's history through `stats::service::signals` (due/resting notebook questions, latest outcome per question, part accuracy for the blueprint); it never queries `exam_*` tables.

**Web.** `/app/drills` ("Luyện nhanh", registry entry now available): due mistakes and the weakest part at the top, a 10/15/20 size switch, one start button per blueprint. The exam catalogue offers "Luyện nhanh 15 câu theo điểm yếu" on each blueprint with drills. Sessions run in the existing attempt screen; "Làm lại" starts a new session of the same size.

## Consequences
- Right answers in a session count towards graduating notebook questions, as answers in any attempt do.
- Follow-ups: tag-level weakness (tags are not on candidates yet), daily mission "làm 10 câu chủ đề X" (BRAINSTORM §1), cross-blueprint sessions per skill, and a cheaper candidate query once banks are large (today every part's candidates are read per start).
