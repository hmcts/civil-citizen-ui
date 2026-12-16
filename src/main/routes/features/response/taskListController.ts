import {Router} from 'express';
import {CLAIM_DETAILS_URL, RESPONSE_TASK_LIST_URL} from 'routes/features/response/urls';
import {CASE_DOCUMENT_DOWNLOAD_URL} from 'routes/features/document/urls';
import {getDescription, getTaskLists, getTitle} from 'services/features/common/taskListService';
import {Claim} from 'models/claim';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {AppRequest} from 'models/AppRequest';
import {getClaimById} from 'modules/utilityService';
import {setResponseDeadline} from 'services/features/common/responseDeadlineAgreedService';
import {DocumentUri, DocumentType} from 'common/models/document/documentType';
import {isMintiEnabledForCase, isCarmEnabledForCase} from '../../../app/auth/launchdarkly/launchDarklyClient';
import {getRouteParam} from 'common/utils/routeParamUtils';

const taskListViewPath = 'features/response/task-list';
const taskListController = Router();

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('taskListController');

taskListController.get(RESPONSE_TASK_LIST_URL, async (req: AppRequest, res, next) => {
  try {
    const currentClaimId = getRouteParam(req, 'id');
    const lang = req.query.lang ? req.query.lang : req.cookies.lang;
    const caseData: Claim = await getClaimById(currentClaimId, req, true);
    const carmApplicable = await isCarmEnabledForCase(caseData.submittedDate);
    const mintiApplicable = await isMintiEnabledForCase(caseData.submittedDate);

    await setResponseDeadline(caseData, req);
    const taskLists = getTaskLists(caseData, currentClaimId, lang, carmApplicable, mintiApplicable);

    req.session.claimId = currentClaimId;

    const title = getTitle(taskLists, lang);
    const description = getDescription(taskLists, lang);
    const claimDetailsUrl = constructResponseUrlWithIdParams(currentClaimId, CLAIM_DETAILS_URL);
    const responseDetailsUrl = caseData.getDocumentDetails(DocumentType.DEFENDANT_DEFENCE) ? CASE_DOCUMENT_DOWNLOAD_URL.replace(':id', currentClaimId).replace(':documentType', DocumentUri.DEFENDANT_DEFENCE) : undefined;
    const responseDeadline = caseData.formattedResponseDeadline(lang);
    res.render(taskListViewPath, {taskLists, title, description, claim: caseData, claimDetailsUrl, responseDetailsUrl, responseDeadline});
  } catch (error) {
    logger.error(`Error when getting task lists,  req.session.claimId  ${ req.session.claimId } -  ${error.message}`);
    next(error);
  }
});

export default taskListController;

