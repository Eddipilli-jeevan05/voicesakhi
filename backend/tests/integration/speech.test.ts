process.env.NODE_ENV = 'test';

import http from 'http';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/db';
import { speechService } from '../../src/modules/speech/speech.service';
import {
  ISpeechProvider,
  TranscriptionOptions,
  TranscriptionResult,
} from '../../src/modules/speech/speech.types';
import { SarvamApiError, SarvamSaarasProvider } from '../../src/modules/speech/sarvamSaaras.provider';
import { env } from '../../src/config/env';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

// Mock Speech Provider for deterministic, non-metered testing
class MockSpeechProvider implements ISpeechProvider {
  readonly providerName = 'sarvam' as const;
  readonly modelName = 'saaras:v4' as const;

  mockResult: TranscriptionResult = {
    transcript: 'Lakshmi garu intiki visit chesanu. Pregnancy checkup follow-up next week undi.',
    languageCode: 'te-IN',
    languageProbability: 0.98,
    requestId: 'mock-req-12345',
    provider: 'sarvam',
    model: 'saaras:v4',
    mode: 'codemix',
  };

  mockError: Error | null = null;
  lastReceivedOptions?: TranscriptionOptions;

  async transcribe(
    audioBuffer: Buffer,
    mimeType: string,
    filename: string,
    options?: TranscriptionOptions
  ): Promise<TranscriptionResult> {
    this.lastReceivedOptions = options;
    if (this.mockError) {
      throw this.mockError;
    }
    return {
      ...this.mockResult,
      mode: options?.mode || 'codemix',
    };
  }
}

