---
id: "0018-listening-and-speech"
title: "ADR 0018: Listening content: scripted audio rendered by TTS"
sidebar_label: "0018 Listening content: scripted audio rendered by TTS"
sidebar_position: 18
description: "Architecture decision record 0018 of LinguFlow: Listening content: scripted audio rendered by TTS."
---

# 0018 — Listening content: scripted audio rendered by TTS

:::info[Synced from the repository]
Generated from `docs/adr/0018-listening-and-speech.md` in the LinguFlow repository at commit `37f3c9a` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted with provisional choices (2026-12-07). The owner asked to continue on the recommended options; every choice marked *(provisional)* is listed for review. Migration 0016.

**Context.** P2 includes Listening (BRAINSTORM §3.3: "audio chỉ phát một lần"; SYSTEM_DESIGN §4.9: TTS cached by content hash in R2, pre-generated at publish; §9.2: server TTS is a Pro/Team feature, 1 credit per 1,000 uncached characters). Until now an audio block was a URL to a recording, and there was no media storage, no TTS job and no play limit. Original listening content (we cannot reuse recordings from real tests) is cheapest to produce as written scripts read by synthetic voices.

## Decision

**Scripted audio blocks.** A question-prompt or stimulus audio block may carry `script`: 1–30 turns of `{voice, text}` (≤ 600 characters each), with `voice` one of the roles `man`, `woman`, `man2`, `woman2`, `narrator`. On save the server sets the block's `url` to `/api/v1/media/tts/<sha256>.mp3`, where the hash covers the voice set (`tts/1`) and the turns. Because the URL comes from the content, versions stay immutable and identical scripts in different banks share one file. The script is hidden while sitting (like transcripts) and shown as the transcript in review.

**Rendering.** The first save of a script enqueues `tts.render` in the same transaction and holds `BillableTask::Tts { chars }` from the bank's workspace; later saves of the same script are free (`media_assets` remembers queued/ready keys; a failed render is retried by the next save). *(provisional)* A workspace whose plan lacks `serverTts` (Free) gets `402 plan_limit` for scripted audio; it can still use recording URLs. Seeded system content renders on the library workspace (Team).

**Worker.** `workers/ai/src/lingu_worker/tts.py`: *(provisional)* Google Cloud Text-to-Speech, WaveNet voices (US$4 per 1M characters after 4M free each month, per Google's pricing page), roles mapped to en-US / en-GB / en-AU voices (`TTS_VOICES` overrides), one request per turn with a 700 ms pause, MP3 segments joined. The file goes to R2 (`MEDIA_S3_BUCKET`, `MEDIA_S3_ENDPOINT`, S3 credentials from the environment) or, in development, to `MEDIA_DIR`. A retried job finds the file and reports `cached`. Needs `GOOGLE_TTS_API_KEY`; without it jobs fail and credits are released.

**Serving.** `GET /api/v1/media/{key}` (public: keys are unguessable hashes) redirects to `MEDIA_PUBLIC_URL/<key>` (R2 + CDN) or reads `MEDIA_DIR` in development. Not rendered yet → 404, and the app says the audio is being prepared.

**Play limit.** Blueprint sections get `audioPlays` (schema v1, additive). In test mode the attempt view exposes it per section; the app replaces the browser player with a single "Nghe" button and counts plays per attempt in sessionStorage. *(provisional)* The server does not enforce plays (it cannot observe playback); drills and review never limit.

**Starter content.** `content/exams/toeic-style-listening.json`: 18 original questions in TOEIC®-format Parts 2–4 (question-response, conversations, talks; Part 1 needs photos) and the blueprint "Đề mô phỏng định dạng TOEIC® Listening — rút gọn" (one play, no revisiting, 15 minutes). `seed-exams` now seeds reading and listening; rendering all 10 scripts costs ~3 credits once.

## Consequences
- New table `media_assets`; config `MEDIA_DIR`, `MEDIA_PUBLIC_URL`; worker env `GOOGLE_TTS_API_KEY`, `MEDIA_S3_*` or `MEDIA_DIR`, optional `TTS_VOICES`; worker dependency `boto3`.
- Changing what a role sounds like requires bumping the voice set on both sides (new files; old versions keep theirs).
- Follow-ups: Part 1 (photos, needs image upload), uploaded recordings (media upload + quotas), server-side play tracking if cheating matters, browser TTS fallback for Free authors, cleanup of unreferenced files.
