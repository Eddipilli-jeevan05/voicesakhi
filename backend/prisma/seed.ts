import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Baseline Seed Script for VoiceSakhi.
 * Ensures the foundational administrative infrastructure exists:
 * - Exactly one baseline PHC
 * - Exactly one baseline Village
 * - Exactly one prototype ASHA Worker (1-to-1 with Village)
 *
 * Operational records (households, beneficiaries, visits, follow-ups)
 * are generated dynamically through user workflow demonstrations.
 *
 * Idempotent: Never overwrites an existing worker's auth_user_id with null.
 */
export async function seed() {
  console.log('--- Starting VoiceSakhi Baseline Seed ---');

  // 1. Baseline PHC
  const phc = await prisma.phc.upsert({
    where: { id: 'a0000001-0000-0000-0000-000000000001' },
    update: {
      name: 'Chandur Primary Health Centre',
      code: 'PHC-TG-CHD-01',
      address: 'Chandur Mandal, Nalgonda District, Telangana',
    },
    create: {
      id: 'a0000001-0000-0000-0000-000000000001',
      name: 'Chandur Primary Health Centre',
      code: 'PHC-TG-CHD-01',
      address: 'Chandur Mandal, Nalgonda District, Telangana',
    },
  });
  console.log(`✓ PHC baseline ensured: ${phc.name} (${phc.id})`);

  // 2. Baseline Village (belongs to PHC)
  const village = await prisma.village.upsert({
    where: { id: 'b0000001-0000-0000-0000-000000000001' },
    update: {
      name: 'Thungathurthy',
      phcId: phc.id,
    },
    create: {
      id: 'b0000001-0000-0000-0000-000000000001',
      phcId: phc.id,
      name: 'Thungathurthy',
    },
  });
  console.log(`✓ Village baseline ensured: ${village.name} (${village.id})`);

  // 3. Baseline Worker (assigned 1-to-1 with Village)
  // Check for existing worker to preserve any linked auth_user_id
  const existingWorker = await prisma.worker.findUnique({
    where: { id: 'c0000001-0000-0000-0000-000000000001' },
  });

  const worker = await prisma.worker.upsert({
    where: { id: 'c0000001-0000-0000-0000-000000000001' },
    update: {
      villageId: village.id,
      fullName: 'K. Lakshmi Devi',
      phone: '+91-98765-43210',
      preferredLanguage: 'te',
      // Explicitly preserve linked Supabase Auth user ID if already present
      ...(existingWorker?.authUserId ? { authUserId: existingWorker.authUserId } : {}),
    },
    create: {
      id: 'c0000001-0000-0000-0000-000000000001',
      villageId: village.id,
      fullName: 'K. Lakshmi Devi',
      phone: '+91-98765-43210',
      preferredLanguage: 'te',
      authUserId: null,
    },
  });
  console.log(`✓ Worker baseline ensured: ${worker.fullName} (${worker.id}) [auth_user_id: ${worker.authUserId || 'null'}]`);

  console.log('✓ VoiceSakhi baseline seed complete. Ready for dynamic demonstration records.');
}

seed()
  .catch((e) => {
    console.error('Seed execution error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
