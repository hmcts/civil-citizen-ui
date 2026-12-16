import {NextFunction, Request, RequestHandler, Response, Router} from 'express';
import {AppRequest} from 'models/AppRequest';
import {GenericForm} from 'form/models/genericForm';

import {CLAIM_INTEREST_END_DATE_URL, CLAIM_INTEREST_START_DATE_URL} from 'routes/features/claim/urls';
import {InterestStartDate} from 'form/models/interest/interestStartDate';
import {getInterest, saveInterest} from 'services/features/claim/interest/interestService';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('interestStartDateController');
const interestStartDateController = Router();
const interestStartDateViewPath = 'features/claim/interest/interest-start-date';
const interestPropertyName = 'interestStartDate';

function renderView(form: GenericForm<InterestStartDate>, res: Response): void {
  res.render(interestStartDateViewPath, {form, today: new Date(), pageTitle: 'PAGES.INTEREST_START_DATE.PAGE_TITLE'});
}

interestStartDateController.get(CLAIM_INTEREST_START_DATE_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const interest = await getInterest(req);
    const interestStartDate = Object.assign(new InterestStartDate(), interest.interestStartDate);
    const form = new GenericForm(interestStartDate);

    renderView(form, res);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

interestStartDateController.post(CLAIM_INTEREST_START_DATE_URL, (async (req: AppRequest | Request, res: Response, next: NextFunction) => {
  try {
    const form = new GenericForm(new InterestStartDate(req.body.day, req.body.month, req.body.year, req.body.reason));
    form.validateSync();

    if (form.hasErrors()) {
      renderView(form, res);
    } else {
      const appRequest = <AppRequest>req;
      const userId = appRequest.session?.user?.id;
      logger.info(`interestStartDate updated for user ${userId}, InterestStartDate: ${form.model.date}`);
      await saveInterest(appRequest, form.model, interestPropertyName);
      res.redirect(CLAIM_INTEREST_END_DATE_URL);
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default interestStartDateController;
