import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { synthesizeRequestSchema } from './tts.schema';
import { ttsService } from './tts.service';
import { SarvamTTSError } from './sarvamBulbul.provider';

export class TTSController {
  async synthesize(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      // 1. Worker and village authentication check
      if (!req.worker) {
        res.status(401).json({
          status: 'error',
          code: 'UNAUTHORIZED',
          message: 'Worker authentication required for speech synthesis.',
        });
        return;
      }

      // 2. Strict body validation
      const body = synthesizeRequestSchema.parse(req.body);

      // 3. Synthesize streaming MP3 audio
      const result = await ttsService.synthesize(body.text, body.language);

      // 4. Set streaming headers
      res.status(200);
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('X-TTS-Model', result.model);
      res.setHeader('X-TTS-Language', result.languageCode);
      res.setHeader('X-TTS-Speaker', result.speaker);

      // Handle client abort / disconnect
      req.on('close', () => {
        result.audioStream.destroy();
      });

      // Handle stream errors
      result.audioStream.on('error', (streamErr) => {
        if (!res.headersSent) {
          next(streamErr);
        } else {
          res.destroy(streamErr);
        }
      });

      // Pipe the audio bytes directly to the client response
      result.audioStream.pipe(res);
    } catch (err: any) {
      if (err instanceof SarvamTTSError) {
        res.status(err.statusCode).json({
          success: false,
          status: 'error',
          code: err.errorCode,
          message: err.message,
        });
        return;
      }

      if (err instanceof ZodError || err.name === 'ZodError') {
        res.status(400).json({
          success: false,
          status: 'error',
          code: 'INVALID_REQUEST',
          message: err.errors?.[0]?.message || 'Invalid speech synthesis request body.',
          details: err.errors,
        });
        return;
      }

      res.status(502).json({
        success: false,
        status: 'error',
        code: 'TTS_SYNTHESIS_FAILED',
        message: 'Speech synthesis failed. Please try again.',
      });
    }
  }
}

export const ttsController = new TTSController();
