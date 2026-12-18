import {NextFunction, Request, RequestHandler, Response, Router} from 'express';
import {CITIZEN_DEBTS_URL, CITIZEN_MONTHLY_EXPENSES_URL} from 'routes/features/response/urls';
import {Debts} from 'form/models/statementOfMeans/debts/debts';
import {DebtItems} from 'form/models/statementOfMeans/debts/debtItems';
import {Claim} from 'models/claim';
import {getCaseDataFromStore, saveDraftClaim, generateRedisKey} from 'modules/draft-store/draftStoreService';
import {StatementOfMeans} from 'models/statementOfMeans';
import {YesNo} from 'form/models/yesNo';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {GenericForm} from 'form/models/genericForm';
import {AppRequest} from 'common/models/AppRequest';
import {getRouteParam} from 'common/utils/routeParamUtils';

const debtsViewPath = 'features/response/statementOfMeans/debts/debts';
const debtsController = Router();

function renderView(form: GenericForm<Debts>, res: Response): void {
  res.render(debtsViewPath, {form});
}

debtsController.get(CITIZEN_DEBTS_URL, (async (req, res, next: NextFunction) => {
  try {
    const debtsForm: GenericForm<Debts> = new GenericForm(new Debts());
    const responseDataRedis: Claim = await getCaseDataFromStore(generateRedisKey(<AppRequest>req));
    if (responseDataRedis.statementOfMeans?.debts) {
      debtsForm.model.option = responseDataRedis.statementOfMeans.debts.option;
      if (debtsForm.model.option === YesNo.YES) {
        debtsForm.model.debtsItems = responseDataRedis.statementOfMeans.debts.debtsItems.map(item => new DebtItems(item.debt, item.totalOwned, item.monthlyPayments));
      }
    }
    renderView(debtsForm, res);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

debtsController.post(CITIZEN_DEBTS_URL,
  (async (req, res, next: NextFunction) => {
    try {
      const claimId = getRouteParam(req, 'id');
      const redisKey = generateRedisKey(<AppRequest>req);
      const debtsForm: GenericForm<Debts> = new GenericForm(new Debts(req.body.option, transformToDebts(req)));
      debtsForm.validateSync();
      if (debtsForm.hasErrors()) {
        renderView(debtsForm, res);
      } else {
        const claim = await getCaseDataFromStore(redisKey);
        if (!claim.statementOfMeans) {
          claim.statementOfMeans = new StatementOfMeans();
        }
        claim.statementOfMeans.debts = new Debts(req.body.option, removeEmptyValueToDebts(req));
        await saveDraftClaim(redisKey, claim);
        res.redirect(constructResponseUrlWithIdParams(claimId, CITIZEN_MONTHLY_EXPENSES_URL));
      }
    } catch (error) {
      next(error);
    }
  }) as RequestHandler);

function transformToDebts(req: Request): DebtItems[] {
  return req.body.debtsItems
    .map((item: DebtItems) => {
      return new DebtItems(item.debt, item.totalOwned, item.monthlyPayments);
    });
}

function removeEmptyValueToDebts(req: Request): DebtItems[] {
  return req.body.debtsItems
    .filter((item: DebtItems) => item.debt && item.totalOwned && item.monthlyPayments)
    .map((item: DebtItems) => {
      return new DebtItems(item.debt, item.totalOwned, item.monthlyPayments);
    });
}

export default debtsController;
