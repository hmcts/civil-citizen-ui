import {NextFunction, RequestHandler, Response, Router} from 'express';
import {CASE_DOCUMENT_VIEW_URL, CASE_TIMELINE_DOCUMENTS_URL} from 'routes/features/document/urls';
import {CLAIM_DETAILS_URL} from 'routes/features/response/urls';
import {DASHBOARD_CLAIMANT_URL, DEFENDANT_SUMMARY_URL, VIEW_ORDERS_AND_NOTICES_URL} from 'routes/features/dashboard/urls';
import {Claim} from 'models/claim';
import {getInterestDetails} from 'common/utils/interestUtils';
import {getFixedCost, getTotalAmountWithInterestAndFeesAndFixedCost} from 'modules/claimDetailsService';
import {DocumentType} from 'models/document/documentType';
import {
  buildSystemGeneratedCaseDocumentUrl,
  getSystemGeneratedCaseDocumentIdByType,
} from 'models/document/systemGeneratedCaseDocuments';
import {getLng} from 'common/utils/languageToggleUtils';
import {getClaimTimeline} from 'services/features/common/claimTimelineService';
import {isWelshEnabledForMainCase} from '../../../../app/auth/launchdarkly/launchDarklyClient';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {caseNumberPrettify} from 'common/utils/stringUtils';
import {CaseState} from 'form/models/claimDetails';
import config from 'config';
import {CivilServiceClient} from 'client/civilServiceClient';
import {AppRequest} from 'models/AppRequest';
import {getRouteParam} from 'common/utils/routeParamUtils';

const claimDetailsController = Router();
const claimDetailsViewPathNew = 'features/response/claimDetails/claim-details-new';
const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');
const civilServiceClient: CivilServiceClient = new CivilServiceClient(civilServiceApiBaseUrl);

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('claimDetailsController');

claimDetailsController.get(CLAIM_DETAILS_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const welshEnabled = await isWelshEnabledForMainCase();
    const claimId = getRouteParam(req, 'id');
    const claim = await civilServiceClient.retrieveClaimDetails(claimId, req);
    const lang = req.query.lang ? req.query.lang : req.cookies.lang;
    const interestData = await getInterestDetails(claim, req);
    const totalAmount = await getTotalAmountWithInterestAndFeesAndFixedCost(claim, req);
    const timelineRows = getClaimTimeline(claim, getLng(lang));
    const timelinePdfUrl = claim.extractDocumentId() && CASE_TIMELINE_DOCUMENTS_URL.replace(':id', claimId).replace(':documentId', claim.extractDocumentId());
    const showErrorAwaitingTranslation = welshEnabled && claim.ccdState === CaseState.PENDING_CASE_ISSUED && claim.preTranslationDocuments?.length > 0;
    const sealedClaimPdfUrl = showErrorAwaitingTranslation ? constructResponseUrlWithIdParams(claimId, CLAIM_DETAILS_URL) : getTheClaimFormUrl(claimId, claim, CASE_DOCUMENT_VIEW_URL);
    const pageTitle = 'PAGES.CLAIM_DETAILS.PAGE_TITLE_NEW';
    if (claim.hasInterest()) {
      claim.totalInterest = interestData.interest;
    }
    const fixedCost = await getFixedCost(claim);

    res.render(claimDetailsViewPathNew, {
      claim, totalAmount, interestData, timelineRows, timelinePdfUrl, sealedClaimPdfUrl,
      pageCaption: 'PAGES.CLAIM_DETAILS.THE_CLAIM',
      pageTitle,
      claimId: caseNumberPrettify(claimId),
      dashboardUrl: constructResponseUrlWithIdParams(claimId, claim.isClaimant() ? DASHBOARD_CLAIMANT_URL : DEFENDANT_SUMMARY_URL),
      ordersAndNoticesUrl: VIEW_ORDERS_AND_NOTICES_URL.replace(':id', claimId),
      fixedCost,
      showErrorAwaitingTranslation,
    });
  } catch (error) {
    logger.error(`Error when GET : claim details - ${error.message}`);
    next(error);
  }
}) as RequestHandler);

function getTheClaimFormUrl(claimId: string, claim: Claim, claimFormUrl: string) {
  const documentId = getSystemGeneratedCaseDocumentIdByType(
    claim.systemGeneratedCaseDocuments,
    claim.ccdState === CaseState.PENDING_CASE_ISSUED ? DocumentType.DRAFT_CLAIM_FORM : DocumentType.SEALED_CLAIM,
  );
  return buildSystemGeneratedCaseDocumentUrl(claimId, documentId, claimFormUrl);
}

export default claimDetailsController;
