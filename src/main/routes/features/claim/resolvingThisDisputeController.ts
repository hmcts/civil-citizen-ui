import {NextFunction, Request, RequestHandler, Response, Router} from 'express';
import {CLAIMANT_TASK_LIST_URL, CLAIM_RESOLVING_DISPUTE_URL} from 'routes/features/claim/urls';
import {AppRequest} from 'common/models/AppRequest';
import {saveResolvingDispute} from 'services/features/claim/resolvingDisputeService';

const resolvingThisDisputeController = Router();
const resolvingThisDisputePath = 'features/claim/resolving-this-dispute';

resolvingThisDisputeController.get(CLAIM_RESOLVING_DISPUTE_URL, (async (req: Request, res: Response): Promise<void> => {
  res.render(resolvingThisDisputePath, {pageTitle: 'PAGES.CLAIM_JOURNEY.RESOLVE_THE_DISPUTE.PAGE_TITLE'});
}) as RequestHandler);

resolvingThisDisputeController.post(CLAIM_RESOLVING_DISPUTE_URL, (async (req: AppRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    await saveResolvingDispute(req);
    res.redirect(CLAIMANT_TASK_LIST_URL);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default resolvingThisDisputeController;
