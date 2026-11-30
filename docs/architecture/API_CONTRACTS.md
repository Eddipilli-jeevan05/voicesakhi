# VoiceSakhi — REST API Contracts (v1)

**Status:** Implemented & Verified against Supabase PostgreSQL.

**Base URL:** `http://localhost:5000/api/v1`

---

## 1. Authentication & Authorization

All protected routes require an HTTP `Authorization` header containing a Bearer token:
```http
Authorization: Bearer <supabase_access_token>
```

### Authorization Flow
1. **Verification**: Token is verified using Supabase Auth endpoint (`/auth/v1/user`).
2. **Worker Resolution**: The verified user's UUID is resolved against `workers.auth_user_id`.
3. **Data Isolation (IDOR Protection)**:
   - Queries are automatically scoped to `req.worker.villageId` or `req.worker.id`.
   - Attempts to access households, visits, or follow-ups outside the assigned village return `404 Not Found`.
4. **Automated Testing**: In `NODE_ENV === 'test'`, controlled test tokens of the form `test-worker:<worker_uuid>` are supported. This mechanism is completely rejected in production and development environments.

---

## 2. Standard Response Format

### Success Response
```json
{
  "status": "success",
  "data": { ... }
}
```

### Error Response
```json
{
  "status": "error",
  "message": "Human readable error description",
  "errors": [ ... ]
}
```

---

## 3. Endpoints

### 3.1 Health Check
- **Route:** `GET /api/v1/health`
- **Auth:** Public
- **Response (200 OK):**
```json
{
  "status": "ok",
  "timestamp": "2026-11-28T11:39:40.000Z",
  "uptime": 12.34,
  "service": "voicesakhi-backend",
  "version": "0.1.0",
  "environment": "development"
}
```

---

### 3.2 Worker Profile
- **Route:** `GET /api/v1/worker/me`
- **Auth:** Protected (Bearer token)
- **Description:** Returns the authenticated worker profile, assigned village, and primary health centre.
- **Response (200 OK):**
```json
{
  "status": "success",
  "data": {
    "id": "c0000001-0000-0000-0000-000000000001",
    "authUserId": "00000000-0000-0000-0000-000000000000",
    "fullName": "K. Lakshmi Devi",
    "phone": "+91-98765-43210",
    "preferredLanguage": "te",
    "createdAt": "2026-11-28T10:00:00.000Z",
    "village": {
      "id": "b0000001-0000-0000-0000-000000000001",
      "name": "Thungathurthy",
      "phc": {
        "id": "a0000001-0000-0000-0000-000000000001",
        "name": "Chandur Primary Health Centre",
        "code": "PHC-TG-CHD-01"
      }
    }
  }
}
```

---

### 3.2 Households

#### GET `/api/v1/households`
List households in the authenticated worker's assigned village with case-insensitive partial search.
- **Headers:** `Authorization: Bearer <token>`
- **Query Parameters:**
  - `search` (optional string, max 100 characters): Case-insensitive partial matching against `householdCode` and `address`. Automatically trims leading and trailing whitespace. Empty or whitespace-only queries return all village records. Queries exceeding 100 characters return `400 Bad Request`.
  - `page` (optional integer, min 1, default `1`): Page number.
  - `limit` (optional integer, min 1, max `100`, default `20`): Results per page.
- **Scoping & Authorization:** Strictly scoped to `req.worker.villageId`. No client-supplied village or worker ownership parameter is accepted.
- **Response (200 OK):**
```json
{
  "status": "success",
  "data": {
    "households": [
      {
        "id": "d0000001-0000-0000-0000-000000000001",
        "villageId": "b0000001-0000-0000-0000-000000000001",
        "householdCode": "HH-TNG-001",
        "address": "House No. 1-24, North Street",
        "createdAt": "2026-11-28T10:22:00.000Z",
        "updatedAt": "2026-11-28T10:22:00.000Z",
        "beneficiaries": [
          {
            "id": "e0000001-0000-0000-0000-000000000001",
            "fullName": "M. Anasuya",
            "dateOfBirth": "1996-04-12T00:00:00.000Z",
            "gender": "Female"
          }
        ],
        "_count": {
          "beneficiaries": 2
        }
      }
    ],
    "pagination": {
      "total": 3,
      "page": 1,
      "limit": 20,
      "totalPages": 1
    }
  }
}
```

