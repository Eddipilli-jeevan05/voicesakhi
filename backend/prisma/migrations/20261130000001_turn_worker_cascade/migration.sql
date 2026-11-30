-- DropForeignKey
ALTER TABLE "conversation_turns" DROP CONSTRAINT "conversation_turns_worker_id_fkey";

-- AddForeignKey
ALTER TABLE "conversation_turns" ADD CONSTRAINT "conversation_turns_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
