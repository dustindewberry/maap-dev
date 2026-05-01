# maapp Frontend — Architecture & Functionality

## Overview

`maappfe-main` is the Next.js admin and sponsor portal for the maapp meeting-scheduling platform. It is the only consumer of the `maapp-main` Django API. Admins manage conferences, delegates, sponsors, schedules, and exports; sponsors view their assigned conferences, rank delegates, see their schedule, and manage availability blocks. The app uses the Next.js 16 App Router with route groups for `/admin/*` and `/sponsor/*`, gated by lightweight middleware that checks for a refresh-token cookie. Auth is custom JWT (access token in memory, refresh in HTTP-only cookie) with the Django backend reachable at `/api/*` via a Next.js rewrite.

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16.1.6 (App Router) |
| Runtime | React 19.2.3, React DOM 19.2.3 |
| Language | TypeScript 5 (`strict: true`) |
| Styling | Tailwind CSS v4 (via `@tailwindcss/postcss`) + CSS Modules |
| Fonts | CircularStd via `next/font/local` |
| Drag-and-drop | `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` |
| Auth | Custom JWT — access token in module memory, refresh in HTTP-only cookie |
| State | React Context + `useState` only — no Redux/Zustand/Recoil |
| Data fetching | Hand-rolled `apiFetch` wrapper — no React Query / SWR / RTK Query |
| Forms | None — HTML5 validation + manual `useState` error handling |
| Testing | None |
| Lint | `eslint` + `eslint-config-next` (defaults; no custom rules) |

Source: `package.json`, `tsconfig.json`, `next.config.ts`.

`package.json` scripts: `dev`, `build`, `start`, `lint`. **No `test` or `typecheck` script.**

## Project layout

```
maappfe-main/
├── app/                         # App Router root
│   ├── layout.tsx               # Root layout — local CircularStd font; metadata is "Create Next App" (boilerplate, unchanged)
│   ├── page.tsx                 # Default create-next-app landing page (untouched)
│   ├── globals.css              # Tailwind + design-token CSS vars + typography classes
│   ├── login/                   # /login — login + forgot password + recovery code + reset
│   ├── signup/                  # /signup — incomplete; signup endpoint not wired
│   ├── auth/{login,refresh,logout}/  # client-side auth route handlers
│   ├── admin/                   # /admin/* — admin portal (refresh_token-cookie gated)
│   │   ├── layout.tsx           # Client; calls /auth/refresh on mount and gates render
│   │   ├── page.tsx             # Admin dashboard page
│   │   ├── DashboardClient.tsx
│   │   ├── events/[eventId]/    # newer event-management route tree
│   │   ├── event-details/[eventId]/  # older event-details route tree (parallel implementation)
│   │   ├── settings/[eventId]/
│   │   └── lib/                 # admin-scoped components, hooks, types, utils
│   ├── sponsor/                 # /sponsor/* — sponsor portal (refresh_token-cookie gated)
│   │   ├── layout.tsx
│   │   ├── page.tsx, SponsorDashboardClient.tsx
│   │   ├── events/[eventId]/    # event detail + delegates + rank + schedule
│   │   └── settings/
│   └── components/              # Root-scoped UI primitives (Button, ArrowButton)
├── lib/                         # Shared utilities
│   ├── apiFetch.ts              # Bearer fetch + 401-triggered single refresh retry
│   ├── authStore.ts             # Module-level access-token holder (no persistence)
│   └── cookies.ts               # document.cookie reader
├── middleware.ts                # Gates /admin/* and /sponsor/*
├── next.config.ts               # Rewrites /api/* → ${DJANGO_ORIGIN}/api/*
├── eslint.config.mjs            # next/core-web-vitals + next/typescript defaults
├── public/                      # CircularStd fonts + default Next.js SVGs
└── README.md                    # Default create-next-app readme
```

## Routes (App Router)

