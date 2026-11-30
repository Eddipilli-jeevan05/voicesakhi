import { Readable } from 'stream';
import fs from 'fs';
import path from 'path';
import { env } from '../../../config/env';
import { ITTSProvider, TTSLanguageCode, TTSProviderOptions } from './tts.types';
import { sarvamBudgetTracker } from '../../orchestrator/sarvamLlm/sarvamLlmAdapter';

export class SarvamTTSError extends Error {
  statusCode: number;
  errorCode: string;

  constructor(message: string, statusCode: number = 500, errorCode: string = 'SARVAM_TTS_ERROR') {
    super(message);
    this.name = 'SarvamTTSError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

/**
 * Creates a deterministic, valid MP3 buffer for testing mode.
 * Contains standard MPEG-1 Layer III audio frames (128 kbps, 44.1 kHz stereo)
 * decodable by browser HTMLAudioElement and Web Audio API.
 */
export function createMockMp3Buffer(durationMs: number = 1000): Buffer {
  // MPEG 1.0 Layer III, 128 kbps, 44.1 kHz, padded frame: exactly 418 bytes per frame (26.12ms)
  const frameLength = 418;
  const frameCount = Math.max(1, Math.round(durationMs / 26.12));
  const totalLength = frameLength * frameCount;
  const buffer = Buffer.alloc(totalLength);

  for (let i = 0; i < frameCount; i++) {
    const offset = i * frameLength;
    // MPEG-1 Layer 3 Sync & Header: 0xFF, 0xFB, 0x92, 0x64
    buffer[offset] = 0xff;
    buffer[offset + 1] = 0xfb;
    buffer[offset + 2] = 0x92;
    buffer[offset + 3] = 0x64;
    // Fill remaining frame bytes with deterministic sample values
    for (let j = 4; j < frameLength; j++) {
      buffer[offset + j] = (i + j) % 256;
    }
  }

  return buffer;
}

export class SarvamBulbulProvider implements ITTSProvider {
  readonly providerName = 'sarvam' as const;
  readonly modelName = 'bulbul:v4-flash' as const;
  private readonly apiUrl = 'https://api.sarvam.ai/text-to-speech/stream';

  /**
   * Speaker persona mappings for bulbul:v4-flash.
   * v4-flash personas use descriptive IDs.
   * Default cross-lingual persona documented by Sarvam is 'shubh_enhi_ads'.
   */
  public static readonly DEFAULT_SPEAKERS: Record<TTSLanguageCode, string> = {
    'te-IN': 'shubh_enhi_ads',
    'en-IN': 'simran_en_customer',
  };

  /**
   * Returns current budget usage statistics from sarvamBudgetTracker.
   */
  public getCostStats() {
    const state = sarvamBudgetTracker.getState();
    return {
      totalCostInr: state.currentSpentINR,
      totalRequests: state.totalCalls,
    };
  }

  private static cachedFixture: Buffer | null = null;

  /**
   * Loads the verified live MP3 audio fixture for zero-cost testing and local development.
   * Emits genuine, decodable MPEG-1 Layer III audio without making paid Sarvam API calls.
   */
  public static getMockMp3Fixture(): Buffer {
    if (SarvamBulbulProvider.cachedFixture) {
      return SarvamBulbulProvider.cachedFixture;
    }

    const candidatePaths = [
      path.resolve(process.cwd(), 'scratch/live-tts-sample.mp3'),
      path.resolve(process.cwd(), '../scratch/live-tts-sample.mp3'),
      path.resolve(__dirname, '../../../../../scratch/live-tts-sample.mp3'),
      path.resolve(__dirname, '../../../../scratch/live-tts-sample.mp3'),
    ];

    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        try {
          const buf = fs.readFileSync(p);
          if (buf.length > 0) {
            SarvamBulbulProvider.cachedFixture = buf;
            return buf;
          }
        } catch {}
      }
    }

    return createMockMp3Buffer(800);
  }

  public isTestingModeActive(): boolean {
    const nodeEnv = process.env.NODE_ENV || env.NODE_ENV;
    return process.env.SARVAM_AI_TESTING_MODE === 'true' || nodeEnv === 'test';
  }

