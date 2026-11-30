import { ITTSProvider, TTSLanguageCode, TTSSynthesizeResult } from './tts.types';
import { SarvamBulbulProvider, sarvamBulbulProvider } from './sarvamBulbul.provider';

export class TTSService {
  private provider: ITTSProvider;

  constructor(provider: ITTSProvider = sarvamBulbulProvider) {
    this.provider = provider;
  }

  public setProvider(provider: ITTSProvider): void {
    this.provider = provider;
  }

  public getProvider(): ITTSProvider {
    return this.provider;
  }

  /**
   * Detects whether text is dominant in Telugu by checking Telugu Unicode code points (0x0C00 - 0x0C7F).
   */
  public resolveLanguageCode(text: string, requestedLanguage?: string): TTSLanguageCode {
    if (requestedLanguage) {
      const lower = requestedLanguage.toLowerCase();
      if (lower === 'te' || lower === 'te-in' || lower === 'mixed') {
        return 'te-IN';
      }
      if (lower === 'en' || lower === 'en-in') {
        return 'en-IN';
      }
    }

    // Check for Telugu Unicode block (\u0C00 to \u0C7F)
    const hasTelugu = /[\u0C00-\u0C7F]/.test(text);
    return hasTelugu ? 'te-IN' : 'en-IN';
  }

  /**
   * Prepares and sanitizes text for Bulbul TTS:
   * - Strips markdown symbols (**, *, #, _, `)
   * - Removes raw UUIDs or internal technical IDs to prevent awkward reading
   * - Ensures natural spacing and punctuation
   */
  public sanitizeSpokenText(text: string): string {
    return text
      // Remove UUIDs (e.g. 7b819df4-1c9c-4505-a697-689f0e4d90f5)
      .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '')
      // Remove markdown bold/italic/headers/backticks
      .replace(/[*_#`~]/g, '')
      // Replace multiple whitespace/newlines with single space
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Synthesizes audio for a trusted backend response text.
   */
  public async synthesize(
    text: string,
    requestedLanguage?: string
  ): Promise<TTSSynthesizeResult> {
    const sanitized = this.sanitizeSpokenText(text);
    const languageCode = this.resolveLanguageCode(sanitized, requestedLanguage);
    const speaker = SarvamBulbulProvider.DEFAULT_SPEAKERS[languageCode] || 'shubh_enhi_ads';

    const audioStream = await this.provider.synthesize(sanitized, languageCode, {
      speaker,
    });

    return {
      audioStream,
      contentType: 'audio/mpeg',
      languageCode,
      model: 'bulbul:v4-flash',
      speaker,
    };
  }
}

export const ttsService = new TTSService();
