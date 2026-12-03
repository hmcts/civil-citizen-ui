/**
 * Exposes whether the signed in user is the claimant or the defendant on the claim they are
 * viewing, so Dynatrace can attribute the journeys both parties share (DTSCCI-7234).
 *
 * Roughly 164 of the in case routes carry no role in the path, mediation and General Application
 * among them, so those page views land on both the claimant and the defendant dashboards and
 * overstate each. The value is published two ways, agreed with the Dynatrace team:
 *
 * - `window.hmctsUserType`, read as a RUM session property. A plain variable rather than a call to
 *   the RUM API, because the Classic and 3rd Gen APIs differ and a variable keeps the capture
 *   configuration on their side.
 * - the `x-hmcts-user-type` response header, folded into their existing Business Events.
 *
 * Published from the claim retrieval path, where the case role has already been resolved, so this
 * adds no further call to civil-service. See the note on the session cache in DTSCCI-5946: anything
 * that resolved the role for itself would reintroduce one per page view.
 */
import {Response} from 'express';
import {AppRequest} from 'models/AppRequest';
import {CaseRole} from 'form/models/caseRoles';

export const USER_TYPE_HEADER = 'x-hmcts-user-type';
export const USER_TYPE_LOCAL = 'hmctsUserType';

export type HmctsUserType = 'claimant' | 'defendant';

/**
 * Maps a case role onto the two values Dynatrace filters on.
 *
 * Deliberately mirrors Claim.isClaimant() and Claim.isDefendant(), which work from the same enum.
 * The two are held in step by a test that walks every CaseRole value and asserts they agree, so a
 * new role cannot be added to one without the other failing.
 */
export const resolveUserType = (caseRole?: CaseRole): HmctsUserType | undefined => {
  switch (caseRole) {
    case CaseRole.CREATOR:
    case CaseRole.APPLICANTSOLICITORONE:
    case CaseRole.CLAIMANT:
      return 'claimant';
    case CaseRole.RESPONDENTSOLICITORONE:
    case CaseRole.RESPONDENTSOLICITORTWO:
    case CaseRole.DEFENDANT:
      return 'defendant';
    default:
      return undefined;
  }
};

/**
 * Writes the user type to the response for the page being rendered.
 *
 * Per page rather than stored, because a person can be the claimant on one claim and the defendant
 * on another: a cookie would carry whichever claim they opened last into both. Reaches the response
 * through req.res, the same route syncCaseReferenceCookie uses, since the claim is retrieved inside
 * the controller where only the request is to hand.
 *
 * Silent when there is no response, when the headers have already gone, or when the user holds no
 * role on the claim. Outside a claim there is no role to report, so the dashboard, the eligibility
 * pages and the claim creation journey set neither the variable nor the header.
 */
export const publishUserType = (req: AppRequest, caseRole?: CaseRole): void => {
  const res = req?.res as Response | undefined;
  if (!res || res.headersSent) {
    return;
  }

  const userType = resolveUserType(caseRole);
  if (!userType) {
    return;
  }

  res.locals[USER_TYPE_LOCAL] = userType;
  res.setHeader(USER_TYPE_HEADER, userType);
};
