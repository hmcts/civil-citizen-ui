import {NextFunction, RequestHandler, Response, Router} from 'express';
import {GenericForm} from 'form/models/genericForm';
import {RegularExpenses} from 'form/models/statementOfMeans/expensesAndIncome/regularExpenses';
import {CITIZEN_MONTHLY_EXPENSES_URL, CITIZEN_MONTHLY_INCOME_URL} from 'routes/features/response/urls';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {
  getRegularExpenses,
  saveRegularExpenses,
} from 'services/features/response/statementOfMeans/expenses/regularExpensesService';
import {toRegularExpenseForm} from 'common/utils/expenseAndIncome/regularIncomeExpenseCoverter';
import {AppRequest} from 'common/models/AppRequest';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {getRouteParam} from 'common/utils/routeParamUtils';

const regularExpensesController = Router();
const regularExpensesView = 'features/response/statementOfMeans/expenses/regular-expenses';

function renderForm(form: GenericForm<RegularExpenses>, res: Response) {
  res.render(regularExpensesView, {form});
}

regularExpensesController.get(CITIZEN_MONTHLY_EXPENSES_URL, (async (req, res, next: NextFunction) => {
  try {
    const model = await getRegularExpenses(generateRedisKey(<AppRequest>req));
    renderForm(new GenericForm<RegularExpenses>(model), res);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

regularExpensesController.post(CITIZEN_MONTHLY_EXPENSES_URL, (async (req, res, next: NextFunction) => {
  const form = new GenericForm(toRegularExpenseForm(req));
  try {
    const claimId = getRouteParam(req, 'id');
    await form.validate();
    if (form.hasErrors()) {
      renderForm(form, res);
    } else {
      await saveRegularExpenses(generateRedisKey(<AppRequest>req), form.model);
      res.redirect(constructResponseUrlWithIdParams(claimId, CITIZEN_MONTHLY_INCOME_URL));
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default regularExpensesController;
