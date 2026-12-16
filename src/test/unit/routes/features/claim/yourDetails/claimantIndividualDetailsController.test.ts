import {Response} from 'express';
import claimantDetailsController from '../../../../../../main/routes/features/claim/yourDetails/claimantDetailsController';
import {CLAIMANT_DOB_URL} from 'routes/features/claim/urls';
import {AppRequest} from 'models/AppRequest';
import {GenericForm} from 'form/models/genericForm';
import {PartyType} from 'models/partyType';
import {Claim} from 'models/claim';
import {Party} from 'models/party';
import {PartyDetails} from 'form/models/partyDetails';
import {getClaimantInformation, saveClaimantProperty} from 'services/features/claim/yourDetails/claimantDetailsService';
import {getDraftClaim} from 'modules/draft-store/draftStoreManagerService';
import {buildAddress} from '../../../../../utils/mockClaim';
import * as launchDarklyClient from '../../../../../../main/app/auth/launchdarkly/launchDarklyClient';
import {lookupByPostcodeAndDataSet} from 'modules/ordnance-survey-key/ordnanceSurveyKeyService';
import {createMockResponse, createMockSession, getRouteHandler} from '../../../../../utils/getRouteHandler';

jest.mock('services/features/claim/yourDetails/claimantDetailsService', () => ({
  getClaimantInformation: jest.fn(),
  saveClaimantProperty: jest.fn(),
}));
jest.mock('modules/draft-store/draftStoreManagerService');
jest.mock('../../../../../../main/app/auth/launchdarkly/launchDarklyClient');
jest.mock('modules/ordnance-survey-key/ordnanceSurveyKeyService', () => ({
  lookupByPostcodeAndDataSet: jest.fn(),
}));

const mockGetClaimantInformation = getClaimantInformation as jest.Mock;
const mockSaveClaimantProperty = saveClaimantProperty as jest.Mock;
const mockGetDraftClaim = getDraftClaim as jest.Mock;
const mockLookupByPostcode = lookupByPostcodeAndDataSet as jest.Mock;

const buildApplicant = (): Party => {
  const applicant = new Party();
  applicant.partyDetails = new PartyDetails({});
  applicant.partyDetails.title = 'title';
  applicant.partyDetails.firstName = 'firstName';
  applicant.partyDetails.lastName = 'lastName';
  applicant.partyDetails.primaryAddress = buildAddress();
  applicant.partyDetails.correspondenceAddress = buildAddress();
  applicant.partyDetails.partyName = 'partyName';
  applicant.partyDetails.contactPerson = 'contactPerson';
  return applicant;
};

const buildApplicantType = (type: PartyType): Party => {
  const applicant = new Party();
  applicant.partyDetails = new PartyDetails({});
  applicant.type = type;
  applicant.partyDetails.primaryAddress = buildAddress();
  applicant.partyDetails.correspondenceAddress = buildAddress();
  return applicant;
};

const validDataForPost = {
  addressLine1: ['Flat 3A Middle Road', 'Flat 3A Middle Road'],
  addressLine2: ['', ''],
  addressLine3: ['', ''],
  city: ['London', 'London'],
  postCode: ['SW1H 9AJ', 'SW1H 9AJ'],
  provideCorrespondenceAddress: 'no',
  partyName: 'partyName',
  contactPerson: 'contactPerson',
};

