process.env.NODE_ENV = 'test';
process.env.SARVAM_AI_TESTING_MODE = 'true';

import http from 'http';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/db';
import { IntentType, ExecutionStatus, ActionType } from '../../src/modules/orchestrator/orchestrator.types';
import { sarvamBudgetTracker } from '../../src/modules/orchestrator/sarvamLlm/sarvamLlmAdapter';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
  details?: any;
}

async function runRetrievalSafetyTests() {
  console.log('===========================================================');
  console.log('VOICESAKHI RETRIEVAL INTENT & WRITE SAFETY TEST SUITE');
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

  try {
    const baseWorker = await prisma.worker.findFirst({
      include: { village: true },
    });
    if (!baseWorker) throw new Error('Baseline worker not found.');

    const tokenWorker1 = `Bearer test-worker:${baseWorker.id}`;

    const postProcess = async (
      payload: { text: string; language?: string; confirmed?: boolean },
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

    // Baseline counts
    const initialVisitCount = await prisma.visit.count();
    const initialFollowUpCount = await prisma.followUp.count();
    const initialHouseholdCount = await prisma.household.count();

    // ─── TEST 1: Telugu retrieval with past-tense visit context ───
    try {
      const { status, data } = await postProcess({
        text: 'ఇవాళ HH verify 488553 near Panchayat office దగ్గర ఉన్న ఇంటికి వెళ్లాను. ఆ ఇంటి వివరాలు చూపించు.',
      });

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.SUCCESS &&
        data.data.intent === IntentType.RETRIEVE_HOUSEHOLD &&
        data.data.actionPlan.action === ActionType.RETRIEVE &&
        data.data.actionPlan.requiresConfirmation === false &&
        data.data.data.householdCode === 'HH-VERIFY-488553';

      results.push({
        name: 'TEST 1: Telugu retrieval with past-tense visit context resolves to RETRIEVE_HOUSEHOLD',
        passed,
        details: { status: data.data?.status, intent: data.data?.intent, code: data.data?.data?.householdCode },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 1: Telugu retrieval with past-tense context', passed: false, error: err.message });
    }

    // ─── TEST 2: English retrieval with past-tense visit context ───
    try {
      const { status, data } = await postProcess({
        text: 'Yesterday I went to household HH-VERIFY-488553 near Panchayat Office. Details show me.',
      });

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.SUCCESS &&
        data.data.intent === IntentType.RETRIEVE_HOUSEHOLD &&
        data.data.data.householdCode === 'HH-VERIFY-488553';

      results.push({
        name: 'TEST 2: English retrieval with past-tense visit context resolves to RETRIEVE_HOUSEHOLD',
        passed,
        details: { intent: data.data?.intent, code: data.data?.data?.householdCode },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 2: English retrieval with past-tense context', passed: false, error: err.message });
    }

    // ─── TEST 3: Telugu-English mixed retrieval ───
    try {
      const { status, data } = await postProcess({
        text: 'HH Verify 488553 details చూపించు',
      });

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.SUCCESS &&
        data.data.intent === IntentType.RETRIEVE_HOUSEHOLD &&
        data.data.data.householdCode === 'HH-VERIFY-488553';

      results.push({
        name: 'TEST 3: Telugu-English mixed retrieval ("details చూపించు") resolves to RETRIEVE_HOUSEHOLD',
        passed,
        details: { intent: data.data?.intent, code: data.data?.data?.householdCode },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 3: Telugu-English mixed retrieval', passed: false, error: err.message });
    }

    // ─── TEST 4: Explicit create visit command ───
    try {
      const { status, data } = await postProcess({
        text: 'HH Verify 488553 దగ్గర visit చేశాను. Save this visit.',
        confirmed: false,
      });

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CONFIRMATION_REQUIRED &&
        data.data.intent === IntentType.CREATE_VISIT &&
        data.data.actionPlan.action === ActionType.CREATE &&
        data.data.actionPlan.requiresConfirmation === true;

      results.push({
        name: 'TEST 4: Explicit create visit command produces unconfirmed draft (CREATE_VISIT)',
        passed,
        details: { status: data.data?.status, intent: data.data?.intent, action: data.data?.actionPlan?.action },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 4: Explicit create visit', passed: false, error: err.message });
    }

    // ─── TEST 5: Explicit update household command ───
    try {
      const { status, data } = await postProcess({
        text: 'Update address for household HH-VERIFY-488553 to Near Community Hall',
        confirmed: false,
      });

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CONFIRMATION_REQUIRED &&
        data.data.intent === IntentType.UPDATE_HOUSEHOLD &&
        data.data.actionPlan.action === ActionType.UPDATE;

      results.push({
        name: 'TEST 5: Explicit update household produces unconfirmed draft (UPDATE_HOUSEHOLD)',
        passed,
        details: { intent: data.data?.intent, action: data.data?.actionPlan?.action },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 5: Explicit update household', passed: false, error: err.message });
    }

    // ─── TEST 6: Explicit follow-up scheduling command ───
    try {
      const { status, data } = await postProcess({
        text: 'HH-VERIFY-488553 లో Radha next week checkup schedule చేయాలి.',
        confirmed: false,
      });

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CONFIRMATION_REQUIRED &&
        data.data.intent === IntentType.CREATE_FOLLOW_UP &&
        data.data.actionPlan.action === ActionType.CREATE;

      results.push({
        name: 'TEST 6: Explicit follow-up scheduling produces unconfirmed draft (CREATE_FOLLOW_UP)',
        passed,
        details: { intent: data.data?.intent, action: data.data?.actionPlan?.action },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 6: Explicit follow-up scheduling', passed: false, error: err.message });
    }

    // ─── TEST 7: Retrieval of household details with a landmark ───
    try {
      const { status, data } = await postProcess({
        text: 'Panchayat office దగ్గర ఉన్న ఇంటి వివరాలు చూపించు',
      });

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.SUCCESS &&
        data.data.intent === IntentType.RETRIEVE_HOUSEHOLD &&
        data.data.data.householdCode === 'HH-VERIFY-488553';

      results.push({
        name: 'TEST 7: Retrieval of household details with landmark ("Panchayat office")',
        passed,
        details: { intent: data.data?.intent, code: data.data?.data?.householdCode },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 7: Retrieval with landmark', passed: false, error: err.message });
    }

    // ─── TEST 8: Retrieval with a full household code ───
    try {
      const { status, data } = await postProcess({
        text: 'Show details for household HH-VERIFY-488553',
      });

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.SUCCESS &&
        data.data.intent === IntentType.RETRIEVE_HOUSEHOLD &&
        data.data.data.householdCode === 'HH-VERIFY-488553';

      results.push({
        name: 'TEST 8: Retrieval with full household code ("HH-VERIFY-488553")',
        passed,
        details: { intent: data.data?.intent, code: data.data?.data?.householdCode },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 8: Retrieval with full code', passed: false, error: err.message });
    }

    // ─── TEST 9: Retrieval produces ZERO database mutations ───
    try {
      const currentVisitCount = await prisma.visit.count();
      const currentFollowUpCount = await prisma.followUp.count();
      const currentHouseholdCount = await prisma.household.count();

      const zeroMutations =
        currentVisitCount === initialVisitCount &&
        currentFollowUpCount === initialFollowUpCount &&
        currentHouseholdCount === initialHouseholdCount;

      results.push({
        name: 'TEST 9: Retrieval requests strictly produce ZERO database mutations',
        passed: zeroMutations,
        details: {
          initial: { visits: initialVisitCount, followUps: initialFollowUpCount, households: initialHouseholdCount },
          current: { visits: currentVisitCount, followUps: currentFollowUpCount, households: currentHouseholdCount },
        },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 9: Zero database mutations', passed: false, error: err.message });
    }

    // ─── TEST 10: Ambiguous intent prompts clarification without write ───
    try {
      const { status, data } = await postProcess({
        text: 'ఒకసారి చెక్ చేయి',
      });

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CLARIFICATION_NEEDED &&
        data.data.data === null;

      results.push({
        name: 'TEST 10: Ambiguous intent triggers clarification with zero database write',
        passed,
        details: { status: data.data?.status, clarification: data.data?.clarificationQuestion },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 10: Ambiguous intent clarification', passed: false, error: err.message });
    }

    // ─── TEST 11: Cross-village retrieval remains forbidden ───
    try {
      // Create temporary worker in a different village
      const phc = await prisma.phc.findFirst();
      const otherVillage = await prisma.village.create({
        data: { phcId: phc!.id, name: `Other Village ${Date.now()}` },
      });
      const otherWorker = await prisma.worker.create({
        data: { villageId: otherVillage.id, fullName: 'Other Worker', preferredLanguage: 'te' },
      });

      const otherToken = `Bearer test-worker:${otherWorker.id}`;
      const { status, data } = await postProcess(
        { text: 'HH-VERIFY-488553 వివరాలు చూపించు' },
        otherToken
      );

      // Must NOT find household from other village
      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CLARIFICATION_NEEDED &&
        data.data.data === null;

      // Clean up other worker/village
      await prisma.worker.delete({ where: { id: otherWorker.id } });
      await prisma.village.delete({ where: { id: otherVillage.id } });

      results.push({
        name: 'TEST 11: Cross-village retrieval is forbidden by strict multi-tenant boundary',
        passed,
        details: { status: data.data?.status },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 11: Cross-village boundary', passed: false, error: err.message });
    }

    // ─── TEST 12: Confirmation security remains strictly enforced ───
    try {
      const { status, data } = await postProcess({
        text: 'HH Verify 488553 దగ్గర visit చేశాను. Save this visit.',
        confirmed: false,
      });

      const visitCountBefore = await prisma.visit.count();

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CONFIRMATION_REQUIRED &&
        data.data.actionPlan.confirmed === false &&
        visitCountBefore === initialVisitCount;

      results.push({
        name: 'TEST 12: Confirmation security enforced; unconfirmed writes reject database mutations',
        passed,
        details: { status: data.data?.status, confirmed: data.data?.actionPlan?.confirmed },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 12: Confirmation security', passed: false, error: err.message });
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  // Summary
  console.log('\n--- RETRIEVAL SAFETY TEST RESULTS ---');
  let allPassed = true;
  for (const r of results) {
    if (r.passed) {
      console.log(`✓ PASS: ${r.name}`);
    } else {
      allPassed = false;
      console.log(`✗ FAIL: ${r.name}`);
      if (r.error) console.log(`   Error: ${r.error}`);
      if (r.details) console.log(`   Details: ${JSON.stringify(r.details)}`);
    }
  }

  const budget = sarvamBudgetTracker.getState();
  console.log(`\nFinal Sarvam API Calls: ${budget.totalCalls}, Total Spend: ₹${budget.currentSpentINR.toFixed(2)}`);

  console.log(`\nTotal: ${results.length} | Passed: ${results.filter((r) => r.passed).length} | Failed: ${results.filter((r) => !r.passed).length}\n`);

  if (!allPassed) {
    process.exit(1);
  }
}

runRetrievalSafetyTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
