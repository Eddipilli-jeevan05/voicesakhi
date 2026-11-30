import { Router } from 'express';
import { authenticateWorker } from '../../middleware/auth';
import {
  processTranscribedRequest,
  classifyTranscribedRequest,
  resetConversationSession,
} from './orchestrator.controller';

const router = Router();

// Apply worker authentication to all orchestrator routes
router.use(authenticateWorker);

router.post('/process', processTranscribedRequest);
router.post('/classify', classifyTranscribedRequest);
router.post('/conversation/reset', resetConversationSession);

export default router;
