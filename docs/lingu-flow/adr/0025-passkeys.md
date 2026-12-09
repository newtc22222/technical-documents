---
id: "0025-passkeys"
title: "ADR 0025: Passkeys (WebAuthn) as a second sign-in method"
sidebar_label: "0025 Passkeys (WebAuthn) as a second sign-in method"
sidebar_position: 25
description: "Architecture decision record 0025 of LinguFlow: Passkeys (WebAuthn) as a second sign-in method."
---

# 0025 — Passkeys (WebAuthn) as a second sign-in method

:::info[Synced from the repository]
Generated from `docs/adr/0025-passkeys.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted with provisional choices (2026-12-08). The owner picked this feature and asked threads to continue on the recommended options; every choice marked *(provisional)* is listed for review. Migration 0022.

**Context.** CLAUDE.md P0 step 7 and BRAINSTORM §2 ("Email/mật khẩu + Google OIDC + **Passkey (WebAuthn)**: passkey miễn phí, an toàn, đăng nhập nhanh trên điện thoại"). Passkeys cost nothing to run and remove the password from daily sign-in.

## Decision

**Library: `webauthn-rs` 0.6.2** (pure-Rust crypto through `crypto-glue`, no OpenSSL), features `danger-allow-state-serialisation` (ceremony state is stored in Postgres between the two requests) and `conditional-ui` (discoverable sign-in). Attestation "none": any authenticator is accepted, nothing is trusted from attestation.

**Relying party.** `rp.id` = `WEBAUTHN_RP_ID`, else the host of `APP_BASE_URL`; allowed origins = `APP_BASE_URL` plus every `ALLOWED_ORIGINS` entry. Local development works on `http://localhost:5173` with no setting. Changing the domain later invalidates existing passkeys, so production should set the final domain (or its parent, to share passkeys across subdomains) from the start.

**Usernameless sign-in** *(provisional)*: the login page offers "Đăng nhập bằng passkey" and, where the browser supports it, passkeys in the email field's autofill (`autocomplete="username webauthn"`, conditional mediation). There is no email-first passkey flow. Registration therefore asks for a discoverable credential (`residentKey: required`; the library asks for "discouraged", and does not check it on finish). Security keys that cannot store a discoverable credential cannot be added.

**Who can add one** *(provisional)*: members with a **verified email**, up to **10** passkeys. An unverified address may belong to someone else (ADR 0022), who must not be able to plant a sign-in method on the real owner's account; the Google claim of an unverified account also deletes any passkeys, as a second guard, and every passkey route (adding, listing, renaming, removing) needs an access token whose session is still live. Access tokens now carry `sid`, the id of the refresh-token session they were issued with; the check locks the user row and then looks that session up, so it waits for a claim in progress, and the claim revokes every session in the transaction that verifies the email. A token left over from whoever held the account before is therefore refused however close in time it was issued (comparing `iat` with `email_verified_at` was tried first: whole-second `iat` and the claim's transaction-start `now()` both leave gaps). The owner's client gets `401`, refreshes and retries; the check runs before the ceremony is used up, so the retry resends the same credential. Tokens issued before this change have no `sid` and also get `401` (one refresh fixes it); a refresh only rotates the session (the check follows `replaced_by` to the newest one), so an access token from just before a refresh in another tab keeps working, while sign-out, reuse detection and a claim end the chain. Sign-out ends the live end of the chain of the token it is sent, locking each row before following it, so it waits for a refresh still in flight and agrees with that check. Finishing a registration runs in one transaction from the check to the insert: a refusal before the challenge is taken (stale session, ten passkeys) leaves it for the retry, and once taken it is used up whatever the outcome (rejected or duplicate credential). Sign-in locks the user before the passkey, in the same order as removal. Listing, renaming and removing check and act in one transaction under the same lock. Guests get `403 registration_required` (they have no account to protect yet). Adding a passkey does not ask for the password again: the session is enough *(provisional)*.

