/**
 * Speech Module Types & Interfaces
 * Official Sarvam Saaras v4 Speech-to-Text Integration
 */

export type SpeechLanguage = 'auto' | 'te-IN' | 'en-IN';
export type SpeechMode = 'codemix' | 'transcribe';

export interface TranscriptionOptions {
  language?: SpeechLanguage;
  mode?: SpeechMode;
  keyterms?: string[];
}

export interface TranscriptionResult {
  transcript: string;
  languageCode: string;
  languageProbability: number | null;
  requestId: string | null;
  provider: 'sarvam';
  model: 'saaras:v4';
  mode: SpeechMode;
}

export interface TranscriptionResponse {
  success: boolean;
  data: TranscriptionResult;
}

export interface ISpeechProvider {
  readonly providerName: string;
  readonly modelName: string;
  transcribe(
    audioBuffer: Buffer,
    mimeType: string,
    filename: string,
    options?: TranscriptionOptions
  ): Promise<TranscriptionResult>;
}
