process.env.NODE_ENV = 'test';
process.env.SARVAM_AI_TESTING_MODE = 'true';

import http from 'http';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/db';
import {
  IntentType,
  ExecutionStatus,
} from '../../src/modules/orchestrator/orchestrator.types';
import { sarvamBudgetTracker } from '../../src/modules/orchestrator/sarvamLlm/sarvamLlmAdapter';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
  details?: any;
}

async function runConversationalMemoryTests() {
  console.log('===========================================================');
  console.log('VOICESAKHI CRITICAL: PERSISTENT CONVERSATIONAL MEMORY TESTS');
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
  const cleanupConversationIds: string[] = [];

  try {
    const baseWorker = await prisma.worker.findFirst({
      include: { village: true },
    });
    if (!baseWorker) throw new Error('Baseline worker not found.');

    const tokenWorker1 = `Bearer test-worker:${baseWorker.id}`;

    // Ensure clean conversation state for baseWorker
    await prisma.conversation.updateMany({
      where: { workerId: baseWorker.id, isActive: true },
      data: { isActive: false },
    });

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

    // Ensure beneficiary 'Radha Test' exists in targetHousehold
    let radhaBeneficiary = targetHousehold.beneficiaries.find(
      (b) => b.fullName.toLowerCase() === 'radha test' || b.fullName.toLowerCase() === 'radha'
    );

    if (!radhaBeneficiary) {
      radhaBeneficiary = await prisma.beneficiary.create({
        data: {
          householdId: targetHousehold.id,
          fullName: 'Radha Test',
          gender: 'Female',
          dateOfBirth: new Date('1994-06-15'),
        },
      });
    }

    // Create a secondary isolated village and worker for multi-tenant memory isolation tests
    const suffix = Date.now().toString().slice(-6);
    const isolatedVillage = await prisma.village.create({
      data: {
        phcId: baseWorker.village.phcId,
        name: `Isolated Village Memory ${suffix}`,
      },
    });
    cleanupVillageIds.push(isolatedVillage.id);

    const isolatedWorker = await prisma.worker.create({
      data: {
        villageId: isolatedVillage.id,
        fullName: 'Isolated Worker Memory',
        preferredLanguage: 'te',
      },
      include: { village: true },
    });
    cleanupWorkerIds.push(isolatedWorker.id);
    const tokenWorkerIsolated = `Bearer test-worker:${isolatedWorker.id}`;

    // Helper for JSON requests
    const postJson = async (urlPath: string, payload: any, token: string) => {
      const res = await fetch(`${baseUrl}${urlPath}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: token,
        },
        body: JSON.stringify(payload),
      });
      return { status: res.status, data: await res.json() };
    };

    let sessionConvId: string | null = null;

    // ─────────────────────────────────────────────────────────────
    // TEST 1: Automatic Conversation Session Creation & ID Return
    // ─────────────────────────────────────────────────────────────
    try {
      const res = await postJson(
        '/orchestrator/process',
        {
          text: 'HH verify 488553 వివరాలు చూపించు',
          language: 'mixed',
        },
        tokenWorker1
      );

      const convId = res.data?.data?.conversationId;
      if (!convId) {
        throw new Error('Expected orchestrator to return conversationId in response.');
      }
      sessionConvId = convId;
      cleanupConversationIds.push(convId);

      const dbConv = await prisma.conversation.findUnique({
        where: { id: convId },
      });
      if (!dbConv || dbConv.workerId !== baseWorker.id || !dbConv.isActive) {
        throw new Error('Expected active Conversation record in database scoped to baseWorker.');
      }

      results.push({
        name: 'Test 1: Conversation Lifecycle & Automatic Session Creation',
        passed: true,
        details: { conversationId: convId },
      });
    } catch (err: any) {
      results.push({
        name: 'Test 1: Conversation Lifecycle & Automatic Session Creation',
        passed: false,
        error: err.message,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 2: Turn Logging & Chronological Database Persistence
    // ─────────────────────────────────────────────────────────────
    try {
      if (!sessionConvId) throw new Error('Prior test failed to create sessionConvId.');

      const turns = await prisma.conversationTurn.findMany({
        where: { conversationId: sessionConvId },
        orderBy: { turnIndex: 'asc' },
      });

      if (turns.length !== 1) {
        throw new Error(`Expected exactly 1 turn logged in database, found ${turns.length}`);
      }

      const turn1 = turns[0];
      if (
        turn1.turnIndex !== 1 ||
        turn1.detectedIntent !== IntentType.RETRIEVE_HOUSEHOLD ||
        turn1.resolvedHouseholdId !== targetHousehold.id ||
        turn1.executionStatus !== ExecutionStatus.SUCCESS
      ) {
        throw new Error(
          `Turn fields mismatched: index=${turn1.turnIndex}, intent=${turn1.detectedIntent}, hh=${turn1.resolvedHouseholdId}, status=${turn1.executionStatus}`
        );
      }

      results.push({
        name: 'Test 2: Turn Logging & Chronological History in DB',
        passed: true,
        details: { turnIndex: turn1.turnIndex, intent: turn1.detectedIntent },
      });
    } catch (err: any) {
      results.push({
        name: 'Test 2: Turn Logging & Chronological History in DB',
        passed: false,
        error: err.message,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 3: Contextual Household Resolution (Telugu Anaphora: "ఆ ఇంటికి visit save చెయ్యి")
    // ─────────────────────────────────────────────────────────────
    let visitDraftData: any = null;
    try {
      if (!sessionConvId) throw new Error('Prior test failed to create sessionConvId.');

      // Turn 2: Worker does NOT mention HH-VERIFY-488553 explicitly, but says "ఆ ఇంటికి visit save చెయ్యి"
      const res = await postJson(
        '/orchestrator/process',
        {
          text: 'ఆ ఇంటికి visit save చెయ్యి',
          language: 'mixed',
          confirmed: false,
          conversationId: sessionConvId,
        },
        tokenWorker1
      );

      if (res.data?.data?.status !== ExecutionStatus.CONFIRMATION_REQUIRED) {
        throw new Error(
          `Expected status 'confirmation_required', got '${res.data?.data?.status}' (message: ${res.data?.data?.message})`
        );
      }

      visitDraftData = res.data.data.data;
      if (visitDraftData?.draft?.householdId !== targetHousehold.id) {
        throw new Error(
          `Expected draft householdId to resolve to '${targetHousehold.id}', got '${visitDraftData?.draft?.householdId}'`
        );
      }

      if (visitDraftData?.draft?.householdCode !== targetHousehold.householdCode) {
        throw new Error(
          `Expected draft householdCode to resolve to '${targetHousehold.householdCode}', got '${visitDraftData?.draft?.householdCode}'`
        );
      }

      results.push({
        name: 'Test 3: Contextual Household Resolution (Telugu Anaphora: "ఆ ఇంటికి visit save చెయ్యి")',
        passed: true,
        details: {
          resolvedHouseholdId: visitDraftData.draft.householdId,
          matchStage: visitDraftData.matchStage,
        },
      });
    } catch (err: any) {
      results.push({
        name: 'Test 3: Contextual Household Resolution (Telugu Anaphora: "ఆ ఇంటికి visit save చెయ్యి")',
        passed: false,
        error: err.message,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 4: Contextual Explicit Confirmation & Atomic Persistence
    // ─────────────────────────────────────────────────────────────
    try {
      if (!sessionConvId || !visitDraftData?.draft) {
        throw new Error('Prior test failed to provide draft.');
      }

      // Turn 3: Worker confirms the visit
      const res = await postJson(
        '/orchestrator/process',
        {
          text: 'ఆ ఇంటికి visit save చెయ్యి',
          language: 'mixed',
          confirmed: true,
          overrideParameters: visitDraftData.draft,
          conversationId: sessionConvId,
        },
        tokenWorker1
      );

      if (res.data?.data?.status !== ExecutionStatus.SUCCESS) {
        throw new Error(
          `Expected status 'success' on confirmation, got '${res.data?.data?.status}'`
        );
      }

      const createdVisit = res.data.data.data;
      if (createdVisit?.id) cleanupVisitIds.push(createdVisit.id);

      if (createdVisit?.householdId !== targetHousehold.id) {
        throw new Error(
          `Saved visit householdId '${createdVisit?.householdId}' does not match target '${targetHousehold.id}'`
        );
      }

      // Verify in DB
      const dbVisit = await prisma.visit.findUnique({
        where: { id: createdVisit.id },
      });
      if (!dbVisit || dbVisit.workerId !== baseWorker.id) {
        throw new Error('Visit not persisted with correct worker scoping in Supabase.');
      }

      results.push({
        name: 'Test 4: Contextual Confirmation & Atomic Persistence',
        passed: true,
        details: { visitId: createdVisit.id },
      });
    } catch (err: any) {
      results.push({
        name: 'Test 4: Contextual Confirmation & Atomic Persistence',
        passed: false,
        error: err.message,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 5: Contextual Beneficiary Resolution ("Radha కి వచ్చే వారం follow-up పెట్టు")
    // ─────────────────────────────────────────────────────────────
    try {
      if (!sessionConvId) throw new Error('Prior test failed to create sessionConvId.');

      // Turn 4: Worker schedules follow-up naming beneficiary only; household is inferred from active context
      const res = await postJson(
        '/orchestrator/process',
        {
          text: 'Radha కి వచ్చే వారం follow-up పెట్టు',
          language: 'mixed',
          confirmed: false,
          conversationId: sessionConvId,
        },
        tokenWorker1
      );

      if (res.data?.data?.status !== ExecutionStatus.CONFIRMATION_REQUIRED) {
        throw new Error(
          `Expected status 'confirmation_required', got '${res.data?.data?.status}' (message: ${res.data?.data?.message})`
        );
      }

      const followUpDraft = res.data.data.data?.draft;
      if (followUpDraft?.householdId !== targetHousehold.id) {
        throw new Error(
          `Expected follow-up to resolve to active household '${targetHousehold.id}', got '${followUpDraft?.householdId}'`
        );
      }

      if (followUpDraft?.beneficiaryId !== radhaBeneficiary?.id) {
        throw new Error(
          `Expected follow-up to resolve to beneficiary '${radhaBeneficiary?.id}', got '${followUpDraft?.beneficiaryId}'`
        );
      }

      results.push({
        name: 'Test 5: Contextual Beneficiary Resolution ("Radha కి వచ్చే వారం follow-up పెట్టు")',
        passed: true,
        details: {
          resolvedHouseholdId: followUpDraft.householdId,
          resolvedBeneficiaryId: followUpDraft.beneficiaryId,
        },
      });
    } catch (err: any) {
      results.push({
        name: 'Test 5: Contextual Beneficiary Resolution ("Radha కి వచ్చే వారం follow-up పెట్టు")',
        passed: false,
        error: err.message,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 6: English Anaphora Context ("Save a visit for that house")
    // ─────────────────────────────────────────────────────────────
    try {
      if (!sessionConvId) throw new Error('Prior test failed to create sessionConvId.');

      const res = await postJson(
        '/orchestrator/process',
        {
          text: 'Save a visit for that house with BP checkup',
          language: 'en',
          confirmed: false,
          conversationId: sessionConvId,
        },
        tokenWorker1
      );

      if (res.data?.data?.status !== ExecutionStatus.CONFIRMATION_REQUIRED) {
        throw new Error(
          `Expected status 'confirmation_required', got '${res.data?.data?.status}'`
        );
      }

      const draft = res.data.data.data?.draft;
      if (draft?.householdId !== targetHousehold.id) {
        throw new Error(
          `Expected English anaphora 'that house' to resolve to '${targetHousehold.id}', got '${draft?.householdId}'`
        );
      }

      results.push({
        name: 'Test 6: English Anaphora Context ("Save a visit for that house")',
        passed: true,
        details: { householdId: draft.householdId, summary: draft.summary },
      });
    } catch (err: any) {
      results.push({
        name: 'Test 6: English Anaphora Context ("Save a visit for that house")',
        passed: false,
        error: err.message,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 7: Multi-Tenant Memory Isolation (Worker B cannot access Worker A context)
    // ─────────────────────────────────────────────────────────────
    try {
      if (!sessionConvId) throw new Error('Prior test failed to create sessionConvId.');

      // Worker B attempts to hijack Worker A's conversationId
      const res = await postJson(
        '/orchestrator/process',
        {
          text: 'ఆ ఇంటికి visit save చెయ్యి',
          language: 'mixed',
          confirmed: false,
          conversationId: sessionConvId, // Worker A's conversation ID
        },
        tokenWorkerIsolated
      );

      // The orchestrator must not expose Worker A's household to Worker B
      const returnedConvId = res.data?.data?.conversationId;
      if (returnedConvId === sessionConvId) {
        throw new Error(
          'Security Violation: Worker B was permitted to continue Worker A conversation session.'
        );
      }

      const draftHhId = res.data?.data?.data?.draft?.householdId;
      if (draftHhId === targetHousehold.id) {
        throw new Error(
          'Multi-Tenant Data Leak: Worker B resolved household belonging to Worker A village.'
        );
      }

      if (res.data?.data?.status !== ExecutionStatus.CLARIFICATION_NEEDED) {
        throw new Error(
          `Expected status 'clarification_needed' because Worker B has no active household context in their village, got '${res.data?.data?.status}'`
        );
      }

      if (returnedConvId) cleanupConversationIds.push(returnedConvId);

      results.push({
        name: 'Test 7: Multi-Tenant Memory Isolation (Cross-Worker Security Enforced)',
        passed: true,
        details: { isolatedWorkerId: isolatedWorker.id },
      });
    } catch (err: any) {
      results.push({
        name: 'Test 7: Multi-Tenant Memory Isolation (Cross-Worker Security Enforced)',
        passed: false,
        error: err.message,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 8: Clarification Answer Resumption
    // ─────────────────────────────────────────────────────────────
    try {
      // Create a fresh conversation for Worker 1
      const resetRes = await postJson(
        '/orchestrator/conversation/reset',
        {},
        tokenWorker1
      );
      const newConvId = resetRes.data?.data?.conversationId;
      if (!newConvId) throw new Error('Failed to reset conversation session.');
      cleanupConversationIds.push(newConvId);

      // Turn 1: Incomplete retrieval without household code
      const turn1Res = await postJson(
        '/orchestrator/process',
        {
          text: 'వివరాలు చూపించు',
          language: 'te',
          conversationId: newConvId,
        },
        tokenWorker1
      );

      if (turn1Res.data?.data?.status !== ExecutionStatus.CLARIFICATION_NEEDED) {
        throw new Error(
          `Expected status 'clarification_needed', got '${turn1Res.data?.data?.status}'`
        );
      }

      // Turn 2: Worker directly answers clarification question with household code
      const turn2Res = await postJson(
        '/orchestrator/process',
        {
          text: 'HH-VERIFY-488553',
          language: 'mixed',
          conversationId: newConvId,
        },
        tokenWorker1
      );

      if (turn2Res.data?.data?.status !== ExecutionStatus.SUCCESS) {
        throw new Error(
          `Expected status 'success' after answering clarification, got '${turn2Res.data?.data?.status}'`
        );
      }

      if (turn2Res.data?.data?.data?.householdCode !== 'HH-VERIFY-488553') {
        throw new Error(
          `Expected resolved householdCode 'HH-VERIFY-488553', got '${turn2Res.data?.data?.data?.householdCode}'`
        );
      }

      results.push({
        name: 'Test 8: Clarification Answer Resumption across Multi-Turn Flow',
        passed: true,
        details: { resumedHouseholdCode: turn2Res.data.data.data.householdCode },
      });
    } catch (err: any) {
      results.push({
        name: 'Test 8: Clarification Answer Resumption across Multi-Turn Flow',
        passed: false,
        error: err.message,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 9: Session Reset Endpoint & Memory Clearance
    // ─────────────────────────────────────────────────────────────
    try {
      // Step A: Setup an active conversation with target household
      const setupRes = await postJson(
        '/orchestrator/process',
        {
          text: 'HH-VERIFY-488553 వివరాలు చూపించు',
          language: 'te',
        },
        tokenWorker1
      );
      const activeConvId = setupRes.data?.data?.conversationId;
      if (activeConvId) cleanupConversationIds.push(activeConvId);

      // Step B: Reset conversation via endpoint
      const resetRes = await postJson(
        '/orchestrator/conversation/reset',
        {},
        tokenWorker1
      );
      const freshConvId = resetRes.data?.data?.conversationId;
      if (!freshConvId) throw new Error('Reset failed to produce new conversationId.');
      cleanupConversationIds.push(freshConvId);

      // Verify old conversation is now inactive
      const oldConv = await prisma.conversation.findUnique({
        where: { id: activeConvId },
      });
      if (oldConv?.isActive !== false) {
        throw new Error('Expected previous conversation to be marked isActive: false.');
      }

      // Step C: Spoken utterance referring to "that house" now has no context to recall
      const testRes = await postJson(
        '/orchestrator/process',
        {
          text: 'ఆ ఇంటికి visit save చెయ్యి',
          language: 'te',
          conversationId: freshConvId,
        },
        tokenWorker1
      );

      if (testRes.data?.data?.status !== ExecutionStatus.CLARIFICATION_NEEDED) {
        throw new Error(
          `Expected clarification_needed after session reset, got '${testRes.data?.data?.status}'`
        );
      }

      results.push({
        name: 'Test 9: Session Reset Endpoint & Complete Context Clearance',
        passed: true,
        details: { resetConversationId: freshConvId },
      });
    } catch (err: any) {
      results.push({
        name: 'Test 9: Session Reset Endpoint & Complete Context Clearance',
        passed: false,
        error: err.message,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 10: Zero Live Credit Spend & Mock Budget Verification
    // ─────────────────────────────────────────────────────────────
    try {
      const budgetState = sarvamBudgetTracker.getState();
      if (budgetState.currentSpentINR > 0 || budgetState.totalCalls > 0) {
        throw new Error(
          `Budget Leak: currentSpentINR = ₹${budgetState.currentSpentINR}, totalCalls = ${budgetState.totalCalls}`
        );
      }

      results.push({
        name: 'Test 10: Zero Live API Calls & ₹0.00 Sarvam Credit Spend',
        passed: true,
        details: {
          spentINR: `₹${budgetState.currentSpentINR.toFixed(4)}`,
          totalCalls: budgetState.totalCalls,
        },
      });
    } catch (err: any) {
      results.push({
        name: 'Test 10: Zero Live API Calls & ₹0.00 Sarvam Credit Spend',
        passed: false,
        error: err.message,
      });
    }

  } finally {
    // Teardown test server
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });

    // Cleanup created test records in Supabase
    try {
      if (cleanupVisitIds.length > 0) {
        await prisma.visitBeneficiary.deleteMany({
          where: { visitId: { in: cleanupVisitIds } },
        });
        await prisma.visit.deleteMany({
          where: { id: { in: cleanupVisitIds } },
        });
      }
      if (cleanupFollowUpIds.length > 0) {
        await prisma.followUp.deleteMany({
          where: { id: { in: cleanupFollowUpIds } },
        });
      }
      if (cleanupConversationIds.length > 0) {
        await prisma.conversationTurn.deleteMany({
          where: { conversationId: { in: cleanupConversationIds } },
        });
        await prisma.conversation.deleteMany({
          where: { id: { in: cleanupConversationIds } },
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
      if (cleanupHouseholdIds.length > 0) {
        await prisma.household.deleteMany({
          where: { id: { in: cleanupHouseholdIds } },
        });
      }
    } catch (cleanupErr: any) {
      console.warn('Cleanup error during teardown:', cleanupErr.message);
    }
  }

  // Summary Report
  console.log('\n===========================================================');
  console.log('CONVERSATIONAL MEMORY TEST EXECUTION SUMMARY:');
  console.log('===========================================================');
  let allPassed = true;
  for (const r of results) {
    if (r.passed) {
      console.log(`[PASS] ${r.name}`);
      if (r.details) console.log(`       Details: ${JSON.stringify(r.details)}`);
    } else {
      allPassed = false;
      console.error(`[FAIL] ${r.name}`);
      console.error(`       Error: ${r.error}`);
    }
  }
  console.log('===========================================================');
  console.log(`TOTAL: ${results.length} | PASSED: ${results.filter((r) => r.passed).length} | FAILED: ${results.filter((r) => !r.passed).length}`);
  console.log('===========================================================\n');

  if (!allPassed) {
    process.exit(1);
  }
}

runConversationalMemoryTests().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
