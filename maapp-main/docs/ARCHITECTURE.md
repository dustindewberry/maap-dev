# maapp Backend — Architecture & Functionality

## Overview

`maapp-main` is a Django backend that runs the meeting-scheduling logistics for sponsor/delegate conferences. Operationally: companies pay to sponsor a conference, sponsors rank delegates they want to meet, an algorithm allocates 30-minute meeting slots, and the resulting schedule is exported into spreadsheets that downstream systems (CVENT, FormAssembly) consume. Salesforce is the upstream system of record for the conferences, companies, sponsorships, tracks, and people; the backend pulls from it via JWT-bearer auth and one-way sync commands. The frontend (`maappfe-main`) is the only API consumer.

## Stack

| Layer | Choice |
|---|---|
| Framework | Django 5.2.9 |
| API | Django REST Framework 3.16, drf-spectacular 0.29 (OpenAPI/Swagger) |
| Auth | `djangorestframework-simplejwt` 5.5 (JWT for app users), Salesforce JWT bearer flow (PyJWT + RS256) for SF integration |
| Database | PostgreSQL 16 (via `psycopg` 3) |
| Cache / Broker | Redis 7 |
| Background work | Celery 5.6 + kombu (installed; **no tasks registered yet**) |
| Salesforce | `simple_salesforce` |
| Excel export | `openpyxl` 3.1 |
| Static / WSGI | `whitenoise`, `gunicorn` |
| Env / settings | `django-environ`, `dj-database-url` |

Source: `requirements.txt`, `docker-compose.yml`, `config/settings.py`.

`docker-compose.yml` provides Postgres + Redis only — there is no app service, so `manage.py runserver` is run on the host against those containers.

## Project layout

```
maapp-main/
├── config/                  # Django project: settings, urls, api_urls, asgi/wsgi
├── core/                    # TimeStampedUUIDModel base, IsAdminOrStaff permission
├── accounts/                # User, AdminUser, SponsorCompanyUser
├── companies/               # Company, SponsorCompany
├── conferences/             # Conference, Track, sponsorships, scheduling settings, FAQs, marketing
├── delegates/               # Delegate, profiles, NAW info, conference attendance
├── meetings/                # Rankings + scheduling algorithm + slots + Meetings
├── apps/integrations/       # Salesforce client, sync commands, FormAssembly fetcher
├── sf_exports/, sf_schema_export/  # Snapshot artifacts (not code)
└── pub_from_*.pem           # PUBLIC keys only (no secrets committed)
```

## Domain model

All concrete models inherit `core.TimeStampedUUIDModel` (UUID PK, `created_at`, `updated_at`) — see `core/models.py`.

### `accounts/` (`accounts/models.py`)

- **`User`** — custom `AbstractUser`, UUID PK, lowercased unique email, auto-fills `username` from email. Two flags via reverse 1-to-1: `is_admin_user`, `is_sponsor_user`.
- **`AdminUser`** — 1:1 to User, `is_superadmin`. Side-effect on save: flips `user.is_staff = True`.
- **`SponsorCompanyUser`** — 1:1 to User, FK to `companies.SponsorCompany`. Role enum `owner|admin|member` with computed `is_owner`, `is_admin`, `can_manage_users`. Soft-disable via `is_active`.

Object-level access control in `accounts/sponsor_access.py` (sponsor↔conference gating, payment gate via `is_paid_in_full`, role hierarchy).

### `companies/` (`companies/models.py`)

- **`Company`** — `salesforce_id` (unique), name, `company_type` (`assembly|sponsor|both`).
- **`SponsorCompany`** — 1:1 with `Company`, `host_emails` text blob.

### `conferences/` (`conferences/models.py`)