Public:
- `/` — default create-next-app landing page (not customized).
- `/login` — `LoginForm`, with sub-flows `ForgotPassword`, `EnterRecoveryCode`, `ResetPassword` (component switch in `app/login/page.tsx`).
- `/signup` — `SignupForm`, `VerifyEmail`. **Signup API endpoint is not yet wired** (TODOs in `SignupForm.tsx`).

Internal auth handlers (server route handlers under `app/auth/`):
- `/auth/login`, `/auth/refresh`, `/auth/logout` — proxy to backend, set/clear refresh cookie.

Admin (cookie-gated by `middleware.ts`):
- `/admin` — dashboard.
- `/admin/events/[eventId]/` — event detail tree: `details`, `delegates`, `delegates/[delegateId]`, `location`, `rankings`, `rankings/[sponsorshipId]`, `schedule`, `settings`, `speakers`, `sponsors`. Each segment is a server `page.tsx` plus a `*Client.tsx` client component.
- `/admin/event-details/[eventId]/` — a parallel, older implementation of the same tree (`schedule`, `speakers`, `location`, `matches`, `sponsors`, `delegates`). The two trees coexist; the codebase is mid-rename.
- `/admin/settings/[eventId]/` — event settings.

Sponsor (cookie-gated):
- `/sponsor` — dashboard.
- `/sponsor/events/[eventId]/` — `delegates`, `delegates/[delegateId]`, `rank`, `schedule`.
- `/sponsor/settings/`.

Layouts split:
- `app/layout.tsx` — root, server, sets the font and global CSS. Metadata still says `Create Next App`.
- `app/admin/layout.tsx` — **client component** that on mount POSTs to `/auth/refresh` to populate the access token, then unblocks render.
- `app/sponsor/layout.tsx` — same pattern.
- Per-event `layout.tsx` — server, awaits `params`, then renders an `EventShellClient` that fetches the event DTO and provides `EventDataContext`.

No `error.tsx` or `loading.tsx` files at any level. Loading and error states are ad-hoc in client components.

## Auth flow

1. `middleware.ts` matches `/admin/:path*` and `/sponsor/:path*`. If `refresh_token` cookie is present, request continues; otherwise redirect to `/login?next=<original>`. **It does not validate the cookie's contents** — only its presence.
2. `/login` page POSTs credentials to `/auth/login`, which proxies to Django's `TokenObtainPairView`. The route handler sets the refresh token as an HTTP-only cookie and returns the access token in the JSON body.
3. The client stores the access token in `lib/authStore.ts` — module-level `let accessToken: string | null = null`. **Not persisted.** A page refresh wipes it.
4. After a refresh, `app/admin/layout.tsx` re-POSTs `/auth/refresh` and re-fills the access token from the refresh cookie before unblocking render.
5. `lib/apiFetch.ts`:
   - Adds `Authorization: Bearer <accessToken>` if set; always sends `credentials: include`.
   - On a 401, POSTs once to `/auth/refresh`. If that succeeds, swaps in the new access token and retries the original request once. If refresh fails, returns the original 401.
   - No exponential backoff, no request deduplication, no token-expiry pre-check.
6. `lib/cookies.ts` exposes a `getCookie(name)` helper using `document.cookie` (client-only).

## Data fetching & state

- All API calls go through `lib/apiFetch.ts`. There is no client-side caching layer.
- Resource hooks live in `app/admin/lib/hooks/` (e.g. `useEvents`) — `useEffect` → `apiFetch` → `setState`. Each component re-fetches independently on mount.
- Route-scoped state (e.g. event detail) lives in a per-route React Context (`EventDataContext.tsx` under both `events/` and `event-details/`).
- A small localStorage helper (`eventDashboardMetaCache`) stores UI flags like `rankingSubmitted` / `scheduleGenerated` per event.

## Backend contract

Manual, hand-written DTOs. There is **no OpenAPI generation** despite the backend exposing `/api/schema/` via drf-spectacular.

