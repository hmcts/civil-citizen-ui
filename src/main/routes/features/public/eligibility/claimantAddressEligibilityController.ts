import {Request, RequestHandler, Response, Router} from 'express';
import {
  NOT_ELIGIBLE_FOR_THIS_SERVICE_URL,
  ELIGIBILITY_CLAIMANT_ADDRESS_URL,
  ELIGIBILITY_TENANCY_DEPOSIT_URL,
} from 'routes/features/public/eligibility/urls';
import {GenericForm} from 'form/models/genericForm';
import {GenericYesNo} from 'form/models/genericYesNo';
import {YesNo} from 'form/models/yesNo';
import {constructUrlWithNotEligibleReason} from 'common/utils/urlFormatter';
import {NotEligibleReason} from 'form/models/eligibility/NotEligibleReason';

const claimantAddressEligibilityController = Router();
const claimantEligibilityViewPath = 'features/public/eligibility/claimant-address-eligibility';

function renderView(form: GenericForm<GenericYesNo>, res: Response): void {
  res.render(claimantEligibilityViewPath, {form, pageTitle: 'PAGES.ELIGIBILITY_CLAIMANT_ADDRESS.PAGE_TITLE'});
}

claimantAddressEligibilityController.get(ELIGIBILITY_CLAIMANT_ADDRESS_URL, (req: Request, res: Response) => {
  const cookie = req.cookies['eligibility'] ? req.cookies['eligibility'] : {};
  const eligibleClaimantAddress = cookie.eligibleClaimantAddress;
  const genericYesNoForm = new GenericForm(new GenericYesNo(eligibleClaimantAddress));
  renderView(genericYesNoForm, res);
});

claimantAddressEligibilityController.post(ELIGIBILITY_CLAIMANT_ADDRESS_URL, (async (req: Request, res: Response) => {
  const genericYesNoForm = new GenericForm(new GenericYesNo(req.body.option, 'ERRORS.CLAIMANT_ADDRESS_REQUIRED'));
  await genericYesNoForm.validate();

  if (genericYesNoForm.hasErrors()) {
    renderView(genericYesNoForm, res);
  } else {
    const cookie = req.cookies['eligibility'] ? req.cookies['eligibility'] : {};
    cookie.eligibleClaimantAddress = genericYesNoForm.model.option;
    res.cookie('eligibility', cookie, {httpOnly: true, sameSite: 'lax'});
    genericYesNoForm.model.option === YesNo.YES
      ? res.redirect(ELIGIBILITY_TENANCY_DEPOSIT_URL)
      : res.redirect(constructUrlWithNotEligibleReason(NOT_ELIGIBLE_FOR_THIS_SERVICE_URL, NotEligibleReason.CLAIMANT_ADDRESS));
  }
}) as RequestHandler);

export default claimantAddressEligibilityController;
