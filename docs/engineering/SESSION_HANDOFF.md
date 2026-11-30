# VoiceSakhi — Engineering Session Handoff & Context Recovery

> **Date:** 2026-11-30  
> **Repository:** `C:\Users\jeeva\Desktop\Projects\VoiceSakhi`  
> **Status:** AUDIT, PROMPT 3 & CONTEXT-AWARE SPOKEN RESPONSE ENGINE COMPLETE — Sarvam Bulbul TTS, Real Audio Playback, Playback-Reactive Speaker Visualizer, and Dynamic Grounded Spoken Responses verified. Ready for Prompt 4/6 (Offline Resilience).

---

## 1. Project Objective
**VoiceSakhi** is a voice-first fieldwork documentation and follow-up assistant specifically engineered for Accredited Social Health Activist (ASHA) workers in rural India.

- **Primary Goal:** Enable frontline health workers to speak naturally in Telugu, English, or mixed Telugu-English (code-mixed) to document household visits, retrieve beneficiary history, update household metadata, and track actionable health follow-ups.
- **Core Principles:**
  - **Zero Clinical Decision Making:** Strictly documentation and fieldwork tracking; zero diagnostic or prescribing capabilities.
  - **Explicit Confirmation Policy:** Every mutating action (create, update, complete) requires worker confirmation of an explicit draft before persisting to the database.
  - **Strict Multi-Tenant Village Isolation:** All data is strictly partitioned by the worker's assigned village (`villageId`). Workers can never see or mutate records outside their village.
  - **Budget-Safe AI:** Zero-waste policy protecting Sarvam API credits through local deterministic parsing and strict test mocking.

---

## 2. Verified Architecture

### Frontend Architecture
- **Framework:** Next.js 15.1.7 (App Router), React 19.0.0, TypeScript 5.7.3, Tailwind CSS 3.4.17, Motion 14.14.0.
- **Server State & Caching:** `@tanstack/react-query` v5.108.4. Singleton client configured with `staleTime: 60s`, `gcTime: 5m`, and `refetchOnWindowFocus: false`.
- **Query Key Factory:** `frontend/src/lib/queryKeys.ts` managing `dashboard`, `households`, `visits`, and `followUps`.
- **Voice Subsystem:**
  - `VoiceConsole.tsx` (`frontend/src/components/voice/`): Full state machine managing `idle`, `recording`, `transcribing`, `review`, `orchestrating`, `draft`, `saving`, `confirmed`, `retrieved`, and `error`.
  - `AudioReactiveVisualizer.tsx`: Hardware-accelerated canvas/SVG visualizer driven by actual microphone stream via Web Audio API `AudioContext` and `AnalyserNode`.
- **Services:**
  - `apiClient.ts`: Base fetch wrapper targeting `http://localhost:5000/api/v1` with Bearer auth token attachment.
  - `speech.ts`: Multi-part audio upload to `/api/v1/speech/transcribe` and JSON dispatch to `/api/v1/orchestrator/process`.
  - `auth.ts`: Supabase browser client auth session handling.

### Backend Architecture
- **Runtime & Server:** Express 4.21.2 on Node.js 22, TypeScript 5.7.3 (`tsx` runtime), Zod 3.24.2.
- **Authentication:** Supabase Auth JWT verification via `jose` 6.2.18 using remote JWKS (`ES256`). Token verification overhead: ~1.29ms. Single roundtrip parameterized raw SQL JOIN (`prisma.$queryRaw`) maps `auth_user_id` to worker and assigned village in ~751ms.
- **Orchestrator Engine (`backend/src/modules/orchestrator/`):**
  - `normalizer/transcriptNormalizer.ts`: Spoken Telugu digit conversion, code tokenization (`HH Verify 001` -> `HH-VERIFY-001`), dative postposition handling (`Kavitha కి` -> beneficiary `Kavitha`), and spoken condition extraction.
  - `intentClassifier/deterministicClassifier.ts`: Rule-based priority classifier that strictly prioritizes retrieval requests over incidental past-action verbs, extracts explicit addresses, and bounds confidence.
  - `entityResolver/entityResolver.ts`: Database-grounded multi-stage resolution strictly scoped to `worker.villageId`. Resolves exact codes, formatted variants, landmarks, and beneficiary names; detects ambiguous candidates and generates bilingual clarification queries.
  - `domainDispatcher.ts`: Enforces write safety guards, confirmation verification, atomic `prisma.$transaction` execution, and 10-second duplicate submission rejection.
  - `responseFormatter.ts`: Produces bilingual voice-ready responses in English and Telugu.
  - `sarvamLlm/sarvamLlmAdapter.ts`: Hybrid LLM fallback with `SarvamBudgetTracker` singleton enforcing a ₹10 hard cap and auto-mocking in test/dev modes.