Examples:
- `app/admin/events/[eventId]/EventDataContext.tsx` defines `EventCompany`, `EventTrack`, `NawInformation`, `EventDelegate`, `SponsorshipLevel`, `SponsorCompany`, `EventSponsor`, `EventDto` — replicating Django's serializer shapes by hand.
- `NawInformation.payload: Record<string, any>` — typed loosely on purpose because the FormAssembly payload shape varies.
- 40 occurrences of `: any`, `<any>`, or `as any` across `app/` and `lib/` (per a `grep -rn` over the tree).

If the backend renames or removes a field, the frontend will not know until runtime.

## API proxy

`next.config.ts` rewrites `/api/:path*` → `${DJANGO_ORIGIN}/api/:path*`. The frontend calls relative `/api/...` URLs and the rewrite forwards them to the Django origin. This sidesteps CORS in the browser. `DJANGO_ORIGIN` must be set in the environment.

## UI

- **No component library.** No shadcn/ui, no Radix, no MUI. All inputs, modals, dropdowns, and switches are hand-built with Tailwind utilities.
- Root-level primitives: `app/components/Button/Button.tsx`, `app/components/ArrowButton/ArrowButton.tsx`.
- Admin-scoped components live in `app/admin/lib/components/` (~21 components: `AdminHeader`, `Tabs`, `SearchInput`, `FilterSelect`, `FilterModal`, `FilterButton`, `SortSelect`, `SortButton`, `ListControls`, `DropdownMenu`, `EventCard`, `AddMeetingModal`, `EditModal`, `EditDelegateModal`, `EditSponsorModal`, `SetEventScheduleModal`, `Toast`, `Icons`, `ViewSwitcher`).
- Schedule editing in `event-details/[eventId]/schedule/` uses `@dnd-kit` for drag-and-drop slot assignment.
- Design tokens live in `app/globals.css` as CSS variables (`--color-primary`, `--color-text-primary`, `--color-error`, `--color-success`, etc.). Typography utility classes (`h1-general`, `h2-general`, `body-small`) are defined globally.

## Quality signals

| Aspect | State |
|---|---|
| Tests | **Zero.** No `*.test.*` / `*.spec.*` files, no Jest/Vitest/Playwright config, no test script. |
| Type checking | `tsconfig.json` has `strict: true` ✓ — but there's no `typecheck` script and ~40 sites use `any`. |
| Lint | ESLint with `next/core-web-vitals` + `next/typescript` defaults. No custom rules. Lint not in CI (no `.github/`). |
| TODOs / `console.*` | ~60 `TODO` / `console.log` / `console.error` instances across `app/` and `lib/`. |
| Forms | No validation library. Stub flows (`ForgotPassword`, `EnterRecoveryCode`, `ResetPassword`) succeed regardless of API response. |
| Feature completeness | Signup endpoint not implemented. `/admin/event-details/[eventId]/schedule` reads/writes localStorage in places where it should hit the backend. `/speakers` uses sample data. |
| Boilerplate residue | Root metadata is `title: "Create Next App"`. Home page (`app/page.tsx`) is the unmodified create-next-app landing. README is the create-next-app default. |
| Parallel route trees | `/admin/events/[eventId]/*` and `/admin/event-details/[eventId]/*` both exist, with overlapping concerns (mid-rename or fork). |
| CI | None. |

## Verdict — well architected?

**Foundation is good. Implementation is half-built and the data layer is fragile.**

What's strong:
- Modern stack: Next.js 16 App Router, React 19, TS strict mode, Tailwind 4 — all current.
- Server/client component split is used correctly: layouts are server components, leaf interactive screens are client.
- Auth pattern (refresh token in HTTP-only cookie, access token in memory) is the right shape.
- Folder organization is sensible: route groups for admin vs sponsor; per-route `lib/` for components/hooks/types/utils.
- The Next.js rewrite to the Django origin neatly avoids CORS in the browser.

