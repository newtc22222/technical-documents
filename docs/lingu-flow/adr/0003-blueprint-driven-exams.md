---
id: "0003-blueprint-driven-exams"
title: "ADR 0003: Exams are defined by blueprints, not exam-type flags"
sidebar_label: "0003 Exams are defined by blueprints, not exam-type flags"
sidebar_position: 3
description: "Architecture decision record 0003 of LinguFlow: Exams are defined by blueprints, not exam-type flags."
---

# 0003 — Exams are defined by blueprints, not exam-type flags

:::info[Synced from the repository]
Generated from `docs/adr/0003-blueprint-driven-exams.md` in the LinguFlow repository at commit `37f3c9a` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted

**Context.** The old app enabled TOEIC/IELTS/HSK/JLPT through per-exam-type flags and hard-coded blueprint rows, so a new exam needed code and a deploy.

**Decision.** An exam family (`exam_families`) is catalogue data. A blueprint version (`schemas/blueprint.v1.schema.json`) fully describes a format: sections, parts, bank selection, timing, grading, scoring tables, allowed modes and plan requirements. A family appears in the UI when the user can see at least one published blueprint for it.

**Consequences.** New exams and custom formats (schools, centres, creators) need no deploy and can be shared or published like any other resource. Feature flags remain only for technical rollout.