#### GET `/api/v1/households/:id`
Retrieve household details and its beneficiaries. Returns `404` if the household does not exist or belongs to another village.
- **Response (200 OK):**
```json
{
  "status": "success",
  "data": {
    "id": "d0000001-0000-0000-0000-000000000001",
    "villageId": "b0000001-0000-0000-0000-000000000001",
    "householdCode": "HH-TNG-001",
    "address": "House No. 1-24, North Street",
    "beneficiaries": [ ... ],
    "_count": {
      "visits": 1,
      "followUps": 1
    }
  }
}
```

#### POST `/api/v1/households`
Create a new household strictly scoped to the authenticated worker's assigned village.
- **Headers:** `Authorization: Bearer <token>`
- **Request Body (JSON):**
```json
{
  "householdCode": "HH-TNG-002",
  "address": "Near Community Water Tank, North Lane"
}
```
- **Validation Rules:**
  - `householdCode` (optional string): Max 50 characters, trimmed. Must be unique within the assigned village.
  - `address` (optional string): Max 1000 characters, trimmed.
  - At least one of `householdCode` or `address` must be provided.
  - `villageId` is strictly derived from the authenticated worker (`req.worker.villageId`) and cannot be overridden by client input.
- **Response (201 Created):**
```json
{
  "status": "success",
  "data": {
    "household": {
      "id": "d0000001-0000-0000-0000-000000000002",
      "villageId": "b0000001-0000-0000-0000-000000000001",
      "householdCode": "HH-TNG-002",
      "address": "Near Community Water Tank, North Lane",
      "createdAt": "2026-11-28T21:00:00.000Z",
      "updatedAt": "2026-11-28T21:00:00.000Z",
      "beneficiaries": [],
      "_count": {
        "beneficiaries": 0
      }
    }
  }
}
```
- **Error Responses:**
  - `400 Bad Request`: When validation fails or neither field is provided.
  - `401 Unauthorized`: Missing or invalid Bearer token.
  - `409 Conflict`: When `householdCode` already exists in the worker's assigned village.

#### PATCH `/api/v1/households/:id`
Update an existing household's code and/or address. Strictly scoped to the authenticated worker's assigned village.
- **Headers:** `Authorization: Bearer <token>`
- **URL Parameters:**
  - `id` (UUID, required): Household identifier.
- **Request Body (JSON):**
```json
{
  "householdCode": "HH-TNG-002-MOD",
  "address": "Opposite Primary Health Sub-Centre, North Lane"
}
```
- **Validation Rules:**
  - `householdCode` (optional string): Max 50 characters, trimmed. Must be unique within the assigned village (excluding self).
  - `address` (optional string): Max 1000 characters, trimmed.
  - At least one field (`householdCode` or `address`) must be provided. Empty body `{}` is rejected with `400 Bad Request`.
  - Immutable fields (`id`, `villageId`, `createdAt`) cannot be modified.
- **Response (200 OK):**
```json
{
  "status": "success",
  "data": {
    "household": {
      "id": "d0000001-0000-0000-0000-000000000002",
      "villageId": "b0000001-0000-0000-0000-000000000001",
      "householdCode": "HH-TNG-002-MOD",
      "address": "Opposite Primary Health Sub-Centre, North Lane",
      "createdAt": "2026-11-28T21:00:00.000Z",
      "updatedAt": "2026-11-28T23:00:00.000Z"
    }
  }
}
```
- **Error Responses:**
  - `400 Bad Request`: When validation fails (e.g. invalid UUID, empty payload).
  - `401 Unauthorized`: Missing or invalid Bearer token.
  - `404 Not Found`: Household does not exist or belongs to another village (worker isolation).
  - `409 Conflict`: When requested `householdCode` already belongs to another household in the worker's assigned village.

