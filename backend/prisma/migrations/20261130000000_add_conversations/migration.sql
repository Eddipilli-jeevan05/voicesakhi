-- CreateTable
CREATE TABLE "conversations" (
    "id" UUID NOT NULL,
    "worker_id" UUID NOT NULL,
    "title" VARCHAR(255),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversation_turns" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "worker_id" UUID NOT NULL,
    "turn_index" INTEGER NOT NULL,
    "user_transcript" TEXT NOT NULL,
    "detected_intent" VARCHAR(100),
    "resolved_household_id" UUID,
    "resolved_beneficiary_id" UUID,
    "system_response" TEXT,
    "execution_status" VARCHAR(50),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversation_turns_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "conversations_worker_id_is_active_idx" ON "conversations"("worker_id", "is_active");

-- CreateIndex
CREATE INDEX "conversation_turns_conversation_id_turn_index_idx" ON "conversation_turns"("conversation_id", "turn_index");

-- CreateIndex
CREATE INDEX "conversation_turns_worker_id_idx" ON "conversation_turns"("worker_id");

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_turns" ADD CONSTRAINT "conversation_turns_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_turns" ADD CONSTRAINT "conversation_turns_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_turns" ADD CONSTRAINT "conversation_turns_resolved_household_id_fkey" FOREIGN KEY ("resolved_household_id") REFERENCES "households"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_turns" ADD CONSTRAINT "conversation_turns_resolved_beneficiary_id_fkey" FOREIGN KEY ("resolved_beneficiary_id") REFERENCES "beneficiaries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
