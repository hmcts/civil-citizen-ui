import {Response} from 'express';
import {
  USER_TYPE_HEADER,
  USER_TYPE_LOCAL,
  publishUserType,
  resolveUserType,
} from '../../../../main/modules/dynatrace/userType';
import {AppRequest} from '../../../../main/common/models/AppRequest';
import {CaseRole} from '../../../../main/common/form/models/caseRoles';
import {Claim} from '../../../../main/common/models/claim';

const buildResponse = (overrides: Partial<Response> = {}): Response => ({
  locals: {},
  headersSent: false,
  setHeader: jest.fn(),
  ...overrides,
} as unknown as Response);

const buildRequest = (res?: Response): AppRequest => ({res} as unknown as AppRequest);

const claimWithRole = (caseRole?: CaseRole): Claim => {
  const claim = new Claim();
  claim.caseRole = caseRole;
  return claim;
};

describe('dynatrace user type', () => {

  describe('resolveUserType', () => {

    // Reads the answer from Claim rather than restating the enum mapping, so this records what the
    // application already believes about each role rather than asserting a second opinion.
    it.each([
      [CaseRole.CLAIMANT, 'claimant'],
      [CaseRole.CREATOR, 'claimant'],
      [CaseRole.APPLICANTSOLICITORONE, 'claimant'],
      [CaseRole.DEFENDANT, 'defendant'],
      [CaseRole.RESPONDENTSOLICITORONE, 'defendant'],
      [CaseRole.RESPONDENTSOLICITORTWO, 'defendant'],
    ])('reports %s as %s, matching Claim', (caseRole, expected) => {
      expect(resolveUserType(claimWithRole(caseRole as CaseRole))).toBe(expected);
    });

    it('agrees with Claim for every role in the enum', () => {
      Object.values(CaseRole).forEach((caseRole) => {
        const claim = claimWithRole(caseRole);
        const expected = claim.isClaimant() ? 'claimant' : claim.isDefendant() ? 'defendant' : undefined;

        expect(resolveUserType(claim)).toBe(expected);
      });
    });

    it('returns undefined when the user holds no role on the claim', () => {
      expect(resolveUserType(claimWithRole(undefined))).toBeUndefined();
      expect(resolveUserType(claimWithRole('[SOMETHINGELSE]' as CaseRole))).toBeUndefined();
    });

    it('returns undefined when there is no claim, which is every page outside a case', () => {
      expect(resolveUserType(undefined)).toBeUndefined();
    });

    it('returns undefined rather than throwing when given something that is not a Claim', () => {
      expect(resolveUserType({caseRole: CaseRole.CLAIMANT} as unknown as Claim)).toBeUndefined();
    });
  });

  describe('publishUserType', () => {

    it('sets the template variable and the response header for a claimant', () => {
      const res = buildResponse();
      publishUserType(buildRequest(res), claimWithRole(CaseRole.CLAIMANT));

      expect(res.locals[USER_TYPE_LOCAL]).toBe('claimant');
      expect(res.setHeader).toHaveBeenCalledWith(USER_TYPE_HEADER, 'claimant');
    });

    it('sets the template variable and the response header for a defendant', () => {
      const res = buildResponse();
      publishUserType(buildRequest(res), claimWithRole(CaseRole.DEFENDANT));

      expect(res.locals[USER_TYPE_LOCAL]).toBe('defendant');
      expect(res.setHeader).toHaveBeenCalledWith(USER_TYPE_HEADER, 'defendant');
    });

    it('publishes nothing when the user holds no role on the claim', () => {
      const res = buildResponse();
      publishUserType(buildRequest(res), claimWithRole(undefined));

      expect(res.locals[USER_TYPE_LOCAL]).toBeUndefined();
      expect(res.setHeader).not.toHaveBeenCalled();
    });

    it('does not throw when there is no response, for calls made outside a request', () => {
      expect(() => publishUserType(buildRequest(undefined), claimWithRole(CaseRole.CLAIMANT))).not.toThrow();
      expect(() => publishUserType(undefined as unknown as AppRequest, claimWithRole(CaseRole.CLAIMANT))).not.toThrow();
    });

    it('does not attempt to set a header once the response has been sent', () => {
      const res = buildResponse({headersSent: true});
      publishUserType(buildRequest(res), claimWithRole(CaseRole.CLAIMANT));

      expect(res.setHeader).not.toHaveBeenCalled();
    });

    // A person can be the claimant on one claim and the defendant on another. The value is written
    // per page, so the second claim must overwrite the first rather than inherit it.
    it('overwrites a previous value when the role differs on another claim', () => {
      const res = buildResponse();
      const req = buildRequest(res);

      publishUserType(req, claimWithRole(CaseRole.CLAIMANT));
      publishUserType(req, claimWithRole(CaseRole.DEFENDANT));

      expect(res.locals[USER_TYPE_LOCAL]).toBe('defendant');
      expect(res.setHeader).toHaveBeenLastCalledWith(USER_TYPE_HEADER, 'defendant');
    });
  });
});
