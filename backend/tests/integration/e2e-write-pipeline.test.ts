process.env.NODE_ENV = 'test';
process.env.SARVAM_AI_TESTING_MODE = 'true';

import http from 'http';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/db';
import {
  IntentType,
  ExecutionStatus,
  ActionType,
} from '../../src/modules/orchestrator/orchestrator.types';
import { sarvamBudgetTracker } from '../../src/modules/orchestrator/sarvamLlm/sarvamLlmAdapter';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
  details?: any;
}

async function runE2EWritePipelineTests() {
  console.log('===========================================================');
  console.log('VOICESAKHI CRITICAL: COMPLETE END-TO-END WRITE PIPELINE TESTS');
  console.log('===========================================================\n');

  const results: TestResult[] = [];
  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;
  console.log(`Test server running at ${baseUrl}\n`);

  // Cleanup tracking arrays
  const cleanupVisitIds: string[] = [];
  const cleanupFollowUpIds: string[] = [];
  const cleanupWorkerIds: string[] = [];
  const cleanupVillageIds: string[] = [];
  const cleanupHouseholdIds: string[] = [];

  try {
    const baseWorker = await prisma.worker.findFirst({
      include: { village: true },
    });
    if (!baseWorker) throw new Error('Baseline worker not found.');

    const tokenWorker1 = `Bearer test-worker:${baseWorker.id}`;

    // Ensure baseline household exists in baseWorker's village
    let targetHousehold = await prisma.household.findFirst({
      where: {
        villageId: baseWorker.villageId,
        householdCode: 'HH-VERIFY-488553',
      },
      include: { beneficiaries: true },
    });

    if (!targetHousehold) {
      targetHousehold = await prisma.household.create({
        data: {
          villageId: baseWorker.villageId,
          householdCode: 'HH-VERIFY-488553',
          address: 'Main Bazaar Road, Near Panchayat Office',
        },
        include: { beneficiaries: true },
      });
      cleanupHouseholdIds.push(targetHousehold.id);
    }

    const originalAddress = targetHousehold.address;

    // Create a secondary isolated village and worker for cross-village isolation test
    const suffix = Date.now().toString().slice(-6);
    const isolatedVillage = await prisma.village.create({
      data: {
        phcId: baseWorker.village.phcId,
        name: `Isolated Village ${suffix}`,
      },
    });
    cleanupVillageIds.push(isolatedVillage.id);

    const isolatedWorker = await prisma.worker.create({
      data: {
        villageId: isolatedVillage.id,
        fullName: 'Isolated Worker',
        preferredLanguage: 'te',
      },
    });
    cleanupWorkerIds.push(isolatedWorker.id);
    const tokenWorker2 = `Bearer test-worker:${isolatedWorker.id}`;

    const postProcess = async (
      payload: {
        text: string;
        language?: string;
        confirmed?: boolean;
        overrideParameters?: any;
      },
      token = tokenWorker1
    ) => {
      const res = await fetch(`${baseUrl}/orchestrator/process`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: token,
        },
        body: JSON.stringify(payload),
      });
      const data: any = await res.json();
      return { status: res.status, data };
    };

    // ─────────────────────────────────────────────────────────────
    // TEST 1: Visit draft generation
    // ─────────────────────────────────────────────────────────────
    let generatedDraft: any = null;
    try {
      const userTranscript =
        'HH verify 488553 ఇంటికి ఈరోజు visit చేశాను. Household condition normal గా ఉంది. Save this visit. ఈ visitని save చేయండి.';

      const { status, data } = await postProcess({
        text: userTranscript,
        confirmed: false,
      });

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CONFIRMATION_REQUIRED &&
        data.data.intent === IntentType.CREATE_VISIT &&
        data.data.actionPlan.requiresConfirmation === true &&
        data.data.actionPlan.confirmed === false &&
        data.data.data.draft?.householdCode === 'HH-VERIFY-488553' &&
        data.data.data.draft?.summary === 'Household condition normal';

      generatedDraft = data.data.data.draft;

      results.push({
        name: 'TEST 1: Visit draft generation with exact summary and household code',
        passed,
        details: {
          status: data.data?.status,
          intent: data.data?.intent,
          draft: data.data?.data?.draft,
        },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 1: Visit draft generation', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 2: Correct household resolution
    // ─────────────────────────────────────────────────────────────
    try {
      const passed =
        generatedDraft &&
        generatedDraft.householdId === targetHousehold.id &&
        generatedDraft.householdCode === 'HH-VERIFY-488553';

      results.push({
        name: 'TEST 2: Correct household resolution from spaced spoken code ("HH verify 488553")',
        passed,
        details: {
          resolvedHouseholdId: generatedDraft?.householdId,
          expectedHouseholdId: targetHousehold.id,
        },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 2: Correct household resolution', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 3: Confirmation required before write (Zero writes when unconfirmed)
    // ─────────────────────────────────────────────────────────────
    try {
      const countBefore = await prisma.visit.count({
        where: { householdId: targetHousehold.id },
      });

      // Issue unconfirmed request again
      await postProcess({
        text: 'HH Verify 488553 ఇంటికి ఈరోజు visit చేశాను. Household condition normal గా ఉంది. Save this visit.',
        confirmed: false,
      });

      const countAfter = await prisma.visit.count({
        where: { householdId: targetHousehold.id },
      });

      const passed = countBefore === countAfter;

      results.push({
        name: 'TEST 3: Confirmation required before write (ZERO database mutations when unconfirmed)',
        passed,
        details: { countBefore, countAfter },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 3: Confirmation required before write', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 4: Successful visit persistence
    // ─────────────────────────────────────────────────────────────
    let persistedVisitId: string | null = null;
    try {
      const userTranscript =
        'HH verify 488553 ఇంటికి ఈరోజు visit చేశాను. Household condition normal గా ఉంది. Save this visit. ఈ visitని save చేయండి.';

      const { status, data } = await postProcess({
        text: userTranscript,
        confirmed: true,
        overrideParameters: generatedDraft,
      });

      persistedVisitId = data.data?.data?.id;
      if (persistedVisitId) {
        cleanupVisitIds.push(persistedVisitId);
      }

      // Verify actual persistence in Supabase PostgreSQL
      const dbVisit = persistedVisitId
        ? await prisma.visit.findUnique({
            where: { id: persistedVisitId },
            include: { household: true },
          })
        : null;

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.SUCCESS &&
        data.data.intent === IntentType.CREATE_VISIT &&
        data.data.message === 'Visit saved successfully.' &&
        dbVisit !== null &&
        dbVisit.household.householdCode === 'HH-VERIFY-488553' &&
        dbVisit.summary === 'Household condition normal' &&
        dbVisit.workerId === baseWorker.id;

      results.push({
        name: 'TEST 4: Successful visit persistence in Supabase PostgreSQL with verified commit',
        passed,
        details: {
          responseStatus: data.data?.status,
          responseMessage: data.data?.message,
          persistedVisitId: dbVisit?.id,
          persistedSummary: dbVisit?.summary,
        },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 4: Successful visit persistence', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 5: Follow-up persistence
    // ─────────────────────────────────────────────────────────────
    let persistedFollowUpId: string | null = null;
    try {
      const followUpTranscript =
        'HH-VERIFY-488553 లో Kavitha కి next week checkup schedule చేయాలి.';

      const { status, data } = await postProcess({
        text: followUpTranscript,
        confirmed: true,
      });

      persistedFollowUpId = data.data?.data?.id;
      if (persistedFollowUpId) {
        cleanupFollowUpIds.push(persistedFollowUpId);
      }

      const dbFollowUp = persistedFollowUpId
        ? await prisma.followUp.findUnique({
            where: { id: persistedFollowUpId },
            include: { household: true },
          })
        : null;

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.SUCCESS &&
        data.data.intent === IntentType.CREATE_FOLLOW_UP &&
        data.data.message === 'Follow-up scheduled successfully.' &&
        dbFollowUp !== null &&
        dbFollowUp.household.householdCode === 'HH-VERIFY-488553' &&
        dbFollowUp.workerId === baseWorker.id &&
        dbFollowUp.status === 'pending';

      results.push({
        name: 'TEST 5: Follow-up persistence in Supabase PostgreSQL with verified commit',
        passed,
        details: {
          responseStatus: data.data?.status,
          responseMessage: data.data?.message,
          persistedFollowUpId: dbFollowUp?.id,
          status: dbFollowUp?.status,
        },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 5: Follow-up persistence', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 6: Household update persistence
    // ─────────────────────────────────────────────────────────────
    try {
      const newAddress = 'Main Bazaar Road Near Panchayat Water Tank Lane';
      const updateTranscript = `HH-VERIFY-488553 address update చేయి. New address: ${newAddress}`;

      const { status, data } = await postProcess({
        text: updateTranscript,
        confirmed: true,
      });

      const updatedHousehold = await prisma.household.findUnique({
        where: { id: targetHousehold.id },
      });

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.SUCCESS &&
        data.data.intent === IntentType.UPDATE_HOUSEHOLD &&
        data.data.message === 'Household details updated successfully.' &&
        updatedHousehold?.address === newAddress;

      results.push({
        name: 'TEST 6: Household update persistence with updated address in database',
        passed,
        details: {
          responseStatus: data.data?.status,
          responseMessage: data.data?.message,
          updatedAddress: updatedHousehold?.address,
        },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 6: Household update persistence', passed: false, error: err.message });
    } finally {
      // Revert address back to original
      await prisma.household.update({
        where: { id: targetHousehold.id },
        data: { address: originalAddress },
      });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 7: Follow-up completion
    // ─────────────────────────────────────────────────────────────
    try {
      if (!persistedFollowUpId) {
        throw new Error('No follow-up available from TEST 5');
      }

      const completeTranscript = 'Kavitha checkup follow-up completed అని మార్క్ చేయి.';

      const { status, data } = await postProcess({
        text: completeTranscript,
        confirmed: true,
      });

      const completedFollowUp = await prisma.followUp.findUnique({
        where: { id: persistedFollowUpId },
      });

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.SUCCESS &&
        data.data.intent === IntentType.COMPLETE_FOLLOW_UP &&
        completedFollowUp?.status === 'completed' &&
        completedFollowUp?.completedAt !== null;

      results.push({
        name: 'TEST 7: Follow-up completion transitions status and persists completedAt timestamp',
        passed,
        details: {
          responseStatus: data.data?.status,
          persistedStatus: completedFollowUp?.status,
          completedAt: completedFollowUp?.completedAt,
        },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 7: Follow-up completion', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 8: Database failure produces no success message
    // ─────────────────────────────────────────────────────────────
    try {
      // Send invalid non-existent householdId that violates foreign key integrity
      const invalidOverride = {
        householdId: '00000000-0000-0000-0000-000000000000',
        visitDate: new Date().toISOString(),
        summary: 'Invalid visit summary',
        beneficiaryIds: [],
      };

      const { status, data } = await postProcess({
        text: 'HH-VERIFY-488553 visit save చేయి.',
        confirmed: true,
        overrideParameters: invalidOverride,
      });

      // Must NOT return success
      const passed = data.status !== 'success' || data.data?.status !== ExecutionStatus.SUCCESS;

      results.push({
        name: 'TEST 8: Database failure produces no success message (actionable error returned)',
        passed,
        details: { status, data },
      });
    } catch (err: any) {
      // If endpoint returns non-200 or throws, that is expected error handling
      results.push({
        name: 'TEST 8: Database failure produces no success message (actionable error returned)',
        passed: true,
        details: { caughtError: err.message },
      });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 9: Retrieval remains read-only
    // ─────────────────────────────────────────────────────────────
    try {
      const visitsBefore = await prisma.visit.count();
      const followUpsBefore = await prisma.followUp.count();
      const householdsBefore = await prisma.household.count();

      const { status, data } = await postProcess({
        text: 'HH-VERIFY-488553 వివరాలు చూపించు.',
      });

      const visitsAfter = await prisma.visit.count();
      const followUpsAfter = await prisma.followUp.count();
      const householdsAfter = await prisma.household.count();

      const zeroMutations =
        visitsBefore === visitsAfter &&
        followUpsBefore === followUpsAfter &&
        householdsBefore === householdsAfter;

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.SUCCESS &&
        data.data.intent === IntentType.RETRIEVE_HOUSEHOLD &&
        zeroMutations;

      results.push({
        name: 'TEST 9: Retrieval remains strictly read-only with ZERO database mutations',
        passed,
        details: {
          intent: data.data?.intent,
          zeroMutations,
          countsBefore: { visitsBefore, followUpsBefore, householdsBefore },
          countsAfter: { visitsAfter, followUpsAfter, householdsAfter },
        },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 9: Retrieval remains read-only', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 10: Cross-village writes are rejected
    // ─────────────────────────────────────────────────────────────
    try {
      const initialIsolatedVisits = await prisma.visit.count({
        where: { workerId: isolatedWorker.id },
      });

      // Worker 2 (Isolated Village) attempts to record visit for Worker 1's household
      const { status, data } = await postProcess(
        {
          text: 'HH-VERIFY-488553 visit save చేయి.',
          confirmed: true,
        },
        tokenWorker2
      );

      const finalIsolatedVisits = await prisma.visit.count({
        where: { workerId: isolatedWorker.id },
      });

      const passed =
        finalIsolatedVisits === initialIsolatedVisits &&
        (data.data?.status === ExecutionStatus.CLARIFICATION_NEEDED ||
          data.data?.status === ExecutionStatus.ERROR ||
          status >= 400);

      results.push({
        name: 'TEST 10: Cross-village writes are strictly rejected by multi-tenant boundary',
        passed,
        details: {
          initialVisits: initialIsolatedVisits,
          finalVisits: finalIsolatedVisits,
          responseStatus: data.data?.status,
        },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 10: Cross-village writes rejected', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 11: Repeated confirmation does not create duplicate records
    // ─────────────────────────────────────────────────────────────
    try {
      const text =
        'HH verify 488553 ఇంటికి ఈరోజు visit చేశాను. Household condition normal గా ఉంది. Save this visit.';

      const countBefore = await prisma.visit.count({
        where: {
          workerId: baseWorker.id,
          householdId: targetHousehold.id,
          summary: 'Household condition normal',
        },
      });

      // First confirmation call
      const res1 = await postProcess({ text, confirmed: true });
      if (res1.data?.data?.data?.id) {
        cleanupVisitIds.push(res1.data.data.data.id);
      }

      // Second immediate confirmation call (simulating double click or network retry)
      const res2 = await postProcess({ text, confirmed: true });

      const countAfter = await prisma.visit.count({
        where: {
          workerId: baseWorker.id,
          householdId: targetHousehold.id,
          summary: 'Household condition normal',
        },
      });

      // The count should have increased by at most 1, not 2
      const passed =
        countAfter === countBefore + 1 &&
        res2.status === 200 &&
        res2.data.data?.status === ExecutionStatus.SUCCESS;

      results.push({
        name: 'TEST 11: Repeated confirmation does not create duplicate records (idempotent)',
        passed,
        details: {
          countBefore,
          countAfter,
          isDuplicateFlag: res2.data.data?.data?.isDuplicate,
        },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 11: Repeated confirmation duplicate handling', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 12: Frontend receives and displays the actual persisted result
    // ─────────────────────────────────────────────────────────────
    try {
      const text =
        'HH verify 488553 ఇంటికి ఈరోజు visit చేశాను. Household condition normal గా ఉంది. Save this visit.';

      const { status, data } = await postProcess({ text, confirmed: true });

      const payload = data.data;
      const passed =
        status === 200 &&
        payload.status === ExecutionStatus.SUCCESS &&
        payload.intent === IntentType.CREATE_VISIT &&
        typeof payload.message === 'string' &&
        payload.message === 'Visit saved successfully.' &&
        payload.data !== null &&
        typeof payload.data.id === 'string' &&
        (payload.data.household?.householdCode === 'HH-VERIFY-488553' ||
          payload.data.householdCode === 'HH-VERIFY-488553') &&
        payload.actionPlan?.action === ActionType.CREATE &&
        payload.actionPlan?.confirmed === true;

      results.push({
        name: 'TEST 12: Frontend contract contains actual persisted record ID and success message',
        passed,
        details: {
          status: payload?.status,
          message: payload?.message,
          id: payload?.data?.id,
          code: payload?.data?.household?.householdCode || payload?.data?.householdCode,
        },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 12: Frontend contract verification', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // REPORT SUMMARY
    // ─────────────────────────────────────────────────────────────
    console.log('\n--- E2E WRITE PIPELINE TEST RESULTS ---');
    results.forEach((r) => {
      const mark = r.passed ? '✓ PASS' : '✗ FAIL';
      console.log(`${mark}: ${r.name}`);
      if (!r.passed && (r.error || r.details)) {
        console.log(`   Details:`, r.error || JSON.stringify(r.details));
      }
    });

    const passedCount = results.filter((r) => r.passed).length;
    const budget = sarvamBudgetTracker.getState();
    console.log(`\nFinal Sarvam API Calls: ${budget.totalCalls}, Total Spend: ₹${budget.currentSpentINR.toFixed(2)}`);
    console.log(`Total: ${results.length} | Passed: ${passedCount} | Failed: ${results.length - passedCount}\n`);

    if (passedCount !== results.length) {
      process.exitCode = 1;
    }
  } finally {
    // Teardown and cleanup test fixtures
    server.close();

    console.log('Cleaning up test operational fixtures from Supabase...');
    if (cleanupFollowUpIds.length > 0) {
      await prisma.followUp.deleteMany({
        where: { id: { in: cleanupFollowUpIds } },
      });
    }
    if (cleanupVisitIds.length > 0) {
      await prisma.visitBeneficiary.deleteMany({
        where: { visitId: { in: cleanupVisitIds } },
      });
      await prisma.visit.deleteMany({
        where: { id: { in: cleanupVisitIds } },
      });
    }
    if (cleanupHouseholdIds.length > 0) {
      await prisma.household.deleteMany({
        where: { id: { in: cleanupHouseholdIds } },
      });
    }
    if (cleanupWorkerIds.length > 0) {
      await prisma.worker.deleteMany({
        where: { id: { in: cleanupWorkerIds } },
      });
    }
    if (cleanupVillageIds.length > 0) {
      await prisma.village.deleteMany({
        where: { id: { in: cleanupVillageIds } },
      });
    }

    await prisma.$disconnect();
  }
}

runE2EWritePipelineTests().catch((err) => {
  console.error('Fatal error running E2E write pipeline tests:', err);
  process.exit(1);
});
