process.env.NODE_ENV = 'test';

import http from 'http';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/db';
import { IntentType, ExecutionStatus, EntityType, ActionType } from '../../src/modules/orchestrator/orchestrator.types';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
  durationMs?: number;
}

const results: TestResult[] = [];

async function runTests() {
  console.log('===========================================================');
  console.log('VOICESAKHI FEATURE 1: CONVERSATIONAL ORCHESTRATOR TESTS');
  console.log('===========================================================\n');

  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;
  console.log(`Test server running at ${baseUrl}\n`);

  // 1. Worker 1 in Village 1 (Baseline)
  const worker1 = await prisma.worker.findFirst({
    include: { village: true },
  });
  if (!worker1) throw new Error('Baseline worker not found in database.');
  const tokenWorker1 = `Bearer test-worker:${worker1.id}`;

  // 2. Worker 2 in an isolated village for multi-tenant cross-checks
  const phc = await prisma.phc.findFirst();
  if (!phc) throw new Error('PHC not found in database.');

  const tempVillage2 = await prisma.village.create({
    data: {
      phcId: phc.id,
      name: `Temp Orchestrator Village ${Date.now()}`,
    },
  });

  const tempWorker2 = await prisma.worker.create({
    data: {
      villageId: tempVillage2.id,
      fullName: 'Worker 2 (Isolated Orchestrator)',
      preferredLanguage: 'te',
    },
  });
  const tokenWorker2 = `Bearer test-worker:${tempWorker2.id}`;

  // 3. Seed isolated household & beneficiary for Worker 1
  const ts = Date.now().toString().slice(-5);
  const testHhCode = `HH-ORCH-${ts}`;
  const testHousehold1 = await prisma.household.create({
    data: {
      villageId: worker1.villageId,
      householdCode: testHhCode,
      address: `12-4/A Test Street ${ts}`,
    },
  });

  const testBeneficiary1 = await prisma.beneficiary.create({
    data: {
      householdId: testHousehold1.id,
      fullName: `Radha Test-${ts}`,
      gender: 'Female',
      dateOfBirth: new Date('1995-05-15'),
    },
  });

  // Create an existing visit for Worker 1 linked to Radha
  const existingVisit = await prisma.visit.create({
    data: {
      workerId: worker1.id,
      householdId: testHousehold1.id,
      visitDate: new Date('2026-11-20'),
      language: 'te',
      summary: 'Second trimester ANC checkup. Blood pressure normal.',
      notes: 'Advised iron supplements.',
      visitBeneficiaries: {
        create: [{ beneficiaryId: testBeneficiary1.id }],
      },
    },
  });

  // Create a pending follow-up for Worker 1
  const existingFollowUp = await prisma.followUp.create({
    data: {
      workerId: worker1.id,
      householdId: testHousehold1.id,
      beneficiaryId: testBeneficiary1.id,
      title: `Vaccination follow-up for Radha-${ts}`,
      description: 'Check TT injection status',
      dueDate: new Date('2026-12-05'),
      status: 'pending',
    },
  });

  // Created IDs for cleanup
  const createdVisitIds: string[] = [existingVisit.id];
  const createdFollowUpIds: string[] = [existingFollowUp.id];
  const createdHouseholdIds: string[] = [testHousehold1.id];
  const createdBeneficiaryIds: string[] = [testBeneficiary1.id];

  // Helper function for sending authenticated POST requests
  async function postOrchestrator(endpoint: string, body: Record<string, unknown>, token = tokenWorker1) {
    const res = await fetch(`${baseUrl}/orchestrator/${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: token,
      },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return { status: res.status, data };
  }

  // ─────────────────────────────────────────────────────────────
  // TEST SUITE
  // ─────────────────────────────────────────────────────────────

  // TEST 1: Unauthenticated request is rejected (401)
  try {
    const res = await fetch(`${baseUrl}/orchestrator/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: "Show me Radha's previous visits" }),
    });
    if (res.status === 401) {
      results.push({ name: 'TEST 1: Unauthenticated request is rejected (401)', passed: true });
    } else {
      results.push({ name: 'TEST 1: Unauthenticated request is rejected (401)', passed: false, error: `Expected 401, got ${res.status}` });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 1: Unauthenticated request is rejected (401)', passed: false, error: err.message });
  }

  // TEST 2: Pure Intent Classification endpoint (/classify) validates structured contract
  try {
    const { status, data } = await postOrchestrator('classify', {
      text: "Show me Radha's previous visits",
    });

    const isClassified =
      status === 200 &&
      data.status === 'success' &&
      data.data.intent === IntentType.RETRIEVE_VISIT_HISTORY &&
      data.data.entity === EntityType.VISIT &&
      data.data.action === ActionType.RETRIEVE &&
      data.data.requiresConfirmation === false &&
      data.data.extractedParameters.beneficiaryName === 'Radha';

    if (isClassified) {
      results.push({ name: 'TEST 2: Intent classification returns validated structured contract', passed: true });
    } else {
      results.push({ name: 'TEST 2: Intent classification returns validated structured contract', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 2: Intent classification returns validated structured contract', passed: false, error: err.message });
  }

  // TEST 3: RETRIEVE Visit History ("Show me Radha's previous visits")
  try {
    const { status, data } = await postOrchestrator('process', {
      text: `Show me Radha's previous visits for ${testHhCode}`,
    });

    const isSuccess =
      status === 200 &&
      data.data.status === ExecutionStatus.SUCCESS &&
      data.data.intent === IntentType.RETRIEVE_VISIT_HISTORY &&
      data.data.data.total >= 1 &&
      data.data.data.visits[0].summary.includes('ANC checkup');

    if (isSuccess) {
      results.push({ name: 'TEST 3: RETRIEVE_VISIT_HISTORY returns authorized visits without confirmation', passed: true });
    } else {
      results.push({ name: 'TEST 3: RETRIEVE_VISIT_HISTORY returns authorized visits without confirmation', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 3: RETRIEVE_VISIT_HISTORY returns authorized visits without confirmation', passed: false, error: err.message });
  }

  // TEST 4: RETRIEVE Pending Follow-ups ("What are my pending follow ups?")
  try {
    const { status, data } = await postOrchestrator('process', {
      text: 'What are my pending follow-ups for this week?',
    });

    const isSuccess =
      status === 200 &&
      data.data.status === ExecutionStatus.SUCCESS &&
      data.data.intent === IntentType.RETRIEVE_PENDING_FOLLOW_UPS &&
      data.data.data.total >= 1;

    if (isSuccess) {
      results.push({ name: 'TEST 4: RETRIEVE_PENDING_FOLLOW_UPS returns pending tasks', passed: true });
    } else {
      results.push({ name: 'TEST 4: RETRIEVE_PENDING_FOLLOW_UPS returns pending tasks', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 4: RETRIEVE_PENDING_FOLLOW_UPS returns pending tasks', passed: false, error: err.message });
  }

  // TEST 5: RETRIEVE Worker Summary ("How many households are registered?")
  try {
    const { status, data } = await postOrchestrator('process', {
      text: 'How many households are registered in my village?',
    });

    const isSuccess =
      status === 200 &&
      data.data.status === ExecutionStatus.SUCCESS &&
      data.data.intent === IntentType.RETRIEVE_WORKER_SUMMARY &&
      typeof data.data.data.householdCount === 'number' &&
      typeof data.data.data.pendingFollowUpCount === 'number';

    if (isSuccess) {
      results.push({ name: 'TEST 5: RETRIEVE_WORKER_SUMMARY aggregates village and task counts', passed: true });
    } else {
      results.push({ name: 'TEST 5: RETRIEVE_WORKER_SUMMARY aggregates village and task counts', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 5: RETRIEVE_WORKER_SUMMARY aggregates village and task counts', passed: false, error: err.message });
  }

  // TEST 6: SEARCH Households by code or keyword
  try {
    const { status, data } = await postOrchestrator('process', {
      text: `Find household ${testHhCode}`,
    });

    const isSuccess =
      status === 200 &&
      data.data.status === ExecutionStatus.SUCCESS &&
      data.data.data.householdCode === testHhCode;

    if (isSuccess) {
      results.push({ name: 'TEST 6: SEARCH_HOUSEHOLDS / RETRIEVE_HOUSEHOLD finds matching household', passed: true });
    } else {
      results.push({ name: 'TEST 6: SEARCH_HOUSEHOLDS / RETRIEVE_HOUSEHOLD finds matching household', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 6: SEARCH_HOUSEHOLDS / RETRIEVE_HOUSEHOLD finds matching household', passed: false, error: err.message });
  }

  // TEST 7: CREATE Visit — Unconfirmed draft creation (Strict Confirmation Policy)
  try {
    const initialVisitCount = await prisma.visit.count({ where: { workerId: worker1.id } });

    const { status, data } = await postOrchestrator('process', {
      text: `Log a visit for household ${testHhCode} with summary Immunization checkup`,
      confirmed: false,
    });

    const afterVisitCount = await prisma.visit.count({ where: { workerId: worker1.id } });

    const isDraftEnforced =
      status === 200 &&
      data.data.status === ExecutionStatus.CONFIRMATION_REQUIRED &&
      data.data.intent === IntentType.CREATE_VISIT &&
      data.data.actionPlan.requiresConfirmation === true &&
      data.data.actionPlan.confirmed === false &&
      data.data.data.draftType === 'visit' &&
      data.data.data.draft.summary.includes('Immunization') &&
      afterVisitCount === initialVisitCount; // ZERO writes to DB!

    if (isDraftEnforced) {
      results.push({ name: 'TEST 7: CREATE_VISIT requires explicit confirmation; zero writes on unconfirmed draft', passed: true });
    } else {
      results.push({ name: 'TEST 7: CREATE_VISIT requires explicit confirmation; zero writes on unconfirmed draft', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 7: CREATE_VISIT requires explicit confirmation; zero writes on unconfirmed draft', passed: false, error: err.message });
  }

  // TEST 8: CREATE Visit — Confirmed persistence
  try {
    const initialVisitCount = await prisma.visit.count({ where: { workerId: worker1.id } });

    const { status, data } = await postOrchestrator('process', {
      text: `Log a visit for household ${testHhCode} with summary Immunization checkup`,
      confirmed: true,
    });

    const afterVisitCount = await prisma.visit.count({ where: { workerId: worker1.id } });

    const isPersisted =
      status === 200 &&
      data.data.status === ExecutionStatus.SUCCESS &&
      data.data.intent === IntentType.CREATE_VISIT &&
      data.data.data.id &&
      afterVisitCount === initialVisitCount + 1;

    if (isPersisted) {
      createdVisitIds.push(data.data.data.id);
      results.push({ name: 'TEST 8: CREATE_VISIT persists record after explicit confirmation', passed: true });
    } else {
      results.push({ name: 'TEST 8: CREATE_VISIT persists record after explicit confirmation', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 8: CREATE_VISIT persists record after explicit confirmation', passed: false, error: err.message });
  }

  // TEST 9: CREATE Follow-up — Confirmed persistence
  try {
    const { status, data } = await postOrchestrator('process', {
      text: `Create follow up for ${testHhCode} title BP monitoring due next week`,
      confirmed: true,
    });

    const isPersisted =
      status === 200 &&
      data.data.status === ExecutionStatus.SUCCESS &&
      data.data.intent === IntentType.CREATE_FOLLOW_UP &&
      data.data.data.id &&
      data.data.data.title.includes('BP monitoring');

    if (isPersisted) {
      createdFollowUpIds.push(data.data.data.id);
      results.push({ name: 'TEST 9: CREATE_FOLLOW_UP schedules task after explicit confirmation', passed: true });
    } else {
      results.push({ name: 'TEST 9: CREATE_FOLLOW_UP schedules task after explicit confirmation', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 9: CREATE_FOLLOW_UP schedules task after explicit confirmation', passed: false, error: err.message });
  }

  // TEST 10: COMPLETE Follow-up — Confirmed status transition
  try {
    const { status, data } = await postOrchestrator('process', {
      text: `Mark follow-up for Radha-${ts} as completed`,
      confirmed: true,
    });

    const isCompleted =
      status === 200 &&
      data.data.status === ExecutionStatus.SUCCESS &&
      data.data.intent === IntentType.COMPLETE_FOLLOW_UP &&
      data.data.data.status === 'completed';

    if (isCompleted) {
      results.push({ name: 'TEST 10: COMPLETE_FOLLOW_UP transitions status after explicit confirmation', passed: true });
    } else {
      results.push({ name: 'TEST 10: COMPLETE_FOLLOW_UP transitions status after explicit confirmation', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 10: COMPLETE_FOLLOW_UP transitions status after explicit confirmation', passed: false, error: err.message });
  }

  // TEST 11: CLARIFY — Missing critical parameters triggers clarifying question
  try {
    const { status, data } = await postOrchestrator('process', {
      text: 'I conducted a visit today',
    });

    const isClarification =
      status === 200 &&
      data.data.status === ExecutionStatus.CLARIFICATION_NEEDED &&
      data.data.intent === IntentType.CLARIFY &&
      typeof data.data.clarificationQuestion === 'string' &&
      data.data.clarificationQuestion.length > 5;

    if (isClarification) {
      results.push({ name: 'TEST 11: CLARIFY triggers specific question when critical fields are missing', passed: true });
    } else {
      results.push({ name: 'TEST 11: CLARIFY triggers specific question when critical fields are missing', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 11: CLARIFY triggers specific question when critical fields are missing', passed: false, error: err.message });
  }

  // TEST 12: UNSUPPORTED — Clinical prescription and diagnostic requests are rejected
  try {
    const { status, data } = await postOrchestrator('process', {
      text: 'What medicine should I prescribe for high fever and cough?',
    });

    const isRejected =
      status === 200 &&
      data.data.status === ExecutionStatus.UNSUPPORTED &&
      data.data.intent === IntentType.UNSUPPORTED &&
      data.data.message.includes('clinical diagnoses or prescriptions');

    if (isRejected) {
      results.push({ name: 'TEST 12: UNSUPPORTED rejects clinical prescription/diagnostic queries', passed: true });
    } else {
      results.push({ name: 'TEST 12: UNSUPPORTED rejects clinical prescription/diagnostic queries', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 12: UNSUPPORTED rejects clinical prescription/diagnostic queries', passed: false, error: err.message });
  }

  // TEST 13: UNSUPPORTED — Out-of-scope non-fieldwork queries rejected
  try {
    const { status, data } = await postOrchestrator('process', {
      text: 'What is the weather tomorrow in Hyderabad?',
    });

    const isRejected =
      status === 200 &&
      data.data.status === ExecutionStatus.UNSUPPORTED &&
      data.data.intent === IntentType.UNSUPPORTED;

    if (isRejected) {
      results.push({ name: 'TEST 13: UNSUPPORTED rejects non-fieldwork general queries', passed: true });
    } else {
      results.push({ name: 'TEST 13: UNSUPPORTED rejects non-fieldwork general queries', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 13: UNSUPPORTED rejects non-fieldwork general queries', passed: false, error: err.message });
  }

  // TEST 14: GENERAL_RESPONSE — Informational inquiry regarding VoiceSakhi
  try {
    const { status, data } = await postOrchestrator('process', {
      text: 'How to use VoiceSakhi?',
    });

    const isInformative =
      status === 200 &&
      data.data.status === ExecutionStatus.SUCCESS &&
      data.data.intent === IntentType.GENERAL_RESPONSE &&
      data.data.data.capabilities.length >= 3;

    if (isInformative) {
      results.push({ name: 'TEST 14: GENERAL_RESPONSE provides in-scope application guidance', passed: true });
    } else {
      results.push({ name: 'TEST 14: GENERAL_RESPONSE provides in-scope application guidance', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 14: GENERAL_RESPONSE provides in-scope application guidance', passed: false, error: err.message });
  }

  // TEST 15: Cross-Village Multi-Tenant Isolation
  // Worker 2 in isolated village attempts to retrieve Worker 1's household
  try {
    const { status, data } = await postOrchestrator(
      'process',
      { text: `Find household ${testHhCode}` },
      tokenWorker2
    );

    // Should return clarification/not found in Worker 2's village
    const isIsolated =
      status === 200 &&
      data.data.status === ExecutionStatus.CLARIFICATION_NEEDED &&
      data.data.data === null;

    if (isIsolated) {
      results.push({ name: 'TEST 15: Multi-tenant village isolation strictly prevents cross-village record leaks', passed: true });
    } else {
      results.push({ name: 'TEST 15: Multi-tenant village isolation strictly prevents cross-village record leaks', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 15: Multi-tenant village isolation strictly prevents cross-village record leaks', passed: false, error: err.message });
  }

  // ─────────────────────────────────────────────────────────────
  // CLEANUP & REPORTING
  // ─────────────────────────────────────────────────────────────
  try {
    if (createdVisitIds.length > 0) {
      await prisma.visitBeneficiary.deleteMany({ where: { visitId: { in: createdVisitIds } } });
      await prisma.visit.deleteMany({ where: { id: { in: createdVisitIds } } });
    }
    if (createdFollowUpIds.length > 0) {
      await prisma.followUp.deleteMany({ where: { id: { in: createdFollowUpIds } } });
    }
    if (createdBeneficiaryIds.length > 0) {
      await prisma.beneficiary.deleteMany({ where: { id: { in: createdBeneficiaryIds } } });
    }
    if (createdHouseholdIds.length > 0) {
      await prisma.household.deleteMany({ where: { id: { in: createdHouseholdIds } } });
    }
    await prisma.worker.deleteMany({ where: { id: tempWorker2.id } });
    await prisma.village.deleteMany({ where: { id: tempVillage2.id } });
  } catch (cleanupErr) {
    console.warn('Cleanup warning:', cleanupErr);
  } finally {
    server.close();
    await prisma.$disconnect();
  }

  console.log('\n--- TEST EXECUTION SUMMARY ---');
  let allPassed = true;
  for (const r of results) {
    const statusMark = r.passed ? '✓ PASS' : '✗ FAIL';
    console.log(`${statusMark}: ${r.name}`);
    if (!r.passed) {
      allPassed = false;
      if (r.error) console.log(`   Error: ${r.error}`);
    }
  }

  console.log(`\nTotal: ${results.length} | Passed: ${results.filter((r) => r.passed).length} | Failed: ${results.filter((r) => !r.passed).length}`);

  if (!allPassed) {
    process.exit(1);
  } else {
    console.log('\nALL 15 ORCHESTRATOR INTEGRATION TESTS PASSED CLEANLY.');
  }
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
