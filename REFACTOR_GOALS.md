# maapp — Refactor Goals (PolyForge Brief)

> **Audience:** PolyForge (the refactor tool driving this rebuild) and human collaborators.
> **Purpose:** A single, prescriptive document describing what we are *building on* (the existing system) and what we are *rebuilding* (the target system). Every item below should map to a concrete, executable change.
> **Companion docs:** [`OVERVIEW.md`](OVERVIEW.md) (verdicts), [`maapp-main/docs/ARCHITECTURE.md`](maapp-main/docs/ARCHITECTURE.md) (backend depth), [`maappfe-main/docs/ARCHITECTURE.md`](maappfe-main/docs/ARCHITECTURE.md) (frontend depth). This file operationalizes those — it does not relitigate them.

---

## 1. TL;DR

**Keep the Django backend and harden it. Rewrite the Next.js frontend on a typed, generated API contract. Consolidate both into a single monorepo with a shared API-client package.** PolyForge drives the rebuild from this document.

The two existing repositories (`maapp-main`, `maappfe-main`) are not equally healthy. The backend's architecture is right; its gaps are discipline (no tests, no CI, Celery installed-but-unused). The frontend's foundation is right; its data layer, contract sync, and feature completeness are not. We treat them accordingly.

---

## 2. What We're Building On

### 2.1 Domain

A sponsor/delegate meeting-scheduling platform for conferences. Sponsor companies pay to meet delegates; an algorithm allocates 30-minute meeting slots subject to caps, sponsorship-tier priority (platinum/gold/silver/bronze), and per-side availability blocks. Output drops out as XLSX exports for **CVENT** (event-management software) and **FormAssembly** (form/data-collection platform).

```
Salesforce (system of record)
    │  one-way pull (JWT-bearer; manually triggered today)
    ▼
maapp-main  (Django 5.2, Postgres 16, Redis 7, DRF, simplejwt)
    │  /api/* (JWT in Authorization header; refresh in cookie)
    ▼
maappfe-main  (Next.js 16, React 19, TS strict, Tailwind 4)
    ▼
End users (admins from Leonard Green / PACT; sponsor company users)
```

- **Salesforce** is the upstream system of record. Companies, conferences, sponsorships, tracks, and delegates flow one-way into Postgres via `sf_sync_*` Django management commands.
- **CVENT** and **FormAssembly** are downstream. Neither has a live API integration today — both are spreadsheet hand-offs.
- **Two user roles:** admins (Leonard Green / PACT staff) and sponsor users (Owner/Admin/Member within a sponsor company). Sponsor access to a conference is gated by `is_paid_in_full`.

### 2.2 Backend (`maapp-main`) — keep and harden

**Stack:** Django 5.2.9, Django REST Framework 3.16, drf-spectacular (OpenAPI), `djangorestframework-simplejwt`, PostgreSQL 16 (`psycopg` 3), Redis 7, Celery 5.6 (installed, no tasks registered), `simple_salesforce`, `openpyxl`, `whitenoise`, `gunicorn`.

**Apps:**
- `accounts/` — `User` (custom AbstractUser with lowercased unique email), `AdminUser`, `SponsorCompanyUser` (owner/admin/member roles); object-level access in `sponsor_access.py`.
- `companies/` — `Company` (with `salesforce_id`, `company_type`: assembly/sponsor/both), `SponsorCompany`.
- `conferences/` — `Conference`, `Track`, `SponsorshipLevel`, `ConferenceSponsorship` (with `is_paid_in_full`), `ConferenceSponsorshipTrack`, `ConferenceFAQ`, `MarketingMaterial`, `ConferenceSchedulingSettings`.
- `delegates/` — `Delegate`, `DelegateProfile`, `NAWInformation` (flexible JSON "Name and What" form data), `ConferenceDelegate`, `DelegatePreviousMeeting`.
- `meetings/` — `RankingSubmission`, `RankingItem`, `ScheduleRun`, `MeetingSlot`, `SponsorSlotBlock`, `DelegateSlotBlock`, `Meeting`.
- `core/` — `TimeStampedUUIDModel` base (UUID PK, `created_at`, `updated_at`), `IsAdminOrStaff` permission.
- `apps/integrations/` — Salesforce JWT-bearer (RS256, cached token), FormAssembly question fetcher, 16 `sf_sync_*` management commands.

