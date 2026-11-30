# VoiceSakhi Project Memory

## Product direction
- Product: VoiceSakhi
- Tagline: Your fieldwork. Your language. Your records.
- Primary workflow: voice-based creation and retrieval of field visit records.
- Supporting workflow: follow-up management.
- Target users: ASHA workers.
- Languages: Telugu, English and mixed Telugu-English speech.

## Product safety
- Use fictional synthetic data in public demos.
- Do not provide diagnosis, prescriptions or clinical decisions.
- Ask for clarification when a person, date or requested action is ambiguous.
- Require explicit confirmation before writing or changing records.

## Architecture direction (provisional; confirm before implementation)
- Frontend: Next.js + TypeScript
- Backend: Node.js + Express + TypeScript
- Database: PostgreSQL, provisionally via Supabase
- ORM: Prisma
- Voice services: Sarvam speech-to-text and text-to-speech, subject to API verification
- Frontend and backend are independently deployable.
- API credentials stay on the backend.

## Deadline
Hackathon work window stated by the user: approximately 72 hours from 27 November 2026 at 9:35 PM IST. Reconfirm the official submission deadline in the organizer dashboard.

## Current state
- Phase 1 (Application Foundation): Complete. Frontend (Next.js 15 + React 19 + TypeScript + Tailwind) and backend (Express 4 + TypeScript) both build and run.
- Phase 2 (Database): Complete. 8 normalized Prisma tables on Supabase PostgreSQL, migration applied, seed verified.
- Phase 3 (Backend APIs): Complete. Households, visits, follow-ups APIs with Supabase Auth middleware. 14 integration tests passed.
- Database cleanup: Complete. Synthetic operational records removed. Baseline PHC, village and worker retained.
- Phase 4A (Design System, Auth & Shell): Complete. Premium unsloped editorial UI (warm canvas, forest green, muted sage), Lucide icon system, genuine Supabase auth client & context, backend worker profile endpoint (`GET /api/v1/worker/me`), desktop sidebar & mobile drawer shell, worker home ledger with truthful empty state.
- Phase 4B.1 (Household Management): Complete. Backend `POST /api/v1/households`, village scoping, duplicate code conflict (409), integration tests, and frontend creation workflow.
- Phase 4B.2 (Beneficiary Registration): Complete. Backend `POST /api/v1/households/:id/beneficiaries`, Zod validation, cross-village authorization isolation, 8/8 integration tests, frontend household details drilldown & beneficiary registration form with live state and refresh persistence.
- Phase 4B.3 (Household Details & Editing): Complete. Backend `PATCH /api/v1/households/:id`, Zod validation rejecting empty body (400), village scoping & unique code validation excluding self (409 Conflict), 10/10 integration tests passing, frontend Edit Household workflow with pre-populated values, live updates, error states, and integrity preservation.
- Phase 4B.4 (Household Search & Retrieval): Complete. Backend `GET /api/v1/households` with query validation (`max(100)`, trim, safe pagination), 14/14 automated integration tests passing (complete/partial code & address, case-insensitivity, whitespace, cross-village isolation, detail navigation, CRUD regression), frontend search UI with 250ms debounce, clear-search button, search-specific empty state, distinct loading/error banners, and matched count counter.
- Phase 4C.1 (Manual Visit Documentation & Confirmation): Complete. Backend `POST /api/v1/visits` and `GET /api/v1/visits/:id` with strict worker scoping (`workerId: req.worker.id`), atomic transaction persistence (`prisma.$transaction`), and 10s duplicate conflict protection (409 Conflict); 12/12 automated integration tests passing (52/52 cumulative); frontend two-stage modal workflow (Stage 1: drafting, Stage 2: explicit review & confirmation, rapid click prevention, instant state update, and refresh persistence).
- Performance Phase 1 (Authentication Optimization): Complete. Verified Supabase asymmetric ES256 key configuration with JWKS (`bee91577-965b-4e53-9435-eac9290896ca`). Implemented local cryptographic verification via `jose` and `createRemoteJWKSet`. Slashed verification latency from 386ms to 1.29ms (298x speedup). 14/14 automated auth test cases passed; 66/66 total tests passing across all suites. Full documentation at `docs/architecture/AUTHENTICATION.md`.
- Performance Phase 2 (Server-State Performance Engineering): Complete. Database latency root cause diagnosed: PostgreSQL execution is 0.107ms; network transit to Seoul PgBouncer was multiplied by sequential Prisma relations. Consolidated worker + village query into single-roundtrip parameterized SQL JOIN (`prisma.$queryRaw`), reducing auth DB lookup overhead from ~1,474ms to ~751ms. Implemented TanStack Query v5 with Next.js 15 App Router singleton client, centralized query key factories, and worker session clearance on auth transitions. Migrated Dashboard, Follow-ups, Visits, and Households pages. Cached screen transitions and revisits are now instantaneous (0ms perceived latency). Next.js production build passes (9/9 static routes generated), 66/66 tests passing across all suites, and operational records (`HH-VERIFY-001`, `Radha Test`, `K. Lakshmi Devi`) fully intact.
- Next: Performance Phase 3 (Motion for React Animation System).
