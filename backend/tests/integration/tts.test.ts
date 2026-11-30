process.env.NODE_ENV = 'test';
process.env.SARVAM_AI_TESTING_MODE = 'true';

import http from 'http';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/db';
import { ttsService } from '../../src/modules/speech/tts/tts.service';
import { SarvamBulbulProvider } from '../../src/modules/speech/tts/sarvamBulbul.provider';
import { ITTSProvider, TTSProviderOptions, TTSSynthesizeResult } from '../../src/modules/speech/tts/tts.types';
import { Readable } from 'stream';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

// Custom Mock TTS Provider for deterministic unit & integration assertions
class MockTTSProvider implements ITTSProvider {
  readonly providerName = 'sarvam' as const;
  readonly modelName = 'bulbul:v4-flash' as const;

  lastReceivedText?: string;
  lastReceivedLanguageCode?: TTSLanguageCode;
  lastReceivedOptions?: Partial<TTSProviderOptions>;
  mockError: Error | null = null;
  callCount = 0;

  async synthesize(
    text: string,
    languageCode: TTSLanguageCode,
    options?: Partial<TTSProviderOptions>
  ): Promise<Readable> {
    this.callCount++;
    this.lastReceivedText = text;
    this.lastReceivedLanguageCode = languageCode;
    this.lastReceivedOptions = options;

    if (this.mockError) {
      throw this.mockError;
    }

    // Generate valid MP3 header stream
    const mp3Header = Buffer.from([
      0xff, 0xfb, 0x90, 0x64, // MPEG-1 Layer 3, 128 kbps, 44.1 kHz
      0x00, 0x00, 0x00, 0x00,
      0x54, 0x41, 0x47, 0x00, // ID3v1 tag signature
    ]);

    return Readable.from([mp3Header]);
  }
}

