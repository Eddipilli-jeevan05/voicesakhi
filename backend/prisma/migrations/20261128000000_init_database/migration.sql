-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "follow_up_status" AS ENUM ('pending', 'in_progress', 'completed', 'cancelled');

-- CreateTable
CREATE TABLE "phcs" (
    "id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "code" VARCHAR(50),
    "address" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "phcs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "villages" (
    "id" UUID NOT NULL,
    "phc_id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "villages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workers" (
    "id" UUID NOT NULL,
    "auth_user_id" UUID,
    "village_id" UUID NOT NULL,
    "full_name" VARCHAR(255) NOT NULL,
    "phone" VARCHAR(20),
    "preferred_language" VARCHAR(10) NOT NULL DEFAULT 'te',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "workers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "households" (
    "id" UUID NOT NULL,
    "village_id" UUID NOT NULL,
    "household_code" VARCHAR(50),
    "address" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "households_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beneficiaries" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "full_name" VARCHAR(255) NOT NULL,
    "date_of_birth" DATE,
    "gender" VARCHAR(20),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "beneficiaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visits" (
    "id" UUID NOT NULL,
    "worker_id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "visit_date" TIMESTAMPTZ(6) NOT NULL,
    "language" VARCHAR(10) NOT NULL,
    "summary" TEXT NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visit_beneficiaries" (
    "visit_id" UUID NOT NULL,
    "beneficiary_id" UUID NOT NULL,

    CONSTRAINT "visit_beneficiaries_pkey" PRIMARY KEY ("visit_id","beneficiary_id")
);

-- CreateTable
CREATE TABLE "follow_ups" (
    "id" UUID NOT NULL,
    "worker_id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "beneficiary_id" UUID,
    "source_visit_id" UUID,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "due_date" DATE,
    "status" "follow_up_status" NOT NULL DEFAULT 'pending',
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "follow_ups_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "villages_phc_id_name_key" ON "villages"("phc_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "workers_auth_user_id_key" ON "workers"("auth_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "workers_village_id_key" ON "workers"("village_id");

-- CreateIndex
CREATE INDEX "households_village_id_idx" ON "households"("village_id");

-- CreateIndex
CREATE INDEX "beneficiaries_household_id_idx" ON "beneficiaries"("household_id");

-- CreateIndex
CREATE UNIQUE INDEX "beneficiaries_id_household_id_key" ON "beneficiaries"("id", "household_id");

-- CreateIndex
CREATE INDEX "visits_worker_id_idx" ON "visits"("worker_id");

-- CreateIndex
CREATE INDEX "visits_household_id_idx" ON "visits"("household_id");

-- CreateIndex
CREATE UNIQUE INDEX "visits_id_household_id_key" ON "visits"("id", "household_id");

-- CreateIndex
CREATE INDEX "follow_ups_worker_id_idx" ON "follow_ups"("worker_id");

-- CreateIndex
CREATE INDEX "follow_ups_household_id_idx" ON "follow_ups"("household_id");

-- CreateIndex
CREATE INDEX "follow_ups_status_idx" ON "follow_ups"("status");

-- AddForeignKey
ALTER TABLE "villages" ADD CONSTRAINT "villages_phc_id_fkey" FOREIGN KEY ("phc_id") REFERENCES "phcs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workers" ADD CONSTRAINT "workers_village_id_fkey" FOREIGN KEY ("village_id") REFERENCES "villages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "households" ADD CONSTRAINT "households_village_id_fkey" FOREIGN KEY ("village_id") REFERENCES "villages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beneficiaries" ADD CONSTRAINT "beneficiaries_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_beneficiaries" ADD CONSTRAINT "visit_beneficiaries_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "visits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_beneficiaries" ADD CONSTRAINT "visit_beneficiaries_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiaries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_source_visit_id_fkey" FOREIGN KEY ("source_visit_id") REFERENCES "visits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ============================================================================
-- Cross-Household Referential Integrity Triggers
-- ============================================================================

-- 1. Ensure visit_beneficiaries belongs to the visit's household
CREATE OR REPLACE FUNCTION check_visit_beneficiary_household()
RETURNS TRIGGER AS $$
DECLARE
    v_household_id UUID;
    b_household_id UUID;
BEGIN
    SELECT household_id INTO v_household_id FROM visits WHERE id = NEW.visit_id;
    SELECT household_id INTO b_household_id FROM beneficiaries WHERE id = NEW.beneficiary_id;

    IF v_household_id IS NULL OR b_household_id IS NULL OR v_household_id != b_household_id THEN
        RAISE EXCEPTION 'Constraint Violation: Beneficiary % (household %) and Visit % (household %) must belong to the same household',
            NEW.beneficiary_id, b_household_id, NEW.visit_id, v_household_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_check_visit_beneficiary_household ON "visit_beneficiaries";
CREATE TRIGGER trg_check_visit_beneficiary_household
BEFORE INSERT OR UPDATE ON "visit_beneficiaries"
FOR EACH ROW EXECUTE FUNCTION check_visit_beneficiary_household();

-- 2. Ensure follow_ups beneficiary and source_visit belong to the follow-up's household
CREATE OR REPLACE FUNCTION check_follow_up_household()
RETURNS TRIGGER AS $$
DECLARE
    b_household_id UUID;
    v_household_id UUID;
BEGIN
    IF NEW.beneficiary_id IS NOT NULL THEN
        SELECT household_id INTO b_household_id FROM beneficiaries WHERE id = NEW.beneficiary_id;
        IF b_household_id IS NULL OR b_household_id != NEW.household_id THEN
            RAISE EXCEPTION 'Constraint Violation: Follow-up beneficiary % (household %) does not match follow-up household %',
                NEW.beneficiary_id, b_household_id, NEW.household_id;
        END IF;
    END IF;

    IF NEW.source_visit_id IS NOT NULL THEN
        SELECT household_id INTO v_household_id FROM visits WHERE id = NEW.source_visit_id;
        IF v_household_id IS NULL OR v_household_id != NEW.household_id THEN
            RAISE EXCEPTION 'Constraint Violation: Follow-up source visit % (household %) does not match follow-up household %',
                NEW.source_visit_id, v_household_id, NEW.household_id;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_check_follow_up_household ON "follow_ups";
CREATE TRIGGER trg_check_follow_up_household
BEFORE INSERT OR UPDATE ON "follow_ups"
FOR EACH ROW EXECUTE FUNCTION check_follow_up_household();
