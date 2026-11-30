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
  console.log('VOICESAKHI PHASE 4B.4: HOUSEHOLD SEARCH & RETRIEVAL TESTS');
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

  // Secondary worker in a separate village for cross-village isolation checks
  const phc = await prisma.phc.findFirst();
  if (!phc) throw new Error('PHC not found in database.');

  const tempVillage2 = await prisma.village.create({
    data: {
      phcId: phc.id,
      name: `Temp Village 4B.4 ${Date.now()}`,
    },
  });

  const tempWorker2 = await prisma.worker.create({
    data: {
      villageId: tempVillage2.id,
      fullName: 'Worker 2 (Isolated Village)',
      preferredLanguage: 'te',
    },
  });
  const tokenWorker2 = `Bearer test-worker:${tempWorker2.id}`;

  // Create isolated test households for Worker 1 to test specific edge-cases
  const ts = Date.now().toString().slice(-5);
  const searchTestCode = `HH-SRCH-${ts}`;
  const searchTestAddr = `Temple Road Opp Old Library Landmark ${ts}`;

  const testHh = await prisma.household.create({
    data: {
      villageId: worker1.villageId,
      householdCode: searchTestCode,
      address: searchTestAddr,
    },
  });

  // Create household in Village 2 to verify isolation
  const village2HhCode = `HH-VIL2-${ts}`;
  const testHhVillage2 = await prisma.household.create({
    data: {
      villageId: tempVillage2.id,
      householdCode: village2HhCode,
      address: `Village 2 Secret Dwelling ${ts}`,
    },
  });

  try {
    // -------------------------------------------------------------
    // Test 1: Search by complete household code
    // -------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households?search=${searchTestCode}`, {
        headers: { Authorization: tokenWorker1 },
      });
      const data = await res.json();
      if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
      const match = data.data.households.find((h: any) => h.id === testHh.id);
      if (!match || match.householdCode !== searchTestCode) {
        throw new Error('Complete household code search failed to return expected household');
      }
      results.push({ name: '1. Search by complete household code', passed: true });
    } catch (e: any) {
      results.push({ name: '1. Search by complete household code', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 2: Search by partial household code
    // -------------------------------------------------------------
    try {
      const partialCode = searchTestCode.slice(3, 8); // e.g. "SRCH-"
      const res = await fetch(`${baseUrl}/households?search=${partialCode}`, {
        headers: { Authorization: tokenWorker1 },
      });
      const data = await res.json();
      if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
      const match = data.data.households.find((h: any) => h.id === testHh.id);
      if (!match) throw new Error('Partial household code search failed to return matching household');
      results.push({ name: '2. Search by partial household code', passed: true });
    } catch (e: any) {
      results.push({ name: '2. Search by partial household code', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 3: Search by complete address
    // -------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households?search=${encodeURIComponent(searchTestAddr)}`, {
        headers: { Authorization: tokenWorker1 },
      });
      const data = await res.json();
      if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
      const match = data.data.households.find((h: any) => h.id === testHh.id);
      if (!match) throw new Error('Complete address search failed to return expected household');
      results.push({ name: '3. Search by complete address', passed: true });
    } catch (e: any) {
      results.push({ name: '3. Search by complete address', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 4: Search by partial address or landmark
    // -------------------------------------------------------------
    try {
      const partialAddr = 'Old Library';
      const res = await fetch(`${baseUrl}/households?search=${encodeURIComponent(partialAddr)}`, {
        headers: { Authorization: tokenWorker1 },
      });
      const data = await res.json();
      if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
      const match = data.data.households.find((h: any) => h.id === testHh.id);
      if (!match) throw new Error('Partial address search failed to return expected household');
      results.push({ name: '4. Search by partial address or landmark', passed: true });
    } catch (e: any) {
      results.push({ name: '4. Search by partial address or landmark', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 5: Case-insensitive search
    // -------------------------------------------------------------
    try {
      const lowerCode = searchTestCode.toLowerCase();
      const res = await fetch(`${baseUrl}/households?search=${lowerCode}`, {
        headers: { Authorization: tokenWorker1 },
      });
      const data = await res.json();
      if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
      const match = data.data.households.find((h: any) => h.id === testHh.id);
      if (!match) throw new Error('Case-insensitive code search failed');

      const upperAddr = 'TEMPLE ROAD';
      const resAddr = await fetch(`${baseUrl}/households?search=${encodeURIComponent(upperAddr)}`, {
        headers: { Authorization: tokenWorker1 },
      });
      const dataAddr = await resAddr.json();
      const matchAddr = dataAddr.data.households.find((h: any) => h.id === testHh.id);
      if (!matchAddr) throw new Error('Case-insensitive address search failed');

      results.push({ name: '5. Case-insensitive search on code and address', passed: true });
    } catch (e: any) {
      results.push({ name: '5. Case-insensitive search on code and address', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 6: Search with leading and trailing whitespace
    // -------------------------------------------------------------
    try {
      const paddedSearch = `   ${searchTestCode}   `;
      const res = await fetch(`${baseUrl}/households?search=${encodeURIComponent(paddedSearch)}`, {
        headers: { Authorization: tokenWorker1 },
      });
      const data = await res.json();
      if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
      const match = data.data.households.find((h: any) => h.id === testHh.id);
      if (!match) throw new Error('Padded search failed to trim whitespace');
      results.push({ name: '6. Search with leading and trailing whitespace is trimmed', passed: true });
    } catch (e: any) {
      results.push({ name: '6. Search with leading and trailing whitespace is trimmed', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 7: Empty search handles cleanly (returns full village list)
    // -------------------------------------------------------------
    try {
      const resEmpty = await fetch(`${baseUrl}/households?search=`, {
        headers: { Authorization: tokenWorker1 },
      });
      const dataEmpty = await resEmpty.json();
      if (resEmpty.status !== 200) throw new Error(`Expected 200, got ${resEmpty.status}`);

      const resWhitespaceOnly = await fetch(`${baseUrl}/households?search=%20%20%20`, {
        headers: { Authorization: tokenWorker1 },
      });
      const dataWhitespace = await resWhitespaceOnly.json();
      if (resWhitespaceOnly.status !== 200) throw new Error(`Expected 200, got ${resWhitespaceOnly.status}`);

      if (dataEmpty.data.pagination.total !== dataWhitespace.data.pagination.total) {
        throw new Error('Empty search and whitespace-only search produced divergent result counts');
      }
      results.push({ name: '7. Empty and whitespace-only search returns full village list', passed: true });
    } catch (e: any) {
      results.push({ name: '7. Empty and whitespace-only search returns full village list', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 8: Search with no matching result returns 200 and empty list
    // -------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households?search=ZZZ_NON_EXISTENT_QUERY_99999`, {
        headers: { Authorization: tokenWorker1 },
      });
      const data = await res.json();
      if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
      if (data.data.households.length !== 0 || data.data.pagination.total !== 0) {
        throw new Error('Expected 0 results for non-matching query');
      }
      results.push({ name: '8. Search with no matching result returns 200 with empty array', passed: true });
    } catch (e: any) {
      results.push({ name: '8. Search with no matching result returns 200 with empty array', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 9: Invalid pagination and search parameters rejected with 400
    // -------------------------------------------------------------
    try {
      const resPage = await fetch(`${baseUrl}/households?page=0`, {
        headers: { Authorization: tokenWorker1 },
      });
      if (resPage.status !== 400) throw new Error(`Expected 400 for page=0, got ${resPage.status}`);

      const resLimit = await fetch(`${baseUrl}/households?limit=999`, {
        headers: { Authorization: tokenWorker1 },
      });
      if (resLimit.status !== 400) throw new Error(`Expected 400 for limit=999, got ${resLimit.status}`);

      const longSearch = 'A'.repeat(101);
      const resLong = await fetch(`${baseUrl}/households?search=${longSearch}`, {
        headers: { Authorization: tokenWorker1 },
      });
      if (resLong.status !== 400) throw new Error(`Expected 400 for search length > 100, got ${resLong.status}`);

      results.push({ name: '9. Invalid pagination and excessive search queries rejected (400)', passed: true });
    } catch (e: any) {
      results.push({ name: '9. Invalid pagination and excessive search queries rejected (400)', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 10: Missing authentication rejected with 401
    // -------------------------------------------------------------
    try {
      const res = await fetch(`${baseUrl}/households?search=HH-DEMO`, {
        headers: {},
      });
      if (res.status !== 401) throw new Error(`Expected 401, got ${res.status}`);
      results.push({ name: '10. Search without authentication token rejected (401)', passed: true });
    } catch (e: any) {
      results.push({ name: '10. Search without authentication token rejected (401)', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 11: Cross-village isolation (cannot search or see other village records)
    // -------------------------------------------------------------
    try {
      // Worker 2 attempts to search for Worker 1's household code
      const resW2 = await fetch(`${baseUrl}/households?search=${searchTestCode}`, {
        headers: { Authorization: tokenWorker2 },
      });
      const dataW2 = await resW2.json();
      if (resW2.status !== 200) throw new Error(`Expected 200, got ${resW2.status}`);
      const leak = dataW2.data.households.find((h: any) => h.id === testHh.id);
      if (leak) throw new Error('CRITICAL ISOLATION BREACH: Worker 2 saw Worker 1 household record');

      // Worker 1 attempts to search for Village 2 household code
      const resW1 = await fetch(`${baseUrl}/households?search=${village2HhCode}`, {
        headers: { Authorization: tokenWorker1 },
      });
      const dataW1 = await resW1.json();
      const leak2 = dataW1.data.households.find((h: any) => h.id === testHhVillage2.id);
      if (leak2) throw new Error('CRITICAL ISOLATION BREACH: Worker 1 saw Village 2 household record');

      results.push({ name: '11. Cross-village isolation strictly preserved in search', passed: true });
    } catch (e: any) {
      results.push({ name: '11. Cross-village isolation strictly preserved in search', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 12: Selecting a search result opens the correct household details
    // -------------------------------------------------------------
    try {
      const searchRes = await fetch(`${baseUrl}/households?search=${searchTestCode}`, {
        headers: { Authorization: tokenWorker1 },
      });
      const searchData = await searchRes.json();
      const firstResult = searchData.data.households[0];

      const detailRes = await fetch(`${baseUrl}/households/${firstResult.id}`, {
        headers: { Authorization: tokenWorker1 },
      });
      const detailData = await detailRes.json();
      if (detailRes.status !== 200) throw new Error(`Expected 200, got ${detailRes.status}`);
      if (detailData.data.id !== testHh.id || detailData.data.householdCode !== searchTestCode) {
        throw new Error('Household details did not match selected search result');
      }
      results.push({ name: '12. Selecting search result retrieves verified detail record (200)', passed: true });
    } catch (e: any) {
      results.push({ name: '12. Selecting search result retrieves verified detail record (200)', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 13: Clearing search restores complete household list
    // -------------------------------------------------------------
    try {
      // Unfiltered baseline count
      const baselineRes = await fetch(`${baseUrl}/households`, {
        headers: { Authorization: tokenWorker1 },
      });
      const baselineData = await baselineRes.json();
      const totalBaseline = baselineData.data.pagination.total;

      // Filtered query
      const filteredRes = await fetch(`${baseUrl}/households?search=${searchTestCode}`, {
        headers: { Authorization: tokenWorker1 },
      });
      const filteredData = await filteredRes.json();
      if (filteredData.data.pagination.total >= totalBaseline && totalBaseline > 1) {
        throw new Error('Search did not narrow down results as expected');
      }

      // Cleared query (omitted parameter)
      const clearedRes = await fetch(`${baseUrl}/households`, {
        headers: { Authorization: tokenWorker1 },
      });
      const clearedData = await clearedRes.json();
      if (clearedData.data.pagination.total !== totalBaseline) {
        throw new Error('Clearing search failed to restore complete list count');
      }
      results.push({ name: '13. Clearing search restores complete household registry count', passed: true });
    } catch (e: any) {
      results.push({ name: '13. Clearing search restores complete household registry count', passed: false, error: e.message });
    }

    // -------------------------------------------------------------
    // Test 14: Household creation, editing, and beneficiary registration remain functional
    // -------------------------------------------------------------
    try {
      // Update the test household
      const updatedAddr = `Updated Via 4B.4 Test ${Date.now()}`;
      const patchRes = await fetch(`${baseUrl}/households/${testHh.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({ address: updatedAddr }),
      });
      if (patchRes.status !== 200) throw new Error(`PATCH expected 200, got ${patchRes.status}`);

      // Add beneficiary to test household
      const benRes = await fetch(`${baseUrl}/households/${testHh.id}/beneficiaries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenWorker1,
        },
        body: JSON.stringify({
          fullName: 'Test Search Beneficiary',
          gender: 'Female',
        }),
      });
      if (benRes.status !== 201) throw new Error(`Beneficiary POST expected 201, got ${benRes.status}`);

      // Search immediately for the updated address
      const searchUpdatedRes = await fetch(`${baseUrl}/households?search=${encodeURIComponent(updatedAddr)}`, {
        headers: { Authorization: tokenWorker1 },
      });
      const searchUpdatedData = await searchUpdatedRes.json();
      const foundUpdated = searchUpdatedData.data.households.find((h: any) => h.id === testHh.id);
      if (!foundUpdated) throw new Error('Search failed to find household immediately after update');

      // Clean up the created test beneficiary
      const createdBenId = (await benRes.json()).data.beneficiary.id;
      await prisma.beneficiary.delete({ where: { id: createdBenId } });

      results.push({ name: '14. Creation, editing, beneficiary registration, and real-time search remain functional', passed: true });
    } catch (e: any) {
      results.push({ name: '14. Creation, editing, beneficiary registration, and real-time search remain functional', passed: false, error: e.message });
    }

  } finally {
    console.log('Cleaning up temporary test records...');
    try {
      await prisma.household.deleteMany({
        where: { id: { in: [testHh.id, testHhVillage2.id] } },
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