- **Speech Subsystem (`backend/src/modules/speech/`):**
  - `sarvamSaaras.provider.ts`: Official Sarvam REST API integration (`POST https://api.sarvam.ai/speech-to-text`) using `saaras:v4` in `codemix` mode.
  - `speech.routes.ts`: Authenticated multipart audio upload with Multer in-memory storage (10MB limit, 30s synchronous duration, format validation for WAV, MP3, WebM, OGG, M4A, AAC, FLAC).

### Database Architecture
- **Database:** Supabase PostgreSQL with pooled transaction connection (`DATABASE_URL`) and direct session connection (`DIRECT_URL`).
- **ORM:** Prisma 6.19.3.
- **Schema Models (10 normalized tables):**
  1. `phcs` (Primary Health Centres) — 1 record (`Chandur`)
  2. `villages` (belongs to PHC) — 1 record (`Thungathurthy`)
  3. `workers` (1-to-1 unique mapping to village via `village_id UNIQUE`) — 1 record (`K. Lakshmi Devi`)
  4. `households` (belongs to village) — 1 record (`HH-VERIFY-488553`)
  5. `beneficiaries` (belongs to household) — 4 records (`Jeevan`, `siri`, `Kavitha`, `RK`)
  6. `visits` (belongs to worker and household) — 2 records
  7. `visit_beneficiaries` (composite join table) — 0 records
  8. `follow_ups` (actionable follow-ups linked to worker, household, and optional visit/beneficiary) — 1 record (`Checkup for Kavitha`, completed)
  9. `conversations` (worker-scoped active sessions) — 4 records
  10. `conversation_turns` (chronological turn history, intent, resolved entities, and system response) — 59 records
- **Conversation Models:** Fully deployed via migrations `20261130000000_add_conversations` and `20261130000001_turn_worker_cascade`.

---

## 3. Current Repository State

- **Git Branch:** `master`
- **Latest Commit:** `1f88303 chore: initialize VoiceSakhi project scaffold`
- **Working Tree State:** All implementation work since repository initialization exists as clean, uncommitted working tree and untracked files.
  - *Constraint:* Never execute `git reset --hard` or `git restore` that would destroy active work.
- **Ignored Files:** `.env` files (`backend/.env`, `frontend/.env.local`), build artifacts (`.next/`, `dist/`), and dependencies (`node_modules/`) are properly ignored by `.gitignore`.
- **Build & Typecheck Health:**
  - Backend Typecheck (`tsc --noEmit`): **0 errors (Exit code 0)**
  - Frontend Typecheck (`tsc --noEmit`): **0 errors (Exit code 0)**
  - Next.js Production Build: **9/9 static pages generated cleanly**
- **Test Suite Status:** 109 automated integration tests passing across all suites (`spoken-response`: 11, `tts`: 11, `conversational-memory`: 10, `e2e-write-pipeline`: 12, `intent-retrieval-safety`: 12, `speech`: 20, `orchestrator`: 15, `orchestrator-v2`: 17) with ₹0.00 Sarvam spend.

---

## 4. Working Features

1. **Supabase OIDC Cryptographic Authentication:**
   - Asymmetric ES256 P-256 JWT validation using `jose`.
   - Single-roundtrip worker context loading (`req.worker`).
2. **REST Domain APIs (Worker & Village Scoped):**
   - Households: list, detail, create (409 conflict on duplicate code), update address, search with 250ms debounce.
   - Beneficiaries: register into household, list, validate date of birth and gender.
   - Visits: create with explicit confirmation, atomic Prisma transactions, list recent visits.
   - Follow-ups: create, list pending, filter, mark complete with automatic timestamp.
