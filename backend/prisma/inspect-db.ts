import { prisma } from '../src/config/db';

async function main() {
  const phcs = await prisma.phc.findMany();
  const villages = await prisma.village.findMany();
  const workers = await prisma.worker.findMany();
  const households = await prisma.household.findMany();
  const beneficiaries = await prisma.beneficiary.findMany();
  const visits = await prisma.visit.findMany();
  const visitBeneficiaries = await prisma.visitBeneficiary.findMany();
  const followUps = await prisma.followUp.findMany();
  const conversations = await prisma.conversation.findMany();
  const conversationTurns = await prisma.conversationTurn.findMany();

  console.log('--- Current Database State ---');
  console.log(JSON.stringify({
    counts: {
      phcs: phcs.length,
      villages: villages.length,
      workers: workers.length,
      households: households.length,
      beneficiaries: beneficiaries.length,
      visits: visits.length,
      visitBeneficiaries: visitBeneficiaries.length,
      followUps: followUps.length,
      conversations: conversations.length,
      conversationTurns: conversationTurns.length,
    },
    phcs: phcs.map(p => ({ id: p.id, name: p.name })),
    villages: villages.map(v => ({ id: v.id, name: v.name, phcId: v.phcId })),
    workers: workers.map(w => ({ id: w.id, fullName: w.fullName, villageId: w.villageId, authUserId: w.authUserId })),
    households: households.map(h => ({ id: h.id, code: h.householdCode, address: h.address, villageId: h.villageId, createdAt: h.createdAt })),
    beneficiaries: beneficiaries.map(b => ({ id: b.id, name: b.fullName, householdId: b.householdId })),
    visits: visits.map(v => ({ id: v.id, summary: v.summary, householdId: v.householdId })),
    visitBeneficiaries: visitBeneficiaries.map(vb => ({ visitId: vb.visitId, beneficiaryId: vb.beneficiaryId })),
    followUps: followUps.map(f => ({ id: f.id, title: f.title, status: f.status }))
  }, null, 2));
}

main()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
  });
