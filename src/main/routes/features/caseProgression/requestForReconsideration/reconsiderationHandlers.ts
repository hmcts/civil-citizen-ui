import config from 'config';
import {NextFunction, RequestHandler, Response} from 'express';
import {CivilServiceClient} from 'client/civilServiceClient';
import {ReviewUnavailableError} from 'client/common/error/reconsiderationRejection';
import {applicationNoticeUrl} from 'common/utils/externalURLs';
import {PageSectionBuilder} from 'common/utils/pageSectionBuilder';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {AppRequest} from 'models/AppRequest';
import {RequestForReviewForm} from 'models/caseProgression/requestForReconsideration/requestForReviewForm';
import {generateRedisKey, updateJourneyClaim} from 'modules/draft-store/draftStoreService';
import {
  DASHBOARD_URL, REQUEST_FOR_RECONSIDERATION_COMMENTS_CYA_URL, REQUEST_FOR_RECONSIDERATION_COMMENTS_URL,
  REQUEST_FOR_RECONSIDERATION_URL,
} from 'routes/urls';
import {getNameRequestForReconsideration} from 'services/features/caseProgression/requestForReconsideration/requestForReviewContent';
import {getClaimById} from 'modules/utilityService';
import {translateDraftRequestForReconsiderationToCCD} from 'services/translation/caseProgression/requestForReconsideration/convertToCCDRequestForReconsideration';
import {isReviewClosed} from 'services/features/caseProgression/requestForReconsideration/reviewOrder';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('reconsideration');
const client = new CivilServiceClient(config.get<string>('services.civilService.url'));
export const requestForReviewViewPath = 'features/caseProgression/requestForReconsideration/request-for-review.njk';

function redirectToClosedReview(req: AppRequest, res: Response) {
  const comments = req.route.path === REQUEST_FOR_RECONSIDERATION_COMMENTS_URL || req.route.path === REQUEST_FOR_RECONSIDERATION_COMMENTS_CYA_URL;
  const entry = comments ? REQUEST_FOR_RECONSIDERATION_COMMENTS_URL : REQUEST_FOR_RECONSIDERATION_URL;
  res.redirect(303, constructResponseUrlWithIdParams(getRouteParam(req, 'id'), entry) + '?reviewUnavailable=true');
}

function showClosedReview(req: AppRequest, res: Response) {
  const pageTitle = res.locals.lang === 'cy'
    ? 'Ni allwch ofyn am adolygiad o’r gorchymyn hwn mwyach'
    : 'You can no longer request a review of this order';
  const requestForReviewContents = new PageSectionBuilder()
    .addMainTitle(pageTitle)
    .addLink('PAGES.QM.CAPTIONS.CHANGE_CASE', applicationNoticeUrl)
    .addParagraph('PAGES.REQUEST_FOR_RECONSIDERATION.COMMENTS_CONFIRMATION.CONTINUE_TO_FOLLOW_ORDER')
    .addLink('COMMON.BUTTONS.CLOSE_AND_RETURN_TO_DASHBOARD', DASHBOARD_URL)
    .build();
  res.render(requestForReviewViewPath, {
    claimId: getRouteParam(req, 'id'), pageTitle, requestForReviewContents, dashboardUrl: DASHBOARD_URL,
  });
}

export const checkReviewAvailability: RequestHandler = async (req: AppRequest, res, next) => {
  try {
    const live = await client.retrieveClaimDetails(getRouteParam(req, 'id'), req);
    const rejected = req.method === 'GET' && req.query.reviewUnavailable === 'true';
    if (!rejected && !isReviewClosed(live)) return next();
    if (req.method === 'GET') return showClosedReview(req, res);

    // The order can close while the citizen is filling in the entry form.
    const text = (req.body as RequestForReviewForm)?.textArea;
    if (req.method === 'POST' && typeof text === 'string' && (req.route.path === REQUEST_FOR_RECONSIDERATION_URL
      || (req.route.path === REQUEST_FOR_RECONSIDERATION_COMMENTS_URL && text.trim()))) {
      const field = getNameRequestForReconsideration(live);
      await updateJourneyClaim(generateRedisKey(req), current => {
        const claim = current ?? live;
        return {...claim, caseProgression: {...claim.caseProgression, [field]: {textArea: text}}};
      });
    }
    redirectToClosedReview(req, res);
  } catch (error) {
    next(error);
  }
};

export async function submitReview(claimId: string, req: AppRequest): Promise<void> {
  const claim = await getClaimById(claimId, req, true);
  const field = getNameRequestForReconsideration(claim);
  const submitted = claim.caseProgression?.[field]?.textArea;
  await client.submitRequestForReconsideration(claimId, translateDraftRequestForReconsiderationToCCD(claim), req);

  try {
    await updateJourneyClaim(generateRedisKey(req), current => {
      const answer = current?.caseProgression?.[field];
      if (answer?.textArea !== submitted || !answer) return;
      delete current.caseProgression[field];
      return current;
    });
  } catch {
    logger.warn(`Could not clear the accepted reconsideration draft for claim ${claimId}`);
  }
}

export function handleReviewSubmitError(error: unknown, req: AppRequest, res: Response, next: NextFunction) {
  if (error instanceof ReviewUnavailableError) return redirectToClosedReview(req, res);
  next(error);
}
