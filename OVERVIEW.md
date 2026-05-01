# maapp — System Overview

## TL;DR

The two repositories are not equally healthy. **The Django backend is well architected and worth building on.** **The Next.js frontend has the right foundation but is half-built and the data layer is fragile — it should be rewritten or aggressively remediated before more features land on it.** Together they form a sponsor/delegate meeting-scheduling platform for conferences, with Salesforce as the upstream system of record and CVENT/FormAssembly as downstream targets. Keep the backend, harden the periphery (tests, CI, Celery jobs), and treat the frontend as a prototype until either rewritten with TanStack Query + a generated OpenAPI client, or carefully remediated in place.

## What this system is

- **Domain.** Conferences (a.k.a. events) where sponsor companies pay to meet delegates. Sponsors rank delegates they want; the backend runs an algorithm that allocates 30-minute meeting slots subject to caps, sponsor priority (gold/silver/bronze/platinum), and slot blocks for unavailability. Output is a schedule that drops out as XLSX exports for CVENT and as priority-question payloads for FormAssembly.
- **Upstream system of record.** Salesforce. Companies, conferences/events, sponsorships, tracks, and delegates flow one-way from Salesforce into the Django DB via JWT-bearer-authed sync management commands.
- **Downstream consumers.** CVENT (XLSX upload) and FormAssembly (questions API + XLSX). Neither has a live API integration here — both are spreadsheet hand-offs.
- **Users.** Two distinct roles in the frontend and backend: **admins** (Leonard Green / PACT staff) and **sponsor users** (Owner/Admin/Member roles within a sponsor company). Sponsor access to a conference is gated by `is_paid_in_full`.

## How the two pieces fit

```
Salesforce (system of record)
    │  one-way pull
    │  (sf_sync_* management commands, JWT bearer auth)
    ▼
maapp-main  (Django 5.2, Postgres 16, Redis 7, DRF, simplejwt)
    │
    │  /api/*  (JWT in Authorization header, refresh via cookie)
    │
    ▼
maappfe-main  (Next.js 16 App Router, React 19, TS strict)
    │  /api/:path* rewrite to ${DJANGO_ORIGIN}
    │  refresh_token in HTTP-only cookie; access in memory
    │
    ▼
End users (browser)
```

- The frontend never talks to Salesforce. It only talks to the Django API.
- The frontend reaches Django through `next.config.ts`'s `/api/:path*` rewrite to `${DJANGO_ORIGIN}/api/:path*` — sidestepping CORS in the browser.
- Auth: Django issues JWTs at `/api/auth/login/` and refreshes at `/api/auth/refresh/`. The Next route handlers wrap those; the refresh token is stored in an HTTP-only cookie (presence is checked by `middleware.ts`); the access token lives in `lib/authStore.ts` (module-level memory only).
- CVENT and FormAssembly are reached only by the backend (the latter via a Cloud Run service at `ma-form-assembly-1091320723529.europe-west1.run.app`).

## Per-side verdict

| Aspect | Backend (`maapp-main`) | Frontend (`maappfe-main`) |
|---|---|---|
| **Stack currency** | Modern (Django 5.2, Postgres 16, DRF, simplejwt) | Modern (Next.js 16, React 19, TS strict, Tailwind 4) |
| **Domain modeling** | Clean — one app per concept; UUID PKs; partial-unique constraints; CHECK constraints; `clean()` validators | DTOs scattered across components and contexts; ~40 `any` sites |
| **Service-layer extraction** | Yes — `meetings/services/scheduling.py`, `conferences/services/naw_export.py` | Mostly inline in components |
| **Auth** | JWT with simplejwt; SF JWT-bearer with RS256 + cached token; no committed secrets | Custom JWT — refresh cookie + in-memory access; middleware checks **presence only** (no expiry/signature) |
| **Tests** | 6 test files, ~226 real lines, **none on the scheduler** | **Zero** |
| **CI / lint / type checking** | None (no `pyproject.toml`, no `.flake8`, no `.github/`) | None (no `typecheck`/`test` script, no `.github/`) |
| **Background jobs** | Celery installed, **no tasks registered** — exports/sync run in-process | n/a |
| **API contract** | OpenAPI exposed at `/api/schema/` (drf-spectacular) | Hand-written DTOs; OpenAPI ignored |
| **TODOs / boilerplate** | None in Python tree | ~60 TODO/`console.*` instances; root metadata still `"Create Next App"`; home page untouched; default README |
| **Feature completeness** | Functional end-to-end (sync → rank → schedule → export) | Half-built: signup endpoint TODO; password-reset stubs succeed regardless; schedule UI partially localStorage-backed; two parallel `/admin/events/*` and `/admin/event-details/*` trees |
| **Verdict** | **Build on it.** Architecture is right; gaps are discipline, not design. | **Rewrite or aggressively remediate.** Foundation is right; data layer, contract sync, and feature completeness are missing. |

