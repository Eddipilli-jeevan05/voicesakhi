import { Request, Response, NextFunction } from 'express';
import { speechService } from './speech.service';
import { SarvamApiError } from './sarvamSaaras.provider';

export class SpeechController {
  async transcribe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.worker) {
        res.status(401).json({
          status: 'error',
          code: 'UNAUTHORIZED',
          message: 'Authentication required. Missing worker session.',
        });
        return;
      }

      const response = await speechService.transcribeAudio(req.file, req.body);
      res.status(200).json(response);
    } catch (err: any) {
      if (err instanceof SarvamApiError) {
        res.status(err.statusCode).json({
          status: 'error',
          code: err.errorCode,
          message: err.message,
        });
        return;
      }

      // Safeguard: Never expose raw stack traces or internal secrets
      next(err);
    }
  }
}

export const speechController = new SpeechController();