**What's right:**
- UUID PKs everywhere; partial-unique constraints (filtered on `status != 'cancelled'`) so soft-deletes don't block new bookings; DB-level CHECK constraints (e.g., `ends_at > starts_at`); `clean()` validators.
- Real service-layer extraction: `meetings/services/scheduling.py`, `conferences/services/naw_export.py`.
- Modern stack, sensible auth, OpenAPI schema exposed at `/api/schema/`.
- No committed secrets; SF private key loaded from `SALESFORCE_PRIVATE_KEY_PATH` env.

**What's wrong (discipline gaps):**
- 6 test files, ~226 lines, **none on the scheduler**. The 517-line greedy assignment in `meetings/services/scheduling.py` has zero unit coverage — the single highest-risk file in the system.
- No `pyproject.toml`, no ruff/black/mypy config, no `.github/` workflows.
- Celery installed but **no tasks registered** — schedule generation, SF sync, and XLSX export all run synchronously inside the request/process.
- Salesforce sync is human-triggered via management commands; no scheduler, no failure tracking, no alerts.
- CVENT and FormAssembly export column headers are inline strings in `naw_export.py` (423 lines) — schema drift will silently break exports.
- FormAssembly priority-question parsing uses a regex on `Priority_N__c` field labels; an upstream rename breaks it silently.
- All routes live under `/api/` with no version segment.

### 2.3 Frontend (`maappfe-main`) — rewrite

**Stack:** Next.js 16.1.6 (App Router), React 19.2.3, TypeScript 5 (strict), Tailwind CSS v4, `@dnd-kit/*` for drag-and-drop schedule assignment.

**Routes:** `/login` + sub-flows (forgot/recovery/reset), `/signup`, `/admin/*` (dashboard, events, settings), `/sponsor/*` (dashboard, events, settings). Auth route handlers proxy Django at `/auth/{login,refresh,logout}`. Per-event layouts pull data via `EventDataContext`.

**What's right:**
- Modern stack, App Router, TS strict.
- `next.config.ts` rewrites `/api/:path*` to `${DJANGO_ORIGIN}/api/:path*`, sidestepping browser CORS.
- Refresh token in HTTP-only cookie; access token in module memory.
- Drag-and-drop schedule UI scaffolding exists.

**What's wrong:**
- **Hand-rolled `apiFetch`** with 401-retry-once but no caching, no request deduplication, no background refetch, no optimistic updates. Every component re-fetches independently.
- **Hand-written DTOs** scattered across components and contexts; **~40 sites use `: any`, `<any>`, or `as any`**. Backend serializer changes will silently break the UI at runtime.
- **Zero tests.** No Jest, Vitest, Playwright. No `typecheck` or `test` script in `package.json`. ESLint is defaults-only.
- **Auth middleware checks cookie *presence* only** — no JWT decode, no `exp` check, no signature validation. An expired token passes the gate; rejection happens later at API call time.
- **Auth stub success paths.** `ForgotPassword`, `EnterRecoveryCode`, `ResetPassword` proceed regardless of API response — a security smell.
- **Signup endpoint not wired** (TODOs in `SignupForm.tsx`).
- **Two parallel admin trees:** `/admin/events/[eventId]/*` and `/admin/event-details/[eventId]/*` coexist with overlapping concerns. The codebase is mid-refactor, stalled.
- **Schedule state in localStorage** (`eventDashboardMetaCache` for `rankingSubmitted`, `scheduleGenerated`, etc.) — breaks on multi-device login.
- **Boilerplate residue:** root metadata still says `"Create Next App"`, `app/page.tsx` is the unmodified landing, README is the default template.
- **No `error.tsx` / `loading.tsx`** boundaries anywhere.

