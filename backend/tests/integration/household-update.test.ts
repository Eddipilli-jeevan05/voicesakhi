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
  console.log('VOICESAKHI PHASE 4B.3: HOUSEHOLD UPDATE INTEGRATION TESTS');
  console.log('===========================================================\n');

  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;
  console.log(`Test server running at ${baseUrl}\n`);

  // Baseline worker
  const worker1 = await prisma.worker.findFirst({
    include: { village: true },
  });
  if (!worker1) throw new Error('Baseline worker not found in database.');
  const tokenWorker1 = `Bearer test-worker:${worker1.id}`;

  // Secondary worker in a different village for cross-village isolation tests
  const phc = await prisma.phc.findFirst();
  if (!phc) throw new Error('PHC not found in database.');

  const tempVillage2 = await prisma.village.create({
    data: {
      phcId: phc.id,
      name: `Temp Village 4B.3 ${Date.now()}`,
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

  // Create test households for Worker 1
  const hhCode1 = `HH-UPD-1-${Date.now().toString().slice(-5)}`;
  const hhCode2 = `HH-UPD-2-${Date.now().toString().slice(-5)}`;

  const testHh1 = await prisma.household.create({
    data: {
      villageId: worker1.villageId,
      householdCode: hhCode1,
      address: 'Initial Address 1',
    },
  });

  const testHh2 = await prisma.household.create({
    data: {
      villageId: worker1.villageId,
      householdCode: hhCode2,
      address: 'Initial Address 2',
    },
  });

  // Create a beneficiary under testHh1 to verify beneficiaries remain intact on update
  const testBeneficiary = await prisma.beneficiary.create({
    data: {
      householdId: testHh1.id,
      fullName: 'G. Sarojini',
      gender: 'Female',
      dateOfBirth: new Date('1992-05-10'),
    },
  });

  // Create a test household for Worker 2 (Village 2)
  const testHhWorker2 = await prisma.household.create({
    data: {
      villageId: tempVillage2.id,
      householdCode: `HH-V2-${Date.now().toString().slice(-5)}`,
      address: 'Village 2 Address',
    },
  });

  const testHouseholdIds = [testHh1.id, testHh2.id, testHhWorker2.id];

  try {
    // ------------------------------------------------------------------------
    // TEST 1: Missing Authentication
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households/${testHh1.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: 'Unauthorized Change' }),
      });

      if (res.status === 401) {
        results.push({ name: '1. Rejects update without authentication token (401)', passed: true });
      } else {
        throw new Error(`Expected 401, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '1. Rejects update without authentication token (401)', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 2: Empty Update Rejection
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households/${testHh1.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({}),
      });

      if (res.status === 400) {
        results.push({ name: '2. Rejects empty update payload (400 Bad Request)', passed: true });
      } else {
        throw new Error(`Expected 400, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '2. Rejects empty update payload (400 Bad Request)', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 3: Invalid Household ID
    // ------------------------------------------------------------------------
    try {
      const resMalformed = await fetch(`${baseUrl}/households/invalid-uuid`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({ address: 'New Address' }),
      });

      const resNonExistent = await fetch(`${baseUrl}/households/00000000-0000-0000-0000-000000000000`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({ address: 'New Address' }),
      });

      if (resMalformed.status === 400 && resNonExistent.status === 404) {
        results.push({ name: '3. Rejects malformed UUID (400) and non-existent household (404)', passed: true });
      } else {
        throw new Error(`Expected (400, 404), got (${resMalformed.status}, ${resNonExistent.status})`);
      }
    } catch (err: any) {
      results.push({ name: '3. Rejects malformed UUID and non-existent household', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 4: Cross-Village Update Rejection (IDOR Protection)
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households/${testHhWorker2.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1, // Worker 1 trying to edit Worker 2's household
        },
        body: JSON.stringify({ address: 'Hacked Address' }),
      });

      if (res.status === 404) {
        results.push({ name: '4. Rejects update to household in another village (404 Isolation)', passed: true });
      } else {
        throw new Error(`Expected 404, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '4. Rejects update to household in another village', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 5: Duplicate Household Code Rejection (409 Conflict)
    // ------------------------------------------------------------------------
    try {
      // Try to rename testHh1 to testHh2's code
      const res = await fetch(`${baseUrl}/households/${testHh1.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({ householdCode: hhCode2 }),
      });

      if (res.status === 409) {
        results.push({ name: '5. Rejects duplicate household code within same village (409 Conflict)', passed: true });
      } else {
        throw new Error(`Expected 409, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '5. Rejects duplicate household code within same village', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 6: Successful Partial Address Update
    // ------------------------------------------------------------------------
    try {
      const newAddress = 'Updated Street No. 4, Near Water Tank';
      const res = await fetch(`${baseUrl}/households/${testHh1.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({ address: newAddress }),
      });

      const body = await res.json();
      if (res.status === 200 && body.data?.household?.address === newAddress) {
        // Verify in DB directly
        const dbRecord = await prisma.household.findUnique({ where: { id: testHh1.id } });
        if (dbRecord?.address === newAddress && dbRecord.householdCode === hhCode1) {
          results.push({ name: '6. Successfully updates address partially while retaining code (200)', passed: true });
        } else {
          throw new Error('Database address mismatch or code altered');
        }
      } else {
        throw new Error(`Expected 200 with updated address, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '6. Successfully updates address partially while retaining code', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 7: Successful Household Code Update (and self-code no-op)
    // ------------------------------------------------------------------------
    const updatedCode = `HH-NEW-${Date.now().toString().slice(-5)}`;
    try {
      const res = await fetch(`${baseUrl}/households/${testHh1.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({ householdCode: updatedCode }),
      });

      const body = await res.json();
      if (res.status === 200 && body.data?.household?.householdCode === updatedCode) {
        // Also verify updating with same code (self no-op) doesn't trigger 409
        const resSelf = await fetch(`${baseUrl}/households/${testHh1.id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: tokenWorker1,
          },
          body: JSON.stringify({ householdCode: updatedCode.toLowerCase() }),
        });

        if (resSelf.status === 200) {
          results.push({ name: '7. Successfully updates household code and allows self-code update (200)', passed: true });
        } else {
          throw new Error(`Self-code update returned status ${resSelf.status}`);
        }
      } else {
        throw new Error(`Expected 200 with updated code, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '7. Successfully updates household code and allows self-code update', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 8: Full Update (Both Code & Address)
    // ------------------------------------------------------------------------
    const finalCode = `HH-FINAL-${Date.now().toString().slice(-5)}`;
    const finalAddress = 'Final Verified Landmark Address';
    try {
      const res = await fetch(`${baseUrl}/households/${testHh1.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({ householdCode: finalCode, address: finalAddress }),
      });

      const body = await res.json();
      if (
        res.status === 200 &&
        body.data?.household?.householdCode === finalCode &&
        body.data?.household?.address === finalAddress
      ) {
        results.push({ name: '8. Successfully updates both code and address concurrently (200)', passed: true });
      } else {
        throw new Error(`Expected 200 with both fields updated, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '8. Successfully updates both code and address concurrently', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 9: Beneficiaries and Associations Remain Intact (Data Integrity)
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households/${testHh1.id}`, {
        method: 'GET',
        headers: { Authorization: tokenWorker1 },
      });

      const body = await res.json();
      const bFound = body.data?.beneficiaries?.some((b: any) => b.id === testBeneficiary.id && b.fullName === 'G. Sarojini');

      if (res.status === 200 && bFound && body.data?._count?.beneficiaries >= 1) {
        results.push({ name: '9. Critical integrity check: Beneficiaries remain intact after household update', passed: true });
      } else {
        throw new Error(`Beneficiary check failed. status: ${res.status}, found: ${bFound}`);
      }
    } catch (err: any) {
      results.push({ name: '9. Critical integrity check: Beneficiaries remain intact after household update', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 10: Retrieval Persistence After Update via List API
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households?search=${encodeURIComponent(finalCode)}`, {
        method: 'GET',
        headers: { Authorization: tokenWorker1 },
      });

      const body = await res.json();
      const hhInList = body.data?.households?.find((h: any) => h.id === testHh1.id);

      if (res.status === 200 && hhInList && hhInList.householdCode === finalCode && hhInList.address === finalAddress) {
        results.push({ name: '10. Updated household persists and is retrieved via GET /households search (200)', passed: true });
      } else {
        throw new Error(`List retrieval failed. status: ${res.status}, found: ${Boolean(hhInList)}`);
      }
    } catch (err: any) {
      results.push({ name: '10. Updated household persists and is retrieved via GET /households search', passed: false, error: err.message });
    }

  } finally {
    console.log('\nCleaning up temporary test records...');
    await prisma.beneficiary.deleteMany({ where: { id: testBeneficiary.id } });
    await prisma.household.deleteMany({ where: { id: { in: testHouseholdIds } } });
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
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
