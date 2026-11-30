import { Readable } from 'stream';

export type TTSLanguageCode = 'te-IN' | 'en-IN';

export interface TTSRequest {
  text: string;
  language?: string;
  correlationId?: string;
}

export interface TTSProviderOptions {
  model: 'bulbul:v4-flash';
  speaker: string;
  outputAudioCodec: 'mp3';
  pace?: number;
  speechSampleRate?: number;
}

export interface ITTSProvider {
  readonly providerName: string;
  readonly modelName: string;
  synthesize(
    text: string,
    languageCode: TTSLanguageCode,
    options?: Partial<TTSProviderOptions>
  ): Promise<Readable>;
}

export interface TTSSynthesizeResult {
  audioStream: Readable;
  contentType: 'audio/mpeg';
  languageCode: TTSLanguageCode;
  model: 'bulbul:v4-flash';
  speaker: string;
}
