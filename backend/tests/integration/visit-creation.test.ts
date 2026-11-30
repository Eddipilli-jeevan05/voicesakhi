process.env.NODE_ENV = 'test';

import http from 'http';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/db';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

async function runTests() {
  console.log('===========================================================');
  console.log('VOICESAKHI PHASE 4C.1: MANUAL VISIT CREATION & CONFIRMATION');
  console.log('===========================================================\n');

  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;
  console.log(`Test server running at ${baseUrl}\n`);

  // Baseline worker in primary village
  const worker1 = await prisma.worker.findFirst({
    include: { village: true },
  });
  if (!worker1) throw new Error('Baseline worker not found in database.');
  const tokenWorker1 = `Bearer test-worker:${worker1.id}`;

  // Secondary village & worker for cross-village isolation
  const phc = await prisma.phc.findFirst();
  if (!phc) throw new Error('PHC not found in database.');

  const tempVillage2 = await prisma.village.create({
    data: {
      phcId: phc.id,
      name: `Temp Village 4C.1 ${Date.now()}`,
    },
  });

  const tempWorker2 = await prisma.worker.create({
    data: {
      villageId: tempVillage2.id,
      fullName: 'Worker 2 (Separate Village)',
      preferredLanguage: 'te',
    },
  });
  const tokenWorker2 = `Bearer test-worker:${tempWorker2.id}`;

  const ts = Date.now().toString().slice(-5);

  // Household A in Worker 1's village
  const testHhA = await prisma.household.create({
    data: {
      villageId: worker1.villageId,
      householdCode: `HH-4C-A-${ts}`,
      address: `North Street House A ${ts}`,
    },
  });

  // Household B in Worker 1's village
  const testHhB = await prisma.household.create({
    data: {
      villageId: worker1.villageId,
      householdCode: `HH-4C-B-${ts}`,
      address: `South Street House B ${ts}`,
    },
  });

  // Household in Village 2 (Worker 2's village)
  const testHhVillage2 = await prisma.household.create({
    data: {
      villageId: tempVillage2.id,
      householdCode: `HH-4C-V2-${ts}`,
      address: `Village 2 House ${ts}`,
    },
  });

  // Beneficiaries in Household A
  const benA1 = await prisma.beneficiary.create({
    data: {
      householdId: testHhA.id,
      fullName: `Beneficiary A1 ${ts}`,
      gender: 'Female',
    },
  });
  const benA2 = await prisma.beneficiary.create({
    data: {
      householdId: testHhA.id,
      fullName: `Beneficiary A2 ${ts}`,
      gender: 'Male',
    },
  });

  // Beneficiary in Household B
  const benB1 = await prisma.beneficiary.create({
    data: {
      householdId: testHhB.id,
      fullName: `Beneficiary B1 ${ts}`,
      gender: 'Female',
    },
  });

  const createdVisitIds: string[] = [];

  try {
    // -------------------------------------------------------------
    // Test 1: Missing authentication rejected with 401
    // -------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          householdId: testHhA.id,
          visitDate: new Date().toISOString(),
          language: 'te',
          summary: 'Unauthenticated visit attempt',
        }),
      });
      if (res.status !== 401) throw new Error(`Expected 401, got ${res.status}`);
      results.push({ name: '1. Missing authentication rejected with 401 Unauthorized', passed: true });
    } catch (e: any) {
      results.push({ name: '1. Missing authentication rejected with 401 Unauthorized', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 2: Valid visit creation
    // -------------------------------------------------------------
    let validVisitId = '';
    try {
      const visitPayload = {
        householdId: testHhA.id,
        visitDate: new Date().toISOString(),
        language: 'te',
        summary: 'Regular antenatal maternal checkup and iron supplementation verified.',
        notes: 'BP normal at 118/78 mmHg.',
        beneficiaryIds: [benA1.id],
      };

      const res = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify(visitPayload),
      });

      const data = await res.json();
      if (res.status !== 201) throw new Error(`Expected 201, got ${res.status}: ${JSON.stringify(data)}`);
      if (!data.data?.id || data.data.workerId !== worker1.id) {
        throw new Error('Persisted visit missing ID or worker scoping');
      }
      if (data.data.beneficiaries.length !== 1 || data.data.beneficiaries[0].id !== benA1.id) {
        throw new Error('Beneficiary association was not properly populated');
      }

      validVisitId = data.data.id;
      createdVisitIds.push(validVisitId);
      results.push({ name: '2. Valid visit creation returns 201 and populated record', passed: true });
    } catch (e: any) {
      results.push({ name: '2. Valid visit creation returns 201 and populated record', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 3: Invalid household ID (malformed UUID & non-existent)
    // -------------------------------------------------------------
    try {
      const resMalformed = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdId: 'not-a-valid-uuid',
          visitDate: new Date().toISOString(),
          language: 'te',
          summary: 'Testing malformed UUID',
        }),
      });
      if (resMalformed.status !== 400) throw new Error(`Expected 400 for malformed UUID, got ${resMalformed.status}`);

      const resNonExistent = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdId: 'f0000000-0000-0000-0000-000000000000',
          visitDate: new Date().toISOString(),
          language: 'te',
          summary: 'Testing non-existent household',
        }),
      });
      if (resNonExistent.status !== 404) throw new Error(`Expected 404 for non-existent household, got ${resNonExistent.status}`);

      results.push({ name: '3. Rejects malformed (400) and non-existent (404) household IDs', passed: true });
    } catch (e: any) {
      results.push({ name: '3. Rejects malformed (400) and non-existent (404) household IDs', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 4: Household outside worker's village rejected (404 Isolation)
    // -------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdId: testHhVillage2.id,
          visitDate: new Date().toISOString(),
          language: 'te',
          summary: 'Attempting visit in another village',
        }),
      });
      if (res.status !== 404) throw new Error(`Expected 404 isolation error, got ${res.status}`);
      results.push({ name: '4. Household outside worker village strictly rejected (404 Isolation)', passed: true });
    } catch (e: any) {
      results.push({ name: '4. Household outside worker village strictly rejected (404 Isolation)', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 5: Beneficiary belonging to another household rejected (400)
    // -------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdId: testHhA.id,
          visitDate: new Date().toISOString(),
          language: 'te',
          summary: 'Testing cross-household beneficiary inclusion',
          beneficiaryIds: [benA1.id, benB1.id], // benB1 belongs to Household B!
        }),
      });
      if (res.status !== 400) throw new Error(`Expected 400 for cross-household beneficiary, got ${res.status}`);
      results.push({ name: '5. Beneficiary belonging to another household rejected (400 Bad Request)', passed: true });
    } catch (e: any) {
      results.push({ name: '5. Beneficiary belonging to another household rejected (400 Bad Request)', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 6: Invalid visit fields rejected (short summary, invalid lang, invalid date)
    // -------------------------------------------------------------
    try {
      const resShort = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdId: testHhA.id,
          visitDate: new Date().toISOString(),
          language: 'te',
          summary: 'Hi', // < 3 characters
        }),
      });
      if (resShort.status !== 400) throw new Error(`Expected 400 for short summary, got ${resShort.status}`);

      const resLang = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdId: testHhA.id,
          visitDate: new Date().toISOString(),
          language: 'hindi', // unsupported enum value
          summary: 'Valid summary text here',
        }),
      });
      if (resLang.status !== 400) throw new Error(`Expected 400 for unsupported language, got ${resLang.status}`);

      const resDate = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdId: testHhA.id,
          visitDate: 'invalid-date-string',
          language: 'te',
          summary: 'Valid summary text here',
        }),
      });
      if (resDate.status !== 400) throw new Error(`Expected 400 for invalid visitDate, got ${resDate.status}`);

      results.push({ name: '6. Invalid visit fields (summary < 3, invalid language, invalid date) rejected (400)', passed: true });
    } catch (e: any) {
      results.push({ name: '6. Invalid visit fields (summary < 3, invalid language, invalid date) rejected (400)', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 7: Visit with multiple valid beneficiaries
    // -------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdId: testHhA.id,
          visitDate: new Date().toISOString(),
          language: 'te-en',
          summary: 'Routine multi-member family health checkup and child immunization review.',
          notes: 'Both members in good health.',
          beneficiaryIds: [benA1.id, benA2.id],
        }),
      });

      const data = await res.json();
      if (res.status !== 201) throw new Error(`Expected 201, got ${res.status}`);
      if (data.data.beneficiaries.length !== 2) {
        throw new Error(`Expected 2 beneficiaries, got ${data.data.beneficiaries.length}`);
      }

      createdVisitIds.push(data.data.id);
      results.push({ name: '7. Visit with multiple valid beneficiaries successfully links all members (201)', passed: true });
    } catch (e: any) {
      results.push({ name: '7. Visit with multiple valid beneficiaries successfully links all members (201)', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 8: Visit without beneficiaries (general dwelling visit)
    // -------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdId: testHhB.id,
          visitDate: new Date().toISOString(),
          language: 'en',
          summary: 'Initial household sanitation survey and clean drinking water verification.',
          beneficiaryIds: [],
        }),
      });

      const data = await res.json();
      if (res.status !== 201) throw new Error(`Expected 201, got ${res.status}`);
      if (data.data.beneficiaries.length !== 0) {
        throw new Error('Expected 0 beneficiaries for general dwelling visit');
      }

      createdVisitIds.push(data.data.id);
      results.push({ name: '8. Visit without beneficiaries (general dwelling survey) supported (201)', passed: true });
    } catch (e: any) {
      results.push({ name: '8. Visit without beneficiaries (general dwelling survey) supported (201)', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 9: Atomicity when association fails (no partial persistence)
    // -------------------------------------------------------------
    try {
      const countBefore = await prisma.visit.count({
        where: { householdId: testHhA.id },
      });

      // Try creating a visit with an invalid beneficiary ID
      const fakeBenId = '00000000-0000-0000-0000-000000000000';
      const res = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdId: testHhA.id,
          visitDate: new Date().toISOString(),
          language: 'te',
          summary: 'Atomicity verification visit',
          beneficiaryIds: [benA1.id, fakeBenId],
        }),
      });

      if (res.status !== 400) throw new Error(`Expected 400 rejection, got ${res.status}`);

      const countAfter = await prisma.visit.count({
        where: { householdId: testHhA.id },
      });

      if (countBefore !== countAfter) {
        throw new Error('CRITICAL ATOMICITY FAILURE: Orphaned visit was created despite association failure');
      }

      results.push({ name: '9. Atomicity verified: transaction aborts completely on invalid association', passed: true });
    } catch (e: any) {
      results.push({ name: '9. Atomicity verified: transaction aborts completely on invalid association', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 10: Duplicate submission handling (rapid replay protection)
    // -------------------------------------------------------------
    try {
      const duplicatePayload = {
        householdId: testHhA.id,
        visitDate: new Date().toISOString(),
        language: 'te',
        summary: `Unique summary for duplicate testing ${Date.now()}`,
        beneficiaryIds: [benA1.id],
      };

      // First call -> 201 Created
      const res1 = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify(duplicatePayload),
      });
      const data1 = await res1.json();
      if (res1.status !== 201) throw new Error(`Initial call failed: ${res1.status}`);
      createdVisitIds.push(data1.data.id);

      // Immediate second call with identical content -> 409 Conflict
      const res2 = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify(duplicatePayload),
      });

      if (res2.status !== 409) {
        throw new Error(`Expected 409 Conflict for duplicate submission, got ${res2.status}`);
      }

      results.push({ name: '10. Duplicate submission handling: detects rapid replay and returns 409 Conflict', passed: true });
    } catch (e: any) {
      results.push({ name: '10. Duplicate submission handling: detects rapid replay and returns 409 Conflict', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 11: Successful retrieval of the saved visit (GET /visits/:id & GET /visits)
    // -------------------------------------------------------------
    try {
      // 1. By ID
      const resById = await fetch(`${baseUrl}/visits/${validVisitId}`, {
        headers: { Authorization: tokenWorker1 },
      });
      const dataById = await resById.json();
      if (resById.status !== 200) throw new Error(`GET /visits/:id expected 200, got ${resById.status}`);
      if (dataById.data.id !== validVisitId || !dataById.data.household?.householdCode) {
        throw new Error('Retrieved visit missing expected populated fields');
      }

      // 2. In list query
      const resList = await fetch(`${baseUrl}/visits?householdId=${testHhA.id}`, {
        headers: { Authorization: tokenWorker1 },
      });
      const dataList = await resList.json();
      if (resList.status !== 200) throw new Error(`GET /visits expected 200, got ${resList.status}`);
      const foundInList = dataList.data.visits.find((v: any) => v.id === validVisitId);
      if (!foundInList) throw new Error('Saved visit was not found in visits ledger list');

      // 3. Worker isolation on GET /visits/:id
      const resOtherWorker = await fetch(`${baseUrl}/visits/${validVisitId}`, {
        headers: { Authorization: tokenWorker2 },
      });
      if (resOtherWorker.status !== 404) {
        throw new Error(`Expected 404 when querying visit of another worker, got ${resOtherWorker.status}`);
      }

      results.push({ name: '11. Saved visit retrieved successfully via GET /visits/:id and list query', passed: true });
    } catch (e: any) {
      results.push({ name: '11. Saved visit retrieved successfully via GET /visits/:id and list query', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 12: Existing household and beneficiary workflows remain functional
    // -------------------------------------------------------------
    try {
      // Household detail endpoint
      const hhRes = await fetch(`${baseUrl}/households/${testHhA.id}`, {
        headers: { Authorization: tokenWorker1 },
      });
      if (hhRes.status !== 200) throw new Error(`Household detail failed: ${hhRes.status}`);

      // Beneficiaries list endpoint
      const benListRes = await fetch(`${baseUrl}/households/${testHhA.id}/beneficiaries`, {
        headers: { Authorization: tokenWorker1 },
      });
      if (benListRes.status !== 200) throw new Error(`Beneficiaries list failed: ${benListRes.status}`);

      // Household search
      const searchRes = await fetch(`${baseUrl}/households?search=North%20Street`, {
        headers: { Authorization: tokenWorker1 },
      });
      if (searchRes.status !== 200) throw new Error(`Household search failed: ${searchRes.status}`);

      results.push({ name: '12. Existing household, beneficiary, and search workflows remain functional', passed: true });
    } catch (e: any) {
      results.push({ name: '12. Existing household, beneficiary, and search workflows remain functional', passed: false, error: e.message });
    }

  } finally {
    console.log('Cleaning up temporary test records...');
    try {
      if (createdVisitIds.length > 0) {
        await prisma.visitBeneficiary.deleteMany({
          where: { visitId: { in: createdVisitIds } },
        });
        await prisma.visit.deleteMany({
          where: { id: { in: createdVisitIds } },
        });
      }
      await prisma.beneficiary.deleteMany({
        where: { id: { in: [benA1.id, benA2.id, benB1.id] } },
      });
      await prisma.household.deleteMany({
        where: { id: { in: [testHhA.id, testHhB.id, testHhVillage2.id] } },
      });
      await prisma.worker.delete({ where: { id: tempWorker2.id } });
      await prisma.village.delete({ where: { id: tempVillage2.id } });
    } catch (cleanupErr) {
      console.warn('Cleanup warning:', cleanupErr);
    }
    server.close();
  }

  console.log('-----------------------------------------------------------');
  console.log('TEST EXECUTION RESULTS:');
  console.log('-----------------------------------------------------------');
  let passedCount = 0;
  for (const r of results) {
    if (r.passed) {
      console.log(`[PASS] ${r.name}`);
      passedCount++;
    } else {
      console.log(`[FAIL] ${r.name}: ${r.error}`);
    }
  }
  console.log('-----------------------------------------------------------');
  console.log(`TOTAL: ${results.length} | PASSED: ${passedCount} | FAILED: ${results.length - passedCount}`);
  console.log('-----------------------------------------------------------');

  if (passedCount !== results.length) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
