import {RequestHandler, Response, Router} from 'express';
import {
  APPLY_HELP_WITH_FEES,
  APPLY_HELP_WITH_FEES_REFERENCE,
  APPLY_HELP_WITH_FEES_START,
} from 'routes/features/caseProgression/urls';
import {DASHBOARD_CLAIMANT_URL} from 'routes/features/dashboard/urls';

import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {Claim} from 'models/claim';
import {getHearingFeeStartPageContent} from 'services/features/caseProgression/hearingFee/applyHelpWithFeesPageContent';
import {getClaimById} from 'modules/utilityService';
import {getRouteParam} from 'common/utils/routeParamUtils';

const applyHelpWithFeeViewPath  = 'features/caseProgression/hearingFee/apply-help-with-fees';
const applyHelpWithFeeController: Router = Router();

async function renderView(res: Response, redirectUrl: string,backLinkUrl:string,claimId:string, totalClaimAmount:number, lng:string) {

  res.render(applyHelpWithFeeViewPath,
    {
      redirectUrl,
      backLinkUrl,
      applyHelpFeeStartContents:getHearingFeeStartPageContent(claimId,totalClaimAmount,lng),
      pageCaption: 'PAGES.DASHBOARD.HEARINGS.HEARING',
      pageTitle: 'PAGES.LATEST_UPDATE_CONTENT.CASE_PROGRESSION.PAY_HEARING_FEE.APPLY_HELP_WITH_FEES.TITLE',
    });
}

applyHelpWithFeeController.get(APPLY_HELP_WITH_FEES_START, (async (req, res) => {

  const claimId = getRouteParam(req, 'id');
  const lng = req.query.lang ? req.query.lang : req.cookies.lang;
  const redirectUrl = constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL);
  const claim: Claim = await getClaimById(claimId, req, true);
  let backLinkUrl = constructResponseUrlWithIdParams(claimId, APPLY_HELP_WITH_FEES);
  if (claim?.feeTypeHelpRequested === undefined) {
    backLinkUrl = constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL);
  }
  await renderView(res, redirectUrl,backLinkUrl,claimId,claim.totalClaimAmount,lng);
}) as RequestHandler);

applyHelpWithFeeController.post(APPLY_HELP_WITH_FEES_START, (async (req, res) => {
  const claimId = getRouteParam(req, 'id');
  res.redirect(constructResponseUrlWithIdParams(claimId, APPLY_HELP_WITH_FEES_REFERENCE));
})as RequestHandler);

export default applyHelpWithFeeController;