3. **Voice Recording & Real-time Visualizer:**
   - Microphone capture via `navigator.mediaDevices.getUserMedia` and `MediaRecorder`.
   - Multi-MIME fallback (`audio/webm;codecs=opus`, `audio/webm`, `audio/mp4`, `audio/aac`, `audio/wav`).
   - Browser permission rejection and device-busy recovery.
   - Real-time `AudioReactiveVisualizer` driven by microphone frequency amplitude via `AnalyserNode`.
4. **Sarvam Saaras v4 STT (Speech-to-Text):**
   - Server-side multipart proxy to Sarvam API with zero frontend secret exposure.
   - Code-mixed Telugu-English speech recognition.
   - Inline transcript editing, reset, and retry.
5. **Intelligent Conversational Orchestrator (V1 & V2):**
   - Telugu spoken digit & code normalizer (`HH Verify 001` -> `HH-VERIFY-001`).
   - Village-grounded entity resolution by code, landmark (`water tank దగ్గర`), or candidate list.
   - Priority-based intent classification preventing retrieval queries from triggering writes.
   - Bilingual responses in English and Telugu.
6. **Complete End-to-End Write Pipeline (Prompt 1):**
   - Two-phase write workflow: Transcript -> Structured Draft (`confirmation_required`) -> Review Card -> Explicit Confirmation (`confirmed: true`) -> Atomic Persistence.
   - 10-second duplicate submission protection.
   - Automatic TanStack Query cache invalidation (`dashboard`, `visits`, `followUps`, `households`).

---

## 5. Partially Implemented Features

1. **Ambiguity Clarification Interaction:**
   - When multiple households or beneficiaries match, the orchestrator returns `status: 'clarification_needed'` with a bilingual question.
   - *Current Gap:* The frontend returns to the `'review'` state with the message, but because there is no persistent conversation session or turn memory, the user's follow-up speech is evaluated as a brand new isolated prompt rather than an answer to the clarification question.
2. **Sarvam LLM Hybrid Extraction:**
   - Adapter and budget tracking logic exist with a ₹10 ceiling.
   - In development/testing, it defaults to deterministic extraction to save credits. Live chat completion is implemented but gated by testing mode.

---

## 6. Missing Features

1. **Offline Sync / PWA Caching (Prompt 4):**
   - ServiceWorker or local IndexedDB sync for intermittent network and offline fieldwork documentation.
2. **End-to-End Field Trial Simulation (Prompt 5):**
   - Full automated simulation suite benchmarking Telugu voice workflows.
3. **Final Hackathon Submission Packaging (Prompt 6):**
   - Production deployment hardening and submission artifact compilation.

---

## 7. Verified Prompt 1 Acceptance

Prompt 1 (Complete End-to-End Write Pipeline) is verified and complete:

| Requirement | Implementation Verification | Status |
|---|---|---|
| `CREATE_VISIT` | Generates draft, validates fields, saves visit + follow-up atomically | Verified |
| `UPDATE_HOUSEHOLD` | Resolves household, drafts address change, updates database | Verified |
| `CREATE_FOLLOW_UP` | Captures title, due date, beneficiary dative marker, creates pending task | Verified |
| `COMPLETE_FOLLOW_UP` | Finds pending follow-up, updates status to `completed` and sets `completedAt` | Verified |
| `confirmation_required` | Backend returns `confirmation_required`, frontend displays review card | Verified |
| Confirmation Binding | Worker ID and village ID enforced; override parameters validated | Verified |
| Prisma Transactions | Atomic `prisma.$transaction` wraps multi-table mutations | Verified |
| Duplicate Protection | 10-second deduplication prevents double-logging on repeated clicks | Verified |
| Success Messages | Verified exact strings: `"Visit saved successfully."`, `"Household details updated successfully."`, etc. | Verified |
| Query Invalidation | `queryClient.invalidateQueries` immediately refreshes dashboard stats and lists | Verified |

---

## 8. Database and Security Constraints

- **Multi-Tenant Village Isolation:**
  - `Worker` has a 1-to-1 unique mapping to `Village`.
  - Every SQL query and mutation MUST filter by `worker.villageId` or `worker.id`.