What's missing or broken:
1. **No data-fetching architecture.** Hand-rolled `apiFetch` everywhere. No caching, no deduplication, no background refetch, no optimistic updates. The dashboard already calls `/auth/refresh` from `AdminLayout` and from the dashboard client. As the route count grows, request waste compounds.
2. **No backend-contract sync.** Backend exposes OpenAPI via drf-spectacular; the frontend ignores it and re-types every DTO by hand. Renames in Django will silently break the UI.
3. **No form library.** Auth flows have stubs that succeed regardless of API response (e.g. `ForgotPassword` proceeds even on failure). With no Zod/Yup/react-hook-form, validation is HTML5 only.
4. **No tests at all.** 149 TS/TSX files, zero unit or integration tests. Refactoring is unsafe.
5. **Auth middleware is presence-only.** Just checks the cookie exists. An expired or tampered cookie passes the gate; the actual rejection happens later when the API call returns 401.
6. **Boilerplate is still in place.** Root metadata, home page, and README are unmodified create-next-app output. This indicates the app hasn't been treated as production-bound yet.
7. **Two parallel `/admin` event trees** (`events/[eventId]` and `event-details/[eventId]`) suggest a stalled refactor.
8. **Schedule UI runs off localStorage** in places — read/write of meetings should be backend-backed before this ships.

**Recommendation: rewrite, or commit to a multi-week remediation.** The foundation is right but the seams are everywhere. A reasonable rewrite path:

- **Data**: TanStack Query for caching/dedup/refetch.
- **Contract**: generate the API client and types from drf-spectacular's OpenAPI (`openapi-typescript` or `orval`).
- **Forms**: react-hook-form + Zod (and use the same Zod schemas to validate API responses on the boundary).
- **Auth**: NextAuth.js v5 or finish the custom flow but validate the JWT in middleware (decode + exp check), not just check presence.
- **Tests**: Vitest + React Testing Library for components, Playwright for the auth + schedule flow.
- **Cleanup**: replace boilerplate metadata, decide between `events/` and `event-details/` and delete the loser, replace localStorage schedule state with backend reads.
- **Discipline**: add `typecheck` to scripts, run ESLint and TS in CI, ban `any` via lint rule.

If the rewrite has a tight spec, 2–4 weeks for the core routes is realistic given how much UI shape already exists in this repo. If you intend to keep building on this codebase, schedule the remediations above before the next feature lands or they will compound.

## Key file reference

| File | Purpose |
|---|---|
| `package.json` | Deps, scripts (`dev`, `build`, `start`, `lint` — no `test`/`typecheck`) |
| `tsconfig.json` | TS config (`strict: true`, `@/*` path alias) |
| `next.config.ts` | `/api/:path*` → `${DJANGO_ORIGIN}/api/:path*` rewrite |
| `middleware.ts` | Cookie-presence gate on `/admin/*` and `/sponsor/*` |
| `eslint.config.mjs` | Next.js defaults, no custom rules |
| `app/layout.tsx` | Root layout; CircularStd font; **metadata still "Create Next App"** |
| `app/page.tsx` | Default create-next-app landing (untouched) |
| `app/globals.css` | Tailwind + design-token CSS vars + typography classes |
| `app/admin/layout.tsx` | Client; refreshes token on mount; gates render |
| `app/admin/events/[eventId]/EventDataContext.tsx` | Hand-written DTOs (`EventDto`, `EventDelegate`, `EventSponsor`, ...) |
| `app/login/page.tsx` | Login + sub-flows (forgot/recovery/reset) |
| `app/signup/SignupForm.tsx` | Signup form — endpoint TODO |
| `lib/apiFetch.ts` | Bearer fetch with single 401 → refresh → retry |
| `lib/authStore.ts` | Module-level access-token holder |
| `lib/cookies.ts` | `document.cookie` reader |
| `app/admin/lib/components/` | ~21 admin-scoped UI components |
| `app/admin/event-details/[eventId]/schedule/` | Drag-and-drop schedule UI (uses `@dnd-kit`) |
