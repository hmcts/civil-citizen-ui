import {Router} from 'express';
import confirmYouHaveBeenPaidController from './confirmYouHaveBeenPaidController';
import confirmYouHaveBeenPaidConfirmController from './confirmYouHaveBeenPaidConfirmationController';

const judgmentOnlineRoutes = Router();

judgmentOnlineRoutes.use(confirmYouHaveBeenPaidController);
judgmentOnlineRoutes.use(confirmYouHaveBeenPaidConfirmController);

export default judgmentOnlineRoutes;
