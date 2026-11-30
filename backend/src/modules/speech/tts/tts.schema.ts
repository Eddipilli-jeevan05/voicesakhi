import { z } from 'zod';

export const MAX_TTS_TEXT_LENGTH = 3500;

export const synthesizeRequestSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, 'Text is required for speech synthesis')
      .max(MAX_TTS_TEXT_LENGTH, `Text exceeds maximum allowed length of ${MAX_TTS_TEXT_LENGTH} characters`),
    language: z
      .string()
      .trim()
      .optional()
      .transform((val) => {
        if (!val) return undefined;
        const normalized = val.toLowerCase();
        if (['te', 'te-in'].includes(normalized)) return 'te-IN';
        if (['en', 'en-in'].includes(normalized)) return 'en-IN';
        if (['mixed', 'auto'].includes(normalized)) return normalized;
        // Accept other common language codes or fallback to undefined for auto-detection
        return undefined;
      }),
    correlationId: z.string().trim().max(128).optional(),
  })
  .strict(); // Strictly reject any unauthorized fields (model, speaker, providerUrl, apiKey, etc.)

export type SynthesizeRequestBody = z.infer<typeof synthesizeRequestSchema>;
