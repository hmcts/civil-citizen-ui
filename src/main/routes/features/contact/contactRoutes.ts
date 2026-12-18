import {Router} from 'express';
import contactCNBCController from './contactCNBCController';
import contactMediationController from './contactMediationController';

const contactRoutes = Router();

contactRoutes.use(contactCNBCController);
contactRoutes.use(contactMediationController);

export default contactRoutes;