#### GET `/api/v1/households/:id/beneficiaries`
Retrieve beneficiaries belonging to a specific household.
- **Response (200 OK):**
```json
{
  "status": "success",
  "data": [
    {
      "id": "e0000001-0000-0000-0000-000000000001",
      "householdId": "d0000001-0000-0000-0000-000000000001",
      "fullName": "M. Anasuya",
      "dateOfBirth": "1996-04-12T00:00:00.000Z",
      "gender": "Female",
      "createdAt": "2026-11-28T10:22:00.000Z",
      "updatedAt": "2026-11-28T10:22:00.000Z"
    }
  ]
}
```

#### POST `/api/v1/households/:id/beneficiaries`
Register a new beneficiary in a household strictly scoped to the authenticated worker's assigned village.
- **Headers:** `Authorization: Bearer <token>`
- **URL Parameters:** `:id` (UUID of the target household).
- **Request Body (JSON):**
```json
{
  "fullName": "B. Radha",
  "dateOfBirth": "1998-07-15",
  "gender": "Female"
}
```
- **Validation Rules:**
  - `fullName` (required string): 1 to 255 characters, trimmed. Cannot be empty.
  - `dateOfBirth` (optional string): Valid date (YYYY-MM-DD or ISO 8601). Cannot be in the future. Transformed to Date or null.
  - `gender` (optional string): Max 20 characters, trimmed. E.g., `Female`, `Male`, `Other`, or null.
  - Target household must exist and belong to the worker's assigned village (`req.worker.villageId`). Otherwise returns `404 Not Found`.
- **Response (201 Created):**
```json
{
  "status": "success",
  "data": {
    "beneficiary": {
      "id": "e0000001-0000-0000-0000-000000000002",
      "householdId": "d0000001-0000-0000-0000-000000000001",
      "fullName": "B. Radha",
      "dateOfBirth": "1998-07-15T00:00:00.000Z",
      "gender": "Female",
      "createdAt": "2026-11-28T21:40:00.000Z",
      "updatedAt": "2026-11-28T21:40:00.000Z"
    }
  }
}
```
- **Error Responses:**
  - `400 Bad Request`: Validation failure (empty name, future date of birth, malformed household UUID).
  - `401 Unauthorized`: Missing or invalid Bearer token.
  - `404 Not Found`: Household does not exist or does not belong to worker's village (cross-village IDOR protection).

---

### 3.3 Visits

#### GET `/api/v1/visits`
Retrieve visits conducted by the authenticated worker.
- **Query Parameters:**
  - `householdId` (optional UUID): Filter by target household.
  - `startDate` (optional ISO 8601 string): Filter visits on or after date.
  - `endDate` (optional ISO 8601 string): Filter visits on or before date.
  - `page`, `limit` (pagination).
- **Response (200 OK):**
```json
{
  "status": "success",
  "data": {
    "visits": [
      {
        "id": "f0000001-0000-0000-0000-000000000001",
        "workerId": "c0000001-0000-0000-0000-000000000001",
        "householdId": "d0000001-0000-0000-0000-000000000001",
        "household": {
          "id": "d0000001-0000-0000-0000-000000000001",
          "householdCode": "HH-TNG-001",
          "address": "House No. 1-24, North Street"
        },
        "visitDate": "2026-11-20T10:30:00.000Z",
        "language": "te",
        "summary": "గర్భిణీ స్త్రీ అనసూయ గారికి రెగ్యులర్ చెకప్ మరియు ఐరన్ మాత్రల పంపిణీ.",
        "notes": "BP సాధారణంగా ఉంది.",
        "beneficiaries": [
          {
            "id": "e0000001-0000-0000-0000-000000000001",
            "fullName": "M. Anasuya",
            "dateOfBirth": "1996-04-12T00:00:00.000Z",
            "gender": "Female"
          }
        ]
      }
    ],
    "pagination": { ... }
  }
}
```