---

## 3. What We're Rebuilding

### 3.1 Backend — harden in place (priority-ordered)

1. **Tests on the scheduler.** Add `pytest` + `factory-boy` fixtures and unit tests covering: slot generation, preference scoring, greedy assignment, sponsor cap, delegate cap, slot blocks, sponsor↔delegate uniqueness, and the 30-minute precondition. **Capture characterization tests against current behavior *before* refactoring** so semantics are preserved.
2. **Refactor `scheduling.py` into stages** — slot generation → preference scoring → assignment → persistence — each function pure where possible and independently unit-testable.
3. **CI + tooling.** `pyproject.toml` with `ruff`, `black`, `mypy`. GitHub Actions workflow: `lint → typecheck → tests → migrations check`.
4. **Celery for real.** Register tasks for: schedule generation, Salesforce sync, CVENT XLSX export, FormAssembly XLSX export. Wire retry, structured logging, and Celery beat. Worker + beat run in `docker-compose`.
5. **Salesforce sync orchestration.** Replace human-triggered management commands with Celery beat schedules. Add a `SyncRun` audit table (timestamp, command, status, row counts, error trace) and a failure alert path.
6. **API versioning.** Move all routes to `/api/v1/`. Schema served at `/api/v1/schema/`. Old `/api/` paths return 410 (or 301 during a brief transition).
7. **Externalize export schemas.** CVENT and FormAssembly column maps move from inline strings in `naw_export.py` to config (YAML/JSON) or DB-backed templates, so non-engineers can adjust schemas without code changes.
8. **Robust FormAssembly priority parsing.** Replace the `Priority_N__c` regex with a structural mapping (explicit Salesforce field name → priority slot index) that fails loudly on missing fields rather than silently mismatching.

### 3.2 Frontend — greenfield rewrite (`apps/web`)

The new app is a clean rebuild — no incremental remediation of the existing tree. Locked-in stack:

- **Framework:** Next.js (App Router), React, TypeScript strict.
- **Data layer:** **TanStack Query** for caching, dedup, background refetch, optimistic updates. The hand-rolled `apiFetch` is gone.
- **Backend contract:** **`openapi-typescript`** generates types and a fetch client from `/api/v1/schema/` into `packages/api-client`. **No hand-written DTOs.** A schema-drift CI check regenerates the client and fails the build on diff.
- **Forms:** **`react-hook-form` + `zod`**. Zod schemas double as response validators at the API boundary — runtime contract enforcement, not just compile-time.
- **Auth:** **NextAuth.js v5** (recommended). If kept custom, the middleware MUST decode the JWT, check `exp`, and verify signature — presence-only is unacceptable. The `ForgotPassword` / `EnterRecoveryCode` / `ResetPassword` stubs are deleted; flows fail loudly when the backend rejects them.
- **Testing:**
  - **Vitest + React Testing Library** for components and hooks.
  - **Playwright** for the end-to-end critical path: login → SF data visible → ranking submitted → schedule generated → CVENT export downloaded.
- **Linting:** `@typescript-eslint/no-explicit-any: error`. `typecheck` and `test` scripts in `package.json` and CI.
- **Routing:** A single `/admin/events/[eventId]/*` tree. `/admin/event-details/*` is deleted. The boilerplate `app/page.tsx`, root metadata, and README are replaced with real content.
- **State:** Schedule state lives on the backend. The `eventDashboardMetaCache` localStorage helper is removed; `rankingSubmitted` / `scheduleGenerated` flags come from API responses.
- **Error/loading boundaries:** `error.tsx` and `loading.tsx` at each route group.
- **Feature completeness:** Signup, forgot-password, recovery-code, and reset-password call real backend endpoints and surface real errors. No more stub success paths.

### 3.3 Repo shape — consolidate to a monorepo

