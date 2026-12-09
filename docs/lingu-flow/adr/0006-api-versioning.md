---
id: "0006-api-versioning"
title: "ADR 0006: API versioning: one `/api/v1` surface, additive by default"
sidebar_label: "0006 API versioning: one `/api/v1` surface, additive by default"
sidebar_position: 6
description: "Architecture decision record 0006 of LinguFlow: API versioning: one `/api/v1` surface, additive by default."
---

# 0006 — API versioning: one `/api/v1` surface, additive by default

:::info[Synced from the repository]
Generated from `docs/adr/0006-api-versioning.md` in the LinguFlow repository at commit `37f3c9a` by `scripts/sync-lingu-next.mjs`. Edit the source, not this page.
:::

**Status:** accepted (2026-12-07)

**Context.** All endpoints live under `/api/v1` (identity today, the endpoints proposed in `docs/ui/SCREENS.md` §4 next). Most future work adds new endpoints or fields rather than changing old ones. The only client is our own web app (plus the PWA cache), generated from `schemas/openapi.json`.

**Options.**
1. Global path prefix `/api/v1`, evolved additively; a new major only for breaking changes. (Chosen.)
2. Date-based header versioning (`Api-Version: 2026-12-07`, Stripe-style): fine-grained, but needs a version-transform layer per change: heavy for a one-team API.
3. Per-resource media-type versioning (`Accept: application/vnd.linguflow.v2+json`): hard to cache, test and document with utoipa.

**Decision.** Keep `/api/v1`. Rules:
- **Additive changes stay in v1**: new endpoints, new optional request fields, new response fields, new enum values that clients already treat as unknown. Writing a new API later is just a new route under `/api/v1`; it does not bump anything.
- **A breaking change is per endpoint, not per API.** Add the new shape at `/api/v2/<same path>` next to the old one; only changed endpoints get a v2 (there is no requirement that all of v2 exists). The old route answers with `Deprecation` and `Sunset` headers (RFC 9745, RFC 8594) and is removed after the sunset date once the web app no longer calls it.
- Before calling something breaking, prefer a new field or a new endpoint name.
- The OpenAPI drift check in CI is the gate: a removed or retyped field in `schemas/openapi.json` must come with a v2 route.

**Consequences.** No version bookkeeping for the common case; v1 and v2 handlers can share the same service layer, differing only in DTOs. The cost is discipline in review: renaming or retyping a v1 field is not allowed.
