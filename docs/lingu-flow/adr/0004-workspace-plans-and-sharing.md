---
id: "0004-workspace-plans-and-sharing"
title: "ADR 0004: Plans on workspaces, three-layer permissions"
sidebar_label: "0004 Plans on workspaces, three-layer permissions"
sidebar_position: 4
description: "Architecture decision record 0004 of LinguFlow: Plans on workspaces, three-layer permissions."
---

# 0004 — Plans on workspaces, three-layer permissions

:::info[Synced from the repository]
Generated from `docs/adr/0004-workspace-plans-and-sharing.md` in the LinguFlow repository at commit `37f3c9a` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted

**Context.** The product is a freemium tool for sharing learning resources. Costs come almost entirely from AI, speech, TTS and media; rows are cheap.

**Decision.** Every resource belongs to a workspace (personal or group) and the workspace carries the plan, so a teacher's paid workspace covers its free students. Permission = platform role → workspace role → resource grants (`taker < viewer < commenter < editor < manager < owner`), principals `user | workspace | link | public`; the effective role is the maximum live grant, resolved into `effective_access`. Money-costing work is priced in credits through `usage_ledger`.

**Consequences.** The free tier can be generous on everything cheap; repricing is a data change. `effective_access` must be kept in sync by events whenever grants or memberships change.
