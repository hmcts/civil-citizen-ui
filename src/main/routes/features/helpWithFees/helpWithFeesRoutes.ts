import {Router} from 'express';
import applyHelpWithFeesController from './helpWithFeesController';

const helpWithFeesRoutes = Router();

helpWithFeesRoutes.use(applyHelpWithFeesController);

export default helpWithFeesRoutes;
