# Database Schema

**Status:** Implemented (Prisma Schema, SQL Migration, Idempotent Seed, and Verification Suite created). Live migration pending Supabase credentials.

---

## 1. Entity-Relationship Overview

The hierarchy enforces:
```
PHC (1) ──< (N) Village (1) ── (1) Worker
                   │
                   └──< (N) Household (1) ──< (N) Beneficiary
                                 │                      │
                                 ├──< (N) Visit ────────┤ (via visit_beneficiaries)
                                 │          │
                                 └──< (N) FollowUp ─────┘
```

### Mermaid ER Diagram

```mermaid
erDiagram
    PHC ||--o{ VILLAGE : "contains"
    VILLAGE ||--|| WORKER : "assigned (1-to-1)"
    VILLAGE ||--o{ HOUSEHOLD : "contains"
    HOUSEHOLD ||--o{ BENEFICIARY : "contains"
    WORKER ||--o{ VISIT : "conducts"
    HOUSEHOLD ||--o{ VISIT : "receives"
    VISIT ||--o{ VISIT_BENEFICIARY : "associates"
    BENEFICIARY ||--o{ VISIT_BENEFICIARY : "participates"
    WORKER ||--o{ FOLLOW_UP : "manages"
    HOUSEHOLD ||--o{ FOLLOW_UP : "targets"
    BENEFICIARY ||--o{ FOLLOW_UP : "concerns"
    VISIT ||--o{ FOLLOW_UP : "originates"

    PHC {
        uuid id PK
        varchar name
        varchar code
        text address
        timestamptz created_at
        timestamptz updated_at
    }

    VILLAGE {
        uuid id PK
        uuid phc_id FK
        varchar name
        timestamptz created_at
        timestamptz updated_at
    }

    WORKER {
        uuid id PK
        uuid auth_user_id UK
        uuid village_id FK,UK
        varchar full_name
        varchar phone
        varchar preferred_language
        timestamptz created_at
        timestamptz updated_at
    }

    HOUSEHOLD {
        uuid id PK
        uuid village_id FK
        varchar household_code
        text address
        timestamptz created_at
        timestamptz updated_at
    }

    BENEFICIARY {
        uuid id PK
        uuid household_id FK
        varchar full_name
        date date_of_birth
        varchar gender
        timestamptz created_at
        timestamptz updated_at
    }

    VISIT {
        uuid id PK
        uuid worker_id FK
        uuid household_id FK
        timestamptz visit_date
        varchar language
        text summary
        text notes
        timestamptz created_at
        timestamptz updated_at
    }

    VISIT_BENEFICIARY {
        uuid visit_id PK,FK
        uuid beneficiary_id PK,FK
    }

    FOLLOW_UP {
        uuid id PK
        uuid worker_id FK
        uuid household_id FK
        uuid beneficiary_id FK
        uuid source_visit_id FK
        varchar title
        text description
        date due_date
        follow_up_status status
        timestamptz completed_at
        timestamptz created_at
        timestamptz updated_at
    }
```

---

## 2. Table Specifications

### 1. `phcs`
- `id` (UUID, PK): Unique identifier.
- `name` (VARCHAR(255), NOT NULL): Official name of Primary Health Centre.
- `code` (VARCHAR(50), NULL): Administrative facility code.
- `address` (TEXT, NULL): Physical location of PHC.
- `created_at` (TIMESTAMPTZ(6), NOT NULL): Record creation time.
- `updated_at` (TIMESTAMPTZ(6), NOT NULL): Record update time.

### 2. `villages`
- `id` (UUID, PK): Unique identifier.
- `phc_id` (UUID, FK -> `phcs.id`, NOT NULL): Parent PHC.
- `name` (VARCHAR(255), NOT NULL): Village / habitation name.
- `created_at`, `updated_at` (TIMESTAMPTZ(6), NOT NULL).
- **Constraints**: `UNIQUE (phc_id, name)`.

### 3. `workers`
- `id` (UUID, PK): Unique identifier.
- `auth_user_id` (UUID, UNIQUE, NULL): Linked to Supabase Auth user.
- `village_id` (UUID, UNIQUE, FK -> `villages.id`, NOT NULL): Exactly one village assigned.
- `full_name` (VARCHAR(255), NOT NULL): ASHA worker name.
- `phone` (VARCHAR(20), NULL): Contact telephone.
- `preferred_language` (VARCHAR(10), NOT NULL, DEFAULT `'te'`): Preferred interface/speech language.
- `created_at`, `updated_at` (TIMESTAMPTZ(6), NOT NULL).
- **Architecture Note**: No redundant `phc_id`; derived via `village.phc_id`.

