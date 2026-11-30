import {
  ISpeechProvider,
  TranscriptionOptions,
  TranscriptionResponse,
} from './speech.types';
import {
  transcriptionOptionsSchema,
  isSupportedAudioMime,
  MAX_AUDIO_SIZE_BYTES,
} from './speech.schema';
import { SarvamSaarasProvider, SarvamApiError } from './sarvamSaaras.provider';

export class SpeechService {
  private provider: ISpeechProvider;

  constructor(provider?: ISpeechProvider) {
    this.provider = provider || new SarvamSaarasProvider();
  }

  setProvider(provider: ISpeechProvider): void {
    this.provider = provider;
  }

  async transcribeAudio(
    file?: Express.Multer.File,
    optionsInput?: unknown
  ): Promise<TranscriptionResponse> {
    if (!file) {
      throw new SarvamApiError(
        'Audio file is required. Please provide an audio recording in the "file" field.',
        400,
        'MISSING_AUDIO_FILE'
      );
    }

    if (!file.buffer || file.buffer.length === 0 || file.size === 0) {
      throw new SarvamApiError(
        'Audio file is empty. Please record audio before uploading.',
        400,
        'EMPTY_AUDIO_FILE'
      );
    }

    if (file.size > MAX_AUDIO_SIZE_BYTES) {
      throw new SarvamApiError(
        `Audio file exceeds the maximum allowed size of ${MAX_AUDIO_SIZE_BYTES / (1024 * 1024)}MB.`,
        400,
        'AUDIO_TOO_LARGE'
      );
    }

    if (!isSupportedAudioMime(file.mimetype, file.originalname)) {
      throw new SarvamApiError(
        `Unsupported audio format (${file.mimetype || 'unknown'}). Supported formats: WAV, MP3, WebM, OGG, M4A, AAC, FLAC.`,
        400,
        'UNSUPPORTED_AUDIO_FORMAT'
      );
    }

    const parsedOptions = transcriptionOptionsSchema.safeParse(optionsInput || {});
    if (!parsedOptions.success) {
      const issue = parsedOptions.error.issues[0];
      throw new SarvamApiError(
        `Invalid parameter: ${issue?.path?.join('.') || 'options'} - ${issue?.message}`,
        400,
        'INVALID_PARAMETERS'
      );
    }

    const options: TranscriptionOptions = {
      language: parsedOptions.data.language,
      mode: parsedOptions.data.mode,
      keyterms: parsedOptions.data.keyterms,
    };

    const result = await this.provider.transcribe(
      file.buffer,
      file.mimetype,
      file.originalname,
      options
    );

    return {
      success: true,
      data: result,
    };
  }
}

export const speechService = new SpeechService();
