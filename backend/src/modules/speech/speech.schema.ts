import { z } from 'zod';

export const transcriptionOptionsSchema = z.object({
  language: z.enum(['auto', 'te-IN', 'en-IN']).default('auto'),
  mode: z.enum(['codemix', 'transcribe']).default('codemix'),
  keyterms: z.union([z.string(), z.array(z.string())]).optional().transform((val) => {
    if (!val) return undefined;
    if (Array.isArray(val)) return val;
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      return val.split(',').map((s) => s.trim()).filter(Boolean);
    }
    return [val];
  }),
});

export type TranscriptionOptionsInput = z.infer<typeof transcriptionOptionsSchema>;

export const ALLOWED_MIME_TYPES = new Set([
  'audio/webm',
  'audio/webm;codecs=opus',
  'audio/webm; codecs=opus',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/opus',
  'audio/ogg; codecs=opus',
  'audio/ogg;codecs=opus',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/flac',
  'audio/x-flac',
  'audio/aiff',
  'audio/x-aiff',
  'audio/amr',
  'audio/x-ms-wma',
  'application/octet-stream', // Some browsers send binary stream
]);

export const MAX_AUDIO_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

export function isSupportedAudioMime(mime: string, originalName?: string): boolean {
  const normalized = (mime || '').toLowerCase().trim();
  if (ALLOWED_MIME_TYPES.has(normalized)) return true;
  if (normalized.startsWith('audio/')) return true;

  if (originalName) {
    const ext = originalName.split('.').pop()?.toLowerCase();
    const validExts = ['webm', 'wav', 'mp3', 'ogg', 'opus', 'mp4', 'm4a', 'aac', 'flac', 'aiff', 'amr', 'wma'];
    if (ext && validExts.includes(ext)) return true;
  }

  return false;
}
