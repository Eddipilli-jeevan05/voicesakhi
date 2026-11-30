import { Router } from 'express';
import { authenticateWorker } from '../../middleware/auth';
import { getAuthenticatedWorkerProfile } from './worker.controller';

const router = Router();

router.use(authenticateWorker);

router.get('/me', getAuthenticatedWorkerProfile);

export default router;