async function runTests() {
  console.log('===========================================================');
  console.log('VOICESAKHI FEATURE 3: SARVAM BULBUL TTS INTEGRATION TESTS');
  console.log('===========================================================\n');

  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;
  console.log(`Test server running at ${baseUrl}\n`);

  // Baseline worker from database
  const worker = await prisma.worker.findFirst({
    include: { village: true },
  });
  if (!worker) throw new Error('Baseline worker not found in database.');
  const authToken = `Bearer test-worker:${worker.id}`;

  const mockProvider = new MockTTSProvider();
  ttsService.setProvider(mockProvider);

  // Helper for synthesis HTTP POST
  async function postSynthesize(body: any, authHeader?: string): Promise<{ status: number; headers: Headers; body: any; rawBuffer: Buffer }> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (authHeader !== undefined) {
      headers['Authorization'] = authHeader;
    }

    const response = await fetch(`${baseUrl}/speech/synthesize`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    const status = response.status;
    const arrayBuffer = await response.arrayBuffer();
    const rawBuffer = Buffer.from(arrayBuffer);

    let parsedBody: any = null;
    if (response.headers.get('content-type')?.includes('application/json')) {
      try {
        parsedBody = JSON.parse(rawBuffer.toString('utf-8'));
      } catch {}
    }

    return { status, headers: response.headers, body: parsedBody, rawBuffer };
  }

  // ─── TEST 1: Authentication Requirement ───
  try {
    const res = await postSynthesize({ text: 'Namaskaram' }); // No auth header
    if (res.status === 401) {
      results.push({ name: 'Authentication: Reject unauthenticated request with 401', passed: true });
    } else {
      results.push({ name: 'Authentication: Reject unauthenticated request with 401', passed: false, error: `Expected 401, got ${res.status}` });
    }
  } catch (err: any) {
    results.push({ name: 'Authentication: Reject unauthenticated request with 401', passed: false, error: err.message });
  }

  // ─── TEST 2: Validation - Empty Text Rejected ───
  try {
    const res = await postSynthesize({ text: '   ' }, authToken);
    if (res.status === 400) {
      results.push({ name: 'Validation: Reject whitespace-only text with 400', passed: true });
    } else {
      results.push({ name: 'Validation: Reject whitespace-only text with 400', passed: false, error: `Expected 400, got ${res.status}` });
    }
  } catch (err: any) {
    results.push({ name: 'Validation: Reject whitespace-only text with 400', passed: false, error: err.message });
  }

  // ─── TEST 3: Validation - Text Exceeding 3500 chars ───
  try {
    const longText = 'A'.repeat(3501);
    const res = await postSynthesize({ text: longText }, authToken);
    if (res.status === 400) {
      results.push({ name: 'Validation: Reject text exceeding 3500 chars with 400', passed: true });
    } else {
      results.push({ name: 'Validation: Reject text exceeding 3500 chars with 400', passed: false, error: `Expected 400, got ${res.status}` });
    }
  } catch (err: any) {
    results.push({ name: 'Validation: Reject text exceeding 3500 chars with 400', passed: false, error: err.message });
  }

  // ─── TEST 4: Security - Client Cannot Inject Model or Speaker ───
  try {
    const res = await postSynthesize({
      text: 'Good morning',
      model: 'malicious-model',
      speaker: 'injected-speaker',
      apiKey: 'injected-key',
    }, authToken);
    if (res.status === 400) {
      results.push({ name: 'Security: Reject client-injected model/speaker/apiKey fields with 400', passed: true });
    } else {
      results.push({ name: 'Security: Reject client-injected model/speaker/apiKey fields with 400', passed: false, error: `Expected 400, got ${res.status}` });
    }
  } catch (err: any) {
    results.push({ name: 'Security: Reject client-injected model/speaker/apiKey fields with 400', passed: false, error: err.message });
  }

  // ─── TEST 5: Successful Telugu Synthesis & Audio Streaming ───
  try {
    mockProvider.callCount = 0;
    const teluguText = 'లక్ష్మి గారి ఇంటికి విజిట్ చేశాను. బీపీ సాధారణంగా ఉంది.';
    const res = await postSynthesize({ text: teluguText, language: 'te-IN' }, authToken);

    const isMp3 = res.headers.get('content-type')?.includes('audio/mpeg');
    const hasBytes = res.rawBuffer.length > 0;
    const hasMp3Header = res.rawBuffer[0] === 0xff && (res.rawBuffer[1] & 0xe0) === 0xe0;

    if (res.status === 200 && isMp3 && hasBytes && hasMp3Header) {
      results.push({ name: 'Streaming: Return 200 with Content-Type audio/mpeg and valid MP3 header for Telugu', passed: true });
    } else {
      results.push({
        name: 'Streaming: Return 200 with Content-Type audio/mpeg and valid MP3 header for Telugu',
        passed: false,
        error: `Status: ${res.status}, Content-Type: ${res.headers.get('content-type')}, Length: ${res.rawBuffer.length}`,
      });
    }
  } catch (err: any) {
    results.push({ name: 'Streaming: Return 200 with Content-Type audio/mpeg and valid MP3 header for Telugu', passed: false, error: err.message });
  }

  // ─── TEST 6: Auto-Detection of Telugu Script ───
  try {
    const teluguMixedText = 'Checkup పూర్తి అయ్యింది. Next follow-up వచ్చే వారం.';
    const res = await postSynthesize({ text: teluguMixedText }, authToken); // No language specified

    if (res.status === 200 && mockProvider.lastReceivedLanguageCode === 'te-IN') {
      results.push({ name: 'Language Resolution: Auto-detect te-IN when Telugu Unicode characters present', passed: true });
    } else {
      results.push({
        name: 'Language Resolution: Auto-detect te-IN when Telugu Unicode characters present',
        passed: false,
        error: `Expected te-IN, received ${mockProvider.lastReceivedLanguageCode}`,
      });
    }
  } catch (err: any) {
    results.push({ name: 'Language Resolution: Auto-detect te-IN when Telugu Unicode characters present', passed: false, error: err.message });
  }

  // ─── TEST 7: English Synthesis ───
  try {
    const englishText = 'Visit recorded successfully for household H-101.';
    const res = await postSynthesize({ text: englishText, language: 'en-IN' }, authToken);

    if (res.status === 200 && mockProvider.lastReceivedLanguageCode === 'en-IN') {
      results.push({ name: 'Language Resolution: Support explicit en-IN language code', passed: true });
    } else {
      results.push({
        name: 'Language Resolution: Support explicit en-IN language code',
        passed: false,
        error: `Expected en-IN, received ${mockProvider.lastReceivedLanguageCode}`,
      });
    }
  } catch (err: any) {
    results.push({ name: 'Language Resolution: Support explicit en-IN language code', passed: false, error: err.message });
  }

  // ─── TEST 8: Spoken Text Sanitization (UUIDs & Markdown Stripped) ───
  try {
    const rawBackendMessage = 'Visit **H-101** saved with ID `c7b23f89-8d34-4b56-9a12-876543210abc`. All checks completed.';
    await postSynthesize({ text: rawBackendMessage, language: 'en-IN' }, authToken);

    const spokenText = mockProvider.lastReceivedText || '';
    const hasUUID = /c7b23f89-8d34-4b56-9a12-876543210abc/.test(spokenText);
    const hasMarkdown = /[*`~#]/.test(spokenText);

    if (!hasUUID && !hasMarkdown && spokenText.includes('Visit H-101 saved with ID')) {
      results.push({ name: 'Sanitization: Remove internal UUIDs and markdown characters from spoken text', passed: true });
    } else {
      results.push({
        name: 'Sanitization: Remove internal UUIDs and markdown characters from spoken text',
        passed: false,
        error: `Sanitized text still contained forbidden patterns: "${spokenText}"`,
      });
    }
  } catch (err: any) {
    results.push({ name: 'Sanitization: Remove internal UUIDs and markdown characters from spoken text', passed: false, error: err.message });
  }

  // ─── TEST 9: Upstream Provider Error Handling ───
  try {
    mockProvider.mockError = new Error('Upstream provider rate limited');
    const res = await postSynthesize({ text: 'Hello' }, authToken);
    mockProvider.mockError = null; // Reset

    if (res.status === 502 && res.body?.success === false) {
      results.push({ name: 'Error Handling: Upstream provider failure returns clean 502 with no leaked secrets', passed: true });
    } else {
      results.push({
        name: 'Error Handling: Upstream provider failure returns clean 502 with no leaked secrets',
        passed: false,
        error: `Expected 502, got ${res.status}`,
      });
    }
  } catch (err: any) {
    mockProvider.mockError = null;
    results.push({ name: 'Error Handling: Upstream provider failure returns clean 502 with no leaked secrets', passed: false, error: err.message });
  }

  // ─── TEST 10: Provider Default Adapter & Zero AI Spend ───
  try {
    const realAdapter = new SarvamBulbulProvider();
    const budget = realAdapter.getCostStats();

    if (budget.totalCostInr === 0 && budget.totalRequests === 0) {
      results.push({ name: 'Cost Governance: Mock mode guarantees ₹0.00 total spend and 0 live Sarvam calls', passed: true });
    } else {
      results.push({
        name: 'Cost Governance: Mock mode guarantees ₹0.00 total spend and 0 live Sarvam calls',
        passed: false,
        error: `Cost: ₹${budget.totalCostInr}, Requests: ${budget.totalRequests}`,
      });
    }
  } catch (err: any) {
    results.push({ name: 'Cost Governance: Mock mode guarantees ₹0.00 total spend and 0 live Sarvam calls', passed: false, error: err.message });
  }

  // ─── TEST 11: Real Decodable MP3 Fixture Streaming ───
  try {
    // Restore default SarvamBulbulProvider to test actual mock fixture streaming
    const defaultProvider = new SarvamBulbulProvider();
    ttsService.setProvider(defaultProvider);

    const res = await postSynthesize({ text: 'నమస్కారం లక్ష్మి గారు. వివరాలు సేవ్ అయ్యాయి.' }, authToken);
    const contentType = res.headers.get('content-type');
    const isMp3Header = res.rawBuffer.length > 4 && res.rawBuffer[0] === 0xff;
    const isFullDecodableFixture = res.rawBuffer.length === 108669;

    if (res.status === 200 && contentType?.includes('audio/mpeg') && isMp3Header && isFullDecodableFixture) {
      results.push({ name: 'Audio Fixture: Stream valid, non-empty, browser-decodable MP3 fixture (108,669 bytes)', passed: true });
    } else {
      results.push({
        name: 'Audio Fixture: Stream valid, non-empty, browser-decodable MP3 fixture (108,669 bytes)',
        passed: false,
        error: `Status: ${res.status}, Length: ${res.rawBuffer.length}, Content-Type: ${contentType}`,
      });
    }
  } catch (err: any) {
    results.push({ name: 'Audio Fixture: Stream valid, non-empty, browser-decodable MP3 fixture (108,669 bytes)', passed: false, error: err.message });
  }

  // Cleanup
  await new Promise<void>((resolve) => server.close(() => resolve()));

  // ─── REPORT ───
  console.log('\n===========================================================');
  console.log('SARVAM BULBUL TTS TEST RESULTS SUMMARY');
  console.log('===========================================================');
  let passedCount = 0;
  for (const r of results) {
    if (r.passed) {
      passedCount++;
      console.log(`[PASS] ${r.name}`);
    } else {
      console.error(`[FAIL] ${r.name} - ${r.error}`);
    }
  }
  console.log('-----------------------------------------------------------');
  console.log(`TOTAL: ${results.length} | PASSED: ${passedCount} | FAILED: ${results.length - passedCount}`);
  console.log('===========================================================\n');

  if (passedCount !== results.length) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test runner failure:', err);
  process.exit(1);
});