- **Zero Raw Mutations for Retrieval:**
  - `DomainDispatcher` enforces a compile-time and runtime check: retrieval intents (`RETRIEVE_*`, `SEARCH_*`) throw an error if routed to create/update/complete.
- **Explicit Confirmation Policy:**
  - Writes are NEVER committed to the database when `confirmed: false`.
- **Zero Clinical Logic:**
  - Never introduce disease diagnostic codes, medication prescriptions, or automated triage.
- **Database Safety:**
  - Never run `prisma migrate reset` or drop database tables in development or production.

---

## 9. API Credit Constraints

- **Sarvam API Budget Ceiling:** Hard ceiling of ₹10.00 for all automated testing.
- **Testing Mode Requirement:** `SARVAM_AI_TESTING_MODE !== 'false'` or `NODE_ENV === 'test'` must always use mock providers or deterministic extraction.
- **Current Spend:** All 78 automated integration tests run with **₹0.00 spend and 0 live API calls**.
- **Frontend Key Isolation:** `SARVAM_API_KEY` is strictly confined to `backend/.env`. No client-side leaks.

---

## 10. Verified Prompt 2 Acceptance (Conversational Memory & Contextual Recall)

Prompt 2 is verified and complete (10/10 automated tests passing in `backend/tests/integration/conversational-memory.test.ts`):

| Requirement | Implementation Verification | Status |
|---|---|---|
| Automatic Session Creation | `/orchestrator/process` creates/retrieves active `Conversation` and returns `conversationId` | Verified |
| Database Turn Logging | Records turn index, user transcript, detected intent, resolved entity IDs, and system response | Verified |
| Telugu Anaphora Household | `"ఆ ఇంటికి visit save చెయ్యి"` resolves to active household from prior turns | Verified |
| Contextual Confirmation | Saving visit using anaphora requires explicit confirmation and persists atomically | Verified |
| Contextual Beneficiary | `"Radha కి వచ్చే వారం follow-up పెట్టు"` resolves Radha in active household | Verified |
| English Anaphora Household | `"Save a visit for that house"` resolves to active household | Verified |
| Multi-Tenant Memory Isolation | Context strictly scoped to worker; cross-worker access yields 404 / fresh session | Verified |
| Clarification Resumption | Answers to clarification questions resume intent execution; explicit saves preserve write guard | Verified |
| Explicit Session Reset | `POST /api/v1/orchestrator/conversation/reset` archives session; frontend button clears context | Verified |
| Zero Live API Credit Spend | Tests run with mock speech pipeline; 0 Sarvam API calls, ₹0.00 credit spend | Verified |

---

## 11. Verified Prompt 3 Acceptance (Sarvam Bulbul TTS & Audio Playback)

Prompt 3 is verified and complete (10/10 automated integration tests passing in `backend/tests/integration/tts.test.ts`):

| Requirement | Implementation Verification | Status |
|---|---|---|
| Bulbul v4 Flash Integration | Model `bulbul:v4-flash` via `POST https://api.sarvam.ai/text-to-speech/stream` with MP3 streaming | Verified |
| Official Persona Mapping | Cross-lingual & Telugu default: `shubh_enhi_ads`; English: `simran_en_customer` | Verified |
| Security & Key Isolation | `SARVAM_API_KEY` strictly server-side; client injected model/speaker/keys rejected with 400 | Verified |
| Spoken Text Sanitization | Strips internal UUIDs, database identifiers, and markdown formatting from spoken responses | Verified |
| Streaming MP3 Delivery | Controller pipes provider raw audio stream with `Content-Type: audio/mpeg` | Verified |
| Language Auto-Detection | Automatic `te-IN` classification on Telugu Unicode characters (0x0C00-0x0C7F) | Verified |
| Two-Way Audio Integration | Spoken response generated exclusively from trusted backend orchestrator message | Verified |
| Dual-Signal Visualizer | `AudioReactiveVisualizer.tsx` handles microphone (silenced) and speaker (audible) with node caching | Verified |
| Accessible Playback Controls | Play/Pause, Stop, Replay, seekable progress bar, and browser autoplay block fallback | Verified |
| Zero Live API Credit Spend | Tests run with deterministic MP3 frame generator; 0 live Sarvam calls, ₹0.00 spent | Verified |