Detailed docs:
- [`maapp-main/docs/ARCHITECTURE.md`](maapp-main/docs/ARCHITECTURE.md)
- [`maappfe-main/docs/ARCHITECTURE.md`](maappfe-main/docs/ARCHITECTURE.md)

## Recommendation

### Backend — keep and harden

In priority order:

1. **Tests on the scheduler.** `meetings/services/scheduling.py` is 517 lines of greedy assignment with cap/block/uniqueness invariants and zero unit coverage. This is the single highest-risk file in the system. Add fixtures, factories (factory-boy), and tests for slot generation, preference scoring, assignment, and the 30-minute meeting-length precondition.
2. **CI + tooling.** Add `pyproject.toml` with `ruff` + `black` + `mypy`. Wire a GitHub Actions workflow: lint → typecheck → tests → migrations check.
3. **Celery for real.** Schedule generation, Salesforce sync, and XLSX export should be background tasks with retry, observability, and Celery beat scheduling. Today they all run synchronously inside the request/process.
4. **Salesforce sync orchestration.** The `sf_sync_*` commands are operator-triggered. Add a scheduled job (Celery beat or external cron) plus a sync-status table so failures don't disappear.
5. **Refactor `scheduling.py` into stages** (slot generation → preference scoring → assignment → persistence), each unit-testable.
6. **API versioning.** Move routes to `/api/v1/` before the contract has external consumers you don't control.
7. **Move hardcoded export column maps to config.** `naw_export.py` will break silently if CVENT or FormAssembly schemas drift.
8. **Validate FormAssembly priority parsing.** The `Priority_N__c` regex is fragile.

### Frontend — rewrite or commit to remediation

If rewriting, target:

- **Data:** TanStack Query for caching, dedup, refetch, optimistic updates.
- **Contract:** generate the API client + types from drf-spectacular's OpenAPI schema (`openapi-typescript` or `orval`). Stop hand-writing DTOs.
- **Forms:** react-hook-form + Zod. Reuse Zod schemas for response validation at the API boundary.
- **Auth:** NextAuth.js v5, or finish the custom flow but **validate the JWT in middleware** (decode + `exp` check), not just check cookie presence.
- **Tests:** Vitest + React Testing Library; Playwright for the login + schedule end-to-end flow.

If remediating in place, the same list applies; just add:

- Add `typecheck` to scripts and CI; ban `any` via lint rule.
- Replace boilerplate (`metadata`, `app/page.tsx`, `README.md`).
- Resolve the parallel `/admin/events/[eventId]/*` vs `/admin/event-details/[eventId]/*` trees — pick one and delete the other.
- Replace localStorage-backed schedule state with backend-backed state.
- Wire the signup, forgot-password, recovery-code, and reset-password endpoints (today the stubs succeed regardless of API response — that's a security smell, not just incompleteness).

## Risk callouts

- **Scheduler has no tests.** A bug in the assignment algorithm could quietly produce wrong schedules — and the system has no signal for "this schedule is wrong."
- **Manual Salesforce sync.** A failed sync today is invisible. Add status tracking + alerting before scaling.
- **FormAssembly regex coupling.** `Priority_N__c` field-name parsing breaks silently on upstream rename.
- **Hardcoded export column strings.** Both CVENT and FormAssembly column maps are inline strings in `naw_export.py`.
- **Frontend silent contract drift.** Backend serializer changes won't be caught until users hit them at runtime.
- **Frontend auth middleware is presence-only.** An expired refresh cookie passes the gate; rejection happens later in the API call.
- **Custom auth flow has stub success paths.** `ForgotPassword`, `EnterRecoveryCode`, `ResetPassword` proceed regardless of backend response.
- **No E2E tests anywhere.** No safety net for the cross-system flow (login → SF data visible → ranking submitted → schedule generated → CVENT export).
- **Two parallel admin event trees in the frontend** suggest an in-progress refactor. Decide a winner.

## What's safe to do today

- **Operate the backend** in production with discipline — but treat the scheduler as fragile until tests exist, run sync commands manually with a checklist, and don't expect Celery-backed retries because no Celery tasks are registered.
- **Treat the frontend as a prototype.** It can demo the flow but should not be considered production-ready until at least: tests exist, the data layer is replaced with TanStack Query (or equivalent), the API client is generated from the backend's OpenAPI schema, and the auth stub success paths are removed.
- **Don't extend the frontend** with major new screens until the data-fetching and contract layers are sorted — every new screen built on the current pattern compounds the rewrite cost.
