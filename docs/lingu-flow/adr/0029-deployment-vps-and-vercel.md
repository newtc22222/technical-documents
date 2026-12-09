---
id: "0029-deployment-vps-and-vercel"
title: "ADR 0029: Deployment: API and worker on the shared VPS, web on Vercel, releases from tags"
sidebar_label: "0029 Deployment: API and worker on the shared VPS, web on Vercel, releases from tags"
sidebar_position: 29
description: "Architecture decision record 0029 of LinguFlow: Deployment: API and worker on the shared VPS, web on Vercel, releases from tags."
---

# 0029 — Deployment: API and worker on the shared VPS, web on Vercel, releases from tags

:::info[Synced from the repository]
Generated from `docs/adr/0029-deployment-vps-and-vercel.md` in the LinguFlow repository at commit `37f3c9a` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted (2026-12-09). The owner's deploy brief (`docs/claude/prompts/03-*`) and their Phase 0 choices. Operations manual: `docs/DEPLOY.md`. In production since 2026-12-09 (`v1.0.0`; the old app was replaced on `lingu.phivo.dev` the same day, see `docs/DEPLOY.md`, *History*).

**Context.** SYSTEM_DESIGN §6 sketched a managed host for the core API. The owner already runs a small VPS (Docker Compose behind Caddy, one Postgres 18, nightly dumps to R2, scripted deploys with automatic rollback) that serves the old LinguFlow API and another app, and wants the new version to replace the old one on its domain (`lingu.phivo.dev`) with two fully separate environments: staging from `main`, production only from a version tag.

## Decision

- **Where things run.** Core API (`ln-api`) and worker (`ln-worker`), plus their `-stg` twins, are services of the existing VPS stack (`/opt/stack`, app id `ln`), with databases `ln_prod` and `ln_stg` on its Postgres 18 and one DB role each. The web app is two Vercel projects (production, staging). TTS audio goes to two Cloudflare R2 buckets (`lingu-media`, `lingu-media-stg`) served from their own hosts. Staging and production share no database, role, `JWT_SECRET`, proxy secret, bucket, R2 token or third-party key.
- **One image per part, tagged with the commit SHA.** `crates/server/Dockerfile` builds the API together with its release tools (`/migrate`, `/healthcheck`, `/seed-library`, `/seed-exams`, `/import-legacy`, `content/`), so a deploy pins one tag and a release step, a seed or the legacy import always runs the code of the version being deployed. Distroless, non-root. The worker image runs Python directly so `SIGTERM` reaches it.
- **Releases.** `deploy.yml`: a successful `ci` run on a push to `main` deploys each part (VPS, web) whose files changed since the commit that part last received (`refs/deploy/staging-<part>`), never an older commit; a `vX.Y.Z` tag on `main` deploys everything to production, after checking that every manifest and lockfile carries that version (`scripts/check-version.sh`) and that `ci` passed for the commit. Production reuses the images staging built for the same commit. The first release is `v1.0.0`.
- **Deploy order and migrations.** The VPS step runs `deploy.sh ln <env> <sha>`: pre-deploy dump, release step `/migrate` in the new image, recreate `ln-api` then `ln-worker`, wait for healthy, roll back to the previous image on failure. Deployed servers run with `RUN_MIGRATIONS=false`. The web deploys only after the API it calls is live. Migrations are never rolled back, so each must work with the previous release's code (expand first, remove in a later release).
- **One origin for the browser.** The web app calls `/api/v1` on its own host. Vercel Routing Middleware (`apps/web/middleware.ts`) rewrites `/api/*` to that environment's API host and adds a per-environment secret (`x-lf-proxy-secret`) and the client address it saw (`x-lf-client-ip`); Caddy on the API host answers only requests carrying the secret, strips both headers, and passes the address on as `X-Forwarded-For` (`TRUST_FORWARDED_FOR=true`). Cookies stay first-party with `SameSite=Lax`, no CORS, and the CSRF check keeps comparing `Origin` with `ALLOWED_ORIGINS` (the web host). Server-rendered routes and the middleware run in `sin1`, the region nearest the VPS.
- **Graceful stops.** The server stops on `SIGTERM` (in-flight requests finish); the worker exits at once when idle and finishes its current job first otherwise. Interrupted jobs are retried after their lease (jobs are idempotent).

## Consequences

- Staging costs nothing extra on Vercel or the VPS beyond its containers and database; a web-only change does not rebuild the Rust image.
- The VPS stack must learn the `ln` app (compose services, Caddy sites with the secret gate, env files, `deploy.sh` deploying two services from one SHA, one CI key per environment); that work lives in the stack repository, not here.
- Rolling back across a migration needs the stack's manual `--skip-release` path; re-running an older tag's `deploy` run works only when no newer migration was applied.
- Moving to more API instances later needs the rate limits in Valkey first (CLAUDE.md, next step 10).
