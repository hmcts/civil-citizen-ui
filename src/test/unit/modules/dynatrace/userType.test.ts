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

describe('dynatrace user type', () => {

  describe('resolveUserType', () => {

    it.each([
      [CaseRole.CLAIMANT, 'claimant'],
      [CaseRole.CREATOR, 'claimant'],
      [CaseRole.APPLICANTSOLICITORONE, 'claimant'],
      [CaseRole.DEFENDANT, 'defendant'],
      [CaseRole.RESPONDENTSOLICITORONE, 'defendant'],
      [CaseRole.RESPONDENTSOLICITORTWO, 'defendant'],
    ])('maps %s to %s', (caseRole, expected) => {
      expect(resolveUserType(caseRole as CaseRole)).toBe(expected);
    });

    it('returns undefined when there is no role, so pages outside a claim report nothing', () => {
      expect(resolveUserType(undefined)).toBeUndefined();
      expect(resolveUserType('[SOMETHINGELSE]' as CaseRole)).toBeUndefined();
    });

    // Guards against the mapping here drifting from Claim's own, which reads the same enum.
    // A role added to one and not the other fails this rather than silently misreporting.
    it.each(Object.values(CaseRole))('agrees with Claim.isClaimant and Claim.isDefendant for %s', (caseRole) => {
      const claim = new Claim();
      claim.caseRole = caseRole;

      const expected = claim.isClaimant() ? 'claimant' : claim.isDefendant() ? 'defendant' : undefined;
      expect(resolveUserType(caseRole)).toBe(expected);
    });
  });

  describe('publishUserType', () => {

    it('sets the template variable and the response header for a claimant', () => {
      const res = buildResponse();
      publishUserType(buildRequest(res), CaseRole.CLAIMANT);

      expect(res.locals[USER_TYPE_LOCAL]).toBe('claimant');
      expect(res.setHeader).toHaveBeenCalledWith(USER_TYPE_HEADER, 'claimant');
    });

    it('sets the template variable and the response header for a defendant', () => {
      const res = buildResponse();
      publishUserType(buildRequest(res), CaseRole.DEFENDANT);

      expect(res.locals[USER_TYPE_LOCAL]).toBe('defendant');
      expect(res.setHeader).toHaveBeenCalledWith(USER_TYPE_HEADER, 'defendant');
    });

    it('publishes nothing when the user holds no role on the claim', () => {
      const res = buildResponse();
      publishUserType(buildRequest(res), undefined);

      expect(res.locals[USER_TYPE_LOCAL]).toBeUndefined();
      expect(res.setHeader).not.toHaveBeenCalled();
    });

    it('does not throw when there is no response, for calls made outside a request', () => {
      expect(() => publishUserType(buildRequest(undefined), CaseRole.CLAIMANT)).not.toThrow();
      expect(() => publishUserType(undefined as unknown as AppRequest, CaseRole.CLAIMANT)).not.toThrow();
    });

    it('does not attempt to set a header once the response has been sent', () => {
      const res = buildResponse({headersSent: true});
      publishUserType(buildRequest(res), CaseRole.CLAIMANT);

      expect(res.setHeader).not.toHaveBeenCalled();
    });

    // A person can be the claimant on one claim and the defendant on another. The value is written
    // per page, so the second claim must overwrite the first rather than inherit it.
    it('overwrites a previous value when the role differs on another claim', () => {
      const res = buildResponse();
      const req = buildRequest(res);

      publishUserType(req, CaseRole.CLAIMANT);
      publishUserType(req, CaseRole.DEFENDANT);

      expect(res.locals[USER_TYPE_LOCAL]).toBe('defendant');
      expect(res.setHeader).toHaveBeenLastCalledWith(USER_TYPE_HEADER, 'defendant');
    });
  });
});
