import { prisma } from '../src/config/db';

async function testConstraints() {
  console.log('--- Verifying Database Constraints on Clean Database ---');

  // 1. Verify all 8 application tables exist
  const tableChecks = await Promise.all([
    prisma.phc.count(),
    prisma.village.count(),
    prisma.worker.count(),
    prisma.household.count(),
    prisma.beneficiary.count(),
    prisma.visit.count(),
    prisma.visitBeneficiary.count(),
    prisma.followUp.count(),
  ]);
  console.log('✓ All 8 application tables respond to queries.');

  // 2. Verify worker-village relationship
  const worker = await prisma.worker.findUnique({
    where: { id: 'c0000001-0000-0000-0000-000000000001' },
    include: { village: { include: { phc: true } } },
  });
  if (!worker || worker.villageId !== 'b0000001-0000-0000-0000-000000000001') {
    throw new Error('Worker-Village relationship verification failed.');
  }
  console.log(`✓ Preserved Worker "${worker.fullName}" assigned to Village "${worker.village.name}" under PHC "${worker.village.phc.name}".`);

  // 3. Test Foreign Key Constraint: Invalid villageId for Household must be rejected
  try {
    await prisma.household.create({
      data: {
        villageId: '00000000-0000-0000-0000-000000000000', // Non-existent village
        householdCode: 'HH-INVALID',
      },
    });
    throw new Error('FK constraint failed: Allowed household with non-existent village!');
  } catch (err: any) {
    if (err.message.includes('Foreign key') || err.message.includes('foreign key') || err.message.includes('P2003')) {
      console.log('✓ Foreign key constraint verified: Invalid village reference rejected.');
    } else {
      throw err;
    }
  }

  // 4. Test 1-to-1 Worker Assignment Constraint: Second worker for same village must be rejected
  try {
    await prisma.worker.create({
      data: {
        villageId: 'b0000001-0000-0000-0000-000000000001', // Already assigned to K. Lakshmi Devi
        fullName: 'Unauthorized Second Worker',
        preferredLanguage: 'te',
      },
    });
    throw new Error('1-to-1 constraint failed: Allowed second worker for same village!');
  } catch (err: any) {
    if (err.message.includes('Unique constraint') || err.message.includes('unique constraint') || err.message.includes('P2002')) {
      console.log('✓ 1-to-1 worker assignment constraint verified: Duplicate village worker assignment rejected.');
    } else {
      throw err;
    }
  }

  console.log('✓ All constraint verifications passed successfully on clean database.');
}

testConstraints()
  .catch((e) => {
    console.error('Constraint verification failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