### 4. `households`
- `id` (UUID, PK): Unique identifier.
- `village_id` (UUID, FK -> `villages.id`, NOT NULL): Village location.
- `household_code` (VARCHAR(50), NULL): Local survey / census identifier.
- `address` (TEXT, NULL): Physical house location or landmark.
- `created_at`, `updated_at` (TIMESTAMPTZ(6), NOT NULL).
- **Indexes**: `INDEX (village_id)`.

### 5. `beneficiaries`
- `id` (UUID, PK): Unique identifier.
- `household_id` (UUID, FK -> `households.id`, NOT NULL): Associated household.
- `full_name` (VARCHAR(255), NOT NULL): Beneficiary name.
- `date_of_birth` (DATE, NULL): Birthdate.
- `gender` (VARCHAR(20), NULL): Gender identifier.
- `created_at`, `updated_at` (TIMESTAMPTZ(6), NOT NULL).
- **Constraints**: `UNIQUE (id, household_id)`.
- **Indexes**: `INDEX (household_id)`.

### 6. `visits`
- `id` (UUID, PK): Unique identifier.
- `worker_id` (UUID, FK -> `workers.id`, NOT NULL): Worker conducting visit.
- `household_id` (UUID, FK -> `households.id`, NOT NULL): Household visited.
- `visit_date` (TIMESTAMPTZ(6), NOT NULL): Actual date and time of visit.
- `language` (VARCHAR(10), NOT NULL): Spoken language used (`te`, `en`, `te-en`).
- `summary` (TEXT, NOT NULL): Confirmed structured visit documentation.
- `notes` (TEXT, NULL): Observations or reminders.
- `created_at`, `updated_at` (TIMESTAMPTZ(6), NOT NULL).
- **Constraints**: `UNIQUE (id, household_id)`.
- **Indexes**: `INDEX (worker_id)`, `INDEX (household_id)`.

### 7. `visit_beneficiaries`
- `visit_id` (UUID, FK -> `visits.id`, NOT NULL).
- `beneficiary_id` (UUID, FK -> `beneficiaries.id`, NOT NULL).
- **Primary Key**: Composite `PRIMARY KEY (visit_id, beneficiary_id)`.
- **Integrity**: Enforced by trigger `trg_check_visit_beneficiary_household` verifying beneficiary belongs to visit household.

### 8. `follow_ups`
- `id` (UUID, PK): Unique identifier.
- `worker_id` (UUID, FK -> `workers.id`, NOT NULL): ASHA worker owning the task.
- `household_id` (UUID, FK -> `households.id`, NOT NULL): Target household.
- `beneficiary_id` (UUID, FK -> `beneficiaries.id`, NULL): Optional individual beneficiary.
- `source_visit_id` (UUID, FK -> `visits.id`, NULL): Originating field visit.
- `title` (VARCHAR(255), NOT NULL): Action summary.
- `description` (TEXT, NULL): Detailed instructions or clinical reminder context.
- `due_date` (DATE, NULL): Target completion date.
- `status` (`follow_up_status`, NOT NULL, DEFAULT `'pending'`): `pending | in_progress | completed | cancelled`.
- `completed_at` (TIMESTAMPTZ(6), NULL): Timestamp of resolution.
- `created_at`, `updated_at` (TIMESTAMPTZ(6), NOT NULL).
- **Integrity**: Enforced by trigger `trg_check_follow_up_household` ensuring beneficiary and source visit match household.
- **Indexes**: `INDEX (worker_id)`, `INDEX (household_id)`, `INDEX (status)`.

---

## 3. Worker-Village Assignment Integrity

- A worker has a required `village_id` with a `UNIQUE` constraint (`workers_village_id_key`).
- A village has at most one worker due to this `UNIQUE` constraint on foreign key `village_id`.
- A worker belongs to exactly one village.
- Consequently, a 1-to-1 relationship is strictly enforced by the database engine.
- A worker's PHC is uniquely resolved by traversing `worker.village.phc`.
