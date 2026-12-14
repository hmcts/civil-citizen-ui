import {Router} from 'express';
import coreRoutes from './coreRoutes';
import dashboardRoutes from './features/dashboard/dashboardRoutes';
import publicRoutes from './features/public/publicRoutes';
import responseRoutes from './features/response/responseRoutes';
import mediationRoutes from './features/mediation/mediationRoutes';
import directionsQuestionnaireRoutes from './features/directionsQuestionnaire/directionsQuestionnaireRoutes';
import documentRoutes from './features/document/documentRoutes';
import claimantResponseRoutes from './features/claimantResponse/claimantResponseRoutes';
import cancelUnissuedClaimRoutes from './features/cancelUnissuedClaim/cancelUnissuedClaimRoutes';
import claimRoutes from './features/claim/claimRoutes';
import claimAssignmentRoutes from './features/claimAssignment/claimAssignmentRoutes';
import caseProgressionRoutes from './features/caseProgression/caseProgressionRoutes';
import settlementAgreementRoutes from './features/settlementAgreement/settlementAgreementRoutes';
import helpWithFeesRoutes from './features/helpWithFees/helpWithFeesRoutes';
import generalApplicationRoutes from './features/generalApplication/generalApplicationRoutes';
import judgmentOnlineRoutes from './features/judgmentOnline/judgmentOnlineRoutes';
import breathingSpaceRoutes from './features/breathingSpace/breathingSpaceRoutes';
import contactRoutes from './features/contact/contactRoutes';
import queryManagementRoutes from './features/queryManagement/queryManagementRoutes';

const routes: Router[] = [
  coreRoutes,
  dashboardRoutes,
  publicRoutes,
  responseRoutes,
  mediationRoutes,
  directionsQuestionnaireRoutes,
  documentRoutes,
  claimantResponseRoutes,
  // Before claimRoutes: this guard must see claim fee payment requests first.
  cancelUnissuedClaimRoutes,
  claimRoutes,
  claimAssignmentRoutes,
  caseProgressionRoutes,
  settlementAgreementRoutes,
  helpWithFeesRoutes,
  generalApplicationRoutes,
  judgmentOnlineRoutes,
  breathingSpaceRoutes,
  contactRoutes,
  queryManagementRoutes,
];

export default routes;