---

## 11.1. Context-Aware Spoken Response Engine Hardening

Following Prompt 3 verification, a critical playback behavior was resolved where household retrieval erroneously played generic visit-save audio:

### Root Cause Analysis
1. **Mock Testing-Mode Guard Bug:** `sarvamBulbul.provider.ts` evaluated `isTestingMode = process.env.SARVAM_AI_TESTING_MODE !== 'false' ...`. Because `SARVAM_AI_TESTING_MODE` was undefined in standard dev/runtime environments, `undefined !== 'false'` evaluated to `true`, forcing the provider to always serve the static local MP3 fixture (`scratch/live-tts-sample.mp3`) instead of synthesizing response text.
2. **Missing Spoken Contract:** `OrchestratorResponse` only had a generic `message` property without structured, data-grounded spoken summaries for retrieval entities.

### Implemented Fixes
1. **Fixture Isolation:** Updated `SarvamBulbulProvider` to strictly require explicit testing flags:
   ```ts
   const isTestingMode = process.env.SARVAM_AI_TESTING_MODE === 'true' || nodeEnv === 'test';
   ```
2. **Spoken Contract & Formatter:**
   - Extended `OrchestratorResponse<T>` with `spokenText?: string`.
   - Built `ResponseFormatter.generateSpokenText(params)` returning deterministic, action-specific spoken text grounded in actual database entities:
     - `RETRIEVE_HOUSEHOLD`: Speaks household code, full address, and list of registered beneficiaries (`"HH-VERIFY-488553 household details. The address is Main Bazaar Road... Five beneficiaries are registered: ..."`).
     - `RETRIEVE_BENEFICIARY`: Speaks beneficiary name, household code, and address.
     - `SEARCH_HOUSEHOLDS`: Speaks result count and single-match details.
     - `RETRIEVE_VISIT_HISTORY`: Speaks visit count and latest summary.
     - `RETRIEVE_PENDING_FOLLOW_UPS`: Speaks pending count, title, beneficiary, and due date.
     - `CREATE_VISIT`: Speaks visit confirmation with household code and summary **strictly after database transaction commits**.
     - `CREATE_FOLLOW_UP`: Speaks follow-up scheduled with beneficiary and date **strictly after database transaction commits**.
     - `UPDATE_HOUSEHOLD`: Speaks persisted updated address and household code **strictly after database transaction commits**.
     - `COMPLETE_FOLLOW_UP`: Speaks task marked completed **strictly after database transaction commits**.
     - `CONFIRMATION_REQUIRED`: Speaks explicit confirmation prompt for unconfirmed drafts.
     - `CLARIFICATION_NEEDED`: Speaks clarification question without claiming success.
     - `ERROR`: Speaks error message; never claims persistence.
3. **Frontend Integration:** `VoiceConsole.tsx` prioritizes `response.data.spokenText` for Sarvam Bulbul TTS playback.
4. **Automated Verification:** Added `backend/tests/integration/spoken-response.test.ts` (11/11 tests passing, ₹0.00 spend, 0 live calls).

---

## 12. Next Implementation: Prompt 4 Offline Resilience & Edge Handling

### Objective
Enable offline resilience for ASHA workers in connectivity-compromised rural field environments.
- **Primary Capabilities:**
  - Progressive Web App (PWA) manifest and ServiceWorker cache for core dashboard assets.
  - Client-side IndexedDB queue for offline visit and follow-up speech documentation.
  - Automatic background synchronization when connectivity is restored with explicit confirmation preservation.

---

## 13. Remaining Deployment and Submission Tasks

1. **Prompt 2/6:** Conversational Memory & Contextual Recall — **COMPLETE & VERIFIED**.
2. **Prompt 3/6:** Sarvam Bulbul Text-to-Speech (TTS) & Spoken Audio Output — **COMPLETE & VERIFIED**.
3. **Prompt 4/6:** Offline Resilience & Edge Documentation Handling.
4. **Prompt 5/6:** End-to-End Field Trial Simulation (Telugu Voice Benchmark).
5. **Prompt 6/6:** Final Production Build, Documentation & Hackathon Packaging.