#### GET `/api/v1/visits/:id`
Retrieve a single visit record by UUID, strictly scoped to the authenticated worker (`workerId: req.worker.id`).
- **Headers:** `Authorization: Bearer <token>`
- **URL Parameters:**
  - `id` (UUID, required): Visit identifier.
- **Response (200 OK):**
```json
{
  "status": "success",
  "data": {
    "visit": {
      "id": "f0000001-0000-0000-0000-000000000001",
      "workerId": "c0000001-0000-0000-0000-000000000001",
      "householdId": "d0000001-0000-0000-0000-000000000001",
      "household": {
        "id": "d0000001-0000-0000-0000-000000000001",
        "householdCode": "HH-TNG-001",
        "address": "House No. 1-24, North Street"
      },
      "visitDate": "2026-11-20T10:30:00.000Z",
      "language": "te",
      "summary": "గర్భిణీ స్త్రీ అనసూయ గారికి రెగ్యులర్ చెకప్ మరియు ఐరన్ మాత్రల పంపిణీ.",
      "notes": "BP సాధారణంగా ఉంది.",
      "beneficiaries": [
        {
          "id": "e0000001-0000-0000-0000-000000000001",
          "fullName": "M. Anasuya",
          "dateOfBirth": "1996-04-12T00:00:00.000Z",
          "gender": "Female"
        }
      ],
      "createdAt": "2026-11-20T10:30:00.000Z",
      "updatedAt": "2026-11-20T10:30:00.000Z"
    }
  }
}
```
- **Error Responses:**
  - `400 Bad Request`: When `id` is not a valid UUID.
  - `401 Unauthorized`: Missing or invalid Bearer token.
  - `404 Not Found`: Visit does not exist or was conducted by another worker (worker-level isolation).

#### POST `/api/v1/visits`
Persist a confirmed visit record and its beneficiary associations atomically in a Prisma database transaction. Includes rapid duplicate submission protection.
- **Headers:** `Authorization: Bearer <token>`
- **Request Body:**
```json
{
  "householdId": "d0000001-0000-0000-0000-000000000001",
  "visitDate": "2026-11-28T10:00:00.000Z",
  "language": "te",
  "summary": "గర్భిణీ మహిళ సాధారణ తనిఖీ మరియు బీపీ నమోదు.",
  "notes": "రక్తహీనత లక్షణాలు లేవు.",
  "beneficiaryIds": ["e0000001-0000-0000-0000-000000000001"]
}
```
- **Validation Rules:**
  - `householdId` (UUID, required): Target household must belong to the worker's assigned village (`req.worker.villageId`), otherwise returns `404 Not Found`.
  - `visitDate` (ISO 8601 string, optional): Defaults to current timestamp if omitted. Must be a valid date.
  - `language` (string, optional): One of `'te'`, `'en'`, or `'te-en'`. Defaults to `'te'`.
  - `summary` (string, required): 3 to 5000 characters, trimmed. Cannot be empty.
  - `notes` (string, optional): Max 10000 characters, trimmed.
  - `beneficiaryIds` (array of UUIDs, optional): Deduplicated automatically. All beneficiaries must reside in the target household; if any belong to another household or village, returns `400 Bad Request`.
  - **Duplicate Submission Detection:** If an identical submission (same worker, target household, and summary) is received within 10 seconds of an existing visit, the server rejects it with `409 Conflict` to prevent double-logging from rapid clicks.
- **Atomicity:** The `Visit` record and all corresponding `VisitBeneficiary` records are created together within an atomic `prisma.$transaction`. If any operation fails, the entire transaction rolls back.
- **Response (201 Created):** Returns the persisted visit object including household details and associated beneficiaries list.
- **Error Responses:**
  - `400 Bad Request`: Validation failure or beneficiary foreign to target household.
  - `401 Unauthorized`: Missing or invalid Bearer token.
  - `404 Not Found`: Target household does not exist or belongs to another village.
  - `409 Conflict`: Duplicate visit detected within the 10-second deduplication window.

---

### 3.4 Follow-ups