  async synthesize(
    text: string,
    languageCode: TTSLanguageCode,
    options?: Partial<TTSProviderOptions>
  ): Promise<Readable> {
    const nodeEnv = process.env.NODE_ENV || env.NODE_ENV;
    const isTestingMode =
      process.env.SARVAM_AI_TESTING_MODE === 'true' ||
      nodeEnv === 'test';

    const apiKey = process.env.SARVAM_API_KEY !== undefined ? process.env.SARVAM_API_KEY : env.SARVAM_API_KEY;

    // In testing or test environment, return verified mock audio without consuming credits
    if (isTestingMode) {
      const mockBuffer = SarvamBulbulProvider.getMockMp3Fixture();
      return Readable.from(mockBuffer);
    }

    if (!apiKey || apiKey.trim() === '') {
      throw new SarvamTTSError(
        'Sarvam text-to-speech service is not configured. Missing API key.',
        503,
        'TTS_NOT_CONFIGURED'
      );
    }

    // Budget guard
    if (!sarvamBudgetTracker.canExecuteCall()) {
      throw new SarvamTTSError(
        'Sarvam AI testing budget ceiling reached. Synthesis aborted to protect credits.',
        429,
        'SARVAM_BUDGET_EXCEEDED'
      );
    }

    const speaker = options?.speaker || SarvamBulbulProvider.DEFAULT_SPEAKERS[languageCode] || 'shubh_enhi_ads';
    const pace = options?.pace ?? 1.0;
    const speechSampleRate = options?.speechSampleRate ?? 22050;

    const requestPayload = {
      text: text.trim(),
      model: this.modelName,
      language_code: languageCode,
      speaker,
      output_audio_codec: 'mp3',
      pace,
      speech_sample_rate: speechSampleRate,
    };

    try {
      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'api-subscription-key': apiKey.trim(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestPayload),
        signal: AbortSignal.timeout(15000), // 15-second timeout for streaming TTS
      });

      if (!response.ok) {
        let errorBody: any = null;
        try {
          errorBody = await response.json();
        } catch {}

        const upstreamMessage =
          errorBody?.message ||
          errorBody?.detail ||
          errorBody?.error ||
          response.statusText;

        if (response.status === 400) {
          throw new SarvamTTSError(
            `TTS synthesis rejected by Sarvam: ${upstreamMessage}`,
            400,
            'INVALID_SYNTHESIS_REQUEST'
          );
        }

        if (response.status === 401 || response.status === 403) {
          throw new SarvamTTSError(
            'Sarvam authentication failed. Invalid API key.',
            401,
            'SARVAM_AUTH_FAILED'
          );
        }

        if (response.status === 429) {
          throw new SarvamTTSError(
            'Sarvam rate limit exceeded. Please try again shortly.',
            429,
            'SARVAM_RATE_LIMITED'
          );
        }

        throw new SarvamTTSError(
          `Sarvam TTS upstream error (${response.status}): ${upstreamMessage}`,
          502,
          'SARVAM_UPSTREAM_ERROR'
        );
      }

      if (!response.body) {
        throw new SarvamTTSError(
          'Empty audio stream returned by Sarvam TTS provider.',
          502,
          'EMPTY_AUDIO_RESPONSE'
        );
      }

      // Record credit spend (Bulbul pricing: ₹20 per 10k chars = ₹0.002 per char)
      const charCount = text.length;
      sarvamBudgetTracker.recordTtsUsage('bulbul:v4-flash', charCount);

      // Convert Web ReadableStream to Node.js Readable stream
      return Readable.fromWeb(response.body as any);
    } catch (err: any) {
      if (err instanceof SarvamTTSError) throw err;

      if (err.name === 'TimeoutError' || err.name === 'AbortError') {
        throw new SarvamTTSError(
          'Speech synthesis request timed out after 15 seconds.',
          504,
          'TTS_TIMEOUT'
        );
      }

      throw new SarvamTTSError(
        `Failed to reach Sarvam TTS service: ${err.message}`,
        503,
        'TTS_SERVICE_UNAVAILABLE'
      );
    }
  }
}

export const sarvamBulbulProvider = new SarvamBulbulProvider();
