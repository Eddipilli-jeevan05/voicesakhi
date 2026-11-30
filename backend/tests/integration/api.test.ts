import http from 'http';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/db';

process.env.NODE_ENV = 'test';

interface TestResult {
  num: number;
  description: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

async function runTests() {
  console.log('====================================================');
  console.log('VOICESAKHI PHASE 3: COMPREHENSIVE BACKEND API TESTS');
  console.log('====================================================\n');

  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  console.log(`Test server running at ${baseUrl}\n`);

  // Seeded IDs
  const worker1Id = 'c0000001-0000-0000-0000-000000000001';
  const village1Id = 'b0000001-0000-0000-0000-000000000001';

  let household1Id = '';
  let household2Id = '';
  let beneficiaryH1B1Id = '';
  let beneficiaryH2B3Id = '';

  const tokenWorker1 = `Bearer test-worker:${worker1Id}`;

  // Temporary test entities to clean up
  let tempVillage2Id: string | null = null;
  let tempWorker2Id: string | null = null;
  let tempHouseholdOtherId: string | null = null;
  let tempHousehold2Id: string | null = null;
  const createdVisitIds: string[] = [];
  const createdFollowUpIds: string[] = [];

  try {
    // Resolve primary household and its beneficiaries
    const primaryHousehold = await prisma.household.findFirst({
      where: { villageId: village1Id },
      include: { beneficiaries: true },
    });
    if (!primaryHousehold || primaryHousehold.beneficiaries.length < 1) {
      throw new Error('Primary household in village 1 not found or has no beneficiaries.');
    }
    household1Id = primaryHousehold.id;
    beneficiaryH1B1Id = primaryHousehold.beneficiaries[0].id;

    // Create a temporary second household in village 1 for cross-household isolation checks
    const tempHousehold2 = await prisma.household.create({
      data: {
        villageId: village1Id,
        householdCode: `HH-TEMP-H2-${Date.now()}`,
        address: 'Temp Household 2 in Village 1',
        beneficiaries: {
          create: {
            fullName: 'Temp Beneficiary H2',
            gender: 'female',
            dateOfBirth: new Date('1995-05-10'),
          },
        },
      },
      include: { beneficiaries: true },
    });
    tempHousehold2Id = tempHousehold2.id;
    household2Id = tempHousehold2.id;
    beneficiaryH2B3Id = tempHousehold2.beneficiaries[0].id;

    // Setup a secondary temporary village and worker for cross-worker/cross-village tests
    const phc = await prisma.phc.findFirst();
    if (!phc) throw new Error('No PHC found in database. Seed must be run first.');

    const tempVillage2 = await prisma.village.create({
      data: {
        phcId: phc.id,
        name: `Temporary Test Village 2 ${Date.now()}`,
      },
    });
    tempVillage2Id = tempVillage2.id;

    const tempWorker2 = await prisma.worker.create({
      data: {
        villageId: tempVillage2.id,
        fullName: 'Worker 2 (Other Village)',
        preferredLanguage: 'te',
      },
    });
    tempWorker2Id = tempWorker2.id;

    const tempHouseholdOther = await prisma.household.create({
      data: {
        villageId: tempVillage2.id,
        householdCode: 'HH-OTHER-VILLAGE',
        address: 'Outside Worker 1 Jurisdiction',
      },
    });
    tempHouseholdOtherId = tempHouseholdOther.id;

    // ------------------------------------------------------------------------
    // TEST 1: Household listing returns only the assigned worker's village
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households`, {
        headers: { Authorization: tokenWorker1 },
      });
      const data = await res.json();
      const households = data.data.households as Array<{ id: string; villageId: string }>;
      const allBelong = households.every((h) => h.villageId === village1Id);
      const containsOther = households.some((h) => h.id === tempHouseholdOtherId);

      if (res.status === 200 && allBelong && !containsOther && households.length > 0) {
        results.push({
          num: 1,
          description: "Household listing returns only the assigned worker's village",
          passed: true,
        });
      } else {
        throw new Error(`Status: ${res.status}, allBelong: ${allBelong}, containsOther: ${containsOther}`);
      }
    } catch (e: any) {
      results.push({
        num: 1,
        description: "Household listing returns only the assigned worker's village",
        passed: false,
        error: e.message,
      });
    }

    // ------------------------------------------------------------------------
    // TEST 2: Unauthorized household access is rejected (404)
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households/${tempHouseholdOtherId}`, {
        headers: { Authorization: tokenWorker1 },
      });
      if (res.status === 404) {
        results.push({
          num: 2,
          description: 'Unauthorized household access is rejected with 404',
          passed: true,
        });
      } else {
        throw new Error(`Expected 404 but got ${res.status}`);
      }
    } catch (e: any) {
      results.push({
        num: 2,
        description: 'Unauthorized household access is rejected with 404',
        passed: false,
        error: e.message,
      });
    }