- **`Conference`** — the event. `salesforce_id`, name, code, dates, timezone, location, status (`draft|active|archived`), `event_type` (`assembly|dinner`), `salesforce_source_type` (`track_container|event` — distinguishes which SF object originated this row). Holds `priority_question_map` and `priority_question_raw` JSON populated from FormAssembly.
- **`Track`** — sub-section of a conference. Unique on `(conference, name)`.
- **`SponsorshipLevel`** — global lookup (`gold|silver|bronze|platinum`), `priority` (higher = better) drives the scheduling tiebreaker.
- **`ConferenceSponsorship`** — joins `Conference` × `SponsorCompany`. Fields: `sponsorship_level` (FK + free-text fallback `sponsorship_level_name`), `is_paid_in_full` (gates sponsor access), `max_meetings_override`, status. Unique on `(conference, sponsor_company)`.
- **`ConferenceSponsorshipTrack`** — links a sponsorship to specific tracks.
- **`ConferenceFAQ`**, **`MarketingMaterial`** — conference-attached content blocks.
- **`ConferenceSchedulingSettings`** — 1:1 with Conference. Auto-created via post-save signal in `conferences/signals.py`. Defaults: 11:00–16:00 window, 30-minute slots, max 14 sponsor / 10 delegate meetings. Has `two_day_time_option` choosing one of five preset two-day window pairs (consumed by the scheduler).

### `delegates/` (`delegates/models.py`)

- **`Delegate`** — a person. Either-or external IDs (`salesforce_id`, `bigquery_id`), FK to `Company` (employer), name/email/title/phone/headshot, `source` (`salesforce|bigquery|both|manual`), `is_active`. Email is normalized to lowercase on save.
- **`DelegateProfile`** — 1:1 extended profile (bio, LinkedIn).
- **`NAWInformation`** — flexible JSON `payload` per delegate per (optional) conference. Unique on `(delegate, conference)`. NAW = "Name and What" form data, populated from FormAssembly.
- **`ConferenceDelegate`** — attendance join. `(conference, delegate)` unique. Status `invited|confirmed|attended|cancelled`. Optional track assignment, optional `max_meetings_override`.
- **`DelegatePreviousMeeting`** — historical meeting record (date, notes, rating). Available as a future ranking signal but not currently consumed by the scheduler.

### `meetings/` (`meetings/models.py`)

- **`RankingSubmission`** — 1:1 with `ConferenceSponsorship`. Status `draft|submitted`, audit fields `submitted_at`, `submitted_by`.
- **`RankingItem`** — submission × delegate × `rank` (positive int). Unique on `(submission, delegate)` and `(submission, rank)`. `clean()` enforces that the ranked delegate is actually attending the conference.
- **`ScheduleRun`** — one execution of the scheduler against a conference. Status `generated|confirmed|failed`, `parameters` JSON snapshot for audit, `generated_by` / `confirmed_by` users.
- **`MeetingSlot`** — concrete time slot belonging to a conference. Unique on `(conference, slot_index)`, DB CHECK that `ends_at > starts_at`.
- **`SponsorSlotBlock`** / **`DelegateSlotBlock`** — opt-out availability markers (sponsor or delegate is unavailable for a given slot). `clean()` enforces the slot belongs to the same conference.
- **`Meeting`** — booked meeting: `slot` × `delegate` × `conference_sponsorship`. `source` (`generated|manual`), status (`draft|confirmed|cancelled`), `rank_used` and `sponsor_level_priority_used` recorded for audit. Three partial-unique constraints (filtered on `status != 'cancelled'`) prevent: same delegate double-booked in a slot, same sponsor double-booked in a slot, sponsor↔delegate matched twice. `clean()` re-validates that the slot's conference matches the sponsorship's conference and the delegate is attending.

### `core/` (`core/models.py`)

- **`TimeStampedUUIDModel`** — abstract base for everything.
- **`IsAdminOrStaff`** permission class used as the default gate on admin endpoints.

### `apps/integrations/`

- `salesforce/auth.py` — `SalesforceJwtConfig` dataclass + `jwt_bearer_token()` (RS256, 180s assertion exp).
- `salesforce/client.py` — `SalesforceClient` wraps `simple_salesforce.Salesforce`, plus thin `get`/`query`/`sobject_rows` helpers. `build_salesforce_client()` reads the private key from `SALESFORCE_PRIVATE_KEY_PATH` (env-driven; not in repo) and constructs the cached token provider.
- `salesforce/token_provider.py` — caches the access token for `SALESFORCE_TOKEN_CACHE_TTL_SECONDS` (default 900s).
- `salesforce/session.py` — `requests.Session` factory.
- `services/form_assembly_questions.py` — fetches priority questions from a Cloud Run endpoint (`FORM_ASSEMBLY_QUESTIONS_URL`) and writes them into `Conference.priority_question_map` / `priority_question_raw`.
- `management/commands/sf_*.py` — see "Salesforce sync" below.

