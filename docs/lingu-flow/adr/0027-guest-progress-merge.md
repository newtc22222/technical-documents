---
id: "0027-guest-progress-merge"
title: "ADR 0027: A guest's progress can be merged into an existing account"
sidebar_label: "0027 A guest's progress can be merged into an existing account"
sidebar_position: 27
description: "Architecture decision record 0027 of LinguFlow: A guest's progress can be merged into an existing account."
---

# 0027 — A guest's progress can be merged into an existing account

:::info[Synced from the repository]
Generated from `docs/adr/0027-guest-progress-merge.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted (2026-12-08). The owner picked "Gộp tiến độ khách vào tài khoản" (BRAINSTORM §12.6) as the next step after the overdue sweep (ADR 0026), then accepted every choice below: the switch on by default, the member's schedule winning on a shared card, activity days summed as the guest counted them, no plan limits on merged content, and the guest's offline queue not carried over. Migration `0023_user_merges.sql`.

**Context.** Guests (BRAINSTORM §12) learn without an account for 30 days. Signing up upgrades the guest in place (same user id). But a guest who already has an account and signs in to it lost their guest progress: email/password and passkey sign-in simply replaced the session (the guest stayed until the purge), and Google offered only "discard the guest" (prompt 01, rule 4). §12.6 asks to offer merging the guest's progress into the existing account.

## Decision

- **Opt-in at sign-in.** `POST /auth/login` and `POST /auth/passkey` take `mergeGuest` (default `false`); with a guest session (access token, or a valid refresh cookie) the guest is merged into the account that signs in. Google's `onAccountExists` gains `merge_guest`, and `409 account_exists` lists `["merge_guest", "discard_guest", "cancel"]`; `merge_guest` is honoured as well when the Google account is already linked (no question is asked then). Every auth response carries `mergedGuest`. Without a guest session, or with a member session, `mergeGuest` does nothing. A refresh token that a refresh rotated in the last two minutes still names its session for the merge lookup (only there) while that session is live, so a sign-in sent while the browser waits for the refresh answer still merges. The web client holds any request until a refresh in flight has landed, and starts no refresh while a sign-in is in flight (it waits for the sign-in and retries). When a refresh cookie named the guest, the merge locks that session's rotation chain in the sign-in transaction and merges nothing if a logout ended it meanwhile. Tabs do not coordinate: a refresh answer from another tab that lands after the sign-in can put the guest's cookies back; the guest is gone by then, so that tab signs in again.
- **Web.** `/login` shows a switch "Chuyển tiến độ học thử vào tài khoản này", **on by default**, when the browser is signed in as a guest; it applies to email, passkey and Google sign-in alike. The page sends `mergeGuest: true` unless a guest it knows about switched it off: the server ignores the flag without a guest session, so a guest whose session the page could not confirm in time still keeps its progress. A session lookup that started before a sign-in never overwrites the signed-in user. Google's conflict box (e.g. from `/register`) offers merge first, discard second. A toast confirms the merge.
- **Same transaction, after the credentials are verified.** Lock order: the member's row (as each sign-in already takes it), then the guest's (`FOR UPDATE`, must still be `kind = 'guest'`; otherwise nothing is merged and the sign-in goes on). Identity orchestrates; every module moves its own rows through `merge_user` (identity never reads their tables):
  - **access:** resources of the guest's personal workspace move to the member's personal workspace; ownership, direct grants (the stronger of two live grants on one resource wins, with its grantor; an expired member grant counts as absent; a grant on a resource the member owns is dropped), `granted_by` and share-link authors follow; grants to the guest's workspace are dropped; `effective_access` is rebuilt for everything touched.
  - **learning:** review logs move for every card the member has no schedule for (also a card whose state a progress reset removed), then the card states; where both studied a card, the member's schedule and history stay. Study settings move only if the member has none.
  - **gamification:** `activity_days` are summed per day (days as the guest's time zone counted them), answers move: streak days and XP carry over.
  - **assessment / stats / game / library:** attempts (open ones too), writing gradings (re-pointed at the member's workspace for retries), exam results and outcomes, notebook dismissals (member's kept on conflict), game rounds, library installs (member's kept on conflict; the member's per-listing "add to my decks" locks are taken first).
  - **attribution columns** (`created_by`, `reviewed_by`, `requested_by`, audit `actor_id`, usage ledger `user_id`) are re-pointed instead of being nulled.
  - Then a `user_merges (from_id, to_id)` row is written and the guest is deleted (its workspace, credits account and refresh tokens go with it).
- **Late events.** The `activity` and `exam_stats` consumers resolve the event's `userId` with `identity::service::lock_live_user`: the user itself, else the member it was merged into, else gone (dropped as before), and hold that row `FOR KEY SHARE` for the rest of their transaction. A merge (`FOR UPDATE` on the guest) therefore waits for a consumer already working on the guest, and a consumer that arrives during a merge waits, then finds the member. So a guest answer or undo still in the outbox counts for the member exactly once. The `audit` consumer names a merged guest's actions after the member (`live_user_id`).
- **Rollout.** Consumers of a server version without this ADR treat a merged guest as purged and acknowledge its events. Deploy this version everywhere before members can merge (nothing is deployed yet).
- **Plan limits are not enforced on merged content.** A Free member may end up above the deck or offline limits; only new creations are refused.

## Consequences

- One click keeps a trial learner's work when they remember they already have an account, on every sign-in method.
- Paid AI jobs still in flight on the guest's workspace lose their credit hold with the workspace (as on a purge or discard); they finish uncharged. Guests have almost no credits, so this is accepted.
- Offline reviews the guest left queued on the device (ADR 0021) stay under the guest's id and are not sent after the merge; sign-in needs a connection, so the queue is normally empty by then.
- Re-running is safe: a second merge of the same guest finds no guest and does nothing.
- Lock order: user rows first (member, then guest), then the access rebuild lock. Writers that touch the learner's rows (reviews, undo, adding a library deck, event consumers) lock the learner's row before anything else, so they queue behind a merge. Access writers that take the rebuild lock first and then insert `effective_access` for the member (another user granting them access at that very moment) can still meet a merge in a cycle; Postgres then aborts one of the two, and the merge is all-or-nothing, so retrying the sign-in is safe. Taking the rebuild lock first instead would cycle with the more common writers that reference the user before rebuilding (creating a resource), so this order is kept; keying the rebuild lock by resource tree (access ADR 0007 follow-up) narrows it further.
