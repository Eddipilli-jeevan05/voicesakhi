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
  console.log('VOICESAKHI PHASE 4B.2: BENEFICIARY REGISTRATION INTEGRATION TESTS');
  console.log('===========================================================\n');

  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  console.log(`Test server running at ${baseUrl}\n`);

  // 1. Baseline worker & village setup
  const worker1 = await prisma.worker.findFirst({
    include: { village: true },
  });

  if (!worker1) {
    throw new Error('Baseline worker not found in database. Seed must be present.');
  }

  const tokenWorker1 = `Bearer test-worker:${worker1.id}`;

  // 2. Secondary village & worker to test cross-village authorization / isolation
  const phc = await prisma.phc.findFirst();
  if (!phc) throw new Error('No PHC found in database.');

  const tempVillage2 = await prisma.village.create({
    data: {
      phcId: phc.id,
      name: 'Temp Test Village 4B.2 ' + Date.now(),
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

  // 3. Create a test household for Worker 1
  const testHousehold1 = await prisma.household.create({
    data: {
      villageId: worker1.villageId,
      householdCode: `HH-TEST-4B2-${Date.now().toString().slice(-6)}`,
      address: 'Test Street, Door No. 101',
    },
  });

  // Create a test household for Worker 2 (in Village 2)
  const testHousehold2 = await prisma.household.create({
    data: {
      villageId: tempVillage2.id,
      householdCode: `HH-TEST-V2-${Date.now().toString().slice(-6)}`,
      address: 'Village 2 Main Road',
    },
  });

  const createdBeneficiaryIds: string[] = [];

  try {
    // ------------------------------------------------------------------------
    // TEST 1: Missing Authentication
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households/${testHousehold1.id}/beneficiaries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: 'Test Beneficiary Unauth' }),
      });

      if (res.status === 401) {
        results.push({ name: '1. Rejects creation without authentication token (401)', passed: true });
      } else {
        throw new Error(`Expected status 401, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '1. Rejects creation without authentication token (401)', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 2: Missing Required Fields (Empty Full Name)
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households/${testHousehold1.id}/beneficiaries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({ fullName: '   ', gender: 'Female' }),
      });

      if (res.status === 400) {
        results.push({ name: '2. Rejects creation with empty full name (400)', passed: true });
      } else {
        throw new Error(`Expected status 400, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '2. Rejects creation with empty full name (400)', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 3: Invalid Field Values (Future Date of Birth)
    // ------------------------------------------------------------------------
    try {
      const futureDate = new Date(Date.now() + 10 * 24 * 3600 * 1000).toISOString().split('T')[0];
      const res = await fetch(`${baseUrl}/households/${testHousehold1.id}/beneficiaries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          fullName: 'Test Future Child',
          dateOfBirth: futureDate,
          gender: 'Female',
        }),
      });

      if (res.status === 400) {
        results.push({ name: '3. Rejects creation with future date of birth (400)', passed: true });
      } else {
        throw new Error(`Expected status 400, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '3. Rejects creation with future date of birth (400)', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 4: Invalid Household ID (Non-existent UUID and Malformed ID)
    // ------------------------------------------------------------------------
    try {
      const nonExistentUuid = 'a0000000-0000-0000-0000-000000000000';
      const resNonExistent = await fetch(`${baseUrl}/households/${nonExistentUuid}/beneficiaries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({ fullName: 'Test NonExistent HH' }),
      });

      const resMalformed = await fetch(`${baseUrl}/households/not-a-uuid/beneficiaries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({ fullName: 'Test Malformed HH' }),
      });

      if (resNonExistent.status === 404 && resMalformed.status === 400) {
        results.push({ name: '4. Rejects non-existent (404) and malformed (400) household IDs', passed: true });
      } else {
        throw new Error(`Expected (404, 400), got (${resNonExistent.status}, ${resMalformed.status})`);
      }
    } catch (err: any) {
      results.push({ name: '4. Rejects non-existent and malformed household IDs', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 5: Cross-Village Authorization Failure (Worker 1 in Worker 2 Household)
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households/${testHousehold2.id}/beneficiaries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1, // Worker 1 trying to register in Village 2 household
        },
        body: JSON.stringify({
          fullName: 'Test Cross-Village Intrusion',
          gender: 'Female',
        }),
      });

      if (res.status === 404) {
        results.push({ name: '5. Prevents worker from registering in another village household (404 Isolation)', passed: true });
      } else {
        throw new Error(`Expected status 404, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '5. Prevents worker from registering in another village household', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 6: Valid Beneficiary Creation & Persistence
    // ------------------------------------------------------------------------
    let testBeneficiaryId = '';
    try {
      const payload = {
        fullName: 'B. Radha',
        dateOfBirth: '1998-07-15',
        gender: 'Female',
      };

      const res = await fetch(`${baseUrl}/households/${testHousehold1.id}/beneficiaries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify(payload),
      });

      const body = await res.json();

      if (res.status === 201 && body.status === 'success' && body.data?.beneficiary?.id) {
        testBeneficiaryId = body.data.beneficiary.id;
        createdBeneficiaryIds.push(testBeneficiaryId);

        // Verify in database directly
        const dbRecord = await prisma.beneficiary.findUnique({
          where: { id: testBeneficiaryId },
        });

        if (
          dbRecord &&
          dbRecord.householdId === testHousehold1.id &&
          dbRecord.fullName === 'B. Radha' &&
          dbRecord.gender === 'Female'
        ) {
          results.push({ name: '6. Successfully creates and persists beneficiary in Supabase PostgreSQL (201)', passed: true });
        } else {
          throw new Error('Database persistence check failed. Record fields mismatch.');
        }
      } else {
        throw new Error(`Expected 201 success, got status ${res.status}: ${JSON.stringify(body)}`);
      }
    } catch (err: any) {
      results.push({ name: '6. Successfully creates and persists beneficiary in Supabase PostgreSQL (201)', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 7: Retrieval After Creation (GET /households/:id/beneficiaries)
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households/${testHousehold1.id}/beneficiaries`, {
        method: 'GET',
        headers: { Authorization: tokenWorker1 },
      });

      const body = await res.json();
      if (res.status === 200 && Array.isArray(body.data)) {
        const found = body.data.some((b: any) => b.id === testBeneficiaryId && b.fullName === 'B. Radha');
        if (found) {
          results.push({ name: '7. Beneficiary is retrieved via GET /households/:id/beneficiaries (200)', passed: true });
        } else {
          throw new Error('Created beneficiary not found in household beneficiaries list.');
        }
      } else {
        throw new Error(`Expected 200 with list, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '7. Beneficiary is retrieved via GET /households/:id/beneficiaries', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 8: Household Details Includes Updated Beneficiaries (GET /households/:id)
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households/${testHousehold1.id}`, {
        method: 'GET',
        headers: { Authorization: tokenWorker1 },
      });

      const body = await res.json();
      if (res.status === 200 && body.data?.beneficiaries) {
        const found = body.data.beneficiaries.some((b: any) => b.id === testBeneficiaryId);
        if (found) {
          results.push({ name: '8. Household details endpoint reflects new beneficiary member (200)', passed: true });
        } else {
          throw new Error('New beneficiary not present in household detail response.');
        }
      } else {
        throw new Error(`Expected 200, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '8. Household details endpoint reflects new beneficiary member', passed: false, error: err.message });
    }
  } finally {
    // Clean up temporary records safely in reverse foreign key order
    console.log('\nCleaning up temporary test records...');
    for (const bId of createdBeneficiaryIds) {
      await prisma.beneficiary.deleteMany({ where: { id: bId } });
    }
    await prisma.household.deleteMany({ where: { id: { in: [testHousehold1.id, testHousehold2.id] } } });
    await prisma.worker.deleteMany({ where: { id: tempWorker2.id } });
    await prisma.village.deleteMany({ where: { id: tempVillage2.id } });
    server.close();
  }

  // Print Summary
  console.log('-----------------------------------------------------------');
  console.log('TEST EXECUTION RESULTS:');
  console.log('-----------------------------------------------------------');
  let passCount = 0;
  for (const r of results) {
    if (r.passed) {
      passCount++;
      console.log(`[PASS] ${r.name}`);
    } else {
      console.log(`[FAIL] ${r.name} - Error: ${r.error}`);
    }
  }
  console.log('-----------------------------------------------------------');
  console.log(`TOTAL: ${results.length} | PASSED: ${passCount} | FAILED: ${results.length - passCount}`);
  console.log('-----------------------------------------------------------');

  if (passCount !== results.length) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