## API contracts

Routes mounted at `/api/` (`config/urls.py`). All routes built in `config/api_urls.py`:

**Auth (JWT, simplejwt):**
- `POST /api/auth/login/` — `TokenObtainPairView` (returns `access` + `refresh`).
- `POST /api/auth/refresh/` — `TokenRefreshView`.

**OpenAPI:**
- `GET /api/schema/` — OpenAPI JSON (drf-spectacular).
- `GET /api/docs/` — Swagger UI.

**Admin-side ViewSets (DRF DefaultRouter, no trailing slash):**
- `/api/admins` — `AdminUserViewSet`
- `/api/events` — `ConferenceViewSet`
- `/api/delegates` — `DelegateViewSet`
- `/api/conference-delegates` — `ConferenceDelegateViewSet`
- `/api/sponsors` — `SponsorViewSet`
- `/api/meetings` — `MeetingViewSet`
- `/api/sponsor-slot-blocks` — `SponsorSlotBlockViewSet`
- `/api/delegate-slot-blocks` — `DelegateSlotBlockViewSet`

**Conference admin actions:**
- `POST /api/events/{conference_id}/generate-schedule` — runs scheduler.
- `POST /api/events/{conference_id}/generate-random-rankings` — populates fake rankings (test/dev tool).
- `GET  /api/events/{conference_id}/schedule` — current schedule.
- `GET  /api/events/{conference_id}/schedule-export` — CVENT XLSX.
- `GET  /api/events/{conference_id}/delegates-export` — NAW XLSX.
- `GET  /api/events/{conference_id}/slots` — generated meeting slots.
- `GET  /api/events/{conference_id}/settings` — `ConferenceSchedulingSettings`.
- `POST /api/events/{conference_id}/rankings/{sponsorship_id}` — admin-side ranking upsert.

**Sponsor portal (separate views, sponsor-scoped permission):**
- `GET    /api/sponsor/events`
- `GET    /api/sponsor/events/{conference_id}`
- `GET    /api/sponsor/events/{conference_id}/delegates`
- `GET    /api/sponsor/events/{conference_id}/delegates/{conference_delegate_id}`
- `POST   /api/sponsor/events/{conference_id}/rankings[/{sponsorship_id}]`
- `GET    /api/sponsor/events/{conference_id}/schedule`

**DRF defaults** (`config/settings.py:171`): `IsAuthenticated` + `JWTAuthentication`. Schema class is drf-spectacular.

**CORS / CSRF**: `corsheaders` enabled, `CORS_ALLOWED_ORIGINS` defaults to `http://localhost:3000`. `CSRF_TRUSTED_ORIGINS` mirrors. `SECURE_PROXY_SSL_HEADER` set for proxied HTTPS.

## Scheduling engine

`meetings/services/scheduling.py` (517 lines) is the algorithmic heart.

Inputs:
- `ConferenceSchedulingSettings` (window, slot length, two-day option, max-meetings caps).
- All `RankingSubmission`s + `RankingItem`s for the conference.
- `ConferenceDelegate` attendance.
- `SponsorSlotBlock` / `DelegateSlotBlock` opt-outs.

Scoring:
- Each sponsorship has a priority derived from `sponsorship_level.priority` if set, else looked up by name in `SPONSORSHIP_NAME_PRIORITY = {platinum:4, gold:3, silver:2, bronze:1}` (default 0).
- Each `RankingItem.rank` (1 = top preference).

