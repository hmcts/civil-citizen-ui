import {Router} from 'express';
import cancelUnissuedClaimController from './cancelUnissuedClaimController';

const cancelUnissuedClaimRoutes = Router();

cancelUnissuedClaimRoutes.use(cancelUnissuedClaimController);

export default cancelUnissuedClaimRoutes;
