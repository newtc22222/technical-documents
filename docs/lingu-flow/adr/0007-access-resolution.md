---
id: "0007-access-resolution"
title: "ADR 0007: Resolving access: effective_access, link joins, who may grant what"
sidebar_label: "0007 Resolving access: effective_access, link joins, who may grant what"
sidebar_position: 7
description: "Architecture decision record 0007 of LinguFlow: Resolving access: effective_access, link joins, who may grant what."
---

# 0007 — Resolving access: effective_access, link joins, who may grant what

:::info[Synced from the repository]
Generated from `docs/adr/0007-access-resolution.md` in the LinguFlow repository at commit `37f3c9a` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted (2026-12-07). The owner confirmed the four product points (guest joins, `confirmRights`, workspace grant counts once, managers change flags); they are recorded in BRAINSTORM §10.

**Context.** ADR 0004 and design §9.3 fix the model (three layers, principals `user | workspace | link | public`, roles `taker < … < owner`, max of live grants, inheritance from parents, `effective_access` as a cache). They leave open how the cache is kept right, what a `link` grant is, and who may hand out which role.

**Decision.**
- **What `effective_access` holds.** One row per (resource, user) with the best of: ownership (`resources.owner_id` → `owner`; owners are never stored as a grant), the implied role of the user's membership in the resource's own workspace (`member → viewer`, `teacher → editor`, `admin/owner → manager`), and live `user`/`workspace` grants on the resource or any ancestor (up to 32 levels). `expires_at` is the earliest expiry among those candidates; a read past it re-resolves that pair, so an expired grant falls back to the next best role without a sweeper job.
- **`public` grants are not cached**: they would need a row per user. A check reads the user's row plus the best live `public` grant on the resource's ancestors in the same query.
- **Flags are applied on read** (`hide_answers_until_submit` turns non-editors into `taker`), so changing a switch touches no cache rows.
- **Kept in sync synchronously**, in the transaction that changes a grant, link or membership (`access::service::{register_resource, membership_changed}` for other modules), scoped to the affected resource subtree and, where possible, one user. Every change also writes an `access.*` event to `outbox` (future audit log, BRAINSTORM §1). If a workspace grows large enough that a rebuild is slow, the workspace-grant path moves to a job; the API does not change.
- **Joining a link creates a `user` grant** of the link's `max_role` that records `via_link_id`. Revoking a link stops new joins; `revokeJoined=true` also deletes the grants that still come from it. A direct grant (or a later upgrade by a manager) clears `via_link_id` and survives. No `link`-principal grants are written; the type stays reserved. Joining never lowers a role and a join that changes nothing does not count a use. A principal has one grant per resource, so a join that raises a lower direct grant replaces it; revoking that link with `revokeJoined` then removes the user's access entirely rather than falling back to the old direct role. Keeping both would need one row per source; not worth it until someone asks. Guests may join (studying a shared deck is learning), but guests may not share.
- **Who grants what.** Managers and owners grant up to `manager` and may change or remove any grant. With `allow_reshare`, viewers and above add `viewer`/`taker` grants and links only, never lower or re-date an existing grant, and may remove the grants and links they made; an upgrade they make to a live grant keeps its original `granted_by` and `via_link_id` and may not end sooner. Anyone may remove their own `user` grant. `public` grants are `taker`/`viewer`, managers only, and need `confirmRights` (BRAINSTORM §11.2).
- **Plan limits** come from the resource's owning workspace: `editorsPerResource` counts live `user`/`workspace` grants of editor or above (a workspace grant counts once); expiry, use limits and passwords on links need `advancedShareLinks`.
- **Not found vs forbidden.** No role at all answers `404 not_found` so private resources do not reveal they exist; a role that is too low answers `403 forbidden`.

**Consequences.** A permission check is one indexed query. Rebuilds are serialized by one database-wide advisory lock, taken before any resource row lock, and expiry is compared with `statement_timestamp()`; if the lock shows contention, key it by the top ancestor. Grant and membership writes cost a bounded recursive query each. The SQL helpers `access_role_rank` and `access_implied_role` duplicate two Rust rules; a Postgres test keeps them equal.