#### GET `/api/v1/follow-ups`
Retrieve follow-up action items assigned to the authenticated worker.
- **Query Parameters:**
  - `status` (`pending`, `in_progress`, `completed`, `cancelled`)
  - `householdId` (UUID)
  - `dueDate` (YYYY-MM-DD)
  - `page`, `limit`
- **Response (200 OK):** List of follow-ups with target household and beneficiary details.

#### POST `/api/v1/follow-ups`
Create a new follow-up task.
- **Request Body:**
```json
{
  "householdId": "d0000001-0000-0000-0000-000000000001",
  "beneficiaryId": "e0000001-0000-0000-0000-000000000001",
  "sourceVisitId": "f0000001-0000-0000-0000-000000000001",
  "title": "ANC Checkup Reminder - 3rd Trimester",
  "description": "రక్తహీనత పరీక్ష కోసం పీహెచ్‌సీ సందర్శన.",
  "dueDate": "2026-12-05",
  "status": "pending"
}
```
- **Validation Rules:**
  - Household must belong to worker's village (otherwise `404`).
  - Beneficiary must belong to specified household (otherwise `400`).
  - Source visit must belong to specified household and authenticated worker (otherwise `400`).
- **Response (201 Created)**

#### PATCH `/api/v1/follow-ups/:id`
Update status, due date, description, or title.
- **Request Body:**
```json
{
  "status": "completed",
  "description": "Updated follow-up notes."
}
```
- **Completion Timestamp Transition Rules:**
  - When status changes to `completed`, `completedAt` is automatically set to current timestamp.
  - When status is changed away from `completed` (reopened), `completedAt` is cleared to `null`.
  - Updating other worker's tasks is strictly rejected with `404 Not Found`.
- **Response (200 OK)**

---

### 3.5 Conversational Orchestrator

The central intelligence and routing layer of VoiceSakhi. It accepts a transcribed request from an ASHA worker, determines the intended action, validates parameters via Zod, and routes the request to existing domain services with strict multi-tenant village isolation and explicit write-confirmation protection.

#### POST `/api/v1/orchestrator/process`
Execute an end-to-end conversational request, returning either structured query data, a draft for explicit worker confirmation, or the verified persisted record.

- **Auth:** Required (`Bearer <token>`)
- **Request Body:**
```json
{
  "text": "Log a visit for household HH-01 with summary Immunization checkup",
  "language": "te",
  "confirmed": false,
  "context": {
    "currentHouseholdId": "d0000001-0000-0000-0000-000000000001"
  }
}
```
- **Fields:**
  - `text` (string, required): 1 to 2000 characters. Transcribed speech text in Telugu, English, or mixed Telugu-English.
  - `language` (string, optional): One of `'te'`, `'en'`, `'te-en'`. Defaults to worker's preferred language or `'te'`.
  - `confirmed` (boolean, optional): Defaults to `false`. Explicit confirmation flag for write operations.
  - `context` (object, optional): Session context containing `currentHouseholdId`, `currentBeneficiaryId`, or `activeScreen`.

- **Confirmation Policy Enforcement:**
  - **Draft Mode (`confirmed: false`):** For all write operations (`CREATE_VISIT`, `CREATE_FOLLOW_UP`, `CREATE_HOUSEHOLD`, `REGISTER_BENEFICIARY`, `UPDATE_HOUSEHOLD`, `UPDATE_FOLLOW_UP`, `COMPLETE_FOLLOW_UP`), the orchestrator performs validation, code candidate normalization, landmark matching, date parsing, and database-grounded entity resolution within the authenticated worker's village, but executes **zero database modifications**. It returns `status: "draft"` alongside an explicit confirmation draft and action plan.
  - **Commit Mode (`confirmed: true`):** The orchestrator validates the intent and parameters, invokes the respective domain service, persists the record (and any co-scheduled follow-up), and returns `status: "success"` with the persisted data.
  - **Read Operations (`RETRIEVE_*`):** Executed immediately without confirmation.

