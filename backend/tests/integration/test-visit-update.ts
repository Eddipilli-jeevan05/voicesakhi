import { DeterministicIntentClassifier } from '../../src/modules/orchestrator/intentClassifier/deterministicClassifier';
import { IntentType, EntityType, ActionType, ExecutionStatus } from '../../src/modules/orchestrator/orchestrator.types';
import { OrchestratorService } from '../../src/modules/orchestrator/orchestrator.service';
import { prisma } from '../../src/config/db';

async function runTests() {
  console.log('--- STARTING VISIT UPDATE ROUTING & SCOPE FREEZE TESTS ---');
  const classifier = new DeterministicIntentClassifier();
  let passed = 0;
  let total = 0;

  function assert(condition: boolean, msg: string) {
    total++;
    if (condition) {
      console.log(`  ✓ PASS: ${msg}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${msg}`);
      process.exitCode = 1;
    }
  }

  // ─── TEST C: Target Telugu-English request ───
  console.log('\n[TEST C] Telugu-English request must route to UPDATE_VISIT, NEVER UPDATE_HOUSEHOLD');
  const targetTranscript = 'ఈరోజు నేను household HH demo 001 దగ్గరికి వెళ్ళాను. అక్కడ condition normal-గా ఉంది. ఈ visit-ని update చేయి.';
  const targetIntent = await classifier.classify({ text: targetTranscript, language: 'te' });

  assert(targetIntent.intent === IntentType.UPDATE_VISIT, `Intent must be UPDATE_VISIT (got: ${targetIntent.intent})`);
  assert(targetIntent.entity === EntityType.VISIT, `Entity must be visit (got: ${targetIntent.entity})`);
  assert(targetIntent.action === ActionType.UPDATE, `Action must be update (got: ${targetIntent.action})`);
  assert(targetIntent.extractedParameters.householdCode === 'HH-DEMO-001', `HouseholdCode must be HH-DEMO-001 (got: ${targetIntent.extractedParameters.householdCode})`);
  assert(targetIntent.extractedParameters.summary === 'Household condition normal', `Summary must be extracted (got: ${targetIntent.extractedParameters.summary})`);
  assert(targetIntent.intent !== IntentType.UPDATE_HOUSEHOLD, 'Intent must NEVER be UPDATE_HOUSEHOLD');
  assert(!targetIntent.extractedParameters.address, 'Extracted parameters must NOT contain address');

  // ─── TEST D: Explicit address update still works ───
  console.log('\n[TEST D] Explicit address update must route to UPDATE_HOUSEHOLD');
  const addrTranscript = 'Update address of HH demo 001 to Main Road Near Water Tank';
  const addrIntent = await classifier.classify({ text: addrTranscript, language: 'en' });

  assert(addrIntent.intent === IntentType.UPDATE_HOUSEHOLD, `Intent must be UPDATE_HOUSEHOLD (got: ${addrIntent.intent})`);
  assert(addrIntent.entity === EntityType.HOUSEHOLD, `Entity must be household (got: ${addrIntent.entity})`);
  assert(addrIntent.extractedParameters.householdCode === 'HH-DEMO-001', `HouseholdCode must be HH-DEMO-001 (got: ${addrIntent.extractedParameters.householdCode})`);
  assert(Boolean(addrIntent.extractedParameters.address), `Address must be extracted (got: ${addrIntent.extractedParameters.address})`);

  // ─── TEST E: Ambiguous update requests ask for clarification ───
  console.log('\n[TEST E] Ambiguous update request must ask for clarification');
  const ambigTranscript = 'Update household HH demo 001';
  const ambigIntent = await classifier.classify({ text: ambigTranscript, language: 'en' });

  assert(ambigIntent.intent === IntentType.CLARIFY, `Intent must be CLARIFY (got: ${ambigIntent.intent})`);
  assert(ambigIntent.entity === EntityType.CLARIFICATION, `Entity must be clarification (got: ${ambigIntent.entity})`);
  assert(Boolean(ambigIntent.clarificationQuestion), `Clarification question must be provided (got: ${ambigIntent.clarificationQuestion})`);
  assert(ambigIntent.intent !== IntentType.UPDATE_HOUSEHOLD, 'Ambiguous update must NEVER guess UPDATE_HOUSEHOLD');

  // ─── TEST A: Existing household retrieval still works ───
  console.log('\n[TEST A] Existing household retrieval still works');
  const retTranscript = 'Show details of household HH-DEMO-001';
  const retIntent = await classifier.classify({ text: retTranscript, language: 'en' });

  assert(retIntent.intent === IntentType.RETRIEVE_HOUSEHOLD, `Intent must be RETRIEVE_HOUSEHOLD (got: ${retIntent.intent})`);
  assert(retIntent.entity === EntityType.HOUSEHOLD, `Entity must be household (got: ${retIntent.entity})`);
  assert(retIntent.action === ActionType.RETRIEVE, `Action must be retrieve (got: ${retIntent.action})`);

  // ─── TEST B: Visit creation still works ───
  console.log('\n[TEST B] Visit creation still works');
  const createTranscript = 'Record a visit for household HH-DEMO-001 with BP checkup';
  const createIntent = await classifier.classify({ text: createTranscript, language: 'en' });

  assert(createIntent.intent === IntentType.CREATE_VISIT, `Intent must be CREATE_VISIT (got: ${createIntent.intent})`);
  assert(createIntent.entity === EntityType.VISIT, `Entity must be visit (got: ${createIntent.entity})`);
  assert(createIntent.action === ActionType.CREATE, `Action must be create (got: ${createIntent.action})`);

  // ─── END-TO-END ORCHESTRATOR EXECUTION WITH REAL WORKER & DB ───
  console.log('\n[END-TO-END] Orchestrator Service execution with live worker and database');
  const worker = await prisma.worker.findFirst({
    include: { village: true },
  });

  if (worker) {
    // Find or create test household in worker's village
    let hh = await prisma.household.findFirst({
      where: { villageId: worker.villageId, householdCode: 'HH-DEMO-001' },
    });
    if (!hh) {
      hh = await prisma.household.create({
        data: {
          villageId: worker.villageId,
          householdCode: 'HH-DEMO-001',
          address: 'Demo Road, Village 1',
        },
      });
    }

    // Ensure an existing visit exists for this household so we can update it
    let existingVisit = await prisma.visit.findFirst({
      where: { workerId: worker.id, householdId: hh.id },
      orderBy: { visitDate: 'desc' },
    });
    if (!existingVisit) {
      existingVisit = await prisma.visit.create({
        data: {
          workerId: worker.id,
          householdId: hh.id,
          visitDate: new Date(),
          language: 'te',
          summary: 'Previous baseline visit',
        },
      });
    }

    const orchestrator = new OrchestratorService();

    // Step 1: User says the target Telugu-English utterance (Unconfirmed)
    const draftResponse = await orchestrator.processRequest({
      text: targetTranscript,
      worker,
      language: 'te',
      confirmed: false,
    });

    assert(draftResponse.status === ExecutionStatus.CONFIRMATION_REQUIRED, `Execution status must be confirmation_required (got: ${draftResponse.status})`);
    assert(draftResponse.intent === IntentType.UPDATE_VISIT, `Orchestrator intent must be UPDATE_VISIT (got: ${draftResponse.intent})`);
    const draftData = (draftResponse.data as any)?.draft;
    assert(Boolean(draftData), 'Draft data must be present');
    assert((draftResponse.data as any)?.draftType === 'update_visit', `Draft type must be update_visit (got: ${(draftResponse.data as any)?.draftType})`);
    assert(draftData?.householdCode === 'HH-DEMO-001', `Draft householdCode must be HH-DEMO-001 (got: ${draftData?.householdCode})`);
    assert(draftData?.summary === 'Household condition normal', `Draft summary must be 'Household condition normal' (got: ${draftData?.summary})`);
    assert(!draftData?.newAddress, 'Draft must NOT contain newAddress (never update household address!)');
    assert(!draftResponse.message.includes('చిరునామాను'), 'Confirmation message must NOT ask to update address');
    assert(draftResponse.message.includes('విజిట్ సారాంశం'), 'Confirmation message must ask to update visit summary');

    // Step 2: Confirm the update
    const confirmResponse = await orchestrator.processRequest({
      text: 'అవును, కన్ఫర్మ్ చేయి',
      worker,
      language: 'te',
      confirmed: true,
      conversationId: draftResponse.conversationId,
    });

    assert(confirmResponse.status === ExecutionStatus.SUCCESS, `Confirmed execution status must be success (got: ${confirmResponse.status})`);
    assert(confirmResponse.intent === IntentType.UPDATE_VISIT, `Confirmed intent must be UPDATE_VISIT (got: ${confirmResponse.intent})`);

    // Verify DB update
    const dbVisit = await prisma.visit.findUnique({
      where: { id: existingVisit.id },
    });
    assert(dbVisit?.summary === 'Household condition normal', `DB record must have updated summary (got: ${dbVisit?.summary})`);

    // Verify household address was NOT altered
    const dbHousehold = await prisma.household.findUnique({
      where: { id: hh.id },
    });
    assert(dbHousehold?.address === hh.address, `Household address must remain unchanged (got: ${dbHousehold?.address}, expected: ${hh.address})`);
  } else {
    console.warn('  ⚠️ WARNING: No worker found in DB, skipping live orchestrator DB test.');
  }

  console.log(`\n--- ALL CHECKS FINISHED: ${passed}/${total} PASSED ---`);
  if (passed !== total) {
    process.exit(1);
  }
}

runTests()
  .catch((err) => {
    console.error('Test execution failed with error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
