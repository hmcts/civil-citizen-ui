import {Router} from 'express';
import respondSettlementAgreementController from './respondSettlementAgreementController';
import respondSettlementAgreementConfirmationController from './respondSettlementAgreementConfirmationController';

const settlementAgreementRoutes = Router();

settlementAgreementRoutes.use(respondSettlementAgreementController);
settlementAgreementRoutes.use(respondSettlementAgreementConfirmationController);
// Second mount kept from the previous registry so registration behaviour stays the same.
settlementAgreementRoutes.use(respondSettlementAgreementController);

export default settlementAgreementRoutes;
