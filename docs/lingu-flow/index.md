---
id: intro
title: LinguFlow Documentation
sidebar_label: Overview
sidebar_position: 0
description: Technical documentation of LinguFlow, a language-learning platform with FSRS flashcards, blueprint-based exam practice and permissioned sharing.
---

# LinguFlow

LinguFlow is a language-learning platform: flashcards scheduled with **FSRS**, exam practice generated from **blueprints** (formats such as "simulated TOEIC®-format tests" are data, not code), games, and **sharing with permissions** between learners, teachers and groups. It is a rewrite of the first LinguFlow and has served production since **2026-12-09** (`v1.0.0`), with the old accounts, decks and study progress imported.

:::note[Current state (`v1.0.0`)]
Rust core API (Axum, SQLx) and a Python worker for AI and text-to-speech jobs, on a VPS behind Caddy with PostgreSQL 18 as both the database and the job queue; a SvelteKit 3 web app (PWA with offline review) on Vercel; audio on Cloudflare R2. What is built and what is next: [Status](./status.md).
:::

## Start here

| Page | What it covers |
| --- | --- |
| [**Status**](./status.md) | Roadmap per phase with the pull requests and ADRs behind each item, provisional decisions, known technical debt. |
| [**Server modules**](./architecture/modules.md) | Every module of the core API: tables, events, jobs and all `/api/v1` endpoints; the worker and the import tool. |
| [**Data model**](./architecture/data-model.md) | Every migration, the data invariants and ER diagrams. |
| [**Events and jobs**](./architecture/events-and-jobs.md) | The transactional outbox, its consumers, job kinds and background loops. |
| [**Web app**](./architecture/web.md) | SvelteKit 3 specifics, the data adapter and mock mode, the feature registry, offline review, passkeys. |
| [**Decisions (ADR)**](./adr/index.md) | The architecture decision records, with status, date, migration and module. |

## How these pages are made

The pages under Status, Architecture and Decisions are generated from the LinguFlow repository by `scripts/sync-lingu-next.mjs` (`npm run sync:lingu-next -- --repo <checkout>`); each names the commit it comes from. Edit them in the repository and sync again. Deployment runbooks and the Vietnamese product and design documents stay in the repository and are not published here.

## Legacy

The first LinguFlow (Vue 3, FastAPI, SM-2, up to `v2.2.0`) is retired. Its documentation is kept under [Legacy (v2, retired)](./legacy/index.md) for history.
