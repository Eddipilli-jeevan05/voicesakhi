import http from 'http';
import * as jose from 'jose';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/db';
import { setTestKeyResolver } from '../../src/middleware/auth';
import { verifySupabaseToken } from '../../src/middleware/jwtVerifier';
import { env } from '../../src/config/env';

process.env.NODE_ENV = 'test';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

async function recordTest(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ name, passed: true });
    console.log(`  ✓ ${name}`);
  } catch (err: any) {
    results.push({ name, passed: false, error: err.message });
    console.error(`  ✗ ${name}`);
    console.error(`    Error: ${err.message}`);
  }
}

async function runTests() {
  console.log('===========================================================');
  console.log('VOICESAKHI PHASE 1: AUTHENTICATION OPTIMIZATION TESTS');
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

  // Ensure worker1 has an authUserId for test purposes
  const testAuthUserId = worker1.authUserId || 'de4913ad-1d42-4c42-a39c-95f3ee38a854';
  if (!worker1.authUserId) {
    await prisma.worker.update({
      where: { id: worker1.id },
      data: { authUserId: testAuthUserId },
    });
  }

  // Generate genuine cryptographic ES256 keypairs for test scenarios
  const trustedKeyPair = await jose.generateKeyPair('ES256');
  const untrustedKeyPair = await jose.generateKeyPair('ES256');
  const trustedKid = 'voicesakhi-test-trusted-key-1';

  // Configure test key resolver to use the trusted public key
  setTestKeyResolver(async (header) => {
    if (header.kid === trustedKid) {
      return trustedKeyPair.publicKey;
    }
    throw new jose.errors.JWKSNoMatchingKey('No matching key found in JWKS.');
  });

  // Helper to generate signed JWTs
  const createTestJwt = async (options: {
    key?: jose.KeyLike;
    kid?: string;
    alg?: string;
    sub?: string | null;
    iss?: string;
    aud?: string;
    exp?: string | number;
    email?: string;
  }) => {
    const signingKey = options.key || trustedKeyPair.privateKey;
    const algorithm = options.alg || 'ES256';
    const keyId = options.kid !== undefined ? options.kid : trustedKid;

    const jwt = new jose.SignJWT({
      email: options.email || 'voicesakhi.demo@chandur.phc.in',
      role: 'authenticated',
    })
      .setProtectedHeader({ alg: algorithm, kid: keyId });

    if (options.sub !== null && options.sub !== undefined) {
      jwt.setSubject(options.sub);
    }
    jwt.setIssuer(options.iss || `${env.SUPABASE_URL}/auth/v1`);
    jwt.setAudience(options.aud || 'authenticated');

    if (typeof options.exp === 'number') {
      jwt.setExpirationTime(options.exp);
    } else {
      jwt.setExpirationTime(options.exp || '1h');
    }

    return await jwt.sign(signingKey);
  };

  // Create temporary secondary village & worker for worker-village isolation test
  const phc = await prisma.phc.findFirst();
  if (!phc) throw new Error('No PHC found in database.');

  const tempVillage2 = await prisma.village.create({
    data: {
      phcId: phc.id,
      name: 'Auth Test Isolated Village 2',
    },
  });

  const tempWorker2 = await prisma.worker.create({
    data: {
      villageId: tempVillage2.id,
      fullName: 'Auth Test Worker 2',
      authUserId: '00000000-0000-0000-0000-000000000002',
    },
  });

  const tempHousehold2 = await prisma.household.create({
    data: {
      villageId: tempVillage2.id,
      householdCode: `HH-TEST-ISOL-${Date.now()}`,
      address: 'Village 2 Exclusive Household',
    },
  });

  try {
    // -------------------------------------------------------------
    // Test 1: Valid access token signed with ES256
    // -------------------------------------------------------------
    await recordTest('Valid access token signed with ES256 resolves worker and village', async () => {
      const token = await createTestJwt({ sub: testAuthUserId });
      const res = await fetch(`${baseUrl}/worker/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.status !== 200) {
        throw new Error(`Expected 200, got ${res.status}: ${JSON.stringify(data)}`);
      }
      if (data.data.id !== worker1.id) {
        throw new Error(`Expected worker id ${worker1.id}, got ${data.data.id}`);
      }
      if (!data.data.village || data.data.village.id !== worker1.villageId) {
        throw new Error(`Expected village id ${worker1.villageId}, got ${data.data.village?.id}`);
      }
    });

    // -------------------------------------------------------------
    // Test 2: Invalid signature is rejected with HTTP 401
    // -------------------------------------------------------------
    await recordTest('Invalid signature is rejected with HTTP 401', async () => {
      const validToken = await createTestJwt({ sub: testAuthUserId });
      // Tamper with signature bytes
      const parts = validToken.split('.');
      const tamperedSignature = parts[2].slice(0, -4) + 'AAAA';
      const tamperedToken = `${parts[0]}.${parts[1]}.${tamperedSignature}`;

      const res = await fetch(`${baseUrl}/worker/me`, {
        headers: { Authorization: `Bearer ${tamperedToken}` },
      });
      const data = await res.json();
      if (res.status !== 401) {
        throw new Error(`Expected 401, got ${res.status}`);
      }
      if (!data.message || !data.message.includes('Invalid authentication token')) {
        throw new Error(`Expected Invalid authentication token message, got: ${data.message}`);
      }
    });

    // -------------------------------------------------------------
    // Test 3: Expired token is rejected with HTTP 401
    // -------------------------------------------------------------
    await recordTest('Expired token is rejected with HTTP 401', async () => {
      const expiredToken = await createTestJwt({
        sub: testAuthUserId,
        exp: Math.floor(Date.now() / 1000) - 3600, // Expired 1 hour ago
      });

      const res = await fetch(`${baseUrl}/worker/me`, {
        headers: { Authorization: `Bearer ${expiredToken}` },
      });
      const data = await res.json();
      if (res.status !== 401) {
        throw new Error(`Expected 401, got ${res.status}`);
      }
      if (data.message !== 'Authentication token has expired.') {
        throw new Error(`Expected specific expired message, got: ${data.message}`);
      }
    });

    // -------------------------------------------------------------
    // Test 4: Token with wrong issuer is rejected with HTTP 401
    // -------------------------------------------------------------
    await recordTest('Token with wrong issuer is rejected with HTTP 401', async () => {
      const wrongIssToken = await createTestJwt({
        sub: testAuthUserId,
        iss: 'https://malicious-issuer.example.com/auth/v1',
      });

      const res = await fetch(`${baseUrl}/worker/me`, {
        headers: { Authorization: `Bearer ${wrongIssToken}` },
      });
      const data = await res.json();
      if (res.status !== 401) {
        throw new Error(`Expected 401, got ${res.status}`);
      }
      if (!data.message.includes('Invalid authentication token')) {
        throw new Error(`Expected Invalid authentication token message, got: ${data.message}`);
      }
    });

    // -------------------------------------------------------------
    // Test 5: Token with wrong audience is rejected with HTTP 401
    // -------------------------------------------------------------
    await recordTest('Token with wrong audience is rejected with HTTP 401', async () => {
      const wrongAudToken = await createTestJwt({
        sub: testAuthUserId,
        aud: 'unauthorized-audience',
      });

      const res = await fetch(`${baseUrl}/worker/me`, {
        headers: { Authorization: `Bearer ${wrongAudToken}` },
      });
      const data = await res.json();
      if (res.status !== 401) {
        throw new Error(`Expected 401, got ${res.status}`);
      }
      if (!data.message.includes('Invalid authentication token')) {
        throw new Error(`Expected Invalid authentication token message, got: ${data.message}`);
      }
    });

    // -------------------------------------------------------------
    // Test 6: Token missing subject ('sub') is rejected with HTTP 401
    // -------------------------------------------------------------
    await recordTest('Token missing subject ("sub") claim is rejected with HTTP 401', async () => {
      const noSubToken = await createTestJwt({
        sub: null,
      });

      const res = await fetch(`${baseUrl}/worker/me`, {
        headers: { Authorization: `Bearer ${noSubToken}` },
      });
      const data = await res.json();
      if (res.status !== 401) {
        throw new Error(`Expected 401, got ${res.status}`);
      }
      if (!data.message.includes('Missing or invalid subject')) {
        throw new Error(`Expected missing subject message, got: ${data.message}`);
      }
    });

    // -------------------------------------------------------------
    // Test 7: Token signed with unsupported algorithm is rejected with HTTP 401
    // -------------------------------------------------------------
    await recordTest('Token signed with unsupported algorithm (e.g. HS256) is rejected with HTTP 401', async () => {
      // Craft an HS256 token
      const secret = new TextEncoder().encode('some-symmetric-secret-key-at-least-32-bytes!');
      const hsToken = await new jose.SignJWT({
        email: 'voicesakhi.demo@chandur.phc.in',
        role: 'authenticated',
      })
        .setProtectedHeader({ alg: 'HS256', kid: trustedKid })
        .setSubject(testAuthUserId)
        .setIssuer(`${env.SUPABASE_URL}/auth/v1`)
        .setAudience('authenticated')
        .setExpirationTime('1h')
        .sign(secret);

      const res = await fetch(`${baseUrl}/worker/me`, {
        headers: { Authorization: `Bearer ${hsToken}` },
      });
      const data = await res.json();
      if (res.status !== 401) {
        throw new Error(`Expected 401, got ${res.status}`);
      }
      if (!data.message.includes('Invalid authentication token')) {
        throw new Error(`Expected Invalid authentication token message, got: ${data.message}`);
      }
    });

    // -------------------------------------------------------------
    // Test 8: Token signed with unknown signing key is rejected with HTTP 401
    // -------------------------------------------------------------
    await recordTest('Token signed with unknown signing key is rejected with HTTP 401', async () => {
      const unknownKeyToken = await createTestJwt({
        key: untrustedKeyPair.privateKey,
        kid: 'completely-unknown-kid-9999',
        sub: testAuthUserId,
      });

      const res = await fetch(`${baseUrl}/worker/me`, {
        headers: { Authorization: `Bearer ${unknownKeyToken}` },
      });
      const data = await res.json();
      if (res.status !== 401) {
        throw new Error(`Expected 401, got ${res.status}`);
      }
      if (!data.message.includes('Invalid authentication token')) {
        throw new Error(`Expected Invalid authentication token message, got: ${data.message}`);
      }
    });

    // -------------------------------------------------------------
    // Test 9: Valid token for unlinked worker is rejected with HTTP 403
    // -------------------------------------------------------------
    await recordTest('Valid token for unlinked worker profile is rejected with HTTP 403', async () => {
      const unlinkedUserId = '00000000-9999-9999-9999-000000000000';
      const unlinkedToken = await createTestJwt({ sub: unlinkedUserId });

      const res = await fetch(`${baseUrl}/worker/me`, {
        headers: { Authorization: `Bearer ${unlinkedToken}` },
      });
      const data = await res.json();
      if (res.status !== 403) {
        throw new Error(`Expected 403, got ${res.status}`);
      }
      if (!data.message.includes('not linked to any active ASHA worker profile')) {
        throw new Error(`Expected unlinked worker message, got: ${data.message}`);
      }
    });

    // -------------------------------------------------------------
    // Test 10: Worker-village isolation enforced for JWT authenticated requests
    // -------------------------------------------------------------
    await recordTest('Worker-village isolation enforced (cannot read another village household)', async () => {
      const token = await createTestJwt({ sub: testAuthUserId });

      // Worker 1 tries to access Household belonging to Village 2
      const res = await fetch(`${baseUrl}/households/${tempHousehold2.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.status !== 404) {
        throw new Error(`Expected 404 for out-of-scope household, got ${res.status}`);
      }
    });

    // -------------------------------------------------------------
    // Test 11: Controlled test token 'Bearer test-worker:<id>' succeeds in test environment
    // -------------------------------------------------------------
    await recordTest('Controlled test token succeeds in NODE_ENV=test', async () => {
      const res = await fetch(`${baseUrl}/worker/me`, {
        headers: { Authorization: `Bearer test-worker:${worker1.id}` },
      });
      const data = await res.json();
      if (res.status !== 200) {
        throw new Error(`Expected 200, got ${res.status}`);
      }
      if (data.data.id !== worker1.id) {
        throw new Error(`Expected worker id ${worker1.id}, got ${data.data.id}`);
      }
    });

    // -------------------------------------------------------------
    // Test 12: Controlled test token rejected outside test environment
    // -------------------------------------------------------------
    await recordTest('Controlled test token rejected when NODE_ENV is not test', async () => {
      const savedEnv = process.env.NODE_ENV;
      try {
        process.env.NODE_ENV = 'production';
        const res = await fetch(`${baseUrl}/worker/me`, {
          headers: { Authorization: `Bearer test-worker:${worker1.id}` },
        });
        const data = await res.json();
        if (res.status !== 401) {
          throw new Error(`Expected 401, got ${res.status}`);
        }
        if (!data.message.includes('strictly forbidden')) {
          throw new Error(`Expected strictly forbidden message, got: ${data.message}`);
        }
      } finally {
        process.env.NODE_ENV = savedEnv;
      }
    });

    // -------------------------------------------------------------
    // Test 13: Missing or malformed Authorization header is rejected with HTTP 401
    // -------------------------------------------------------------
    await recordTest('Missing or malformed Authorization header is rejected with HTTP 401', async () => {
      const res1 = await fetch(`${baseUrl}/worker/me`);
      if (res1.status !== 401) {
        throw new Error(`Expected 401 for missing header, got ${res1.status}`);
      }

      const res2 = await fetch(`${baseUrl}/worker/me`, {
        headers: { Authorization: 'Basic some-credentials' },
      });
      if (res2.status !== 401) {
        throw new Error(`Expected 401 for Basic auth, got ${res2.status}`);
      }
    });

    // -------------------------------------------------------------
    // Test 14: Empty bearer token is rejected with HTTP 401
    // -------------------------------------------------------------
    await recordTest('Empty bearer token is rejected with HTTP 401', async () => {
      const res = await fetch(`${baseUrl}/worker/me`, {
        headers: { Authorization: 'Bearer ' },
      });
      const data = await res.json();
      if (res.status !== 401) {
        throw new Error(`Expected 401, got ${res.status}`);
      }
    });

  } finally {
    // Reset test key resolver
    setTestKeyResolver(null);

    // Clean up temporary isolation test entities
    try {
      await prisma.household.delete({ where: { id: tempHousehold2.id } });
      await prisma.worker.delete({ where: { id: tempWorker2.id } });
      await prisma.village.delete({ where: { id: tempVillage2.id } });
    } catch (cleanupErr) {
      console.warn('Warning: Clean up of test entities failed:', cleanupErr);
    }

    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  }

  // Print Summary
  console.log('\n===========================================================');
  console.log('PHASE 1 AUTHENTICATION OPTIMIZATION TEST SUMMARY');
  console.log('===========================================================');
  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`Total: ${results.length} | Passed: ${passed} | Failed: ${failed}`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test execution failure:', err);
  process.exit(1);
});
