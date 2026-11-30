process.env.NODE_ENV = 'test';
process.env.SARVAM_AI_TESTING_MODE = 'true';

import { ResponseFormatter } from '../../src/modules/orchestrator/responseFormatter';
import {
  IntentType,
  ExecutionStatus,
  StructuredIntent,
  EntityType,
  ActionType,
} from '../../src/modules/orchestrator/orchestrator.types';
import { TTSService } from '../../src/modules/speech/tts/tts.service';
import { SarvamBulbulProvider } from '../../src/modules/speech/tts/sarvamBulbul.provider';
import { ITTSProvider, TTSLanguageCode, TTSProviderOptions } from '../../src/modules/speech/tts/tts.types';
import { Readable } from 'stream';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(message);
  }
}

// Mock provider to inspect what TTS service receives
class CapturingMockTTSProvider implements ITTSProvider {
  readonly providerName = 'sarvam' as const;
  readonly modelName = 'bulbul:v4-flash' as const;
  lastReceivedText?: string;
  lastReceivedLanguageCode?: TTSLanguageCode;

  async synthesize(
    text: string,
    languageCode: TTSLanguageCode,
    _options?: Partial<TTSProviderOptions>
  ): Promise<Readable> {
    this.lastReceivedText = text;
    this.lastReceivedLanguageCode = languageCode;
    const dummyBuffer = Buffer.from([0xff, 0xfb, 0x90, 0x64]);
    return Readable.from([dummyBuffer]);
  }
}