describe('Claimant Individual Details page', () => {
  const getHandler = getRouteHandler(claimantDetailsController, 'get');
  const postHandler = getRouteHandler(claimantDetailsController, 'post');
  const viewPath = 'features/claim/yourDetails/claimant-individual-details';
  const pageTitle = 'PAGES.CLAIM_JOURNEY.CLAIMANT_INDIVIDUAL_DETAILS.PAGE_TITLE';
  let req: Partial<AppRequest>;
  let res: ReturnType<typeof createMockResponse>;
  let next: jest.Mock;

  beforeEach(() => {
    req = {
      session: createMockSession({user: {id: 'user-id'}}),
      body: {},
      query: {},
      cookies: {},
    };
    res = createMockResponse();
    next = jest.fn();
    mockLookupByPostcode.mockResolvedValue({
      valid: true,
      addresses: [{country: 'England'}],
    });
    mockGetDraftClaim.mockResolvedValue({
      claimResponse: {case_data: new Claim()},
      rawResponse: {draftId: 'draft-123'},
    });
    mockGetClaimantInformation.mockResolvedValue(new Party());
    mockSaveClaimantProperty.mockResolvedValue(undefined);
    (launchDarklyClient.isCarmEnabledForCase as jest.Mock).mockResolvedValue(true);
  });

  describe('on Exception', () => {
    it('should call next when loading claimant information fails', async () => {
      const error = new Error('error');
      mockGetClaimantInformation.mockRejectedValue(error);

      await getHandler(req as AppRequest, res as unknown as Response, next);

      expect(next).toHaveBeenCalledWith(error);
    });

    it('should call next when save fails', async () => {
      const error = new Error('error');
      mockSaveClaimantProperty.mockRejectedValue(error);
      req.body = validDataForPost;

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  it('should render your details page with empty information', async () => {
    mockGetClaimantInformation.mockResolvedValue(new Party());

    await getHandler(req as AppRequest, res as unknown as Response, next);

    expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
      pageTitle,
      party: expect.any(GenericForm),
    }));
  });

  it('should render your details page with information', async () => {
    mockGetClaimantInformation.mockResolvedValue(buildApplicant());

    await getHandler(req as AppRequest, res as unknown as Response, next);

    expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
      pageTitle,
      party: expect.any(GenericForm),
    }));
  });

  it('should render your details page with information without correspondent address', async () => {
    const applicant = new Party();
    applicant.partyDetails = new PartyDetails({});
    applicant.type = PartyType.INDIVIDUAL;
    applicant.partyDetails.title = 'title';
    applicant.partyDetails.firstName = 'firstName';
    applicant.partyDetails.lastName = 'lastName';
    applicant.partyDetails.primaryAddress = buildAddress();
    mockGetClaimantInformation.mockResolvedValue(applicant);

    await getHandler(req as AppRequest, res as unknown as Response, next);

    expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
      pageTitle,
      type: PartyType.INDIVIDUAL,
      party: expect.any(GenericForm),
    }));
  });

  it('should render your details page with no primary, correspondence address or claimant details', async () => {
    const applicant = new Party();
    applicant.partyDetails = new PartyDetails({});
    applicant.partyDetails.primaryAddress = undefined;
    mockGetClaimantInformation.mockResolvedValue(applicant);

    await getHandler(req as AppRequest, res as unknown as Response, next);

    expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
      pageTitle,
      party: expect.any(GenericForm),
    }));
  });

  it('should render your details page when there is no data on redis and civil-service', async () => {
    mockGetClaimantInformation.mockResolvedValue(new Party());

    await getHandler(req as AppRequest, res as unknown as Response, next);

    expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
      pageTitle,
      party: expect.any(GenericForm),
    }));
  });

  it('should redirect on correct primary address', async () => {
    mockGetClaimantInformation.mockResolvedValue(new Party());
    req.body = {
      addressLine1: ['Flat 3A Middle Road', ''],
      addressLine2: ['', ''],
      addressLine3: ['', ''],
      city: ['London', ''],
      postCode: ['SW1H 9AJ', ''],
      provideCorrespondenceAddress: 'no',
      partyName: 'partyName',
      contactPerson: 'contactPerson',
    };

    await postHandler(req as AppRequest, res as unknown as Response, next);

    expect(mockSaveClaimantProperty).toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalled();
  });

  it('should redirect on correct correspondence address', async () => {
    mockGetClaimantInformation.mockResolvedValue(buildApplicantType(PartyType.INDIVIDUAL));
    req.body = {
      addressLine1: ['Flat 3A Middle Road', 'Flat 3A Middle Road'],
      addressLine2: ['', ''],
      addressLine3: ['', ''],
      city: ['London', 'London'],
      postCode: ['SW1H 9AJ', 'SW1H 9AJ'],
      provideCorrespondenceAddress: 'yes',
      partyName: 'partyName',
      contactPerson: 'contactPerson',
    };

    await postHandler(req as AppRequest, res as unknown as Response, next);

    expect(res.redirect).toHaveBeenCalledWith(CLAIMANT_DOB_URL);
  });

  it('should re-render on empty primary address line', async () => {
    mockGetClaimantInformation.mockResolvedValue(buildApplicantType(PartyType.INDIVIDUAL));
    req.body = {
      addressLine1: ['', ''],
      addressLine2: ['', ''],
      addressLine3: ['', ''],
      city: ['London', ''],
      postCode: ['SW1H 9AJ', ''],
      provideCorrespondenceAddress: 'no',
      partyName: 'partyName',
      contactPerson: 'contactPerson',
    };

    await postHandler(req as AppRequest, res as unknown as Response, next);

    expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({party: expect.any(GenericForm)}));
    expect((res.render as jest.Mock).mock.calls[0][1].party.hasErrors()).toBe(true);
  });

  it('should re-render on empty primary city', async () => {
    mockGetClaimantInformation.mockResolvedValue(buildApplicantType(PartyType.INDIVIDUAL));
    req.body = {
      addressLine1: ['Flat 3A Middle Road', ''],
      addressLine2: ['', ''],
      addressLine3: ['', ''],
      city: ['', ''],
      postCode: ['SW1H 9AJ', ''],
      provideCorrespondenceAddress: 'no',
      partyName: 'partyName',
      contactPerson: 'contactPerson',
    };

    await postHandler(req as AppRequest, res as unknown as Response, next);

    expect((res.render as jest.Mock).mock.calls[0][1].party.hasErrors()).toBe(true);
  });

  it('should re-render on empty primary postcode', async () => {
    mockGetClaimantInformation.mockResolvedValue(buildApplicantType(PartyType.INDIVIDUAL));
    req.body = {
      addressLine1: ['Flat 3A Middle Road', ''],
      addressLine2: ['', ''],
      addressLine3: ['', ''],
      city: ['London', ''],
      postCode: ['', ''],
      provideCorrespondenceAddress: 'no',
      partyName: 'partyName',
      contactPerson: 'contactPerson',
    };

    await postHandler(req as AppRequest, res as unknown as Response, next);

    expect((res.render as jest.Mock).mock.calls[0][1].party.hasErrors()).toBe(true);
  });

  it('should re-render on empty correspondence address line', async () => {
    mockGetClaimantInformation.mockResolvedValue(buildApplicantType(PartyType.INDIVIDUAL));
    req.body = {
      addressLine1: ['Flat 3A Middle Road', ''],
      addressLine2: ['', ''],
      addressLine3: ['', ''],
      city: ['London', 'London'],
      postCode: ['SW1H 9AJ', 'SW1H 9AJ'],
      provideCorrespondenceAddress: 'yes',
      partyName: 'partyName',
      contactPerson: 'contactPerson',
    };

    await postHandler(req as AppRequest, res as unknown as Response, next);

    expect((res.render as jest.Mock).mock.calls[0][1].party.hasErrors()).toBe(true);
  });

  it('should re-render on empty correspondence city', async () => {
    mockGetClaimantInformation.mockResolvedValue(buildApplicantType(PartyType.INDIVIDUAL));
    req.body = {
      addressLine1: ['Flat 3A Middle Road', 'Flat 3A Middle Road'],
      addressLine2: ['', ''],
      addressLine3: ['', ''],
      city: ['London', ''],
      postCode: ['SW1H 9AJ', 'SW1H 9AJ'],
      provideCorrespondenceAddress: 'yes',
      partyName: 'partyName',
      contactPerson: 'contactPerson',
    };

    await postHandler(req as AppRequest, res as unknown as Response, next);

    expect((res.render as jest.Mock).mock.calls[0][1].party.hasErrors()).toBe(true);
  });

  it('should re-render on empty correspondence postcode', async () => {
    mockGetClaimantInformation.mockResolvedValue(buildApplicantType(PartyType.INDIVIDUAL));
    req.body = {
      addressLine1: ['Flat 3A Middle Road', 'Flat 3A Middle Road'],
      addressLine2: ['', ''],
      addressLine3: ['', ''],
      city: ['London', 'London'],
      postCode: ['SW1H 9AJ', ''],
      provideCorrespondenceAddress: 'yes',
      partyName: 'partyName',
      contactPerson: 'contactPerson',
    };

    await postHandler(req as AppRequest, res as unknown as Response, next);

    expect((res.render as jest.Mock).mock.calls[0][1].party.hasErrors()).toBe(true);
  });

  it('should re-render on no input', async () => {
    mockGetClaimantInformation.mockResolvedValue(buildApplicantType(PartyType.INDIVIDUAL));
    req.body = {
      addressLine1: ['', ''],
      addressLine2: ['', ''],
      addressLine3: ['', ''],
      city: ['', ''],
      postCode: ['', ''],
      provideCorrespondenceAddress: 'yes',
      partyName: 'partyName',
      contactPerson: 'contactPerson',
    };

    await postHandler(req as AppRequest, res as unknown as Response, next);

    expect((res.render as jest.Mock).mock.calls[0][1].party.hasErrors()).toBe(true);
  });

  it('should re-render on empty primary address when provideCorrespondenceAddress is no', async () => {
    mockGetClaimantInformation.mockResolvedValue(buildApplicantType(PartyType.INDIVIDUAL));
    req.body = {
      addressLine1: ['', ''],
      addressLine2: ['', ''],
      addressLine3: ['', ''],
      city: ['', ''],
      postCode: ['', ''],
      provideCorrespondenceAddress: 'no',
      partyName: 'partyName',
      contactPerson: 'contactPerson',
    };

    await postHandler(req as AppRequest, res as unknown as Response, next);

    expect((res.render as jest.Mock).mock.calls[0][1].party.hasErrors()).toBe(true);
  });

  it('should re-render on empty correspondence address when provideCorrespondenceAddress is yes', async () => {
    mockGetClaimantInformation.mockResolvedValue(buildApplicantType(PartyType.INDIVIDUAL));
    req.body = {
      addressLine1: ['Flat 3A Middle Road', ''],
      addressLine2: ['', ''],
      addressLine3: ['', ''],
      city: ['London', ''],
      postCode: ['SW1H 9AJ', ''],
      provideCorrespondenceAddress: 'yes',
      partyName: 'partyName',
      contactPerson: 'contactPerson',
    };

    await postHandler(req as AppRequest, res as unknown as Response, next);

    expect((res.render as jest.Mock).mock.calls[0][1].party.hasErrors()).toBe(true);
  });

  it('should redirect to claimant DOB screen', async () => {
    mockGetClaimantInformation.mockResolvedValue(buildApplicantType(PartyType.INDIVIDUAL));
    req.body = validDataForPost;

    await postHandler(req as AppRequest, res as unknown as Response, next);

    expect(res.redirect).toHaveBeenCalledWith(CLAIMANT_DOB_URL);
  });
});
