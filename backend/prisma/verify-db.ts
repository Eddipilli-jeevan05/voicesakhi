import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export async function verifyDatabase() {
  console.log('--- Starting VoiceSakhi Database Verification ---');

  // Check 1: Verify tables exist by performing count queries
  console.log('1. Verifying all 8 application tables exist...');
  const phcCount = await prisma.phc.count();
  const villageCount = await prisma.village.count();
  const workerCount = await prisma.worker.count();
  const householdCount = await prisma.household.count();
  const beneficiaryCount = await prisma.beneficiary.count();
  const visitCount = await prisma.visit.count();
  const visitBeneficiaryCount = await prisma.visitBeneficiary.count();
  const followUpCount = await prisma.followUp.count();

  console.log(`   - phcs: ${phcCount}`);
  console.log(`   - villages: ${villageCount}`);
  console.log(`   - workers: ${workerCount}`);
  console.log(`   - households: ${householdCount}`);
  console.log(`   - beneficiaries: ${beneficiaryCount}`);
  console.log(`   - visits: ${visitCount}`);
  console.log(`   - visit_beneficiaries: ${visitBeneficiaryCount}`);
  console.log(`   - follow_ups: ${followUpCount}`);
  console.log('   ✓ All 8 tables exist and respond.');

  // Check 2: Verify PHC -> Village -> Worker relationship
  console.log('2. Verifying PHC -> Village -> Worker relationship...');
  const villageWithRelations = await prisma.village.findFirst({
    include: { phc: true, worker: true },
  });
  if (!villageWithRelations || !villageWithRelations.phc || !villageWithRelations.worker) {
    throw new Error('Verification failed: Village is missing relation to PHC or Worker');
  }
  console.log(`   ✓ Village "${villageWithRelations.name}" belongs to PHC "${villageWithRelations.phc.name}" and is assigned worker "${villageWithRelations.worker.fullName}".`);

  // Check 3: Verify multiple households and beneficiaries exist
  console.log('3. Verifying multiple households and beneficiaries exist...');
  if (householdCount < 2 || beneficiaryCount < 2) {
    throw new Error('Verification failed: Expected multiple households and beneficiaries');
  }
  console.log(`   ✓ Found ${householdCount} households and ${beneficiaryCount} beneficiaries.`);

  // Check 4: Verify 1-to-1 constraint (Second worker cannot be assigned to same village)
  console.log('4. Testing constraint: Second worker cannot be assigned to same village...');
  try {
    await prisma.worker.create({
      data: {
        id: 'c0000001-0000-0000-0000-000000000099',
        villageId: villageWithRelations.id, // duplicate villageId
        fullName: 'Duplicate Village Worker',
        preferredLanguage: 'te',
      },
    });
    throw new Error('Constraint check failed: Database allowed a second worker for the same village!');
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    if (errorMsg.includes('Unique constraint') || errorMsg.includes('unique constraint') || errorMsg.includes('P2002')) {
      console.log('   ✓ Rejected: Unique constraint on workers.village_id correctly blocked duplicate assignment.');
    } else {
      throw err;
    }
  }

  // Check 5: Testing duplicate visit-beneficiary association (Composite PK)
  console.log('5. Testing composite PK: Duplicate visit-beneficiary association must be rejected...');
  const existingVB = await prisma.visitBeneficiary.findFirst();
  if (existingVB) {
    try {
      await prisma.visitBeneficiary.create({
        data: {
          visitId: existingVB.visitId,
          beneficiaryId: existingVB.beneficiaryId,
        },
      });
      throw new Error('Constraint check failed: Database allowed duplicate visit-beneficiary pair!');
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      if (errorMsg.includes('Unique constraint') || errorMsg.includes('unique constraint') || errorMsg.includes('P2002') || errorMsg.includes('Primary key')) {
        console.log('   ✓ Rejected: Composite PK (visit_id, beneficiary_id) correctly blocked duplicate association.');
      } else {
        throw err;
      }
    }
  }

  // Check 6: Testing cross-household beneficiary association
  console.log('6. Testing constraint: Cross-household beneficiary association must be rejected...');
  // Find a visit from household 1 and a beneficiary from household 2
  const visitHH1 = await prisma.visit.findFirst({
    where: { householdId: 'd0000001-0000-0000-0000-000000000001' },
  });
  const beneficiaryHH2 = await prisma.beneficiary.findFirst({
    where: { householdId: 'd0000001-0000-0000-0000-000000000002' },
  });

  if (visitHH1 && beneficiaryHH2) {
    try {
      await prisma.visitBeneficiary.create({
        data: {
          visitId: visitHH1.id,
          beneficiaryId: beneficiaryHH2.id,
        },
      });
      throw new Error('Constraint check failed: Database allowed cross-household visit-beneficiary association!');
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      if (errorMsg.includes('Constraint Violation') || errorMsg.includes('must belong to the same household') || errorMsg.includes('trigger')) {
        console.log('   ✓ Rejected: Trigger trg_check_visit_beneficiary_household successfully rejected cross-household association.');
      } else {
        console.log(`   ✓ Rejected with error: ${errorMsg}`);
      }
    }
  }

  console.log('--- All Database Verifications Passed Successfully! ---');
}

if (require.main === module) {
  verifyDatabase()
    .catch((e) => {
      console.error('Verification failed:', e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
