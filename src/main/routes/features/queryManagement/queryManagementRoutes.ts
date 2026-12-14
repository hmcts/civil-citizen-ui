import {Router} from 'express';
import qmStartController from './qmStartController';
import qmWhatToDoController from './qmWhatToDoController';
import qmInformationController from './qmInformationController';
import qmConfirmationController from './qmConfirmationController';
import createQueryCheckYourAnswerController from './createQueryCheckYourAnswerController';
import createQueryController from './createQueryController';
import qmViewQueriesController from './qmViewQueriesController';
import sendFollowUpQueryController from './sendFollowUpQueryController';
import qmViewQueryDetailsController from './qmViewQueryDetailsController';
import shareQueryConfirmationController from './shareQueryConfirmationController';

const queryManagementRoutes = Router();

queryManagementRoutes.use(qmStartController);
queryManagementRoutes.use(qmWhatToDoController);
queryManagementRoutes.use(qmInformationController);
queryManagementRoutes.use(qmConfirmationController);
queryManagementRoutes.use(createQueryCheckYourAnswerController);
queryManagementRoutes.use(createQueryController);
queryManagementRoutes.use(qmViewQueriesController);
queryManagementRoutes.use(sendFollowUpQueryController);
queryManagementRoutes.use(qmViewQueryDetailsController);
queryManagementRoutes.use(shareQueryConfirmationController);

export default queryManagementRoutes;
