import { prisma } from '../src/config/db';

/**
 * Controlled, transactional cleanup script for VoiceSakhi.
 * Removes only the known deterministic seed operational records.
 * Strictly preserves:
 * - PHC
 * - Village
 * - Worker (and its auth_user_id)
 * - All table schemas, constraints, indexes, triggers, and migrations
 */
async function cleanupSyntheticRecords() {
  console.log('--- Starting Controlled Synthetic Record Cleanup ---');

  // Exact deterministic IDs from seed.ts
  const visitBeneficiaryKeys = [
    {
      visitId: 'f0000001-0000-0000-0000-000000000001',
      beneficiaryId: 'e0000001-0000-0000-0000-000000000001',
    },
    {
      visitId: 'f0000001-0000-0000-0000-000000000002',
      beneficiaryId: 'e0000001-0000-0000-0000-000000000003',
    },
    {
      visitId: 'f0000001-0000-0000-0000-000000000002',
      beneficiaryId: 'e0000001-0000-0000-0000-000000000004',
    },
  ];

  const followUpIds = [
    'f0000002-0000-0000-0000-000000000001',
    'f0000002-0000-0000-0000-000000000002',
    'f0000002-0000-0000-0000-000000000003',
  ];

  const visitIds = [
    'f0000001-0000-0000-0000-000000000001',
    'f0000001-0000-0000-0000-000000000002',
  ];

  const beneficiaryIds = [
    'e0000001-0000-0000-0000-000000000001',
    'e0000001-0000-0000-0000-000000000002',
    'e0000001-0000-0000-0000-000000000003',
    'e0000001-0000-0000-0000-000000000004',
    'e0000001-0000-0000-0000-000000000005',
    'e0000001-0000-0000-0000-000000000006',
  ];

  const householdIds = [
    'd0000001-0000-0000-0000-000000000001',
    'd0000001-0000-0000-0000-000000000002',
    'd0000001-0000-0000-0000-000000000003',
  ];

  // Atomic transaction
  const deletedCounts = await prisma.$transaction(async (tx) => {
    // 1. Delete visit_beneficiaries
    let vbDeleted = 0;
    for (const key of visitBeneficiaryKeys) {
      const res = await tx.visitBeneficiary.deleteMany({
        where: {
          visitId: key.visitId,
          beneficiaryId: key.beneficiaryId,
        },
      });
      vbDeleted += res.count;
    }

    // 2. Delete follow_ups
    const fuRes = await tx.followUp.deleteMany({
      where: { id: { in: followUpIds } },
    });

    // 3. Delete visits
    const vRes = await tx.visit.deleteMany({
      where: { id: { in: visitIds } },
    });

    // 4. Delete beneficiaries
    const bRes = await tx.beneficiary.deleteMany({
      where: { id: { in: beneficiaryIds } },
    });

    // 5. Delete households
    const hhRes = await tx.household.deleteMany({
      where: { id: { in: householdIds } },
    });

    return {
      visitBeneficiaries: vbDeleted,
      followUps: fuRes.count,
      visits: vRes.count,
      beneficiaries: bRes.count,
      households: hhRes.count,
    };
  });

  console.log('✓ Transaction committed successfully.');
  console.log('Records deleted by exact ID:');
  console.log(`  - visit_beneficiaries: ${deletedCounts.visitBeneficiaries}`);
  console.log(`  - follow_ups: ${deletedCounts.followUps}`);
  console.log(`  - visits: ${deletedCounts.visits}`);
  console.log(`  - beneficiaries: ${deletedCounts.beneficiaries}`);
  console.log(`  - households: ${deletedCounts.households}`);

  // Query database state to verify preservation
  const [phcCount, villageCount, workerCount, hhCount, bCount, vCount, vbCount, fuCount] = await Promise.all([
    prisma.phc.count(),
    prisma.village.count(),
    prisma.worker.count(),
    prisma.household.count(),
    prisma.beneficiary.count(),
    prisma.visit.count(),
    prisma.visitBeneficiary.count(),
    prisma.followUp.count(),
  ]);

  const preservedWorker = await prisma.worker.findUnique({
    where: { id: 'c0000001-0000-0000-0000-000000000001' },
    include: { village: { include: { phc: true } } },
  });

  console.log('\n--- Post-Cleanup Database State ---');
  console.log(JSON.stringify({
    counts: {
      phcs: phcCount,
      villages: villageCount,
      workers: workerCount,
      households: hhCount,
      beneficiaries: bCount,
      visits: vCount,
      visitBeneficiaries: vbCount,
      followUps: fuCount,
    },
    preservedWorker: {
      id: preservedWorker?.id,
      fullName: preservedWorker?.fullName,
      village: preservedWorker?.village.name,
      phc: preservedWorker?.village.phc.name,
      authUserId: preservedWorker?.authUserId,
    },
  }, null, 2));

  if (hhCount !== 0 || bCount !== 0 || vCount !== 0 || vbCount !== 0 || fuCount !== 0) {
    throw new Error('Verification failed: Unexpected operational records remain in database.');
  }

  if (phcCount !== 1 || villageCount !== 1 || workerCount !== 1) {
    throw new Error('Verification failed: Baseline PHC, village or worker was unexpectedly altered.');
  }

  console.log('\n✓ Cleanup verification complete: Operational tables are pristine (count 0), baseline infrastructure intact.');
}

cleanupSyntheticRecords()
  .catch((err) => {
    console.error('Cleanup transaction failed and rolled back:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
