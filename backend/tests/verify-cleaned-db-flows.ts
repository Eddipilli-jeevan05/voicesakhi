process.env.NODE_ENV = 'test';
process.env.SARVAM_AI_TESTING_MODE = 'true';

import http from 'http';
import { createApp } from '../src/app';
import { prisma } from '../src/config/db';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    throw new Error(msg);
  }
}

async function runVerification() {
  console.log('====================================================');
  console.log('VOICESAKHI POST-CLEANUP FUNCTIONALITY VERIFICATION');
  console.log('====================================================\n');

  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  console.log(`Verification test server running at ${baseUrl}\n`);

  const workerToken = 'Bearer test-worker:c0000001-0000-0000-0000-000000000001';

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Worker Login & Profile Resolution
    // -------------------------------------------------------------------------
    console.log('[TEST 1] Testing Worker Login / Profile (/worker/me)...');
    const meRes = await fetch(`${baseUrl}/worker/me`, {
      headers: { Authorization: workerToken },
    });
    const meData = await meRes.json();
    assert(meRes.status === 200, `Expected 200 from /worker/me, got ${meRes.status}`);
    assert(meData.data.fullName === 'K. Lakshmi Devi', `Expected worker K. Lakshmi Devi, got ${meData.data?.fullName}`);
    assert(meData.data.village.name === 'Thungathurthy', `Expected village Thungathurthy, got ${meData.data?.village?.name}`);
    assert(meData.data.village.phc.name === 'Chandur Primary Health Centre', `Expected PHC Chandur Primary Health Centre, got ${meData.data?.village?.phc?.name}`);
    assert(meData.data.authUserId === 'de4913ad-1d42-4c42-a39c-95f3ee38a854', `Expected authUserId de4913ad-1d42-4c42-a39c-95f3ee38a854, got ${meData.data?.authUserId}`);
    console.log(`  ✓ Worker profile verified: ${meData.data.fullName} in ${meData.data.village.name}`);

    // -------------------------------------------------------------------------
    // TEST 2: Spoken & REST Household Retrieval
    // -------------------------------------------------------------------------
    console.log('\n[TEST 2] Testing Spoken Household Retrieval...');
    const hhRes = await fetch(`${baseUrl}/orchestrator/process`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: workerToken,
      },
      body: JSON.stringify({
        text: 'Show details of household HH-VERIFY-488553',
        language: 'en',
      }),
    });
    const hhData = await hhRes.json();
    assert(hhRes.status === 200, `Expected 200 from orchestrator, got ${hhRes.status}`);
    assert(hhData.status === 'success', `Expected outer status success, got ${hhData.status}`);
    assert(hhData.data.status === 'success', `Expected orchestrator status success, got ${hhData.data?.status}`);
    const household = hhData.data.data;
    assert(household?.householdCode === 'HH-VERIFY-488553', `Expected household HH-VERIFY-488553, got ${household?.householdCode}`);
    assert(household?.beneficiaries?.length === 3, `Expected 3 beneficiaries, got ${household?.beneficiaries?.length}`);
    const bNames = household.beneficiaries.map((b: any) => b.fullName).join(', ');
    console.log(`  ✓ Spoken household retrieval verified: ${household.householdCode} with beneficiaries: ${bNames}`);

    // -------------------------------------------------------------------------
    // TEST 3: Spoken & REST Visit Retrieval
    // -------------------------------------------------------------------------
    console.log('\n[TEST 3] Testing Spoken Visit Retrieval...');
    const visitRetRes = await fetch(`${baseUrl}/orchestrator/process`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: workerToken,
      },
      body: JSON.stringify({
        text: 'Show visit history for household HH-VERIFY-488553',
        language: 'en',
      }),
    });
    const visitRetData = await visitRetRes.json();
    assert(visitRetRes.status === 200, `Expected 200 from orchestrator, got ${visitRetRes.status}`);
    assert(visitRetData.status === 'success', `Expected outer status success, got ${visitRetData.status}`);
    assert(visitRetData.data.status === 'success', `Expected orchestrator status success, got ${visitRetData.data?.status}`);
    const visitHistory = visitRetData.data.data;
    assert(visitHistory?.visits?.length === 2, `Expected 2 visits retrieved, got ${visitHistory?.visits?.length}`);
    console.log(`  ✓ Spoken visit retrieval verified: found ${visitHistory.visits.length} meaningful visits:`);
    visitHistory.visits.forEach((v: any, idx: number) => {
      console.log(`     ${idx + 1}. [${v.id}] ${v.summary}`);
    });

    // -------------------------------------------------------------------------
    // TEST 4: Visit Creation End-to-End (Draft -> Confirmation -> Persistence -> Cleanup)
    // -------------------------------------------------------------------------
    console.log('\n[TEST 4] Testing Spoken Visit Creation End-to-End...');
    // 4a: Draft creation
    const draftRes = await fetch(`${baseUrl}/orchestrator/process`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: workerToken,
      },
      body: JSON.stringify({
        text: 'Record a visit for household HH-VERIFY-488553 with regular home checkup and normal health',
        language: 'en',
        confirmed: false,
      }),
    });
    const draftData = await draftRes.json();
    assert(draftRes.status === 200, `Expected 200 from draft creation, got ${draftRes.status}`);
    assert(draftData.data.status === 'confirmation_required', `Expected confirmation_required, got ${draftData.data?.status}`);
    assert(draftData.data.data?.draftType === 'visit', 'Expected draftType visit');
    const pendingDraft = draftData.data.data.draft;
    console.log(`  ✓ Draft generated for confirmation: "${pendingDraft.summary}" on household ${pendingDraft.householdCode}`);

    // 4b: Explicit confirmation and write persistence
    const confirmRes = await fetch(`${baseUrl}/orchestrator/process`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: workerToken,
      },
      body: JSON.stringify({
        text: 'Record a visit for household HH-VERIFY-488553 with regular home checkup and normal health',
        language: 'en',
        confirmed: true,
        conversationId: draftData.data.conversationId,
        overrideParameters: pendingDraft,
      }),
    });
    const confirmData = await confirmRes.json();
    assert(confirmRes.status === 200, `Expected 200 from confirmation, got ${confirmRes.status}`);
    assert(confirmData.data.status === 'success', `Expected success from confirmation, got ${confirmData.data?.status}`);
    const createdVisit = confirmData.data.data;
    assert(Boolean(createdVisit?.id), 'Expected created visit id');
    console.log(`  ✓ Visit created and persisted: ${createdVisit.id}`);

    // 4c: Verify in database
    const dbVisit = await prisma.visit.findUnique({
      where: { id: createdVisit.id },
    });
    assert(Boolean(dbVisit), 'Visit must exist in database');
    console.log(`  ✓ Verified visit record in database: ${dbVisit?.id} - "${dbVisit?.summary}"`);

    // 4d: Clean up created test visit and conversational session to keep demo database in the approved target state
    await prisma.visit.delete({ where: { id: createdVisit.id } });
    await prisma.conversationTurn.deleteMany({});
    await prisma.conversation.deleteMany({});
    console.log('  ✓ Cleaned up test visit and conversation turns to preserve pristine demo database');

    console.log('\n====================================================');
    console.log('ALL POST-CLEANUP WORKFLOW TESTS PASSED (4/4)!');
    console.log('====================================================');
  } catch (err: any) {
    console.error('Verification failed:', err);
    process.exitCode = 1;
  } finally {
    server.close();
    await prisma.$disconnect();
  }
}

runVerification();