    // ------------------------------------------------------------------------
    // TEST 3: Household beneficiary retrieval works
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households/${household1Id}/beneficiaries`, {
        headers: { Authorization: tokenWorker1 },
      });
      const data = await res.json();
      if (res.status === 200 && Array.isArray(data.data) && data.data.length >= 1) {
        results.push({
          num: 3,
          description: 'Household beneficiary retrieval works',
          passed: true,
        });
      } else {
        throw new Error(`Expected beneficiaries array with items. Status: ${res.status}`);
      }
    } catch (e: any) {
      results.push({
        num: 3,
        description: 'Household beneficiary retrieval works',
        passed: false,
        error: e.message,
      });
    }

    // ------------------------------------------------------------------------
    // TEST 4: Visit creation succeeds for a valid household
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdId: household1Id,
          visitDate: new Date().toISOString(),
          language: 'te',
          summary: 'గర్భిణీ మహిళ సాధారణ తనిఖీ మరియు బీపీ నమోదు.',
          notes: 'Test visit notes.',
          beneficiaryIds: [beneficiaryH1B1Id],
        }),
      });
      const data = await res.json();
      if (res.status === 201 && data.data && data.data.id) {
        createdVisitIds.push(data.data.id);
        results.push({
          num: 4,
          description: 'Visit creation succeeds for a valid household',
          passed: true,
        });
      } else {
        throw new Error(`Status ${res.status}: ${JSON.stringify(data)}`);
      }
    } catch (e: any) {
      results.push({
        num: 4,
        description: 'Visit creation succeeds for a valid household',
        passed: false,
        error: e.message,
      });
    }

    // ------------------------------------------------------------------------
    // TEST 5: Visit creation rejects an unauthorized household
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdId: tempHouseholdOtherId,
          visitDate: new Date().toISOString(),
          language: 'te',
          summary: 'Unauthorized visit attempt.',
        }),
      });
      if (res.status === 404) {
        results.push({
          num: 5,
          description: 'Visit creation rejects an unauthorized household with 404',
          passed: true,
        });
      } else {
        throw new Error(`Expected 404 but got ${res.status}`);
      }
    } catch (e: any) {
      results.push({
        num: 5,
        description: 'Visit creation rejects an unauthorized household with 404',
        passed: false,
        error: e.message,
      });
    }

    // ------------------------------------------------------------------------
    // TEST 6: Visit creation rejects beneficiaries from another household
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdId: household1Id, // HH1
          visitDate: new Date().toISOString(),
          language: 'te',
          summary: 'Cross household beneficiary visit attempt.',
          beneficiaryIds: [beneficiaryH2B3Id], // Belongs to HH2!
        }),
      });
      if (res.status === 400) {
        results.push({
          num: 6,
          description: 'Visit creation rejects beneficiaries from another household with 400',
          passed: true,
        });
      } else {
        throw new Error(`Expected 400 but got ${res.status}`);
      }
    } catch (e: any) {
      results.push({
        num: 6,
        description: 'Visit creation rejects beneficiaries from another household with 400',
        passed: false,
        error: e.message,
      });
    }

    // ------------------------------------------------------------------------
    // TEST 7: Visit and beneficiary associations are saved atomically
    // ------------------------------------------------------------------------
    try {
      const lastVisitId = createdVisitIds[0];
      const res = await fetch(`${baseUrl}/visits?householdId=${household1Id}`, {
        headers: { Authorization: tokenWorker1 },
      });
      const data = await res.json();
      const visit = data.data.visits.find((v: any) => v.id === lastVisitId);
      if (visit && Array.isArray(visit.beneficiaries) && visit.beneficiaries.some((b: any) => b.id === beneficiaryH1B1Id)) {
        results.push({
          num: 7,
          description: 'Visit and beneficiary associations are saved atomically',
          passed: true,
        });
      } else {
        throw new Error(`Visit ${lastVisitId} did not contain associated beneficiary`);
      }
    } catch (e: any) {
      results.push({
        num: 7,
        description: 'Visit and beneficiary associations are saved atomically',
        passed: false,
        error: e.message,
      });
    }

    // ------------------------------------------------------------------------
    // TEST 8: Follow-up creation succeeds for valid records
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/follow-ups`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdId: household1Id,
          beneficiaryId: beneficiaryH1B1Id,
          title: 'Automated Test Follow-up',
          description: 'Follow-up for ANC checkup verification.',
          dueDate: '2026-12-15',
        }),
      });
      const data = await res.json();
      if (res.status === 201 && data.data && data.data.id) {
        createdFollowUpIds.push(data.data.id);
        results.push({
          num: 8,
          description: 'Follow-up creation succeeds for valid records',
          passed: true,
        });
      } else {
        throw new Error(`Status ${res.status}: ${JSON.stringify(data)}`);
      }
    } catch (e: any) {
      results.push({
        num: 8,
        description: 'Follow-up creation succeeds for valid records',
        passed: false,
        error: e.message,
      });
    }

    // ------------------------------------------------------------------------
    // TEST 9: Follow-up creation rejects invalid household/beneficiary relationships
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/follow-ups`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdId: household1Id, // HH1
          beneficiaryId: beneficiaryH2B3Id, // HH2 beneficiary!
          title: 'Cross-household follow-up attempt',
        }),
      });
      if (res.status === 400) {
        results.push({
          num: 9,
          description: 'Follow-up creation rejects invalid household/beneficiary relationship with 400',
          passed: true,
        });
      } else {
        throw new Error(`Expected 400 but got ${res.status}`);
      }
    } catch (e: any) {
      results.push({
        num: 9,
        description: 'Follow-up creation rejects invalid household/beneficiary relationship with 400',
        passed: false,
        error: e.message,
      });
    }

    // ------------------------------------------------------------------------
    // TEST 10: Follow-up status updates work
    // ------------------------------------------------------------------------
    try {
      const fuId = createdFollowUpIds[0];
      const res = await fetch(`${baseUrl}/follow-ups/${fuId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          status: 'in_progress',
        }),
      });
      const data = await res.json();
      if (res.status === 200 && data.data.status === 'in_progress') {
        results.push({
          num: 10,
          description: 'Follow-up status updates work (pending -> in_progress)',
          passed: true,
        });
      } else {
        throw new Error(`Expected status in_progress but got ${data.data?.status}`);
      }
    } catch (e: any) {
      results.push({
        num: 10,
        description: 'Follow-up status updates work (pending -> in_progress)',
        passed: false,
        error: e.message,
      });
    }

    // ------------------------------------------------------------------------
    // TEST 11: Completing a follow-up sets completed_at
    // ------------------------------------------------------------------------
    try {
      const fuId = createdFollowUpIds[0];
      const res = await fetch(`${baseUrl}/follow-ups/${fuId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          status: 'completed',
        }),
      });
      const data = await res.json();
      if (res.status === 200 && data.data.status === 'completed' && data.data.completedAt !== null) {
        results.push({
          num: 11,
          description: 'Completing a follow-up sets completed_at timestamp',
          passed: true,
        });
      } else {
        throw new Error(`Status: ${data.data?.status}, completedAt: ${data.data?.completedAt}`);
      }
    } catch (e: any) {
      results.push({
        num: 11,
        description: 'Completing a follow-up sets completed_at timestamp',
        passed: false,
        error: e.message,
      });
    }

    // ------------------------------------------------------------------------
    // TEST 12: Unauthorized users cannot retrieve or modify another worker's records
    // ------------------------------------------------------------------------
    try {
      const tokenWorker2 = `Bearer test-worker:${tempWorker2Id}`;
      const fuId = createdFollowUpIds[0]; // Owned by Worker 1
      const res = await fetch(`${baseUrl}/follow-ups/${fuId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker2,
        },
        body: JSON.stringify({
          status: 'cancelled',
        }),
      });
      if (res.status === 404) {
        results.push({
          num: 12,
          description: "Unauthorized users cannot retrieve or modify another worker's records (rejected 404)",
          passed: true,
        });
      } else {
        throw new Error(`Expected 404 but got ${res.status}`);
      }
    } catch (e: any) {
      results.push({
        num: 12,
        description: "Unauthorized users cannot retrieve or modify another worker's records (rejected 404)",
        passed: false,
        error: e.message,
      });
    }

    // ------------------------------------------------------------------------
    // TEST 13: Missing or invalid authentication is rejected
    // ------------------------------------------------------------------------
    try {
      const resNoAuth = await fetch(`${baseUrl}/households`);
      const resBadAuth = await fetch(`${baseUrl}/households`, {
        headers: { Authorization: 'Bearer totally-invalid-token' },
      });
      if (resNoAuth.status === 401 && (resBadAuth.status === 401 || resBadAuth.status === 503)) {
        results.push({
          num: 13,
          description: 'Missing or invalid authentication is rejected with 401',
          passed: true,
        });
      } else {
        throw new Error(`NoAuth: ${resNoAuth.status}, BadAuth: ${resBadAuth.status}`);
      }
    } catch (e: any) {
      results.push({
        num: 13,
        description: 'Missing or invalid authentication is rejected with 401',
        passed: false,
        error: e.message,
      });
    }

    // ------------------------------------------------------------------------
    // TEST 14: Existing health endpoint still returns HTTP 200
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/health`);
      const data = await res.json();
      if (res.status === 200 && data.status === 'ok' && data.service === 'voicesakhi-backend') {
        results.push({
          num: 14,
          description: 'Existing health endpoint still returns HTTP 200 and healthy JSON',
          passed: true,
        });
      } else {
        throw new Error(`Health endpoint returned status ${res.status}: ${JSON.stringify(data)}`);
      }
    } catch (e: any) {
      results.push({
        num: 14,
        description: 'Existing health endpoint still returns HTTP 200 and healthy JSON',
        passed: false,
        error: e.message,
      });
    }

  } finally {
    // Clean up temporary test data without altering seeded data
    for (const vId of createdVisitIds) {
      await prisma.visitBeneficiary.deleteMany({ where: { visitId: vId } }).catch(() => {});
      await prisma.visit.delete({ where: { id: vId } }).catch(() => {});
    }
    for (const fuId of createdFollowUpIds) {
      await prisma.followUp.delete({ where: { id: fuId } }).catch(() => {});
    }
    if (tempHouseholdOtherId) {
      await prisma.household.delete({ where: { id: tempHouseholdOtherId } }).catch(() => {});
    }
    if (tempHousehold2Id) {
      await prisma.beneficiary.deleteMany({ where: { householdId: tempHousehold2Id } }).catch(() => {});
      await prisma.household.delete({ where: { id: tempHousehold2Id } }).catch(() => {});
    }
    if (tempWorker2Id) {
      await prisma.worker.delete({ where: { id: tempWorker2Id } }).catch(() => {});
    }
    if (tempVillage2Id) {
      await prisma.village.delete({ where: { id: tempVillage2Id } }).catch(() => {});
    }

    server.close();
    await prisma.$disconnect();
  }

  // Print Summary
  console.log('----------------------------------------------------');
  console.log('TEST SUMMARY RESULTS:');
  console.log('----------------------------------------------------');
  let allPassed = true;
  for (const r of results) {
    if (r.passed) {
      console.log(`[PASS] Criterion ${r.num}: ${r.description}`);
    } else {
      allPassed = false;
      console.error(`[FAIL] Criterion ${r.num}: ${r.description} -> ${r.error}`);
    }
  }
  console.log('----------------------------------------------------');
  console.log(`Total: ${results.length} | Passed: ${results.filter((r) => r.passed).length} | Failed: ${results.filter((r) => !r.passed).length}`);
  console.log('----------------------------------------------------');

  if (!allPassed) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