- **V2 Entity Resolution & Code-Mixed Understanding:**
  - **Code Normalization:** Normalizes spoken English/Telugu multi-token codes (e.g. `HH Verify 001` -> `HH-VERIFY-001`).
  - **Landmark Resolution:** Spoken landmarks (e.g. `water tank దగ్గర`, `స్కూల్ పక్కన`) resolve households when unique within the worker's village, or prompt for clarification when ambiguous.
  - **Beneficiary Disambiguation:** Beneficiaries mentioned by name (e.g. `Radha`) are resolved against beneficiaries registered in the target household.
  - **Date Parsing:** Spoken dates in English or Telugu (e.g. `December 2న`, `రేపు`, `వచ్చే వారం`) parse to ISO timestamps.
  - **Co-scheduled Follow-ups:** Spoken visit requests mentioning a subsequent checkup (e.g. `next checkup December 2న ఉంది`) automatically schedule a linked follow-up task upon confirmation.

- **Response (200 OK) — Unconfirmed Draft:**
```json
{
  "status": "success",
  "data": {
    "status": "draft",
    "intent": "CREATE_VISIT",
    "message": "Visit logged for household HH-01. Please review and confirm to save.",
    "data": {
      "householdCode": "HH-01",
      "summary": "Immunization checkup",
      "visitDate": "2026-11-29T14:40:00.000Z"
    },
    "actionPlan": {
      "intent": "CREATE_VISIT",
      "entity": "visit",
      "action": "create",
      "requiresConfirmation": true,
      "confirmed": false,
      "missingFields": [],
      "targetService": "visit_service"
    },
    "voiceResponse": {
      "en": "Visit logged for household HH-01. Please review and confirm to save.",
      "te": "ఇంటి నంబరు HH-01 సందర్శన వివరాలు నమోదయ్యాయి. దయచేసి సమీక్షించి నిర్ధారించండి."
    }
  }
}
```

- **Response (200 OK) — Confirmed Persistence:**
```json
{
  "status": "success",
  "data": {
    "status": "success",
    "intent": "CREATE_VISIT",
    "message": "Visit successfully recorded.",
    "data": {
      "id": "f0000001-0000-0000-0000-000000000001",
      "householdId": "d0000001-0000-0000-0000-000000000001",
      "summary": "Immunization checkup",
      "visitDate": "2026-11-29T14:40:00.000Z"
    },
    "actionPlan": {
      "intent": "CREATE_VISIT",
      "entity": "visit",
      "action": "create",
      "requiresConfirmation": true,
      "confirmed": true,
      "missingFields": [],
      "targetService": "visit_service"
    },
    "voiceResponse": {
      "en": "Visit successfully recorded.",
      "te": "సందర్శన విజయవంతంగా భద్రపరచబడింది."
    }
  }
}
```

- **Response (200 OK) — Clarification Needed:**
```json
{
  "status": "success",
  "data": {
    "status": "clarification_needed",
    "intent": "CREATE_HOUSEHOLD",
    "message": "What is the address or landmark for the new household?",
    "data": null,
    "actionPlan": {
      "intent": "CREATE_HOUSEHOLD",
      "entity": "household",
      "action": "create",
      "requiresConfirmation": true,
      "confirmed": false,
      "missingFields": ["address"],
      "targetService": "household_service"
    },
    "clarificationQuestion": "What is the address or landmark for the new household?",
    "voiceResponse": {
      "en": "What is the address or landmark for the new household?",
      "te": "కొత్త ఇంటి చిరునామా లేదా ల్యాండ్‌మార్క్ ఏమిటి?"
    }
  }
}
```

- **Response (200 OK) — Unsupported / Out-of-Scope (Clinical or Non-Fieldwork):**
```json
{
  "status": "success",
  "data": {
    "status": "unsupported",
    "intent": "UNSUPPORTED",
    "message": "Clinical diagnosis and prescription are outside VoiceSakhi's scope. Please consult a Medical Officer.",
    "data": null,
    "actionPlan": {
      "intent": "UNSUPPORTED",
      "entity": "general",
      "action": "unsupported",
      "requiresConfirmation": false,
      "confirmed": false,
      "missingFields": [],
      "targetService": "none"
    },
    "voiceResponse": {
      "en": "Clinical diagnosis and prescription are outside VoiceSakhi's scope. Please consult a Medical Officer.",
      "te": "వైద్య నిర్ధారణ లేదా మందుల సిఫార్సు వాయిస్‌సఖి పరిధిలో లేదు. దయచేసి వైద్యాధికారిని సంప్రదించండి."
    }
  }
}
```

