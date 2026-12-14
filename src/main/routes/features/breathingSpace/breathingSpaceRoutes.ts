import {Router} from 'express';
import liftBreathingSpaceController from './liftBreathingSpaceController';
import liftBreathingSpaceCheckAnswersController from './checkAnswersController';
import liftBreathingSpaceExitController from './liftBreathingSpaceExitController';
import liftBreathingSpaceConfirmationController from './liftBreathingSpaceConfirmationController';

const breathingSpaceRoutes = Router();

breathingSpaceRoutes.use(liftBreathingSpaceController);
breathingSpaceRoutes.use(liftBreathingSpaceCheckAnswersController);
breathingSpaceRoutes.use(liftBreathingSpaceExitController);
breathingSpaceRoutes.use(liftBreathingSpaceConfirmationController);

export default breathingSpaceRoutes;
