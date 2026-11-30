import { Router } from 'express';
import { ttsController } from './tts.controller';
import { authenticateWorker } from '../../../middleware/auth';

const router = Router();

/**
 * POST /api/v1/speech/synthesize
 * Authenticated text-to-speech synthesis using Sarvam Bulbul v4 Flash
 */
router.post('/synthesize', authenticateWorker, (req, res, next) =>
  ttsController.synthesize(req, res, next)
);

export default router;