Target layout at the repo root:

```
maapp/
├── apps/
│   ├── api/                    # kept-and-hardened Django (was maapp-main)
│   └── web/                    # rewritten Next.js (replaces maappfe-main)
├── packages/
│   └── api-client/             # generated OpenAPI types + fetch client
├── .github/workflows/          # shared CI: lint + typecheck + tests + migrations
├── docker-compose.yml          # Postgres 16 + Redis 7 + Celery worker + beat
├── pnpm-workspace.yaml         # JS workspace tooling (or turbo.json)
├── pyproject.toml              # ruff + black + mypy for apps/api
└── REFACTOR_GOALS.md           # this doc
```

**Workspace tooling:** pnpm workspaces (Turborepo optional for build caching). `apps/web` depends on `packages/api-client` as a workspace package.

**Drift gate:** A CI job runs `openapi-typescript apps/api/schema.json -o packages/api-client/index.ts` and fails if the working copy differs from committed.

---

## 4. Locked-in Stack

| Layer | Tool |
|---|---|
| **Backend framework** | Django 5.2 |
| **API** | Django REST Framework + drf-spectacular |
| **Auth (BE)** | `djangorestframework-simplejwt` (RS256 for SF) |
| **Background jobs** | Celery 5.6 + Redis broker + Celery beat |
| **DB** | PostgreSQL 16 |
| **BE lint/format/types** | ruff + black + mypy |
| **BE tests** | pytest + factory-boy + pytest-django |
| **Frontend framework** | Next.js (App Router) + React + TypeScript (strict) |
| **Styling** | Tailwind CSS v4 |
| **Data layer** | TanStack Query |
| **API client** | `openapi-typescript` (generated, in `packages/api-client`) |
| **Forms** | react-hook-form + Zod |
| **Auth (FE)** | NextAuth.js v5 (preferred) — fallback: custom JWT with decoded + `exp`-validated middleware |
| **FE unit tests** | Vitest + React Testing Library |
| **FE E2E tests** | Playwright |
| **Cache / broker** | Redis 7 |
| **CI** | GitHub Actions |
| **Monorepo** | pnpm workspaces (Turborepo optional) |

---

## 5. Migration & Sequencing

PolyForge follows this order:

1. **Lift into monorepo.** `maapp-main/` → `apps/api/`. `maappfe-main/` → `apps/web-legacy/` (kept for parity reference, deleted at step 9).
2. **Backend hardening pass 1.** Add `pyproject.toml`, ruff/black/mypy config, `.github/workflows/ci.yml`. Make CI green on existing code (no behavior changes).
3. **Scheduler tests + staged refactor.** Characterization tests first; staged refactor second. Coverage target: ≥80% on `meetings/services/`.
4. **API versioning.** Move all routes to `/api/v1/`. Update schema endpoint.
5. **Generate `packages/api-client`.** Wire CI drift check. Old hand-written DTOs in `apps/web-legacy` are not migrated.
6. **Greenfield `apps/web/`.** Scaffold with the locked-in stack. Port screens one route group at a time: auth → admin events → sponsor portal → schedule → exports. `apps/web-legacy/` stays in place for visual reference.
7. **Backend hardening pass 2.** Register Celery tasks. Move schedule generation, SF sync, and exports to async. Add `SyncRun` audit table and beat schedule.
8. **Externalize export schemas.** CVENT/FormAssembly column maps to config. Replace `Priority_N__c` regex with structural mapping.
9. **Delete `apps/web-legacy/`.** Trigger: Playwright E2E suite passes against `apps/web` on the full critical path.

---

## 6. Success Criteria (Done Definition)

**Backend (`apps/api`):**
- [ ] ≥80% line coverage on `meetings/services/`.
- [ ] CI green on `lint → typecheck → tests → migrations check`.
- [ ] Celery worker + beat run in `docker-compose up`. Schedule generation, SF sync, and exports execute as Celery tasks (not in-request).
- [ ] `/api/v1/` is the only versioned route prefix; OpenAPI served at `/api/v1/schema/`.
- [ ] CVENT and FormAssembly column maps live outside Python source (config or DB).
- [ ] `SyncRun` audit table populated by every SF sync invocation.