**Removing** needs no confirmation of identity and leaves sessions signed in. Every member has an email, so the account stays reachable through a reset link even with no password and no passkey.

**Data.** `passkeys` (credential id unique across all users, the verified credential as webauthn-rs serialises it, name, backed-up flag, last use); the WebAuthn user handle is `users.id`. `webauthn_challenges` holds each ceremony for 5 minutes, single use: it is deleted when the second request arrives, before verification, so a failed attempt also uses it up. Expired rows are deleted whenever a new ceremony starts.

**Endpoints** (`/api/v1`):
- `POST auth/passkey/options` → `{challengeId, publicKey}`; options and `POST auth/passkey` share 60 per 15 minutes per IP.
- `POST auth/passkey {challengeId, credential}` → signs in (`AuthResponse`). A credential the server does not hold (never added, removed, dropped by a reset, or whose user handle is not its owner) is `401 unknown_passkey`; every other failure (bad signature, used or expired challenge) is `401 invalid_credentials`. Credential ids are random, so the distinction tells a caller nothing about accounts. (Owner decision 2026-12-08.)
- `GET me/passkeys`, `POST me/passkeys/options`, `POST me/passkeys {challengeId, credential, name?}` (`409 email_unverified | passkey_limit | passkey_exists`, `422` with `details.field` `challengeId`, `credential` or `name`), `PATCH me/passkeys/{id} {name}`, `DELETE me/passkeys/{id}`.
- Options travel as the WebAuthn JSON forms (base64url fields); the web app decodes them itself when the browser lacks `PublicKeyCredential.parse*FromJSON`/`toJSON`.

**Web.** `#lib/auth/webauthn.ts` (encoding, device names such as "Chrome trên Windows" as the default passkey name), `PasskeySignIn.svelte` on `/login`, a "Passkey" card on `/app/account` (add, rename, remove), palette entry `passkeys`.

## Consequences

- If the relying party cannot be built from the configuration, the server still starts and logs it; passkey endpoints answer `503 unavailable`.
- The login page's autofill request is renewed every 4.5 minutes (the challenge lives 5) and stops after 3 failed rounds or any failure to fetch options (rate limit, server down, offline).
- No running cost; the sign counter is updated on each use (synced passkeys report 0, which webauthn-rs accepts).
- Sign-in through a passkey records `last_used_at`; the list shows it so members can spot one they no longer use.
- **Password reset removes the account's passkeys** (owner decision 2026-12-08): whoever lost the password may also have lost a device that holds one, so a reset starts every credential over: password, sessions and passkeys. The reset page says so; the member adds passkeys again from Tài khoản.
- **Keeping devices in step** (owner decision 2026-12-08), through the WebAuthn Signal API where the browser has it (otherwise nothing happens): a sign-in answered `unknown_passkey` calls `PublicKeyCredential.signalUnknownCredential`, so the device stops offering a removed or reset passkey; when adding a passkey is refused after the device created it (only the refusals `invalid`, `passkey_limit`, `email_unverified`, `unauthenticated`, `registration_required`: they come from the refusing transaction, so nothing was stored), the account card calls `signalUnknownCredential` for that one credential. No reply, a timeout (`408`, which can follow a commit), a server error or `passkey_exists` leaves the device alone, since the passkey may have been saved. A per-credential signal, rather than `signalAllAcceptedCredentials` with a re-read list, cannot hide another account's passkeys (the list would follow the current cookies) nor one whose enrollment is still in flight. `GET me/passkeys` also returns `credentialId` (base64url).
- Known limits: no re-authentication before adding a passkey; no "devices" view tying passkeys to sessions; the in-process rate limit moves to Valkey with the other auth limits (P0 step 9); no passkey sign-up (a passkey is added to an existing account); a passkey sign-in that races the very enrollment of that passkey (another tab, before it is saved) may be answered `unknown_passkey` and forgotten by the device.
