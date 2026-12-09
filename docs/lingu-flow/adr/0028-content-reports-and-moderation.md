---
id: "0028-content-reports-and-moderation"
title: "ADR 0028: Content reports, hiding and the moderation queue"
sidebar_label: "0028 Content reports, hiding and the moderation queue"
sidebar_position: 28
description: "Architecture decision record 0028 of LinguFlow: Content reports, hiding and the moderation queue."
---

# 0028 — Content reports, hiding and the moderation queue

:::info[Synced from the repository]
Generated from `docs/adr/0028-content-reports-and-moderation.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted (2026-12-08). Next step in the plan after the legal pages (BRAINSTORM §11.2–11.3). Migration `0024_moderation.sql`. The owner accepted every choice marked *(accepted)* on 2026-12-08.

**Context.** The legal pages promise notice and takedown: anyone can report content, it is hidden while under review, the person who posted it may answer, then it is removed or restored, and repeat offenders lose the right to publish (BRAINSTORM §11.2). §11.3 asks for a `content_reports` table, a moderator queue and a hidden flag on `resources` that keeps the rows but closes them to everyone except the owner and moderators.

## Decision

**Reports.** `POST /resources/{id}/reports` with `reason` (`copyright`, `incorrect`, `spam`, `inappropriate`), `details` (10–2000 characters), optional `itemId` (a note, or a question version in an exam review) and, for copyright, `source` plus a required good-faith statement (`goodFaith`).
- Only members can report. Guests get `registration_required`.
- The reporter must be able to see the resource: a grant, a public grant, a published library listing or a published system exam. Otherwise the answer is `404`.
- Editors of the resource get `409 can_edit`, since they can fix it themselves.
- Each person can have one open report per resource (`409 already_reported`) and send at most 20 reports in 24 hours (`429`).
- Editors never see who reported. The audit event `access.content_reported` carries no reporter.
- *(accepted)* The `inappropriate` reason is added to the three in §11.3.

**Hidden.** `resources.hidden_at`, `hidden_reason` and `hidden_note` are written only by the access module (`access::service::set_hidden`).
- While hidden, `resolve` gives no role to anyone below **editor**. The resource drops out of `accessible` lists, library search and detail, the system exam catalogue, link preview and join.
- *(accepted)* Editors keep access, not only the owner, so a team can fix the content.
- Sharing changes (grants, links) are refused with `409 resource_hidden`, so nobody can reopen the resource by granting roles.
- Children of a hidden collection are not hidden (known limit).

**Moderators** have platform role `moderator` or `admin`, re-read from the database on each call.
- They get read access (`viewer`) to any resource that has a report or is hidden, so they can open it through the usual pages.
- `GET /moderation/queue?status=open|hidden` lists resources with open reports or a pending appeal, appeals first, then oldest first, at most 100.
- `GET /resources/{id}/moderation` returns the case. Moderators see reporters and actors with emails. Editors see neither.
- `POST /moderation/resources/{id}/decisions` takes one of four actions:
  - `hide`: needs a reason. Reports stay open while under review.
  - `remove`: hidden and archived. Open reports become `actioned`.
  - `restore`: shows the resource again and also unarchives it after a removal. Open reports become `dismissed`.
  - `dismiss`: open reports become `dismissed`. The resource is unchanged.
- Every step is recorded in `moderation_actions` and published as `access.*` for the audit log.

**Appeal.** Editors of a hidden resource see why it is hidden, the reports and the moderator's note on the deck page. They may answer once per hide (`POST /resources/{id}/appeal`, `409 already_appealed` until a moderator acts). An appeal moves the resource to the top of the queue.

**Repeat offenders.** *(accepted)* An owner whose resources were removed **3 times in 365 days** can no longer create share links or public grants (`409 publish_blocked`). Sharing with named people still works. The count is computed from `moderation_actions.owner_id`. A moderator restoring a removal does not erase the count (known limit).

**Notifying the poster.** *(accepted)* In-app only for now: the hidden notice on the resource plus the audit log. No email. After a removal the owner no longer sees the resource at all.

**Locks.** Users' rows are locked first (`identity::service::share_lock`, in id order), then the resource row `FOR NO KEY UPDATE`. This is the order a guest merge takes (ADR 0027). Reporting takes the reporter's row, then an advisory lock (seed 24) for the daily limit. `moderation::service::merge_user` re-points a guest's reports and actions.

## Consequences

- No cost: no AI, no jobs. The queue is plain SQL over two small tables.
- The early detection of known leaked exams by embeddings (§11.2) is not built. Moderators rely on reports.
- Web:
  - "Báo cáo" is offered on shared decks, library listings and each question in an exam review ("Báo lỗi câu này", `itemId` = question version).
  - The deck page shows editors the hidden notice and the appeal form.
  - `/app/moderation` (registry `moderatorOnly`) is the queue.
