import {Router} from 'express';
import documentDownloadController from './documentDownloadController';
import documentViewController from './documentViewController';
import viewMediationSettlementAgreementDocument from './mediation/viewSettlementAgreementDocumentController';
import viewMediationDocuments from './mediation/viewMediationDocumentsController';

const documentRoutes = Router();

documentRoutes.use(documentDownloadController);
documentRoutes.use(documentViewController);
documentRoutes.use(viewMediationSettlementAgreementDocument);
documentRoutes.use(viewMediationDocuments);

export default documentRoutes;
