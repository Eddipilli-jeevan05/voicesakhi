import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { speechController } from './speech.controller';
import ttsRoutes from './tts/tts.routes';
import { authenticateWorker } from '../../middleware/auth';
import { MAX_AUDIO_SIZE_BYTES } from './speech.schema';

const router = Router();

// Configure memory storage for uploaded audio recordings
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_SIZE_BYTES,
    files: 1,
  },
});

// Multer error handling wrapper
const handleUpload = (req: Request, res: Response, next: NextFunction) => {
  upload.single('file')(req, res, (err: any) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({
          status: 'error',
          code: 'AUDIO_TOO_LARGE',
          message: `Audio file exceeds maximum size limit of ${MAX_AUDIO_SIZE_BYTES / (1024 * 1024)}MB.`,
        });
        return;
      }
      res.status(400).json({
        status: 'error',
        code: 'UPLOAD_ERROR',
        message: err.message || 'File upload failed.',
      });
      return;
    }
    next();
  });
};

/**
 * POST /api/v1/speech/transcribe
 * Authenticated multipart audio upload for Sarvam Saaras v4 transcription
 */
router.post(
  '/transcribe',
  authenticateWorker,
  handleUpload,
  (req, res, next) => speechController.transcribe(req, res, next)
);

// Mount TTS text-to-speech routes: POST /api/v1/speech/synthesize
router.use('/', ttsRoutes);

export default router;
