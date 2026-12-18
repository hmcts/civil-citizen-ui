import {NextFunction, Request, RequestHandler, Response, Router} from 'express';
import {DQ_DEFENDANT_WITNESSES_URL, DQ_GIVE_EVIDENCE_YOURSELF_URL, DQ_CONFIRM_YOUR_DETAILS_URL} from '../../urls';
import {GenericForm} from 'form/models/genericForm';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {GenericYesNo} from 'form/models/genericYesNo';
import {
  getDqClaim,
  getGenericOption,
  getGenericOptionFormDirectionQuestionnaire,
  saveDirectionQuestionnaire,
} from 'services/features/directionsQuestionnaire/directionQuestionnaireService';
import {AppRequest} from 'common/models/AppRequest';
import {Claim} from 'models/claim';
import {PartyType} from 'models/partyType';
import {YesNo} from 'form/models/yesNo';
import {getRouteParam} from 'common/utils/routeParamUtils';

const defendantYourselfEvidenceController = Router();
const defendantYourselfEvidenceViewPath = 'features/directionsQuestionnaire/defendant-yourself-evidence';
const dqPropertyName = 'defendantYourselfEvidence';

function renderView(form: GenericForm<GenericYesNo>, res: Response): void {
  res.render(defendantYourselfEvidenceViewPath, {form, pageTitle: 'PAGES.DEFENDANT_YOURSELF_EVIDENCE.PAGE_TITLE'});
}

defendantYourselfEvidenceController.get(DQ_GIVE_EVIDENCE_YOURSELF_URL, (async (req, res, next: NextFunction) => {
  try {
    const defendantYourselfEvidence = await getGenericOption(<AppRequest>req, dqPropertyName);
    renderView(new GenericForm(defendantYourselfEvidence), res);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

defendantYourselfEvidenceController.post(DQ_GIVE_EVIDENCE_YOURSELF_URL, (async (req: Request, res: Response, next: NextFunction) => {
  try {
    const caseId = getRouteParam(<AppRequest>req, 'id');
    const claim: Claim = await getDqClaim(<AppRequest>req, caseId);

    const partyType: PartyType = claim.respondent1?.type;

    const defendantYourselfEvidence = new GenericForm(getGenericOptionFormDirectionQuestionnaire(req.body.option, dqPropertyName));
    defendantYourselfEvidence.validateSync();

    const saveDQAndRedirect = async (redirectUrl: string) => {
      await saveDirectionQuestionnaire(<AppRequest>req, defendantYourselfEvidence.model, dqPropertyName);
      res.redirect(constructResponseUrlWithIdParams(caseId, redirectUrl));
    };

    if (defendantYourselfEvidence.hasErrors()) {
      renderView(defendantYourselfEvidence, res);
    } else if (defendantYourselfEvidence.model.option === YesNo.YES) {
      const redirectUrl = partyType === PartyType.INDIVIDUAL ? DQ_DEFENDANT_WITNESSES_URL : DQ_CONFIRM_YOUR_DETAILS_URL;
      await saveDQAndRedirect(redirectUrl);
    } else {
      await saveDQAndRedirect(DQ_DEFENDANT_WITNESSES_URL);
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default defendantYourselfEvidenceController;
