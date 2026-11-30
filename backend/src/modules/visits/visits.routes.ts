import { Router } from 'express';
import { authenticateWorker } from '../../middleware/auth';
import { listVisits, createVisit, getVisitById } from './visits.controller';

const router = Router();

// Apply worker authentication to all visit routes
router.use(authenticateWorker);

router.get('/', listVisits);
router.post('/', createVisit);
router.get('/:id', getVisitById);

export default router;
