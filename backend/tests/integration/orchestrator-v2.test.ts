/**
 * VoiceSakhi Intelligent Orchestrator V2 Integration Test Suite
 * 
 * Verifies:
 * 1. English household visit with follow-up
 * 2. Telugu household visit
 * 3. Telugu-English code-mixed visit (User failure scenario)
 * 4. Multi-token household identifier with spaces ("HH Verify 001")
 * 5. Full household identifier with hyphens ("HH-VERIFY-001")
 * 6. Household identified solely by unique landmark ("water tank")
 * 7. Multiple households sharing a landmark (Ambiguity clarification)
 * 8. Beneficiary name extraction ("Radha")
 * 9. Spoken next checkup date parsing ("December 2న" -> "2026-12-02")
 * 10. Missing household identifier (Clarification needed)
 * 11. Missing visit summary (Sensible grounded default)
 * 12. Ambiguous beneficiary reference within household (Clarification needed)
 * 13. Spoken retrieval of existing household records
 * 14. Spoken retrieval of pending follow-ups
 * 15. Strict village isolation (Cannot resolve household from another village)
 * 16. Unauthorized cross-tenant household access rejected
 * 17. Draft confirmation security (confirmed: false -> ZERO DB writes)
 * 18. Confirmed atomic database mutation (confirmed: true -> Visit + FollowUp created)
 * 19. Sarvam budget safety verification (sarvamBudgetTracker totalCalls === 0)
 */

process.env.NODE_ENV = 'test';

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

