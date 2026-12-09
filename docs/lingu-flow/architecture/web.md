---
id: "web"
title: "Web app"
sidebar_label: "Web app"
sidebar_position: 4
description: "The SvelteKit 3 web app: render modes, the data adapter and mock switches, the feature registry, offline review and passkeys."
---

# Web app (`apps/web`)

:::info[Synced from the repository]
Generated from `docs/architecture/web.md` in the LinguFlow repository at commit `97b2fb3` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

SvelteKit 3, Svelte 5 runes, Tailwind v4, bits-ui, `@lucide/svelte`, deployed to Vercel with `@sveltejs/adapter-vercel` (functions in `sin1`). Screen specs: `docs/ui/SCREENS.md`. How screens must look and which components to use: the **`lingu-ui` skill** (`.claude/skills/lingu-ui/SKILL.md`), which this page does not repeat.

Pinned at commit `6fb0595` (v1.0.0).

## Kit 3 specifics

- No `svelte.config.js`: the Kit config is passed to `sveltekit({...})` in `vite.config.ts` (adapter, regions). The dev server proxies `/api` to `http://localhost:8080`.
- App code is imported as `#lib/...` **with the file extension** (`#lib/ui/index.ts`), through `imports` in `package.json`; not `$lib`.
- `tsconfig.json` extends `$app/tsconfig`; the service worker has its own `src/service-worker/tsconfig.json` (`npm run check` type-checks both).
- Public env vars are declared in `src/env.ts` with `defineEnvVars` and imported from `$app/env/public`. `PUBLIC_GOOGLE_CLIENT_ID` and `PUBLIC_CONTACT_EMAIL` are `static`: baked in at build time.

## Render modes

| Routes | Mode |
|---|---|
| `/` (landing) | server-rendered |
| `(legal)`: `/terms`, `/privacy`, `/copyright`, `/trademarks` | prerendered (`prerender = true`) |
| `(auth)`: `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email` | client only (`ssr = false`) |
| `/app/**` | client-only SPA (`ssr = false`); the layout loads the session and starts offline study, and redirects to `/` when signed out |

## Talking to the API

- **Same origin.** The browser always calls `/api/v1` on the web host. Locally Vite proxies it; on Vercel, `middleware.ts` rewrites `/api/*` to `LF_API_ORIGIN` and adds the proxy secret (`LF_PROXY_SECRET`) and the client IP. Missing settings answer `503`. Details: `docs/DEPLOY.md`.
- **Generated types.** `src/lib/api/schema.d.ts` is generated from `schemas/openapi.json` by `npm run gen:api` (openapi-typescript). The server writes that file with `cargo run --bin export-openapi > schemas/openapi.json`; CI fails when either is stale. `src/lib/api/client.ts` is the typed fetch client (base `VITE_API_BASE_URL`, default `/api/v1`).
- **Data adapter.** Screens never call `fetch` or the client directly: they use `data.<group>.<method>()` from `src/lib/data/index.ts`, typed by `types.ts`. Each call goes to the HTTP adapter (`data/http/adapter.ts`) or, when a mock switch is on, to the in-memory mock (`data/mock/`), loaded on demand so it stays out of the main bundle.
- **Mock switches** (`mock/mode.ts`): `?mock=on` (sample data), `slow`, `error`, `empty`, `guest`, combinable (`?mock=slow,guest`); remembered for the tab; `?mock=off` clears. They replace data calls only, not sign-in: `/app` still loads the session from `GET /api/v1/me` and redirects to `/` without one, so mock mode needs the API for signing in (a guest session is enough), or a user this browser kept from an earlier session while offline. Offline review (`lib/offline/`) also calls the real API: keeping a mock deck offline fails, and held real reviews are still sent.

## Feature registry and command palette

`src/lib/features/registry.ts` is the single list of user-facing features: the sidebar, the command palette (Ctrl/⌘+K, accent-insensitive search in `search.ts`) and the home page are generated from it. Every new screen or action gets an entry. Flags on an entry: `status: 'planned'` (listed with its phase, not openable), `staffOnly` (platform `editor_staff`, `moderator`, `admin`), `moderatorOnly` (`moderator`, `admin`).

