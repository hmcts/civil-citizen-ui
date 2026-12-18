import {Router} from 'express';
import homeController from './homeController';
import unauthorisedController from './unauthorisedController';
import sessionTimeoutController from './sessionTimeoutController';
import monthlyExpenseIncomeCalculatorController
  from './calculateMonthlyIncomeExpense/monthlyExpenseIncomeCalculatorController';
import cancelController from './common/cancelController';
import backController from './common/backController';

const coreRoutes = Router();

coreRoutes.use(homeController);
coreRoutes.use(unauthorisedController);
coreRoutes.use(sessionTimeoutController);
coreRoutes.use(monthlyExpenseIncomeCalculatorController);
coreRoutes.use(cancelController);
coreRoutes.use(backController);

export default coreRoutes;
