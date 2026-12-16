import {NextFunction, RequestHandler, Response, Router} from 'express';
import {QM_QUERY_DETAILS_URL, QM_FOLLOW_UP_MESSAGE} from 'routes/features/queryManagement/urls';
import {BACK_URL} from 'routes/common/urls';
import { Claim } from 'models/claim';
import { AppRequest } from 'models/AppRequest';
import config from 'config';
import { CivilServiceClient } from 'client/civilServiceClient';
import {ViewQueriesService} from 'services/features/queryManagement/viewQueriesService';
import {CaseState} from 'form/models/claimDetails';
import {QueryDetail} from 'form/models/queryManagement/viewQuery';
import {getRouteParam} from 'common/utils/routeParamUtils';

const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');
const civilServiceClient: CivilServiceClient = new CivilServiceClient(civilServiceApiBaseUrl);

const qmViewQueryDetailsController = Router();
const viewQueriesPath = 'features/queryManagement/qm-view-query-details-template';
const finishedClaim = Array.of(CaseState.CASE_DISMISSED, CaseState.CLOSED, CaseState.PROCEEDS_IN_HERITAGE_SYSTEM);

const renderView = async (res: Response, claimId: string, claim: Claim, selectedQueryItem: QueryDetail, queryId: string): Promise<void> => {
  const backLinkUrl = BACK_URL;
  const followUpScreen = QM_FOLLOW_UP_MESSAGE.replace(':id', claimId).replace(':queryId', queryId)+'?linkFrom=start';
  const isClaimOffLine = finishedClaim.includes(claim.ccdState);
  res.render(viewQueriesPath, {
    pageTitle: 'PAGES.QM.VIEW_QUERY_DETAILS.PAGE_TITLE',
    selectedQueryItem,
    isClaimOffLine,
    followUpScreen,
    claimId,
    backLinkUrl,
  });
};

qmViewQueryDetailsController.get(QM_QUERY_DETAILS_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const queryId = getRouteParam(req, 'queryId');
    const userId = req.session?.user?.id;
    const lang = req.query.lang ? req.query.lang : req.cookies.lang;
    const claim = await civilServiceClient.retrieveClaimDetails(claimId, <AppRequest>req);
    const selectedQueryItem = ViewQueriesService.buildQueryListItemsByQueryId(claim, userId, queryId, lang);
    await renderView(res, claimId, claim, selectedQueryItem, queryId);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);
export default qmViewQueryDetailsController;