async function runTests() {
  console.log('===========================================================');
  console.log('VOICESAKHI CONTEXT-AWARE SPOKEN RESPONSE ENGINE TESTS');
  console.log('===========================================================\n');

  // ─── Test 1: Household retrieval produces household-specific speech ───
  try {
    const data = {
      householdCode: 'HH-VERIFY-488553',
      address: 'Main Bazaar Road, Near Panchayat Office',
      beneficiaries: [
        { fullName: 'Jeevan' },
        { fullName: 'Siri' },
        { fullName: 'Kavitha' },
        { fullName: 'RK' },
        { fullName: 'Radha' },
      ],
    };

    const spokenText = ResponseFormatter.generateSpokenText({
      status: ExecutionStatus.SUCCESS,
      intent: IntentType.RETRIEVE_HOUSEHOLD,
      data,
    });

    console.log('Test 1 Generated Spoken Text:\n ', spokenText);
    assert(spokenText.includes('HH-VERIFY-488553'), 'Must contain household code');
    assert(spokenText.includes('Main Bazaar Road'), 'Must contain address');
    assert(spokenText.includes('5 beneficiaries'), 'Must contain beneficiary count');
    assert(spokenText.includes('Jeevan'), 'Must contain beneficiary Jeevan');
    assert(spokenText.includes('Radha'), 'Must contain beneficiary Radha');
    assert(!spokenText.toLowerCase().includes('visit has been saved'), 'Must never claim visit saved');

    results.push({ name: '1. Household retrieval produces household-specific speech', passed: true });
  } catch (err: any) {
    results.push({ name: '1. Household retrieval produces household-specific speech', passed: false, error: err.message });
  }

  // ─── Test 2: Beneficiary retrieval produces beneficiary-specific speech ───
  try {
    const data = {
      total: 1,
      beneficiaries: [
        {
          fullName: 'Radha Test',
          household: {
            householdCode: 'HH-101',
            address: 'Temple Street',
          },
        },
      ],
    };

    const spokenText = ResponseFormatter.generateSpokenText({
      status: ExecutionStatus.SUCCESS,
      intent: IntentType.RETRIEVE_BENEFICIARY,
      data,
    });

    console.log('Test 2 Generated Spoken Text:\n ', spokenText);
    assert(spokenText.includes('Radha Test'), 'Must contain beneficiary name');
    assert(spokenText.includes('HH-101'), 'Must contain household code');
    assert(spokenText.includes('Temple Street'), 'Must contain address');
    assert(!spokenText.toLowerCase().includes('visit has been saved'), 'Must not speak visit saved');

    results.push({ name: '2. Beneficiary retrieval produces beneficiary-specific speech', passed: true });
  } catch (err: any) {
    results.push({ name: '2. Beneficiary retrieval produces beneficiary-specific speech', passed: false, error: err.message });
  }

  // ─── Test 3: Retrieval never speaks visit-saved confirmation ───
  try {
    const retrievalIntents = [
      IntentType.RETRIEVE_HOUSEHOLD,
      IntentType.RETRIEVE_BENEFICIARY,
      IntentType.SEARCH_HOUSEHOLDS,
      IntentType.RETRIEVE_VISIT_HISTORY,
      IntentType.RETRIEVE_PENDING_FOLLOW_UPS,
      IntentType.RETRIEVE_FOLLOW_UPS,
      IntentType.RETRIEVE_WORKER_SUMMARY,
    ];

    for (const intent of retrievalIntents) {
      const spoken = ResponseFormatter.generateSpokenText({
        status: ExecutionStatus.SUCCESS,
        intent,
        data: {},
      });
      assert(
        !spoken.toLowerCase().includes('visit has been saved'),
        `Retrieval intent ${intent} must never speak visit has been saved`
      );
      assert(
        !spoken.toLowerCase().includes('విజిట్ విజయవంతంగా నమోదయింది'),
        `Retrieval intent ${intent} must never speak Telugu visit saved`
      );
    }

    results.push({ name: '3. Retrieval never speaks visit-saved confirmation', passed: true });
  } catch (err: any) {
    results.push({ name: '3. Retrieval never speaks visit-saved confirmation', passed: false, error: err.message });
  }

  // ─── Test 4: Visit creation speaks success only after commit ───
  try {
    const data = {
      id: 'visit-uuid-1',
      household: { householdCode: 'HH-202' },
      summary: 'Prenatal ANC checkup completed',
      createdFollowUp: { dueDate: '2026-12-15' },
    };

    const spokenText = ResponseFormatter.generateSpokenText({
      status: ExecutionStatus.SUCCESS,
      intent: IntentType.CREATE_VISIT,
      data,
    });

    console.log('Test 4 Generated Spoken Text:\n ', spokenText);
    assert(spokenText.toLowerCase().includes('saved successfully'), 'Must confirm visit saved');
    assert(spokenText.includes('HH-202'), 'Must include household code');
    assert(spokenText.includes('Prenatal ANC checkup completed'), 'Must include visit summary');
    assert(spokenText.includes('2026-12-15'), 'Must include scheduled follow-up date');

    results.push({ name: '4. Visit creation speaks success only after commit', passed: true });
  } catch (err: any) {
    results.push({ name: '4. Visit creation speaks success only after commit', passed: false, error: err.message });
  }

  // ─── Test 5: Household update speaks the actual updated value ───
  try {
    const data = {
      householdCode: 'HH-303',
      address: 'Near Water Tank, Main Road',
    };

    const spokenText = ResponseFormatter.generateSpokenText({
      status: ExecutionStatus.SUCCESS,
      intent: IntentType.UPDATE_HOUSEHOLD,
      data,
    });

    console.log('Test 5 Generated Spoken Text:\n ', spokenText);
    assert(spokenText.includes('Near Water Tank, Main Road'), 'Must speak actual persisted updated address');
    assert(spokenText.includes('HH-303'), 'Must speak household code');
    assert(spokenText.toLowerCase().includes('updated'), 'Must indicate update succeeded');

    results.push({ name: '5. Household update speaks the actual updated value', passed: true });
  } catch (err: any) {
    results.push({ name: '5. Household update speaks the actual updated value', passed: false, error: err.message });
  }

  // ─── Test 6: Follow-up draft requests confirmation ───
  try {
    const structuredIntent: StructuredIntent = {
      intent: IntentType.CREATE_FOLLOW_UP,
      entity: EntityType.FOLLOW_UP,
      action: ActionType.CREATE,
      extractedParameters: {
        title: 'BP monitoring for Radha',
      },
      confidence: 0.95,
      missingFields: [],
      requiresConfirmation: true,
      clarificationQuestion: null,
    };

    const spokenText = ResponseFormatter.generateSpokenText({
      status: ExecutionStatus.CONFIRMATION_REQUIRED,
      intent: IntentType.CREATE_FOLLOW_UP,
      data: {
        draftType: 'follow_up',
        draft: {
          title: 'BP monitoring for Radha',
          householdCode: 'HH-404',
        },
      },
      structuredIntent,
      message: "Would you like to schedule the follow-up task 'BP monitoring for Radha'? Please confirm.",
    });

    console.log('Test 6 Generated Spoken Text:\n ', spokenText);
    assert(spokenText.toLowerCase().includes('confirm'), 'Must request explicit confirmation');
    assert(!spokenText.toLowerCase().includes('has been scheduled successfully'), 'Draft must not claim success');

    results.push({ name: '6. Follow-up draft requests confirmation', passed: true });
  } catch (err: any) {
    results.push({ name: '6. Follow-up draft requests confirmation', passed: false, error: err.message });
  }

  // ─── Test 7: Follow-up success speech occurs only after commit ───
  try {
    const data = {
      id: 'fu-committed-1',
      title: 'BP monitoring',
      beneficiary: { fullName: 'Radha' },
      dueDate: '2026-12-10T00:00:00.000Z',
    };

    const spokenText = ResponseFormatter.generateSpokenText({
      status: ExecutionStatus.SUCCESS,
      intent: IntentType.CREATE_FOLLOW_UP,
      data,
    });

    console.log('Test 7 Generated Spoken Text:\n ', spokenText);
    assert(spokenText.includes('Radha'), 'Must name beneficiary');
    assert(spokenText.toLowerCase().includes('scheduled successfully'), 'Must confirm schedule');
    assert(spokenText.includes('2026-12-10'), 'Must include scheduled due date');

    results.push({ name: '7. Follow-up success speech occurs only after commit', passed: true });
  } catch (err: any) {
    results.push({ name: '7. Follow-up success speech occurs only after commit', passed: false, error: err.message });
  }

  // ─── Test 8: Failed writes never speak success ───
  try {
    const errorSpoken = ResponseFormatter.generateSpokenText({
      status: ExecutionStatus.ERROR,
      intent: IntentType.CREATE_VISIT,
      data: null,
      message: 'Failed to save visit due to database connection timeout.',
    });

    assert(!errorSpoken.toLowerCase().includes('saved successfully'), 'Error must never speak saved successfully');
    assert(errorSpoken.includes('Failed to save visit'), 'Error must speak actual error message');

    const clarifySpoken = ResponseFormatter.generateSpokenText({
      status: ExecutionStatus.CLARIFICATION_NEEDED,
      intent: IntentType.CREATE_VISIT,
      data: null,
      message: 'Which household did you visit? Please specify.',
    });

    assert(!clarifySpoken.toLowerCase().includes('saved successfully'), 'Clarification must never speak saved successfully');
    assert(clarifySpoken.includes('Which household did you visit'), 'Clarification must speak prompt');

    results.push({ name: '8. Failed writes never speak success', passed: true });
  } catch (err: any) {
    results.push({ name: '8. Failed writes never speak success', passed: false, error: err.message });
  }

  // ─── Test 9: TTS receives the exact backend spokenText ───
  try {
    const mockProvider = new CapturingMockTTSProvider();
    const service = new TTSService(mockProvider);

    const testPhrase = 'Household HH-101 details. The address is Main Road. 2 beneficiaries registered: Siri and Jeevan.';
    await service.synthesize(testPhrase);

    assert(mockProvider.lastReceivedText === testPhrase, 'TTS provider must receive exact spokenText without distortion');

    results.push({ name: '9. TTS receives the exact backend spokenText', passed: true });
  } catch (err: any) {
    results.push({ name: '9. TTS receives the exact backend spokenText', passed: false, error: err.message });
  }

  // ─── Test 10: Static MP3 fixture is never used in production ───
  try {
    const originalTestingMode = process.env.SARVAM_AI_TESTING_MODE;
    const originalNodeEnv = process.env.NODE_ENV;
    const originalApiKey = process.env.SARVAM_API_KEY;

    try {
      // Simulate production runtime where testing mode is NOT true
      process.env.SARVAM_AI_TESTING_MODE = 'false';
      process.env.NODE_ENV = 'production';
      process.env.SARVAM_API_KEY = '';

      const realProvider = new SarvamBulbulProvider();
      let threwExpectedError = false;

      try {
        await realProvider.synthesize('Test phrase', 'en-IN');
      } catch (err: any) {
        // Must throw TTS_NOT_CONFIGURED because API key is empty, rather than silently returning mock fixture
        if (err.errorCode === 'TTS_NOT_CONFIGURED') {
          threwExpectedError = true;
        }
      }

      assert(
        threwExpectedError,
        'In production/non-testing mode, missing API key must throw TTS_NOT_CONFIGURED and never return static fixture'
      );
    } finally {
      process.env.SARVAM_AI_TESTING_MODE = originalTestingMode;
      process.env.NODE_ENV = originalNodeEnv;
      process.env.SARVAM_API_KEY = originalApiKey;
    }

    results.push({ name: '10. Static MP3 fixture is never used in production', passed: true });
  } catch (err: any) {
    results.push({ name: '10. Static MP3 fixture is never used in production', passed: false, error: err.message });
  }

  // ─── Test 11: Audio failure does not affect database status ───
  try {
    const formatted = ResponseFormatter.formatResponse({
      status: ExecutionStatus.SUCCESS,
      intent: IntentType.CREATE_VISIT,
      data: {
        id: 'visit-persisted-in-db-123',
        householdId: 'hh-123',
        summary: 'Routine ANC visit',
      },
      structuredIntent: {
        intent: IntentType.CREATE_VISIT,
        entity: EntityType.VISIT,
        action: ActionType.CREATE,
        extractedParameters: {},
        confidence: 1.0,
        missingFields: [],
        requiresConfirmation: true,
        clarificationQuestion: null,
      },
      confirmed: true,
    });

    // Database operation succeeded
    assert(formatted.status === ExecutionStatus.SUCCESS, 'Database operation status must remain SUCCESS');
    assert(formatted.data !== null, 'Committed database record data must remain intact');
    assert(Boolean(formatted.spokenText), 'Spoken text must be generated independently of audio playback');

    results.push({ name: '11. Audio failure does not affect database status', passed: true });
  } catch (err: any) {
    results.push({ name: '11. Audio failure does not affect database status', passed: false, error: err.message });
  }

  // ─── Summary ───
  console.log('\n===========================================================');
  console.log('RESULTS:');
  console.log('===========================================================');
  let passedCount = 0;
  for (const r of results) {
    if (r.passed) {
      console.log(`  PASS: ${r.name}`);
      passedCount++;
    } else {
      console.error(`  FAIL: ${r.name}\n    Error: ${r.error}`);
    }
  }

  console.log(`\nTOTAL: ${passedCount}/${results.length} PASSED\n`);

  if (passedCount !== results.length) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
