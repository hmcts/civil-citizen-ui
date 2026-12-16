import {RequestHandler, Response, Router} from 'express';
import config from 'config';
import {DASHBOARD_URL} from 'routes/features/dashboard/urls';
import {CLAIMANT_TASK_LIST_URL} from 'routes/features/claim/urls';
import {AppRequest} from 'models/AppRequest';
import {DashboardClaimantItem, DashboardDefendantItem} from 'common/models/dashboard/dashboardItem';
import {CivilServiceClient} from 'client/civilServiceClient';
import {DraftClaimData, getDraftClaimData} from 'services/dashboard/draftClaimService';
import {buildPagination} from 'services/features/dashboard/claimPaginationService';
import {DashboardClaimantResponse, DashboardDefendantResponse} from 'common/models/dashboard/dashboarddefendantresponse';
import {clearCaseReferenceCookie} from 'modules/cookie/caseReferenceCookie';

const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');
const civilServiceClient: CivilServiceClient = new CivilServiceClient(civilServiceApiBaseUrl);

function renderPage(res: Response, claimsAsClaimant: DashboardClaimantItem[], claimDraftSaved: DashboardClaimantItem,
  claimsAsDefendant: DashboardDefendantItem[], responseDraftSaved: boolean, draftClaimUrl: string,
  paginationArgumentClaimant: object, paginationArgumentDefendant: object, showUpdateStatus: boolean, lang: string ): void {

  res.render('features/dashboard/dashboard', {
    claimsAsClaimant,
    claimDraftSaved,
    claimsAsDefendant,
    responseDraftSaved,
    paginationArgumentClaimant,
    paginationArgumentDefendant,
    showUpdateStatus,
    lang,
    newOcmcClaimUrl: draftClaimUrl,
    pageTitle: 'PAGES.DASHBOARD.PAGE_TITLE',
  });
}

const dashboardController = Router();

dashboardController.get(DASHBOARD_URL, (async function (req, res, next) {
  const lang = req.query.lang ? req.query.lang : req.cookies.lang;
  const appRequest = <AppRequest> req;
  if (appRequest.session?.caseReference) {
    delete appRequest.session.caseReference;
  }
  if (appRequest.session?.firstContact) {
    delete appRequest.session.firstContact.claimId;
    delete appRequest.session.firstContact.claimReference;
  }
  clearCaseReferenceCookie(appRequest, res);
  try{
    const draftClaimData: DraftClaimData = await getDraftClaimData(appRequest);
    const claimsAsClaimant: DashboardClaimantResponse = await civilServiceClient.getClaimsForClaimant(appRequest);
    const showUpdateStatus = !!claimsAsClaimant.claims?.some(item => item?.status === 'NO_STATUS');
    const claimDraftSaved = draftClaimData?.draftClaim;
    const claimsAsDefendant: DashboardDefendantResponse = await civilServiceClient.getClaimsForDefendant(appRequest);
    const claimantPage = req.query?.claimantPage ? 'claimantPage=' + req.query?.claimantPage : '';
    const defendantPage = req.query?.defendantPage ? 'defendantPage=' + req.query?.defendantPage : '';
    const claimsAsDefendantPaginationList = buildPagination(claimsAsDefendant.totalPages, req.query?.defendantPage as string, lang, 'defendantPage', claimantPage);
    const responseDraftSaved = false;
    const paginationArgumentClaimant = buildPagination(claimsAsClaimant.totalPages, req.query?.claimantPage as string, lang, 'claimantPage', defendantPage);
    const draftClaimUrl = claimDraftSaved ? CLAIMANT_TASK_LIST_URL : draftClaimData?.claimCreationUrl;
    renderPage(res, claimsAsClaimant.claims, claimDraftSaved, claimsAsDefendant.claims, responseDraftSaved, draftClaimUrl, paginationArgumentClaimant, claimsAsDefendantPaginationList, showUpdateStatus, lang);
  }catch(error){
    next(error);
  }
}) as RequestHandler);

export default dashboardController;
