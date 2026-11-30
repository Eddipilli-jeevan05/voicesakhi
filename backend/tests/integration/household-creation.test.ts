import http from 'http';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/db';

process.env.NODE_ENV = 'test';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

async function runTests() {
  console.log('===========================================================');
  console.log('VOICESAKHI PHASE 4B.1: HOUSEHOLD CREATION INTEGRATION TESTS');
  console.log('===========================================================\n');

  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  console.log(`Test server running at ${baseUrl}\n`);

  // Baseline seeded worker & village
  const worker1 = await prisma.worker.findFirst({
    include: { village: true },
  });

  if (!worker1) {
    throw new Error('Baseline worker not found in database. Seed must be present.');
  }

  const worker1Id = worker1.id;
  const village1Id = worker1.villageId;
  const tokenWorker1 = `Bearer test-worker:${worker1Id}`;

  // Create a temporary secondary village & worker to test cross-worker isolation
  const phc = await prisma.phc.findFirst();
  if (!phc) throw new Error('No PHC found in database.');

  const tempVillage2 = await prisma.village.create({
    data: {
      phcId: phc.id,
      name: 'Temp Test Village 4B ' + Date.now(),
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

  const createdHouseholdIds: string[] = [];

  try {
    // ------------------------------------------------------------------------
    // TEST 1: Missing Authentication
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ householdCode: 'HH-NOAUTH-01' }),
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
    // TEST 2: Invalid Field Rejection (Empty Code and Empty Address)
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({ householdCode: '', address: '   ' }),
      });

      if (res.status === 400) {
        results.push({ name: '2. Rejects creation when both code and address are empty (400)', passed: true });
      } else {
        throw new Error(`Expected status 400, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '2. Rejects creation when both code and address are empty (400)', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 3: Invalid Field Rejection (Code Exceeding 50 Characters)
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdCode: 'A'.repeat(51),
          address: 'Valid Address',
        }),
      });

      if (res.status === 400) {
        results.push({ name: '3. Rejects creation when household code exceeds 50 characters (400)', passed: true });
      } else {
        throw new Error(`Expected status 400, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '3. Rejects creation when household code exceeds 50 characters (400)', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 4: Valid Household Creation (Persisted Scoped to Worker Village)
    // ------------------------------------------------------------------------
    const testCode = `HH-TEST-${Date.now().toString().slice(-4)}`;
    let createdHhId = '';

    try {
      const res = await fetch(`${baseUrl}/households`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdCode: testCode,
          address: 'House No. 3-45, North Street',
        }),
      });

      const body = await res.json();

      if (
        res.status === 201 &&
        body.status === 'success' &&
        body.data.household &&
        body.data.household.villageId === village1Id &&
        body.data.household.householdCode === testCode &&
        body.data.household.address === 'House No. 3-45, North Street'
      ) {
        createdHhId = body.data.household.id;
        createdHouseholdIds.push(createdHhId);
        results.push({ name: '4. Successfully creates household scoped to worker village (201)', passed: true });
      } else {
        throw new Error(`Status: ${res.status}, body: ${JSON.stringify(body)}`);
      }
    } catch (err: any) {
      results.push({ name: '4. Successfully creates household scoped to worker village (201)', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 5: Duplicate Household Code Rejection in Same Village
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          householdCode: testCode, // identical code in same village
          address: 'Another address attempting duplicate code',
        }),
      });

      const body = await res.json();

      if (res.status === 409 && body.status === 'error') {
        results.push({ name: '5. Rejects duplicate household code within the same village (409 Conflict)', passed: true });
      } else {
        throw new Error(`Expected status 409, got ${res.status}: ${JSON.stringify(body)}`);
      }
    } catch (err: any) {
      results.push({ name: '5. Rejects duplicate household code within the same village (409 Conflict)', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 6: Same Household Code is Permitted in a Different Village
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker2,
        },
        body: JSON.stringify({
          householdCode: testCode, // same code, but Worker 2 is in Village 2
          address: 'Village 2 Address with same code',
        }),
      });

      const body = await res.json();

      if (res.status === 201 && body.data.household.villageId === tempVillage2.id) {
        createdHouseholdIds.push(body.data.household.id);
        results.push({ name: '6. Allows same household code in an independent village (201)', passed: true });
      } else {
        throw new Error(`Expected 201, got ${res.status}: ${JSON.stringify(body)}`);
      }
    } catch (err: any) {
      results.push({ name: '6. Allows same household code in an independent village (201)', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 7: Cross-Village Data Isolation (Worker 2 cannot access Worker 1 HH)
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households/${createdHhId}`, {
        method: 'GET',
        headers: { Authorization: tokenWorker2 },
      });

      if (res.status === 404) {
        results.push({ name: '7. Worker 2 cannot access Worker 1 household (404 Isolation)', passed: true });
      } else {
        throw new Error(`Expected 404, got ${res.status}`);
      }
    } catch (err: any) {
      results.push({ name: '7. Worker 2 cannot access Worker 1 household (404 Isolation)', passed: false, error: err.message });
    }

    // ------------------------------------------------------------------------
    // TEST 8: Household Retrieval and Persistence via GET /households
    // ------------------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households?search=${encodeURIComponent(testCode)}`, {
        method: 'GET',
        headers: { Authorization: tokenWorker1 },
      });

      const body = await res.json();
      const found = body.data?.households?.some((h: any) => h.id === createdHhId);

      if (res.status === 200 && found) {
        results.push({ name: '8. Created household is retrieved via GET /households search (200)', passed: true });
      } else {
        throw new Error(`Status: ${res.status}, found: ${found}`);
      }
    } catch (err: any) {
      results.push({ name: '8. Created household is retrieved via GET /households search (200)', passed: false, error: err.message });
    }

  } finally {
    // Cleanup temporary test households
    for (const id of createdHouseholdIds) {
      try {
        await prisma.household.delete({ where: { id } });
      } catch (err) {
        // ignore
      }
    }

    // Cleanup temp worker 2 & village 2
    try {
      await prisma.worker.delete({ where: { id: tempWorker2.id } });
      await prisma.village.delete({ where: { id: tempVillage2.id } });
    } catch (err) {
      // ignore
    }

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await prisma.$disconnect();
  }

  // Print Summary
  console.log('-----------------------------------------------------------');
  console.log('TEST EXECUTION RESULTS:');
  console.log('-----------------------------------------------------------');
  let allPassed = true;
  for (const r of results) {
    if (r.passed) {
      console.log(`[PASS] ${r.name}`);
    } else {
      console.log(`[FAIL] ${r.name}`);
      if (r.error) console.log(`       Error: ${r.error}`);
      allPassed = false;
    }
  }
  console.log('-----------------------------------------------------------');
  console.log(`TOTAL: ${results.length} | PASSED: ${results.filter((r) => r.passed).length} | FAILED: ${results.filter((r) => !r.passed).length}`);
  console.log('-----------------------------------------------------------\n');

  if (!allPassed) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test runner fatal error:', err);
  process.exit(1);
});