async function runOrchestratorV2Tests() {
  const results: TestResult[] = [];
  console.log('===========================================================');
  console.log('VOICESAKHI V2: TELUGU-ENGLISH UNDERSTANDING & ENTITY RESOLUTION');
  console.log('===========================================================\n');

  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;
  console.log(`Test server running at ${baseUrl}\n`);

  // Track created IDs for test cleanup
  const cleanupHouseholdIds: string[] = [];
  const cleanupWorkerIds: string[] = [];
  const cleanupVillageIds: string[] = [];
  const cleanupVisitIds: string[] = [];
  const cleanupFollowUpIds: string[] = [];

  // Helper for POST /orchestrator/process
  const postProcess = async (
    payload: {
      text: string;
      language?: string;
      confirmed?: boolean;
      overrideParameters?: any;
    },
    token: string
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
    if (res.status !== 200) {
      console.error(`HTTP ${res.status} from /orchestrator/process:`, JSON.stringify(data));
    }
    return { status: res.status, data };
  };

  try {
    // ─── SETUP TEST SEED DATA ───
    const baseWorker = await prisma.worker.findFirst({
      include: { village: true },
    });
    if (!baseWorker) throw new Error('Baseline worker not found in database.');
    const tokenWorker1 = `Bearer test-worker:${baseWorker.id}`;

    const phc = await prisma.phc.findFirst();
    if (!phc) throw new Error('PHC not found in database.');

    const suffix = Date.now().toString().slice(-5);

    // Primary test household: HH-VERIFY-001 with water tank address
    const testHhCode = `HH-VERIFY-001`;
    // Clean up if already exists from prior runs
    const existingHh = await prisma.household.findFirst({
      where: { villageId: baseWorker.villageId, householdCode: testHhCode },
      include: { beneficiaries: true, visits: true, followUps: true },
    });
    if (existingHh) {
      await prisma.visitBeneficiary.deleteMany({ where: { visit: { householdId: existingHh.id } } });
      await prisma.visit.deleteMany({ where: { householdId: existingHh.id } });
      await prisma.followUp.deleteMany({ where: { householdId: existingHh.id } });
      await prisma.beneficiary.deleteMany({ where: { householdId: existingHh.id } });
      await prisma.household.delete({ where: { id: existingHh.id } });
    }

    const hhVerify = await prisma.household.create({
      data: {
        villageId: baseWorker.villageId,
        householdCode: testHhCode,
        address: 'Near Community Water Tank, South Lane',
      },
    });
    cleanupHouseholdIds.push(hhVerify.id);

    const radhaBeneficiary = await prisma.beneficiary.create({
      data: {
        householdId: hhVerify.id,
        fullName: 'Radha Test',
        gender: 'Female',
        dateOfBirth: new Date('1994-08-10'),
      },
    });

    // Household with ambiguous beneficiaries (two Priyas)
    const hhAmbiguousBen = await prisma.household.create({
      data: {
        villageId: baseWorker.villageId,
        householdCode: `HH-AMBIG-BEN-${suffix}`,
        address: 'Main Bazaar Road',
      },
    });
    cleanupHouseholdIds.push(hhAmbiguousBen.id);

    await prisma.beneficiary.create({
      data: {
        householdId: hhAmbiguousBen.id,
        fullName: 'Priya Devi',
        gender: 'Female',
      },
    });
    await prisma.beneficiary.create({
      data: {
        householdId: hhAmbiguousBen.id,
        fullName: 'Priya Kumari',
        gender: 'Female',
      },
    });

    // Two households sharing the same landmark ("Community Well") in Worker 1's village
    const hhWell1 = await prisma.household.create({
      data: {
        villageId: baseWorker.villageId,
        householdCode: `HH-WELL-1-${suffix}`,
        address: 'Beside Community Well North',
      },
    });
    cleanupHouseholdIds.push(hhWell1.id);

    const hhWell2 = await prisma.household.create({
      data: {
        villageId: baseWorker.villageId,
        householdCode: `HH-WELL-2-${suffix}`,
        address: 'Opposite Community Well South',
      },
    });
    cleanupHouseholdIds.push(hhWell2.id);

    // Village 2 & Worker 2 for cross-tenant multi-village tests
    const village2 = await prisma.village.create({
      data: {
        phcId: phc.id,
        name: `Isolated Village V2 ${suffix}`,
      },
    });
    cleanupVillageIds.push(village2.id);

    const worker2 = await prisma.worker.create({
      data: {
        villageId: village2.id,
        fullName: 'Worker 2 Isolated',
        preferredLanguage: 'te',
      },
    });
    cleanupWorkerIds.push(worker2.id);
    const tokenWorker2 = `Bearer test-worker:${worker2.id}`;

    const hhVillage2 = await prisma.household.create({
      data: {
        villageId: village2.id,
        householdCode: `HH-VILLAGE2-${suffix}`,
        address: 'Village 2 Center',
      },
    });
    cleanupHouseholdIds.push(hhVillage2.id);

    // Pre-existing pending follow-up for Worker 1
    const initialFollowUp = await prisma.followUp.create({
      data: {
        workerId: baseWorker.id,
        householdId: hhVerify.id,
        beneficiaryId: radhaBeneficiary.id,
        title: 'Weekly blood sugar check for Radha',
        dueDate: new Date('2026-12-01'),
        status: 'pending',
      },
    });
    cleanupFollowUpIds.push(initialFollowUp.id);

    // ─────────────────────────────────────────────────────────────
    // TEST 1: English household visit with follow-up
    // ─────────────────────────────────────────────────────────────
    try {
      const text = 'I visited household HH-VERIFY-001 today. Radha was present. We discussed nutrition and scheduled follow-up on December 5.';
      const { status, data } = await postProcess({ text, confirmed: false }, tokenWorker1);

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CONFIRMATION_REQUIRED &&
        data.data.intent === IntentType.CREATE_VISIT &&
        data.data.data.draft.householdCode === 'HH-VERIFY-001' &&
        data.data.data.draft.beneficiaryIds.includes(radhaBeneficiary.id) &&
        data.data.data.draft.followUpDraft?.dueDate?.includes('2026-12-05');

      results.push({ name: 'TEST 1: English household visit parses code, beneficiary, and follow-up', passed, details: data.data.data });
    } catch (err: any) {
      results.push({ name: 'TEST 1: English household visit parses code, beneficiary, and follow-up', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 2: Telugu household visit
    // ─────────────────────────────────────────────────────────────
    try {
      const text = 'ఇవాళ HH-VERIFY-001 ఇంటికి వెళ్లాను. Radha ని కలిశాను. Checkup పూర్తయింది. Next checkup December 5న ఉంది.';
      const { status, data } = await postProcess({ text, language: 'te', confirmed: false }, tokenWorker1);

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CONFIRMATION_REQUIRED &&
        data.data.intent === IntentType.CREATE_VISIT &&
        data.data.data.draft.householdCode === 'HH-VERIFY-001' &&
        data.data.data.draft.beneficiaryIds.includes(radhaBeneficiary.id) &&
        data.data.data.draft.followUpDraft?.dueDate?.includes('2026-12-05');

      results.push({ name: 'TEST 2: Telugu household visit extracts visit and scheduled checkup', passed, details: data.data.data });
    } catch (err: any) {
      results.push({ name: 'TEST 2: Telugu household visit extracts visit and scheduled checkup', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 3: User Failure Scenario — Telugu-English Code-Mixed Visit
    // "ఇవాళ HH Verify 001 water tank దగ్గర ఉన్న ఇంటికి వెళ్లాను. అక్కడ Radha అనే beneficiary ని visit చేశాను మరియు next checkup December 2న ఉంది. Thank you."
    // ─────────────────────────────────────────────────────────────
    try {
      const failureTranscript = 'ఇవాళ HH Verify 001 water tank దగ్గర ఉన్న ఇంటికి వెళ్లాను. అక్కడ Radha అనే beneficiary ని visit చేశాను మరియు next checkup December 2న ఉంది. Thank you.';
      const { status, data } = await postProcess({ text: failureTranscript, language: 'mixed', confirmed: false }, tokenWorker1);

      const draft = data.data?.data?.draft;
      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CONFIRMATION_REQUIRED &&
        data.data.intent === IntentType.CREATE_VISIT &&
        draft?.householdCode === 'HH-VERIFY-001' &&
        draft?.householdAddress === 'Near Community Water Tank, South Lane' &&
        draft?.beneficiaryIds?.includes(radhaBeneficiary.id) &&
        draft?.followUpDraft?.dueDate?.includes('2026-12-02');

      results.push({
        name: 'TEST 3: User Failure Scenario — Resolves multi-token code, landmark, Radha, and Dec 2 follow-up',
        passed,
        details: { response: data.data },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 3: User Failure Scenario', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 4: Multi-token household identifier with spaces ("HH Verify 001")
    // ─────────────────────────────────────────────────────────────
    try {
      const text = 'I visited HH Verify 001 today for routine health checkup.';
      const { status, data } = await postProcess({ text, confirmed: false }, tokenWorker1);

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CONFIRMATION_REQUIRED &&
        data.data.data.draft.householdCode === 'HH-VERIFY-001';

      results.push({ name: 'TEST 4: Spaced household code ("HH Verify 001") normalizes to HH-VERIFY-001', passed, details: data.data });
    } catch (err: any) {
      results.push({ name: 'TEST 4: Spaced household code normalizes', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 5: Hyphenated household identifier ("HH-VERIFY-001")
    // ─────────────────────────────────────────────────────────────
    try {
      const text = 'I visited HH-VERIFY-001 today.';
      const { status, data } = await postProcess({ text, confirmed: false }, tokenWorker1);

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CONFIRMATION_REQUIRED &&
        data.data.data.draft.householdCode === 'HH-VERIFY-001';

      results.push({ name: 'TEST 5: Exact hyphenated household code resolves directly', passed });
    } catch (err: any) {
      results.push({ name: 'TEST 5: Exact hyphenated household code resolves directly', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 6: Household identified solely by unique landmark ("water tank")
    // ─────────────────────────────────────────────────────────────
    try {
      const text = 'water tank దగ్గర ఉన్న ఇంటికి వెళ్లాను. Radha ని visit చేశాను.';
      const { status, data } = await postProcess({ text, language: 'te', confirmed: false }, tokenWorker1);

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CONFIRMATION_REQUIRED &&
        data.data.data.draft.householdCode === 'HH-VERIFY-001' &&
        data.data.data.matchStage === 'landmark_match';

      results.push({ name: 'TEST 6: Unique spoken landmark ("water tank") resolves household without code', passed, details: data.data });
    } catch (err: any) {
      results.push({ name: 'TEST 6: Unique spoken landmark resolves household', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 7: Multiple households sharing a landmark (Ambiguity clarification)
    // ─────────────────────────────────────────────────────────────
    try {
      const text = 'Community Well దగ్గర ఉన్న ఇంటికి విజిట్ చేశాను.';
      const { status, data } = await postProcess({ text, language: 'te', confirmed: false }, tokenWorker1);

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CLARIFICATION_NEEDED &&
        data.data.message.includes('Multiple households found near') &&
        data.data.message.includes('Community Well');

      results.push({ name: 'TEST 7: Ambiguous landmark across multiple households prompts for specific code', passed, details: data.data });
    } catch (err: any) {
      results.push({ name: 'TEST 7: Ambiguous landmark across multiple households', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 8: Beneficiary name extraction ("Radha")
    // ─────────────────────────────────────────────────────────────
    try {
      const text = 'Visited HH-VERIFY-001 and consulted Radha regarding prenatal care.';
      const { status, data } = await postProcess({ text, confirmed: false }, tokenWorker1);

      const passed =
        status === 200 &&
        data.data.data.draft.beneficiaryIds.includes(radhaBeneficiary.id) &&
        data.data.data.draft.beneficiaryName === 'Radha Test';

      results.push({ name: 'TEST 8: Beneficiary name correctly mapped to database beneficiary ID', passed });
    } catch (err: any) {
      results.push({ name: 'TEST 8: Beneficiary name mapped', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 9: Next checkup date extraction ("December 2న" -> "2026-12-02")
    // ─────────────────────────────────────────────────────────────
    try {
      const text = 'Visited HH-VERIFY-001, next checkup December 2న ఉంది.';
      const { status, data } = await postProcess({ text, language: 'te', confirmed: false }, tokenWorker1);

      const dueDate = data.data?.data?.draft?.followUpDraft?.dueDate;
      const passed =
        status === 200 &&
        dueDate !== undefined &&
        dueDate.startsWith('2026-12-02');

      results.push({ name: 'TEST 9: Spoken Telugu-English checkup date "December 2న" parses to ISO 2026-12-02', passed, details: { dueDate } });
    } catch (err: any) {
      results.push({ name: 'TEST 9: Spoken checkup date parses to ISO', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 10: Missing household identifier triggers clarification
    // ─────────────────────────────────────────────────────────────
    try {
      const text = 'I visited a house today and checked the baby.';
      const { status, data } = await postProcess({ text, confirmed: false }, tokenWorker1);

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CLARIFICATION_NEEDED &&
        (data.data.message.includes('Which household') || data.data.clarificationQuestion?.includes('household'));

      results.push({ name: 'TEST 10: Request missing household identifier triggers clarification', passed, details: data.data });
    } catch (err: any) {
      results.push({ name: 'TEST 10: Request missing household identifier triggers clarification', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 11: Grounded visit summary generation
    // ─────────────────────────────────────────────────────────────
    try {
      const text = 'ఇవాళ HH-VERIFY-001 ఇంటికి వెళ్లాను.';
      const { status, data } = await postProcess({ text, language: 'te', confirmed: false }, tokenWorker1);

      const summary = data.data?.data?.draft?.summary;
      const passed =
        status === 200 &&
        summary &&
        summary.length >= 3;

      results.push({ name: 'TEST 11: Missing explicit summary generates valid grounded summary', passed, details: { summary } });
    } catch (err: any) {
      results.push({ name: 'TEST 11: Missing explicit summary generates valid summary', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 12: Ambiguous beneficiary reference within household prompts clarification
    // ─────────────────────────────────────────────────────────────
    try {
      const text = `Log a visit for household ${hhAmbiguousBen.householdCode} for beneficiary Priya`;
      const { status, data } = await postProcess({ text, confirmed: false }, tokenWorker1);

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CLARIFICATION_NEEDED &&
        data.data.message.includes('Priya Devi') &&
        data.data.message.includes('Priya Kumari');

      results.push({ name: 'TEST 12: Multiple matching beneficiaries within household prompts for clarification', passed, details: data.data });
    } catch (err: any) {
      results.push({ name: 'TEST 12: Multiple matching beneficiaries within household prompts clarification', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 13: Spoken retrieval of existing household records
    // ─────────────────────────────────────────────────────────────
    try {
      const text = 'HH-VERIFY-001 వివరాలు చూపించు';
      const { status, data } = await postProcess({ text, language: 'te' }, tokenWorker1);

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.SUCCESS &&
        data.data.data.householdCode === 'HH-VERIFY-001' &&
        Array.isArray(data.data.data.beneficiaries);

      results.push({ name: 'TEST 13: Spoken Telugu request retrieves household records and beneficiaries', passed, details: data.data });
    } catch (err: any) {
      results.push({ name: 'TEST 13: Spoken request retrieves household records', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 14: Spoken retrieval of pending follow-ups
    // ─────────────────────────────────────────────────────────────
    try {
      const text = 'What are my pending follow-ups for this week?';
      const { status, data } = await postProcess({ text }, tokenWorker1);

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.SUCCESS &&
        data.data.data.total >= 1 &&
        data.data.data.followUps.some((f: any) => f.id === initialFollowUp.id);

      results.push({ name: 'TEST 14: Spoken query retrieves authenticated worker pending follow-ups', passed, details: data.data });
    } catch (err: any) {
      results.push({ name: 'TEST 14: Spoken query retrieves pending follow-ups', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 15: Village isolation — Cannot resolve household from another village
    // ─────────────────────────────────────────────────────────────
    try {
      // Worker 1 attempts to resolve Household in Village 2
      const text = `Log a visit for household ${hhVillage2.householdCode} summary routine checkup`;
      const { status, data } = await postProcess({ text, confirmed: false }, tokenWorker1);

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CLARIFICATION_NEEDED &&
        (data.data.message.includes('Could not identify household') || data.data.message.includes('not found in your village'));

      results.push({ name: 'TEST 15: Strict village isolation prevents Worker from resolving other village households', passed, details: data.data });
    } catch (err: any) {
      results.push({ name: 'TEST 15: Strict village isolation prevents resolving other village households', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 16: Unauthorized cross-tenant household access rejected
    // ─────────────────────────────────────────────────────────────
    try {
      // Worker 2 attempts to retrieve HH-VERIFY-001 (owned by Village 1)
      const text = `Show me household ${testHhCode} details`;
      const { status, data } = await postProcess({ text }, tokenWorker2);

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CLARIFICATION_NEEDED &&
        (data.data.message.includes('in your village') || data.data.message.includes('not found'));

      results.push({ name: 'TEST 16: Multi-tenant tenant boundary blocks unauthorized cross-village retrieval', passed, details: data.data });
    } catch (err: any) {
      results.push({ name: 'TEST 16: Multi-tenant tenant boundary blocks cross-village retrieval', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 17: Draft confirmation security (confirmed: false -> ZERO DB writes)
    // ─────────────────────────────────────────────────────────────
    try {
      const initialVisitCount = await prisma.visit.count({ where: { workerId: baseWorker.id } });
      const initialFollowUpCount = await prisma.followUp.count({ where: { workerId: baseWorker.id } });

      const text = 'Log a visit for household HH-VERIFY-001 summary General checkup and next visit December 10';
      const { status, data } = await postProcess({ text, confirmed: false }, tokenWorker1);

      const afterVisitCount = await prisma.visit.count({ where: { workerId: baseWorker.id } });
      const afterFollowUpCount = await prisma.followUp.count({ where: { workerId: baseWorker.id } });

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.CONFIRMATION_REQUIRED &&
        data.data.actionPlan.requiresConfirmation === true &&
        data.data.actionPlan.confirmed === false &&
        afterVisitCount === initialVisitCount &&
        afterFollowUpCount === initialFollowUpCount;

      results.push({ name: 'TEST 17: Draft confirmation policy strictly enforced; ZERO database writes when unconfirmed', passed });
    } catch (err: any) {
      results.push({ name: 'TEST 17: Draft confirmation policy strictly enforced', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 18: Confirmed atomic persistence (confirmed: true -> Visit + FollowUp created)
    // ─────────────────────────────────────────────────────────────
    try {
      const initialVisitCount = await prisma.visit.count({ where: { workerId: baseWorker.id } });
      const initialFollowUpCount = await prisma.followUp.count({ where: { workerId: baseWorker.id } });

      const text = 'Log a visit for household HH-VERIFY-001 with Radha summary High BP counseling and next checkup December 10';
      const { status, data } = await postProcess({ text, confirmed: true }, tokenWorker1);

      const afterVisitCount = await prisma.visit.count({ where: { workerId: baseWorker.id } });
      const afterFollowUpCount = await prisma.followUp.count({ where: { workerId: baseWorker.id } });

      const createdVisit = data.data?.data;
      const createdFollowUp = createdVisit?.createdFollowUp;

      if (createdVisit?.id) cleanupVisitIds.push(createdVisit.id);
      if (createdFollowUp?.id) cleanupFollowUpIds.push(createdFollowUp.id);

      const passed =
        status === 200 &&
        data.data.status === ExecutionStatus.SUCCESS &&
        createdVisit?.id !== undefined &&
        createdVisit?.summary.includes('BP') &&
        createdFollowUp?.id !== undefined &&
        String(createdFollowUp?.dueDate).includes('2026-12-10') &&
        afterVisitCount === initialVisitCount + 1 &&
        afterFollowUpCount === initialFollowUpCount + 1;

      results.push({
        name: 'TEST 18: Confirmed visit and scheduled follow-up are atomically persisted in single transaction',
        passed,
        details: { createdVisitId: createdVisit?.id, createdFollowUpId: createdFollowUp?.id },
      });
    } catch (err: any) {
      results.push({ name: 'TEST 18: Confirmed visit and follow-up persisted', passed: false, error: err.message });
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 19: Sarvam Budget Safety & Zero Live API Calls Verification
    // ─────────────────────────────────────────────────────────────
    try {
      const budgetState = sarvamBudgetTracker.getState();
      const passed =
        budgetState.totalCalls === 0 &&
        budgetState.currentSpentINR === 0;

      results.push({
        name: 'TEST 19: Sarvam budget safety verified — ZERO live API calls and ₹0.00 credit incurred during tests',
        passed,
        details: budgetState,
      });
    } catch (err: any) {
      results.push({ name: 'TEST 19: Sarvam budget safety verified', passed: false, error: err.message });
    }

  } finally {
    // ─── TEARDOWN & CLEANUP ───
    try {
      if (cleanupVisitIds.length > 0) {
        await prisma.visitBeneficiary.deleteMany({ where: { visitId: { in: cleanupVisitIds } } });
        await prisma.visit.deleteMany({ where: { id: { in: cleanupVisitIds } } });
      }
      if (cleanupFollowUpIds.length > 0) {
        await prisma.followUp.deleteMany({ where: { id: { in: cleanupFollowUpIds } } });
      }
      if (cleanupHouseholdIds.length > 0) {
        await prisma.visitBeneficiary.deleteMany({ where: { visit: { householdId: { in: cleanupHouseholdIds } } } });
        await prisma.visit.deleteMany({ where: { householdId: { in: cleanupHouseholdIds } } });
        await prisma.followUp.deleteMany({ where: { householdId: { in: cleanupHouseholdIds } } });
        await prisma.beneficiary.deleteMany({ where: { householdId: { in: cleanupHouseholdIds } } });
        await prisma.household.deleteMany({ where: { id: { in: cleanupHouseholdIds } } });
      }
      if (cleanupWorkerIds.length > 0) {
        await prisma.worker.deleteMany({ where: { id: { in: cleanupWorkerIds } } });
      }
      if (cleanupVillageIds.length > 0) {
        await prisma.village.deleteMany({ where: { id: { in: cleanupVillageIds } } });
      }
    } catch (cleanupErr) {
      console.warn('Cleanup warning:', cleanupErr);
    }

    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  // ─── PRINT SUMMARY ───
  console.log('\n--- V2 ORCHESTRATOR TEST EXECUTION SUMMARY ---');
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

  console.log(`\nTotal: ${results.length} | Passed: ${results.filter((r) => r.passed).length} | Failed: ${results.filter((r) => !r.passed).length}\n`);

  if (allPassed) {
    console.log('ALL V2 ORCHESTRATOR REGRESSION TESTS PASSED CLEANLY.');
    process.exit(0);
  } else {
    console.error('SOME V2 ORCHESTRATOR REGRESSION TESTS FAILED.');
    process.exit(1);
  }
}

runOrchestratorV2Tests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