Algorithm (high level):
1. Validate preconditions: `meeting_length_minutes` must equal `REQUIRED_MEETING_LENGTH_MINUTES` (30); slots must be regenerable; settings must have a timezone.
2. Generate `MeetingSlot` rows for the conference (uses two-day preset windows when `two_day_time_option` ≠ `default`; uses base `meeting_day_start/end` otherwise).
3. Build `RankedPreference` triples `(sponsorship_id, delegate_id, rank, sponsor_priority)`.
4. Sort preferences by `(sponsor_priority desc, rank asc)` and greedily assign each to the first free slot that doesn't violate sponsor cap, delegate cap, slot blocks, or sponsor↔delegate uniqueness.
5. Emit a `ScheduleRun` (status `generated|failed`) and write `Meeting` rows with `rank_used` / `sponsor_level_priority_used` for audit.

`generate-random-rankings` (`meetings/services/random_rankings.py`) is a dev-only fixture generator.

## Salesforce integration

**Auth:** OAuth 2.0 JWT bearer. RS256 assertion (`apps/integrations/salesforce/auth.py:23`) signed with the private key at `SALESFORCE_PRIVATE_KEY_PATH`. Posted to `{login_url}/services/oauth2/token`. Returned access token cached for 15 minutes (`SALESFORCE_TOKEN_CACHE_TTL_SECONDS`, env-tunable).

**Committed key files:** `pub_from_crt.pem` and `pub_from_key.pem` are both `BEGIN PUBLIC KEY` blocks — these are the public halves of the keypair, safe to commit. The private key is loaded from a path supplied at runtime; nothing sensitive is in the repo.

**Sync commands (`apps/integrations/management/commands/`):**

Pull-only (one-way SF → Django) management commands. There is no scheduler, no Celery beat, no webhook listener — operators run these manually:

| Command | Purpose |
|---|---|
| `sf_sync_companies` | `Account` → `Company` |
| `sf_sync_conferences` | `Event__c` (Track Container or Event) → `Conference` (+ `Track`s) |
| `sf_sync_dinners` | Dinner-type events |
| `sf_sync_sponsorships` | Sponsorship records → `ConferenceSponsorship` |
| `sf_sync_tracks` | Track records → `Track` |
| `sf_sync_bundle` / `sf_sync_bundle_updated` | Batched/delta multi-object sync |

Debug helpers: `sf_describe_object`, `sf_dump_account`, `sf_dump_record`, `sf_export_describe`, `sf_export_schema`, `sf_healthcheck`, `sf_list_sobjects`, `sf_query`.

**Direction:** SF → Django only. Edits in Django do not write back to SF.

## CVENT integration

There is **no live CVENT API integration**. The repo's `CVENT Scheduling Upload SS _ CFO2.xlsx` is a sample input format, not a runtime artifact. CVENT integration consists entirely of generating XLSX uploads via:

- `conferences/services/naw_export.py` (423 lines) — builds NAW/FormAssembly workbook with hardcoded column headers ("Attendee Email", "Contact: Company Logo", etc.) and FormAssembly priority-question payloads.
- `ConferenceScheduleExportView` and `ConferenceNawWorkbookExportView` in `conferences/views.py` are the HTTP endpoints that stream the XLSX back to the user.

## FormAssembly integration

`apps/integrations/services/form_assembly_questions.py` calls `FORM_ASSEMBLY_QUESTIONS_URL` (a Google Cloud Run service at `ma-form-assembly-1091320723529.europe-west1.run.app`) to fetch priority-question definitions, then maps them onto the conference's `priority_question_map` JSON. Brittle: parses `Priority_N__c` field labels by index — schema changes upstream break this silently.

## Auth & permissions

- App users authenticate with JWT (`/api/auth/login/`, `/api/auth/refresh/`). Refresh token is meant to be stored in an HTTP-only cookie by the frontend.
- `AUTH_USER_MODEL = "accounts.User"`.
- Role separation: `AdminUser` (gated by `IsAdminOrStaff`) vs. `SponsorCompanyUser` (gated by `IsSponsorUser` + `CanAccessSponsorConference` from `accounts/sponsor_access.py`).
- Sponsor access is conference-scoped and payment-gated (`is_paid_in_full`).

## Quality signals

