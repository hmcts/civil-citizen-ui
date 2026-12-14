import {Router} from 'express';
import dashboardController from './dashboardController';
import contactThemController from './contactThemController';
import claimSummaryController from './claimSummaryController';
import claimantDashboardController from './claimantDashboardController';
import claimantClaimSummaryController from './claimantClaimSummaryController';
import notificationRedirectController from './notificationRedirectController';
import viewDefendantInformationController from './viewDefendantInformationController';
import viewClaimantInformationController from './viewClaimantInformationController';
import viewResponseToClaimController from './viewResponseToClaimController';
import ordersAndNoticesController from './ordersAndNoticesController';
import viewBreathingSpaceInformationController from './viewBreathingSpaceInformationController';
import breathingSpaceEntryController from './breathingSpaceEntryController';
import breathingSpaceStartDateController from './breathingSpaceStartDateController';
import breathingSpaceCancelController from './breathingSpaceCancelController';
import breathingSpaceCheckAnswersController from './breathingSpaceCheckAnswersController';
import breathingSpaceConfirmationController from './breathingSpaceConfirmationController';

const dashboardRoutes = Router();

dashboardRoutes.use(dashboardController);
dashboardRoutes.use(contactThemController);
dashboardRoutes.use(claimSummaryController);
dashboardRoutes.use(claimantDashboardController);
dashboardRoutes.use(claimantClaimSummaryController);
dashboardRoutes.use(notificationRedirectController);
dashboardRoutes.use(viewDefendantInformationController);
dashboardRoutes.use(viewClaimantInformationController);
dashboardRoutes.use(viewResponseToClaimController);
dashboardRoutes.use(ordersAndNoticesController);
dashboardRoutes.use(viewBreathingSpaceInformationController);
dashboardRoutes.use(breathingSpaceEntryController);
dashboardRoutes.use(breathingSpaceStartDateController);
dashboardRoutes.use(breathingSpaceCancelController);
dashboardRoutes.use(breathingSpaceCheckAnswersController);
dashboardRoutes.use(breathingSpaceConfirmationController);

export default dashboardRoutes;
