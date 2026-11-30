import { prisma } from '../src/config/db';

async function executeCleanup() {
  console.log('--- Starting VoiceSakhi Database Cleanup ---');

  // We perform operations step-by-step to respect foreign keys cleanly.
  // 1. Delete all conversation turns
  const deletedTurns = await prisma.conversationTurn.deleteMany({});
  console.log(`✓ Deleted conversation turns: ${deletedTurns.count}`);

  // 2. Delete all conversations
  const deletedConversations = await prisma.conversation.deleteMany({});
  console.log(`✓ Deleted conversations: ${deletedConversations.count}`);

  // 3. Delete all follow-ups
  const deletedFollowUps = await prisma.followUp.deleteMany({});
  console.log(`✓ Deleted follow-ups: ${deletedFollowUps.count}`);

  // 4. Delete visit beneficiaries associations
  const deletedVisitBeneficiaries = await prisma.visitBeneficiary.deleteMany({});
  console.log(`✓ Cleared visit beneficiaries: ${deletedVisitBeneficiaries.count}`);

  // 5. Delete invalid test visit
  const deletedTestVisit = await prisma.visit.deleteMany({
    where: {
      id: 'd321edce-5c4d-4d8d-9b1a-736d10df1a9a',
    },
  });
  console.log(`✓ Deleted invalid test visit: ${deletedTestVisit.count}`);

  // 6. Delete test beneficiaries
  const deletedBeneficiaries = await prisma.beneficiary.deleteMany({
    where: {
      id: {
        in: [
          '1c5ae4c6-08e4-47fb-8a2d-460ef0c295c1', // Radha Test
          'f29f868a-6053-4a57-bab5-0401344ba05e', // RK
          'b5071716-93e5-43e0-89b1-b9142af5d5ec', // Test Benefeciary-1
        ],
      },
    },
  });
  console.log(`✓ Deleted test beneficiaries: ${deletedBeneficiaries.count}`);

  // 7. Delete extra test household (HH-043)
  const deletedHouseholds = await prisma.household.deleteMany({
    where: {
      id: '18167646-c389-4170-a100-81a94c32c3d6', // HH-043
    },
  });
  console.log(`✓ Deleted extra test household (HH-043): ${deletedHouseholds.count}`);

  // 8. Delete foreign village
  const deletedVillages = await prisma.village.deleteMany({
    where: {
      id: '0d579cd8-aea8-4052-8325-c7498bec7699', // Foreign Village Iso
    },
  });
  console.log(`✓ Deleted extra village (Foreign Village Iso): ${deletedVillages.count}`);

  // 9. Update the two retained visits for HH-VERIFY-488553 to be clean and meaningful
  // Visit 1: ANC Checkup for Kavitha
  await prisma.visit.update({
    where: { id: '70a53011-303a-4073-86be-2ae84c24235c' },
    data: {
      summary: 'Antenatal care (ANC) checkup for Kavitha',
      notes: 'Blood pressure normal (118/76), advised iron-folic acid tablets and nutrition.',
      language: 'te',
    },
  });

  // Link Visit 1 to beneficiary Kavitha (3296b72e-5bc1-4a3e-bb24-879844ce2cc2)
  await prisma.visitBeneficiary.create({
    data: {
      visitId: '70a53011-303a-4073-86be-2ae84c24235c',
      beneficiaryId: '3296b72e-5bc1-4a3e-bb24-879844ce2cc2',
    },
  });
  console.log('✓ Linked ANC checkup visit to Kavitha');

  // Visit 2: Household health checkup
  await prisma.visit.update({
    where: { id: '5be9a75f-1871-49a9-b345-d599489348b6' },
    data: {
      summary: 'Household health checkup visit',
      notes: 'General health and immunization screening completed.',
      language: 'te',
    },
  });
  console.log('✓ Formatted retained household visits');

  console.log('--- Cleanup Execution Completed Successfully ---');
}

executeCleanup()
  .catch((err) => {
    console.error('Cleanup execution failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
