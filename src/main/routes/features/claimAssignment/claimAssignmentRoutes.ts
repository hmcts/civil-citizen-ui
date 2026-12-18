import {Router} from 'express';
import assignClaimController from './assignClaimController';

const claimAssignmentRoutes = Router();

claimAssignmentRoutes.use(assignClaimController);

export default claimAssignmentRoutes;