| Aspect | State |
|---|---|
| Tests | 6 `tests.py` files, 235 lines total (3 of them are 3-line stubs from `startapp`); real coverage lives in `accounts/tests.py` (50), `conferences/tests.py` (70), `meetings/tests.py` (106). |
| Lint config | None — no `pyproject.toml`, `.flake8`, `setup.cfg`, `ruff.toml`. |
| Type checking | None — no mypy config; partial type hints in some service modules, no enforcement. |
| CI | None — no `.github/`. |
| Migrations | Per-app, named, incremental. No squashes needed. |
| Celery | Installed, broker (Redis) configured in compose, but **no `tasks.py` registered anywhere** — so today every long-running operation (sync, export, schedule generation) runs synchronously in the request/process. |
| API versioning | None — all routes under `/api/` with no version segment. |
| Secrets | None committed. PEM files in repo are public keys; `.env` is gitignored. `db.sqlite3` is 0 bytes (Postgres is the real DB); `.codex` is empty. |
| TODOs | None found in the Python tree (clean). |

## Verdict — well architected?

**Yes — and you should build on it.**

What's strong:

- Domain boundaries are clean. Each app owns one concept; FKs across apps are explicit and well-named. No god models, no circular imports.
- The data model is thoughtful: UUID PKs everywhere, partial-unique constraints to allow cancellations, DB-level CHECK constraints, indexes on the hot lookup paths, `clean()` validators that mirror the constraints at the application level.
- Service layer extraction is real — the scheduler and the NAW export aren't in views; views delegate.
- Salesforce integration is competent: JWT bearer with RS256, token caching, no committed secrets, clear separation of auth / token / client / session.
- Read/write serializer split (`MeetingSerializer` vs `MeetingWriteSerializer`) and per-endpoint permission classes show DRF maturity.
- Modern stack (Django 5.2, Postgres 16, Redis 7, drf-spectacular, simplejwt) — nothing here will need to be ripped out for being outdated.

What needs work before scaling:

1. **No tests on the scheduler.** A 517-line greedy assignment algorithm with cap/block/uniqueness invariants and zero unit coverage is the highest-risk file in the repo.
2. **Celery is installed but unused.** Schedule generation, Salesforce sync, and XLSX export should be background tasks with retry and observability.
3. **Salesforce sync is human-triggered.** No cron, no Celery beat, no alerting. Add a sync orchestration layer.
4. **Hardcoded export column maps** in `naw_export.py` make CVENT/FormAssembly schema drift a code change.
5. **FormAssembly priority parsing is regex on `Priority_N__c`** — fragile to upstream renames.
6. **No mypy, no ruff/black, no CI.** Wire these up before the team grows past one engineer.
7. **No API versioning.** Add `/api/v1/` before the frontend ships to clients you don't control.
8. **Algorithm is monolithic.** Refactor `scheduling.py` into staged functions (slot generation → preference scoring → assignment → persistence) with a public boundary that's easy to test.

None of these are architectural problems — they're discipline problems. The skeleton is right.

## Key file reference

| File | Lines | Purpose |
|---|---:|---|
| `config/settings.py` | 211 | Django + DRF + SF config |
| `config/api_urls.py` | 145 | URL surface |
| `config/urls.py` | 27 | Mounts `/api/`, `/admin/`, `/api/schema/`, `/api/docs/` |
| `core/models.py` | — | `TimeStampedUUIDModel` |
| `accounts/models.py` | 104 | User + role models |
| `accounts/sponsor_access.py` | — | Sponsor permission helpers |
| `conferences/models.py` | 282 | Conference, Track, Sponsorship, scheduling settings |
| `conferences/services/naw_export.py` | 423 | CVENT/NAW XLSX builder |
| `conferences/signals.py` | — | Post-save creates `ConferenceSchedulingSettings` |
| `delegates/models.py` | 207 | Delegate + attendance + NAW |
| `meetings/models.py` | 322 | Rankings, slots, runs, meetings |
| `meetings/services/scheduling.py` | 517 | Slot generation + assignment algorithm |
| `apps/integrations/salesforce/auth.py` | 53 | JWT bearer assertion |
| `apps/integrations/salesforce/client.py` | 90 | SF client wrapper + factory |
| `apps/integrations/salesforce/token_provider.py` | — | TTL-cached access token |
| `apps/integrations/services/form_assembly_questions.py` | — | FormAssembly question fetch |
| `apps/integrations/management/commands/sf_*.py` | — | 16 SF management commands |
