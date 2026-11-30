import { Router } from 'express';
import { authenticateWorker } from '../../middleware/auth';
import {
  listHouseholds,
  createHousehold,
  getHouseholdById,
  updateHousehold,
  getHouseholdBeneficiaries,
  createBeneficiary,
} from './households.controller';

const router = Router();

// Apply worker authentication to all household routes
router.use(authenticateWorker);

router.get('/', listHouseholds);
router.post('/', createHousehold);
router.get('/:id', getHouseholdById);
router.patch('/:id', updateHousehold);
router.get('/:id/beneficiaries', getHouseholdBeneficiaries);
router.post('/:id/beneficiaries', createBeneficiary);

export default router;