| Route | Registry id | Notes |
|---|---|---|
| `/app` | `today` | today's study, streak, daily goal |
| `/app/review` | `review` | flashcard review (keyboard 1–4, browser TTS) |
| `/app/decks`, `/app/decks/[deckId]`, `.../notes/new`, `.../notes/[noteId]` | `decks`, `new-deck` (action) | sharing, offline toggle, report, hidden notice + appeal |
| `/app/decks/import` | `import-csv` | CSV/TSV import |
| `/app/library`, `/app/library/[deckId]` | `library` | |
| `/app/library/manage`, `/app/library/manage/[id]` | `library-manage` | `staffOnly` |
| `/app/exams` | `exams` | catalogue and history |
| `/app/exams/attempt/[attemptId]` | — | focus mode: timer, navigator, A–D keys, result and review |
| `/app/exams/banks`, `/app/exams/banks/[id]` | `question-banks` | AI question drafts |
| `/app/drills` | `drills` | adaptive practice |
| `/app/mistakes` | `mistakes` | mistake notebook |
| `/app/stats` | `stats` | exam statistics |
| `/app/games`, `/app/games/matching`, `/app/games/fill` | `games` | |
| `/app/progress` | `progress` | streak, XP |
| `/app/moderation` | `moderation` | `moderatorOnly` |
| `/app/account` | `account`, `passkeys` (`#passkeys`) | profile, passkeys |
| `/app/settings` | `settings`, `fsrs-personal` (`?tab=study`) | appearance, study limits, FSRS fit |
| `/app/ui` | `ui-gallery` | UI SDK gallery |
| `/forgot-password` | `reset-password` | |
| `/terms` (+ `/privacy`, `/copyright`, `/trademarks`) | `legal` | content of the legal pages is not documented here |
| — | `toggle-scheme`, `cycle-style`, `shortcuts-help` | actions without a route |
| `/app/adventure` (no route yet) | `adventure` | `planned` (P4) |

## Offline review (ADR [0021](../adr/0021-offline-review.md))

- `src/lib/offline/`: kept decks' packs (`GET /api/v1/study/queue?deckId&limit=200`) and reviews made without a connection, in IndexedDB (`lingu-offline`, per user, `store.ts`); held reviews are sent with `POST /api/v1/study/reviews/batch` (≤ 200 per call, `queue.ts`) on start, on `online` and before the queue loads. The number of kept decks is capped in the client by `offlineDecks` from `GET /api/v1/me/capabilities` (Free 1).
- `src/service-worker/`: caches the build per version, serves `/app/*` network-first with the app shell as fallback, never caches `/api`.
- Sign-out clears packs, held reviews and the kept-deck list.

## Sign-in on the client

- Session state: `src/lib/auth/session.svelte.ts` (cookies are `HttpOnly`; the client holds requests while a refresh is in flight, and starts no refresh during a sign-in).
- Passkeys: `src/lib/auth/webauthn.ts` encodes the WebAuthn JSON forms when the browser lacks `parse*FromJSON`, names devices ("Chrome trên Windows"), and calls `PublicKeyCredential.signalUnknownCredential` after `unknown_passkey`; `PasskeySignIn.svelte` offers the button and autofill (conditional mediation) on `/login` (ADR [0025](../adr/0025-passkeys.md)).
- Google: Google Identity Services, shown only when `PUBLIC_GOOGLE_CLIENT_ID` is set.
- Guest merge: `/login` shows "Chuyển tiến độ học thử vào tài khoản này" for a guest session (ADR [0027](../adr/0027-guest-progress-merge.md)).

## Budgets and checks

- First-load JS for `/app` stays **under 100 KB gzip** (design §5; about 84 KB after offline review, ADR 0021). Overlays load on first use; keep `"sideEffects": ["**/*.css"]` so the UI barrel tree-shakes. No automated budget check exists; measure the build output when adding dependencies.
- Gates (from `apps/web`): `npm run format:check`, `npm run check`, `npm test` (Vitest, `src/**/*.test.ts`), `npm run build`; CI also regenerates `schema.d.ts` and fails on a diff.
