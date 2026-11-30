import { Router } from 'express';
import { authenticateWorker } from '../../middleware/auth';
import {
  listFollowUps,
  createFollowUp,
  updateFollowUp,
} from './follow-ups.controller';

const router = Router();

// Apply worker authentication to all follow-up routes
router.use(authenticateWorker);

router.get('/', listFollowUps);
router.post('/', createFollowUp);
router.patch('/:id', updateFollowUp);

export default router;