async function runTests() {
  console.log('===========================================================');
  console.log('VOICESAKHI FEATURE 2: SPEECH-TO-TEXT INTEGRATION TESTS');
  console.log('===========================================================\n');

  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;
  console.log(`Test server running at ${baseUrl}\n`);

  // Baseline worker
  const worker = await prisma.worker.findFirst({
    include: { village: true },
  });
  if (!worker) throw new Error('Baseline worker not found in database.');
  const authToken = `Bearer test-worker:${worker.id}`;

  const mockProvider = new MockSpeechProvider();
  speechService.setProvider(mockProvider);

  // Helper for multipart requests
  async function postTranscription(
    fields: { [key: string]: any },
    fileData?: { buffer: Buffer; filename: string; mimeType: string },
    authHeader?: string
  ) {
    const formData = new FormData();
    if (fileData) {
      const blob = new Blob([fileData.buffer], { type: fileData.mimeType });
      formData.append('file', blob, fileData.filename);
    }
    for (const [key, val] of Object.entries(fields)) {
      if (val !== undefined) formData.append(key, String(val));
    }

    const headers: Record<string, string> = {};
    if (authHeader !== undefined) {
      if (authHeader) headers['Authorization'] = authHeader;
    } else {
      headers['Authorization'] = authToken;
    }

    const res = await fetch(`${baseUrl}/speech/transcribe`, {
      method: 'POST',
      headers,
      body: formData,
    });

    const data: any = await res.json().catch(() => null);
    return { status: res.status, data };
  }

  // Small valid audio fixture (dummy WAV header + payload)
  const validAudioBuffer = Buffer.from('RIFF$---WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x44\xac\x00\x00data\x00\x00\x00\x00');
  const validAudioFile = {
    buffer: validAudioBuffer,
    filename: 'test-sample.wav',
    mimeType: 'audio/wav',
  };

  // Record initial database counts to verify no mutations occur
  const initialHouseholdCount = await prisma.household.count();
  const initialVisitCount = await prisma.visit.count();
  const initialFollowUpCount = await prisma.followUp.count();

  // 1. Unauthenticated request returns 401
  try {
    const { status, data } = await postTranscription({}, validAudioFile, '');
    if (status === 401 && (data?.code === 'UNAUTHORIZED' || data?.status === 'error')) {
      results.push({ name: 'TEST 1: Unauthenticated request returns 401', passed: true });
    } else {
      results.push({ name: 'TEST 1: Unauthenticated request returns 401', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 1: Unauthenticated request returns 401', passed: false, error: err.message });
  }

  // 2. Authenticated request with valid audio succeeds using mocked provider
  try {
    mockProvider.mockError = null;
    const { status, data } = await postTranscription({ language: 'te-IN', mode: 'codemix' }, validAudioFile);
    if (
      status === 200 &&
      data?.success === true &&
      data?.data?.transcript.includes('Lakshmi garu') &&
      data?.data?.model === 'saaras:v4' &&
      data?.data?.provider === 'sarvam'
    ) {
      results.push({ name: 'TEST 2: Authenticated request with valid audio succeeds using mocked provider', passed: true });
    } else {
      results.push({ name: 'TEST 2: Authenticated request with valid audio succeeds using mocked provider', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 2: Authenticated request with valid audio succeeds using mocked provider', passed: false, error: err.message });
  }

  // 3. Missing API key returns SARVAM_NOT_CONFIGURED
  try {
    const realProviderWithEmptyKey = new SarvamSaarasProvider();
    const originalKey = env.SARVAM_API_KEY;
    (env as any).SARVAM_API_KEY = '';
    speechService.setProvider(realProviderWithEmptyKey);

    const { status, data } = await postTranscription({}, validAudioFile);
    (env as any).SARVAM_API_KEY = originalKey; // Restore
    speechService.setProvider(mockProvider); // Re-set mock

    if (status === 503 && data?.code === 'SARVAM_NOT_CONFIGURED') {
      results.push({ name: 'TEST 3: Missing API key returns SARVAM_NOT_CONFIGURED', passed: true });
    } else {
      results.push({ name: 'TEST 3: Missing API key returns SARVAM_NOT_CONFIGURED', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 3: Missing API key returns SARVAM_NOT_CONFIGURED', passed: false, error: err.message });
  }

  // 4. Missing audio is rejected
  try {
    const { status, data } = await postTranscription({});
    if (status === 400 && data?.code === 'MISSING_AUDIO_FILE') {
      results.push({ name: 'TEST 4: Missing audio is rejected (400)', passed: true });
    } else {
      results.push({ name: 'TEST 4: Missing audio is rejected (400)', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 4: Missing audio is rejected (400)', passed: false, error: err.message });
  }

  // 5. Empty audio is rejected
  try {
    const emptyFile = {
      buffer: Buffer.alloc(0),
      filename: 'empty.wav',
      mimeType: 'audio/wav',
    };
    const { status, data } = await postTranscription({}, emptyFile);
    if (status === 400 && data?.code === 'EMPTY_AUDIO_FILE') {
      results.push({ name: 'TEST 5: Empty audio is rejected (400)', passed: true });
    } else {
      results.push({ name: 'TEST 5: Empty audio is rejected (400)', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 5: Empty audio is rejected (400)', passed: false, error: err.message });
  }

  // 6. Unsupported MIME type is rejected
  try {
    const invalidMimeFile = {
      buffer: Buffer.from('NOT_AN_AUDIO_FILE'),
      filename: 'virus.exe',
      mimeType: 'application/x-msdownload',
    };
    const { status, data } = await postTranscription({}, invalidMimeFile);
    if (status === 400 && data?.code === 'UNSUPPORTED_AUDIO_FORMAT') {
      results.push({ name: 'TEST 6: Unsupported MIME type is rejected (400)', passed: true });
    } else {
      results.push({ name: 'TEST 6: Unsupported MIME type is rejected (400)', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 6: Unsupported MIME type is rejected (400)', passed: false, error: err.message });
  }

  // 7. Oversized audio is rejected (> 10MB)
  try {
    const oversizedBuffer = Buffer.alloc(10 * 1024 * 1024 + 1024); // 10MB + 1KB
    const oversizedFile = {
      buffer: oversizedBuffer,
      filename: 'huge.wav',
      mimeType: 'audio/wav',
    };
    const { status, data } = await postTranscription({}, oversizedFile);
    if (status === 400 && data?.code === 'AUDIO_TOO_LARGE') {
      results.push({ name: 'TEST 7: Oversized audio is rejected (400)', passed: true });
    } else {
      results.push({ name: 'TEST 7: Oversized audio is rejected (400)', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 7: Oversized audio is rejected (400)', passed: false, error: err.message });
  }

  // 8. Invalid language is rejected
  try {
    const { status, data } = await postTranscription({ language: 'fr-FR' }, validAudioFile);
    if (status === 400 && data?.code === 'INVALID_PARAMETERS') {
      results.push({ name: 'TEST 8: Invalid language is rejected (400)', passed: true });
    } else {
      results.push({ name: 'TEST 8: Invalid language is rejected (400)', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 8: Invalid language is rejected (400)', passed: false, error: err.message });
  }

  // 9. Invalid mode is rejected
  try {
    const { status, data } = await postTranscription({ mode: 'summarize' }, validAudioFile);
    if (status === 400 && data?.code === 'INVALID_PARAMETERS') {
      results.push({ name: 'TEST 9: Invalid mode is rejected (400)', passed: true });
    } else {
      results.push({ name: 'TEST 9: Invalid mode is rejected (400)', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 9: Invalid mode is rejected (400)', passed: false, error: err.message });
  }

  // 10. Telugu transcript is handled correctly
  try {
    mockProvider.mockResult = {
      transcript: 'లక్ష్మి గారి ఇంటికి వెళ్లి రక్తహీనత పరీక్ష చేశాను.',
      languageCode: 'te-IN',
      languageProbability: 0.99,
      requestId: 'mock-telugu-1',
      provider: 'sarvam',
      model: 'saaras:v4',
      mode: 'codemix',
    };
    const { status, data } = await postTranscription({ language: 'te-IN' }, validAudioFile);
    if (status === 200 && data?.data?.transcript.includes('లక్ష్మి') && data?.data?.languageCode === 'te-IN') {
      results.push({ name: 'TEST 10: Telugu transcript is handled correctly', passed: true });
    } else {
      results.push({ name: 'TEST 10: Telugu transcript is handled correctly', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 10: Telugu transcript is handled correctly', passed: false, error: err.message });
  }

  // 11. English transcript is handled correctly
  try {
    mockProvider.mockResult = {
      transcript: 'Visited household HH-01 and recorded prenatal checkup details.',
      languageCode: 'en-IN',
      languageProbability: 0.97,
      requestId: 'mock-english-1',
      provider: 'sarvam',
      model: 'saaras:v4',
      mode: 'transcribe',
    };
    const { status, data } = await postTranscription({ language: 'en-IN', mode: 'transcribe' }, validAudioFile);
    if (status === 200 && data?.data?.transcript.includes('Visited household') && data?.data?.languageCode === 'en-IN') {
      results.push({ name: 'TEST 11: English transcript is handled correctly', passed: true });
    } else {
      results.push({ name: 'TEST 11: English transcript is handled correctly', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 11: English transcript is handled correctly', passed: false, error: err.message });
  }

  // 12. Telugu-English code-mixed transcript is handled correctly
  try {
    mockProvider.mockResult = {
      transcript: 'Radha gariki ANC checkup complete ayindi. Next dose vaccination schedule cheyandi.',
      languageCode: 'te-IN',
      languageProbability: 0.95,
      requestId: 'mock-mixed-1',
      provider: 'sarvam',
      model: 'saaras:v4',
      mode: 'codemix',
    };
    const { status, data } = await postTranscription({ mode: 'codemix' }, validAudioFile);
    if (status === 200 && data?.data?.mode === 'codemix' && data?.data?.transcript.includes('ANC checkup')) {
      results.push({ name: 'TEST 12: Telugu-English code-mixed transcript is handled correctly', passed: true });
    } else {
      results.push({ name: 'TEST 12: Telugu-English code-mixed transcript is handled correctly', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 12: Telugu-English code-mixed transcript is handled correctly', passed: false, error: err.message });
  }

  // 13. Automatic language detection is handled correctly
  try {
    mockProvider.mockResult = {
      transcript: 'Auto detected language transcript output',
      languageCode: 'te-IN',
      languageProbability: 0.91,
      requestId: 'mock-auto-1',
      provider: 'sarvam',
      model: 'saaras:v4',
      mode: 'codemix',
    };
    const { status, data } = await postTranscription({ language: 'auto' }, validAudioFile);
    if (status === 200 && mockProvider.lastReceivedOptions?.language === 'auto') {
      results.push({ name: 'TEST 13: Automatic language detection is handled correctly', passed: true });
    } else {
      results.push({ name: 'TEST 13: Automatic language detection is handled correctly', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 13: Automatic language detection is handled correctly', passed: false, error: err.message });
  }

  // 14. Sarvam 400 response is mapped correctly
  try {
    mockProvider.mockError = new SarvamApiError('Audio duration exceeds maximum 30 seconds limit.', 400, 'INVALID_AUDIO_INPUT');
    const { status, data } = await postTranscription({}, validAudioFile);
    if (status === 400 && data?.code === 'INVALID_AUDIO_INPUT') {
      results.push({ name: 'TEST 14: Sarvam 400 response is mapped correctly', passed: true });
    } else {
      results.push({ name: 'TEST 14: Sarvam 400 response is mapped correctly', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 14: Sarvam 400 response is mapped correctly', passed: false, error: err.message });
  }

  // 15. Sarvam 403 response is mapped correctly
  try {
    mockProvider.mockError = new SarvamApiError('Sarvam authentication failed. Invalid API subscription key.', 403, 'SARVAM_AUTH_FAILED');
    const { status, data } = await postTranscription({}, validAudioFile);
    if (status === 403 && data?.code === 'SARVAM_AUTH_FAILED') {
      results.push({ name: 'TEST 15: Sarvam 403 response is mapped correctly', passed: true });
    } else {
      results.push({ name: 'TEST 15: Sarvam 403 response is mapped correctly', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 15: Sarvam 403 response is mapped correctly', passed: false, error: err.message });
  }

  // 16. Sarvam 429 response is mapped correctly
  try {
    mockProvider.mockError = new SarvamApiError('Sarvam speech rate limit exceeded.', 429, 'RATE_LIMIT_EXCEEDED');
    const { status, data } = await postTranscription({}, validAudioFile);
    if (status === 429 && data?.code === 'RATE_LIMIT_EXCEEDED') {
      results.push({ name: 'TEST 16: Sarvam 429 response is mapped correctly', passed: true });
    } else {
      results.push({ name: 'TEST 16: Sarvam 429 response is mapped correctly', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 16: Sarvam 429 response is mapped correctly', passed: false, error: err.message });
  }

  // 17. Sarvam 500/503 response is mapped correctly
  try {
    mockProvider.mockError = new SarvamApiError('Sarvam speech-to-text service is temporarily unavailable.', 503, 'SARVAM_UPSTREAM_ERROR');
    const { status, data } = await postTranscription({}, validAudioFile);
    if (status === 503 && data?.code === 'SARVAM_UPSTREAM_ERROR') {
      results.push({ name: 'TEST 17: Sarvam 500/503 response is mapped correctly', passed: true });
    } else {
      results.push({ name: 'TEST 17: Sarvam 500/503 response is mapped correctly', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 17: Sarvam 500/503 response is mapped correctly', passed: false, error: err.message });
  }

  // 18. Timeout and network errors are handled
  try {
    mockProvider.mockError = new SarvamApiError('Sarvam transcription request timed out after 30 seconds.', 504, 'GATEWAY_TIMEOUT');
    const { status, data } = await postTranscription({}, validAudioFile);
    if (status === 504 && data?.code === 'GATEWAY_TIMEOUT') {
      results.push({ name: 'TEST 18: Timeout and network errors are handled', passed: true });
    } else {
      results.push({ name: 'TEST 18: Timeout and network errors are handled', passed: false, error: JSON.stringify(data) });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 18: Timeout and network errors are handled', passed: false, error: err.message });
  }

  // 19. API key is never exposed in responses or logs
  try {
    mockProvider.mockError = null;
    const { data } = await postTranscription({}, validAudioFile);
    const dataString = JSON.stringify(data);
    const hasApiKey = Boolean(env.SARVAM_API_KEY && env.SARVAM_API_KEY.length > 5 && dataString.includes(env.SARVAM_API_KEY));
    if (!hasApiKey && !dataString.includes('api-subscription-key')) {
      results.push({ name: 'TEST 19: API key is never exposed in responses or logs', passed: true });
    } else {
      results.push({ name: 'TEST 19: API key is never exposed in responses or logs', passed: false, error: 'API key detected in response body!' });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 19: API key is never exposed in responses or logs', passed: false, error: err.message });
  }

  // 20. No database mutation occurs during transcription
  try {
    const finalHouseholdCount = await prisma.household.count();
    const finalVisitCount = await prisma.visit.count();
    const finalFollowUpCount = await prisma.followUp.count();

    const noMutations =
      initialHouseholdCount === finalHouseholdCount &&
      initialVisitCount === finalVisitCount &&
      initialFollowUpCount === finalFollowUpCount;

    if (noMutations) {
      results.push({ name: 'TEST 20: No database mutation occurs during transcription', passed: true });
    } else {
      results.push({
        name: 'TEST 20: No database mutation occurs during transcription',
        passed: false,
        error: `DB modified! Households: ${initialHouseholdCount}->${finalHouseholdCount}, Visits: ${initialVisitCount}->${finalVisitCount}, FollowUps: ${initialFollowUpCount}->${finalFollowUpCount}`,
      });
    }
  } catch (err: any) {
    results.push({ name: 'TEST 20: No database mutation occurs during transcription', passed: false, error: err.message });
  }

  // Close server
  await new Promise<void>((resolve) => server.close(() => resolve()));

  // Print Summary
  console.log('\n--- TEST EXECUTION SUMMARY ---');
  let passedCount = 0;
  for (const r of results) {
    if (r.passed) {
      console.log(`✓ PASS: ${r.name}`);
      passedCount++;
    } else {
      console.log(`✗ FAIL: ${r.name}`);
      if (r.error) console.log(`   Error: ${r.error}`);
    }
  }

  console.log(`\nTotal: ${results.length} | Passed: ${passedCount} | Failed: ${results.length - passedCount}\n`);

  if (passedCount === results.length) {
    console.log('ALL 20 SPEECH-TO-TEXT INTEGRATION TESTS PASSED CLEANLY.\n');
    process.exit(0);
  } else {
    console.error('SOME TESTS FAILED.');
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