#### POST `/api/v1/orchestrator/classify`
Classify a worker's transcribed speech into a structured intent and extract parameters without executing actions or querying the database.

- **Auth:** Required (`Bearer <token>`)
- **Request Body:**
```json
{
  "text": "What are my pending follow-ups for this week?",
  "language": "en"
}
```
- **Response (200 OK):**
```json
{
  "status": "success",
  "data": {
    "intent": "RETRIEVE_PENDING_FOLLOW_UPS",
    "entity": "follow_up",
    "action": "retrieve",
    "extractedParameters": {
      "rawText": "What are my pending follow-ups for this week?",
      "status": "pending"
    },
    "confidence": 0.95,
    "missingFields": [],
    "requiresConfirmation": false,
    "clarificationQuestion": null
  }
}
```

---

### 3.6 Speech-to-Text (Sarvam Saaras v4)

Official integration with Sarvam Saaras v4 (`POST https://api.sarvam.ai/speech-to-text`) for voice transcription supporting Telugu, English, and natural code-mixed Telugu-English speech.

#### POST `/api/v1/speech/transcribe`
Transcribe an uploaded audio recording without executing database mutations.

- **Auth:** Required (`Bearer <token>`)
- **Content-Type:** `multipart/form-data`
- **Request Fields:**
  - `file` (binary audio file, required): Max 10MB, up to 30s synchronous duration. Supported formats: WAV, MP3, WebM, OGG, M4A, AAC, FLAC, AMR.
  - `language` (string, optional): One of `'auto'`, `'te-IN'`, `'en-IN'`. Defaults to `'auto'` (`unknown` in Sarvam).
  - `mode` (string, optional): One of `'codemix'`, `'transcribe'`. Defaults to `'codemix'`.
  - `keyterms` (string or array, optional): Specific vocabulary or medical terminology.

- **Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "transcript": "Lakshmi garu intiki visit chesanu. Pregnancy checkup follow-up next week undi.",
    "languageCode": "te-IN",
    "languageProbability": 0.98,
    "requestId": "20261129_95cf998a-51b2-4416-bddc-c29e7671553d",
    "provider": "sarvam",
    "model": "saaras:v4",
    "mode": "codemix"
  }
}
```

- **Error Responses:**
  - `400 Bad Request`:
    - `MISSING_AUDIO_FILE`: No file uploaded in the `file` multipart field.
    - `EMPTY_AUDIO_FILE`: Uploaded audio file has 0 bytes.
    - `AUDIO_TOO_LARGE`: Audio exceeds 10MB limit.
    - `UNSUPPORTED_AUDIO_FORMAT`: Unrecognized or unsupported audio MIME type.
    - `INVALID_PARAMETERS`: Unrecognized language or mode parameter.
    - `INVALID_AUDIO_INPUT`: Upstream Sarvam rejection (e.g. duration > 30s).
  - `401 Unauthorized`: Missing or invalid Bearer token.
  - `403 Forbidden`: `SARVAM_AUTH_FAILED` — Invalid or expired Sarvam API key.
  - `429 Too Many Requests`: `RATE_LIMIT_EXCEEDED` — Sarvam rate limit reached.
  - `503 Service Unavailable`:
    - `SARVAM_NOT_CONFIGURED`: Missing `SARVAM_API_KEY` on backend.
    - `SARVAM_UPSTREAM_ERROR`: Sarvam service downtime.
    - `NETWORK_ERROR`: Connection failure to Sarvam API.
  - `504 Gateway Timeout`: `GATEWAY_TIMEOUT` — Request exceeded 30s timeout.


