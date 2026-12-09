---
id: "0022-password-reset-and-email-verification"
title: "ADR 0022: Forgot password and email verification"
sidebar_label: "0022 Forgot password and email verification"
sidebar_position: 22
description: "Architecture decision record 0022 of LinguFlow: Forgot password and email verification."
---

# 0022 — Forgot password and email verification

:::info[Synced from the repository]
Generated from `docs/adr/0022-password-reset-and-email-verification.md` in the LinguFlow repository at commit `37f3c9a` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted with provisional choices (2026-12-07). The owner asked for this feature and to continue on the recommended options; every choice marked *(provisional)* is listed for review. Migration 0019.

**Context.** CLAUDE.md P0 step 8. Email + password accounts (prompt 01) had no way back in after a forgotten password, and nothing proved that `users.email` belongs to the person. Imported accounts from the old app (ADR 0011) carry unverified addresses too. Google sign-in links to a member by email, so an address squatted by someone else could be joined to the real owner's Google account.

## Decision

**Provider: Resend** *(provisional)*, called from the Rust server with `reqwest` (`identity::email`). Free tier 3,000 emails/month, 100/day; a domain must be verified (SPF/DKIM). Config: `RESEND_API_KEY`, `EMAIL_FROM` (e.g. `LinguFlow <no-reply@…>`), `APP_BASE_URL` (defaults to the first `ALLOWED_ORIGINS` entry). Without a key the links go to the server log on a developer machine (`APP_ENV=local`); elsewhere the email endpoints answer `503 unavailable`. The `Mailer` trait keeps the provider swappable (SES is the cheaper fallback past the free tier).

**Sending is a job.** The API enqueues `email.send` (`{userId, purpose}`) in the same transaction as the request; the server's own job runner claims it (not the Python worker: no AI involved). The job derives the token as `HMAC-SHA256(JWT_SECRET, job id)`, stores only its SHA-256 in `email_tokens` and sends with `Idempotency-Key: lingu-email-<job id>`. A retried job therefore resends the same link and the provider drops the duplicate; the raw token is never written to the database or the job payload. The job skips (successfully) when the account is gone, already verified, the link was used or expired, or the address changed.

**Links** carry the token in the fragment: `/reset-password#token=…`, `/verify-email#token=…`. Fragments are not sent to servers or in `Referer`; the page reads it once and removes it from the address bar, and sets `referrer: no-referrer`.

**Lifetimes** *(provisional)*: reset 60 minutes, verification 24 hours. A token works only while the account still has the address it was sent to. One success spends every open token of that purpose. Tokens expired more than 7 days are deleted when the user's next email is prepared.

**Endpoints** (`/api/v1/auth/…`):
- `POST password/forgot {email}` → `202` whether or not the address has an account (no enumeration). 10/hour per IP, 3/hour per address.
- `POST password/reset {token, password}` → signs in (`AuthResponse`), revokes every other refresh token, marks the email verified (the link proved it). Bad/expired/used link → `422 invalid`, `details.field = "token"`. 10 per 15 minutes per IP, checked before the Argon2 hash; a dead link costs no hash.
- `POST email/verification` (signed-in member) → `202`; `409 already_verified`; guests `403 registration_required`; 3/hour per user.
- `POST email/verify {token}` → `{email}`; no session needed (the link may be opened on another device).
- Sign-up (and a guest upgrading by email) enqueues one verification email. `Profile.emailVerified` is new.

**Google proves the address.** Accounts created or upgraded through Google start verified; the migration marks existing Google-linked accounts verified. When Google links to a member whose email was never verified, the password is removed and every session revoked before the account is marked verified *(provisional)*: whoever chose that password may not own the address. An imported account in that state can set a password again with "Quên mật khẩu".

**Nothing is gated on verification yet** *(provisional)*: unverified members use the app as before and see a dismissible banner ("Gửi lại email xác minh"). Later candidates for a gate: purchases (P3), email invitations, changing the email.

## Consequences

- Rate limits are in-process (like the other auth limits) until Valkey (CLAUDE.md P0 step 9).
- Emails are Vietnamese only; English templates come with the locale switch.
- Changing the email address is not built; when it is, it must send a verification to the new address before switching.
- Cost: Resend free tier covers early use; each sign-up costs at most one email plus resends (3/hour cap).
- A job's link lifetime is fixed when it is queued (`expiresAt` in the payload); a retry after that is skipped, so a spent token cleaned up after 7 days cannot be minted again. Rotating `JWT_SECRET` while email jobs are queued changes their links (the HMAC key); the first link, if already sent, keeps working until it expires.
- Sign-in locks the account row and re-checks the password hash before it issues a session, so a reset or Google claim that commits during Argon2 verification wins.
- Known limit: access tokens (15 min) issued before a reset or Google claim keep working until they expire; only refresh tokens are revoked. Closing that needs a per-request check (session version in the JWT compared with the user row); follow-up.
- Known limit: an API instance with a mailer can queue `email.send` while a Rust runner without one claims it and burns its retries. Deploy the mail settings to every server instance.
- Migration 0019 marks Google-linked accounts verified only when they have no password: a password on such an account may predate the ownership check, and the owner's next Google sign-in (or a reset) clears it and its sessions.
- A Google sign-in through an already linked identity also claims the account when it is still unverified (accounts linked before 0019). A reset email job made before a reset that has since succeeded sends nothing.
- Known limit: opening a verification link marks the address verified without touching the account's password or sessions, so a later first Google link keeps them. The email tells people who did not create the account to ignore it.
- Follow-ups outside this ADR (pre-existing): refresh-token replay detection can revoke a fresh recovery session; reset vs. refresh rotation lock order; job acknowledgements are not tied to the current lease.