**Frontend (`apps/web`):**
- [ ] Zero `any` (lint-enforced via `@typescript-eslint/no-explicit-any: error`).
- [ ] Zero hand-written DTOs — all types come from `packages/api-client`.
- [ ] Vitest suite green; Playwright E2E green on login → ranking → schedule → CVENT export.
- [ ] Schedule state is backend-backed; no `localStorage` reads/writes for canonical app state.
- [ ] Auth middleware decodes the JWT and rejects on expired/invalid `exp` — not just cookie presence.
- [ ] Signup, forgot-password, recovery-code, and reset-password call real endpoints and surface real errors.
- [ ] Single `/admin/events/[eventId]/*` tree; `/admin/event-details/*` removed.
- [ ] Real metadata, real home page, real README.

**Monorepo:**
- [ ] `pnpm install && pnpm -w build && pnpm -w test` green from a clean clone.
- [ ] `pytest apps/api` green from a clean clone.
- [ ] OpenAPI client regeneration produces no diff in CI.

---

## 7. Explicit Non-Goals

- **No Salesforce write-back.** Sync stays one-way (SF → Django).
- **No live CVENT or FormAssembly API integration.** XLSX hand-off remains the contract.
- **No product or domain renames.** Models, table names, and field names stay.
- **No semantic change to the scheduling algorithm.** The refactor restructures `scheduling.py` for testability; behavior is preserved (characterization tests enforce this).
- **No multi-tenant isolation beyond `is_paid_in_full`.** The existing sponsor-conference access gate is sufficient.
- **No mobile / native client.** Web only.

---

## 8. Risks & Open Questions

- **Scheduler semantic preservation.** The staged refactor must be backed by characterization tests captured against current behavior **before** any structural changes. Without this, regressions are silent (the system has no signal for "this schedule is wrong").
- **OpenAPI schema fidelity.** drf-spectacular must accurately describe every endpoint — including DRF action methods (`generate-schedule`, `generate-random-rankings`, `schedule-export`, `delegates-export`, `slots`, `settings`) and sponsor-scoped routes. Gaps surface as `any` in the generated client and undermine the contract guarantee.
- **NextAuth v5 vs custom JWT.** Open question. Recommendation: NextAuth v5 (less custom auth surface). Tradeoff: more dependency, slightly different mental model. PolyForge picks NextAuth v5 unless a constraint surfaces.
- **Celery infra in production.** A Redis-backed Celery worker + beat process must run in production. This is an infra requirement, not a code task — flag for whoever owns deploys.
- **Two-day slot preset.** The `two_day_time_option` branch in `ConferenceSchedulingSettings` is under-documented. Explicit test cases required.
- **`bigquery_id` on `Delegate`.** Some delegates carry a BigQuery ID instead of a Salesforce ID. The semantics of this branch should be confirmed before scheduler tests assume both paths are equivalent.
- **`DelegatePreviousMeeting` is unused by the scheduler.** Documented but not consumed. Decide before rewrite: feed it into preference scoring, or delete it.
- **Manual Salesforce sync legacy.** Until step 7 lands, sync is still operator-triggered. Operations runbook must explicitly cover this transitional window.

---

## 9. Pointers

- [`OVERVIEW.md`](OVERVIEW.md) — system-level verdict; this doc operationalizes its recommendations.
- [`maapp-main/docs/ARCHITECTURE.md`](maapp-main/docs/ARCHITECTURE.md) — backend depth (apps, models, scheduler internals, integrations).
- [`maappfe-main/docs/ARCHITECTURE.md`](maappfe-main/docs/ARCHITECTURE.md) — frontend depth (routes, data flow, auth, gaps).
