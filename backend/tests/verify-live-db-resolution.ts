import { prisma } from '../src/config/db';
import { EntityResolver } from '../src/modules/orchestrator/entityResolver/entityResolver';
import { TranscriptNormalizer } from '../src/modules/orchestrator/normalizer/transcriptNormalizer';
import { sarvamBudgetTracker } from '../src/modules/orchestrator/sarvamLlm/sarvamLlmAdapter';
import { AuthenticatedWorker } from '../src/types/express';

async function verifyLiveDbResolution() {
  console.log('===========================================================');
  console.log('VOICESAKHI LIVE DATABASE RESOLUTION VERIFICATION');
  console.log('===========================================================\n');

  // Verify Sarvam budget has zero calls
  const initialBudget = sarvamBudgetTracker.getState();
  console.log(`Initial Sarvam API Calls: ${initialBudget.totalCalls}, Credit Incurred: ₹${initialBudget.currentSpentINR.toFixed(2)}`);

  // 1. Fetch authorized baseline worker
  const workerRecord = await prisma.worker.findFirst({
    include: { village: true },
  });

  if (!workerRecord) {
    throw new Error('No baseline worker record found in database.');
  }

  const worker: AuthenticatedWorker = {
    id: workerRecord.id,
    authUserId: workerRecord.authUserId,
    villageId: workerRecord.villageId,
    fullName: workerRecord.fullName,
    phone: workerRecord.phone,
    preferredLanguage: workerRecord.preferredLanguage as any,
    village: workerRecord.village
      ? {
          id: workerRecord.village.id,
          name: workerRecord.village.name,
          phcId: workerRecord.village.phcId,
        }
      : undefined,
  };

  console.log('--- Authenticated Context ---');
  console.log(`Worker ID: ${worker.id}`);
  console.log(`Worker Village ID: ${worker.villageId}`);
  console.log(`Village Name: ${worker.village?.name}\n`);

  // 2. Fetch live households visible to this worker
  const actualHouseholds = await prisma.household.findMany({
    where: { villageId: worker.villageId },
    include: { beneficiaries: true },
  });

  console.log('--- Actual Household Records Visible in Village ---');
  console.log(`Total Households Found: ${actualHouseholds.length}`);
  actualHouseholds.forEach((h, i) => {
    console.log(`[${i + 1}] ID: ${h.id}`);
    console.log(`    Household Code: ${h.householdCode}`);
    console.log(`    Address/Landmarks: "${h.address}"`);
    console.log(`    Village ID: ${h.villageId}`);
    console.log(`    Beneficiaries Count: ${h.beneficiaries.length}`);
    h.beneficiaries.forEach((b) => {
      console.log(`      - Beneficiary ID: ${b.id}, Name: ${b.fullName}`);
    });
  });
  console.log('');

  const targetHh = actualHouseholds[0];
  if (!targetHh) {
    throw new Error('No household found in the worker village to test.');
  }

  const results: Array<{ test: string; passed: boolean; details: any }> = [];

  // TEST 1: Exact household code
  try {
    const res = await EntityResolver.resolveHousehold(worker, {
      householdCode: targetHh.householdCode,
    });
    const passed = res.resolved && res.household?.id === targetHh.id;
    results.push({
      test: `1. Exact household code ('${targetHh.householdCode}')`,
      passed,
      details: { resolved: res.resolved, matchStage: res.matchStage, matchedCode: res.household?.householdCode },
    });
  } catch (err: any) {
    results.push({ test: '1. Exact household code', passed: false, details: err.message });
  }

  // TEST 2: Spaced household code (e.g., "HH Verify 488553")
  try {
    const spokenText = `ఇవాళ ${targetHh.householdCode.replace(/-/g, ' ')} దగ్గర ఉన్న ఇంటికి వెళ్లాను`;
    const norm = TranscriptNormalizer.normalize(spokenText);
    const res = await EntityResolver.resolveHousehold(worker, norm);
    const passed = res.resolved && res.household?.id === targetHh.id;
    results.push({
      test: `2. Spaced household code ('${targetHh.householdCode.replace(/-/g, ' ')}')`,
      passed,
      details: { candidates: norm.householdCandidates, resolved: res.resolved, matchStage: res.matchStage },
    });
  } catch (err: any) {
    results.push({ test: '2. Spaced household code', passed: false, details: err.message });
  }

  // TEST 3: Landmark lookup
  try {
    // Target address contains "Near Panchayat Office" or "Main Bazaar Road"
    const landmark = targetHh.address.includes('Panchayat Office') ? 'Panchayat Office' : targetHh.address.split(',')[0].trim();
    const res = await EntityResolver.resolveHousehold(worker, {
      landmark,
      landmarks: [landmark],
    });
    const passed = res.resolved && res.household?.id === targetHh.id;
    results.push({
      test: `3. Landmark lookup ('${landmark}')`,
      passed,
      details: { resolved: res.resolved, matchStage: res.matchStage, matchedAddress: res.household?.address },
    });
  } catch (err: any) {
    results.push({ test: '3. Landmark lookup', passed: false, details: err.message });
  }

  // TEST 4: Beneficiary resolution
  try {
    // 4A: On the actual household (which has 0 beneficiaries currently)
    const emptyRes = EntityResolver.resolveBeneficiary(targetHh, 'Radha');
    const passedEmpty = emptyRes.resolved === false;

    // 4B: On a household with known beneficiaries to test matching algorithm
    const mockHhWithBen = {
      ...targetHh,
      beneficiaries: [
        { id: 'ben-001', fullName: 'Radha Devi' },
        { id: 'ben-002', fullName: 'Sunitha Kumari' },
      ],
    };
    const matchedRes = EntityResolver.resolveBeneficiary(mockHhWithBen, 'Radha');
    const passedMatch = matchedRes.resolved === true && matchedRes.beneficiary?.fullName === 'Radha Devi';

    results.push({
      test: '4. Beneficiary resolution (actual empty DB correctly unresolved; populated resolves cleanly)',
      passed: passedEmpty && passedMatch,
      details: {
        actualDbResult: emptyRes,
        populatedMatchResult: { resolved: matchedRes.resolved, name: matchedRes.beneficiary?.fullName },
      },
    });
  } catch (err: any) {
    results.push({ test: '4. Beneficiary resolution', passed: false, details: err.message });
  }

  // TEST 5: Wrong-village household
  try {
    const wrongVillageWorker: AuthenticatedWorker = {
      ...worker,
      villageId: 'b0000099-9999-9999-9999-999999999999',
    };
    const res = await EntityResolver.resolveHousehold(wrongVillageWorker, {
      householdCode: targetHh.householdCode,
    });
    const passed = res.resolved === false;
    results.push({
      test: '5. Wrong-village household rejection (tenant boundary enforced)',
      passed,
      details: { resolved: res.resolved, errorMessage: res.errorMessage },
    });
  } catch (err: any) {
    results.push({ test: '5. Wrong-village household', passed: false, details: err.message });
  }

  // TEST 6: Nonexistent household ('HH-VERIFY-001' with landmark 'water tank')
  try {
    const res = await EntityResolver.resolveHousehold(worker, {
      householdCode: 'HH-VERIFY-001',
      householdCandidates: ['HH-VERIFY-001', 'HHVERIFY001'],
      landmark: 'water tank',
      landmarks: ['water tank'],
    });
    const passed = res.resolved === false && res.errorMessage?.includes('Could not identify household');
    results.push({
      test: "6. Nonexistent household ('HH-VERIFY-001' with 'water tank' returns clear resolution error)",
      passed,
      details: { resolved: res.resolved, errorMessage: res.errorMessage },
    });
  } catch (err: any) {
    results.push({ test: '6. Nonexistent household', passed: false, details: err.message });
  }

  // Summary
  console.log('\n--- VERIFICATION TEST RESULTS ---');
  let allPassed = true;
  for (const r of results) {
    if (r.passed) {
      console.log(`✓ PASS: ${r.test}`);
      console.log(`   Details: ${JSON.stringify(r.details)}`);
    } else {
      allPassed = false;
      console.log(`✗ FAIL: ${r.test}`);
      console.log(`   Details: ${JSON.stringify(r.details)}`);
    }
  }

  const finalBudget = sarvamBudgetTracker.getState();
  console.log(`\nFinal Sarvam API Calls: ${finalBudget.totalCalls}, Total Spend: ₹${finalBudget.currentSpentINR.toFixed(2)}`);

  if (!allPassed) {
    process.exit(1);
  }
}

verifyLiveDbResolution()
  .catch((err) => {
    console.error('Verification failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
