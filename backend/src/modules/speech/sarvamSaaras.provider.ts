import { env } from '../../config/env';
import {
  ISpeechProvider,
  TranscriptionOptions,
  TranscriptionResult,
  SpeechMode,
} from './speech.types';

export class SarvamApiError extends Error {
  statusCode: number;
  errorCode: string;

  constructor(message: string, statusCode: number = 500, errorCode: string = 'SARVAM_ERROR') {
    super(message);
    this.name = 'SarvamApiError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

export class SarvamSaarasProvider implements ISpeechProvider {
  readonly providerName = 'sarvam' as const;
  readonly modelName = 'saaras:v4' as const;
  private readonly apiUrl = 'https://api.sarvam.ai/speech-to-text';

  private mapLanguageCode(lang?: string): string {
    switch (lang) {
      case 'te-IN':
        return 'te-IN';
      case 'en-IN':
        return 'en-IN';
      case 'auto':
      default:
        return 'unknown';
    }
  }

  async transcribe(
    audioBuffer: Buffer,
    mimeType: string,
    filename: string,
    options?: TranscriptionOptions
  ): Promise<TranscriptionResult> {
    const apiKey = env.SARVAM_API_KEY;

    if (!apiKey || apiKey.trim() === '') {
      throw new SarvamApiError(
        'Sarvam speech-to-text service is not configured. Missing API key.',
        503,
        'SARVAM_NOT_CONFIGURED'
      );
    }

    const mode: SpeechMode = options?.mode === 'transcribe' ? 'transcribe' : 'codemix';
    const languageCode = this.mapLanguageCode(options?.language);

    // Build standard multipart FormData
    const formData = new FormData();
    const blob = new Blob([audioBuffer], { type: mimeType || 'audio/wav' });
    formData.append('file', blob, filename || 'recording.wav');
    formData.append('model', this.modelName);
    formData.append('mode', mode);
    formData.append('language_code', languageCode);

    if (options?.keyterms && options.keyterms.length > 0) {
      formData.append('keyterms', JSON.stringify(options.keyterms));
    }

    try {
      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'api-subscription-key': apiKey.trim(),
        },
        body: formData,
        signal: AbortSignal.timeout(30000), // 30-second timeout
      });

      const requestId = response.headers.get('x-request-id') || null;

      if (!response.ok) {
        let errorBody: any = null;
        try {
          errorBody = await response.json();
        } catch {
          // Ignore JSON parse error if response body is non-JSON
        }

        const upstreamMessage =
          errorBody?.message ||
          errorBody?.detail ||
          errorBody?.error ||
          response.statusText;

        if (response.status === 400) {
          throw new SarvamApiError(
            `Audio transcription rejected by Sarvam: ${upstreamMessage}`,
            400,
            'INVALID_AUDIO_INPUT'
          );
        }

        if (response.status === 401 || response.status === 403) {
          throw new SarvamApiError(
            'Sarvam authentication failed. Invalid API subscription key.',
            403,
            'SARVAM_AUTH_FAILED'
          );
        }

        if (response.status === 429) {
          throw new SarvamApiError(
            'Sarvam speech rate limit exceeded. Please wait a moment and try again.',
            429,
            'RATE_LIMIT_EXCEEDED'
          );
        }

        if (response.status >= 500) {
          throw new SarvamApiError(
            'Sarvam speech-to-text service is temporarily unavailable. Please try again later.',
            503,
            'SARVAM_UPSTREAM_ERROR'
          );
        }

        throw new SarvamApiError(
          `Sarvam transcription failed with status ${response.status}`,
          response.status,
          'SARVAM_REQUEST_FAILED'
        );
      }

      const json: any = await response.json();

      const transcript = json.transcript || json.text || '';
      const detectedLang = json.language_code || json.language || languageCode;
      const confidence =
        typeof json.language_probability === 'number'
          ? json.language_probability
          : typeof json.confidence === 'number'
            ? json.confidence
            : null;

      return {
        transcript,
        languageCode: detectedLang,
        languageProbability: confidence,
        requestId: requestId || json.request_id || null,
        provider: this.providerName,
        model: this.modelName,
        mode,
      };
    } catch (err: any) {
      if (err instanceof SarvamApiError) {
        throw err;
      }

      if (err.name === 'TimeoutError' || err.code === 23) {
        throw new SarvamApiError(
          'Sarvam transcription request timed out after 30 seconds.',
          504,
          'GATEWAY_TIMEOUT'
        );
      }

      if (err.name === 'TypeError' || err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND') {
        throw new SarvamApiError(
          'Unable to connect to Sarvam AI network. Please check internet connectivity.',
          503,
          'NETWORK_ERROR'
        );
      }

      throw new SarvamApiError(
        'Unexpected error occurred during speech-to-text processing.',
        500,
        'INTERNAL_SPEECH_ERROR'
      );
    }
  }
}
