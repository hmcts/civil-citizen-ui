import {AppRequest} from 'common/models/AppRequest';
import {Claim} from 'common/models/claim';
import {GaHelpWithFees} from 'common/models/generalApplication/gaHelpWithFees';
import {GaResponse} from 'common/models/generalApplication/response/gaResponse';
import {UploadGAFiles} from 'common/models/generalApplication/uploadGAFiles';
import {isGeneralApplicationDraftDatabaseEnabled} from 'app/auth/launchdarkly/launchDarklyClient';
import {
  deleteApplicationDraftForCase,
  deleteApplicationDraftsForUser,
  deleteResponseDraftForApplication,
  getGeneralApplicationDraftsForCase,
  getGeneralApplicationResponseDraft,
  saveGeneralApplicationDraft,
  updateGeneralApplicationDraft,
} from 'modules/draft-store/generalApplication/generalApplicationDraftDbService';
import {
  deleteDurableApplicationDraft,
  deleteDurableApplicationDraftsForUser,
  deleteDurableResponseDraft,
  loadDurableGeneralApplication,
  clearDurableHelpWithFees,
  clearDurableResponseDocuments,
  loadHelpWithFeesDraft,
  loadResponseDocuments,
  loadResponseDraft,
  syncGeneralApplicationDraft,
  syncHelpWithFeesDraft,
  syncResponseDocuments,
  syncResponseDraft,
} from 'modules/draft-store/generalApplication/generalApplicationDraftSync';

jest.mock('modules/draft-store/generalApplication/generalApplicationDraftDbService');
jest.mock('app/auth/launchdarkly/launchDarklyClient', () => ({
  isGeneralApplicationDraftDatabaseEnabled: jest.fn(),
}));

const mockedGetResponse = getGeneralApplicationResponseDraft as jest.MockedFunction<typeof getGeneralApplicationResponseDraft>;
const mockedGetCase = getGeneralApplicationDraftsForCase as jest.MockedFunction<typeof getGeneralApplicationDraftsForCase>;
const mockedSave = saveGeneralApplicationDraft as jest.MockedFunction<typeof saveGeneralApplicationDraft>;
const mockedUpdate = updateGeneralApplicationDraft as jest.MockedFunction<typeof updateGeneralApplicationDraft>;
const mockedDeleteResponse = deleteResponseDraftForApplication as jest.MockedFunction<typeof deleteResponseDraftForApplication>;
const mockedDeleteApplication = deleteApplicationDraftForCase as jest.MockedFunction<typeof deleteApplicationDraftForCase>;
const mockedDeleteUser = deleteApplicationDraftsForUser as jest.MockedFunction<typeof deleteApplicationDraftsForUser>;
const mockedFlag = isGeneralApplicationDraftDatabaseEnabled as jest.MockedFunction<typeof isGeneralApplicationDraftDatabaseEnabled>;

const draft = (payload: Record<string, unknown>) => ({
  draftId: 'draft-1',
  caseId: '1234567890123456',
  applicationId: '9876543210987654',
  payload,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  expiresAt: '2027-05-01T00:00:00.000Z',
});

describe('generalApplicationDraftSync', () => {
  const req = {
    params: {id: '1234567890123456', appId: '9876543210987654'},
    session: {user: {id: 'user-1', accessToken: 'token'}},
  } as unknown as AppRequest;

  beforeEach(() => {
    jest.clearAllMocks();
    mockedFlag.mockResolvedValue(true);
  });

  it('falls back to the durable response when Redis has no draft', async () => {
    mockedGetResponse.mockResolvedValue(draft({response: {agreeToOrder: 'yes'}}));

    const response = await loadResponseDraft(req);

    expect(response).toBeInstanceOf(GaResponse);
    expect(response?.agreeToOrder).toBe('yes');
    expect(response?.draftResponseCreatedAt).toEqual(new Date('2026-11-01T00:00:00.000Z'));
    expect(mockedGetResponse).toHaveBeenCalledWith(req, '9876543210987654');
  });

  it('does not read the durable store when the flag is off', async () => {
    mockedFlag.mockResolvedValue(false);

    await expect(loadResponseDraft(req)).resolves.toBeNull();
    expect(mockedGetResponse).not.toHaveBeenCalled();
  });

  it('does not return an expired or incomplete response draft', async () => {
    mockedGetResponse.mockResolvedValueOnce(null);
    await expect(loadResponseDraft(req)).resolves.toBeNull();

    mockedGetResponse.mockResolvedValueOnce(draft({documents: []}));
    await expect(loadResponseDraft(req)).resolves.toBeNull();

    const withoutDate = draft({response: {agreeToOrder: 'yes'}});
    withoutDate.createdAt = '';
    mockedGetResponse.mockResolvedValueOnce(withoutDate);
    const response = await loadResponseDraft(req);
    expect(response?.draftResponseCreatedAt).toBeUndefined();
  });

  it('ignores a response draft when the application id is missing', async () => {
    const bareRequest = {params: {id: '1234567890123456'}, session: req.session} as unknown as AppRequest;

    await expect(loadResponseDraft(bareRequest)).resolves.toBeNull();
    expect(mockedGetResponse).not.toHaveBeenCalled();
  });

  it('creates a response draft and updates it on the next save', async () => {
    mockedGetResponse.mockResolvedValueOnce(null);
    await syncResponseDraft(req, Object.assign(new GaResponse(), {agreeToOrder: 'yes'}));
    expect(mockedSave).toHaveBeenCalledWith(req, '1234567890123456', '9876543210987654', expect.objectContaining({
      response: expect.objectContaining({agreeToOrder: 'yes'}),
    }));

    mockedGetResponse.mockResolvedValueOnce(draft({response: {agreeToOrder: 'yes'}}));
    await syncResponseDraft(req, Object.assign(new GaResponse(), {agreeToOrder: 'no'}));
    expect(mockedUpdate).toHaveBeenCalledWith(
      req,
      'draft-1',
      '1234567890123456',
      '9876543210987654',
      expect.objectContaining({response: expect.objectContaining({agreeToOrder: 'no'})}),
    );
  });

  it('does not save a response draft when the flag is off', async () => {
    mockedFlag.mockResolvedValue(false);
    await syncResponseDraft(req, new GaResponse());
    expect(mockedSave).not.toHaveBeenCalled();
  });

  it('saves response documents and does not create a draft when they are cleared', async () => {
    mockedGetResponse.mockResolvedValueOnce(null);
    await syncResponseDocuments(req, []);
    expect(mockedSave).not.toHaveBeenCalled();

    const documents = [new UploadGAFiles()];
    mockedGetResponse.mockResolvedValueOnce(null);
    await syncResponseDocuments(req, documents);
    expect(mockedSave).toHaveBeenCalledWith(req, '1234567890123456', '9876543210987654', {documents});

    mockedGetResponse.mockResolvedValueOnce(draft({documents}));
    await syncResponseDocuments(req, []);
    expect(mockedUpdate).toHaveBeenCalledWith(req, 'draft-1', '1234567890123456', '9876543210987654', {documents: []});
  });

  it('removes submitted documents and deletes a documents-only draft', async () => {
    mockedGetResponse.mockResolvedValueOnce(draft({documents: [new UploadGAFiles()], response: {agreeToOrder: 'yes'}}));
    await clearDurableResponseDocuments(req);
    expect(mockedUpdate).toHaveBeenCalledWith(req, 'draft-1', '1234567890123456', '9876543210987654', {
      response: {agreeToOrder: 'yes'},
    });
    expect(mockedDeleteResponse).not.toHaveBeenCalled();

    mockedGetResponse.mockResolvedValueOnce(draft({documents: [new UploadGAFiles()]}));
    await clearDurableResponseDocuments(req);
    expect(mockedDeleteResponse).toHaveBeenCalledWith(req, '9876543210987654');
  });

  it('removes help with fees and deletes a fees-only draft', async () => {
    mockedGetResponse.mockResolvedValueOnce(draft({helpWithFees: {helpWithFeesRequested: 'yes'}, response: {agreeToOrder: 'yes'}}));
    await clearDurableHelpWithFees(req);
    expect(mockedUpdate).toHaveBeenCalledWith(req, 'draft-1', '1234567890123456', '9876543210987654', {
      response: {agreeToOrder: 'yes'},
    });

    mockedGetResponse.mockResolvedValueOnce(draft({helpWithFees: {helpWithFeesRequested: 'yes'}}));
    await clearDurableHelpWithFees(req);
    expect(mockedDeleteResponse).toHaveBeenCalledWith(req, '9876543210987654');

    mockedGetResponse.mockResolvedValueOnce(null);
    await clearDurableHelpWithFees(req);
    expect(mockedDeleteResponse).toHaveBeenCalledTimes(1);
  });

  it('loads response documents from the durable draft', async () => {
    const documents = [new UploadGAFiles()];
    mockedGetResponse.mockResolvedValueOnce(draft({documents}));
    await expect(loadResponseDocuments(req)).resolves.toEqual(documents);

    mockedGetResponse.mockResolvedValueOnce(draft({response: {}}));
    await expect(loadResponseDocuments(req)).resolves.toBeNull();

    mockedFlag.mockResolvedValueOnce(false);
    await expect(loadResponseDocuments(req)).resolves.toBeNull();
  });

  it('saves and loads a help-with-fees draft', async () => {
    const helpWithFees = Object.assign(new GaHelpWithFees(), {helpWithFeesRequested: 'yes'});
    mockedGetResponse.mockResolvedValueOnce(null);
    await syncHelpWithFeesDraft(req, helpWithFees);
    expect(mockedSave).toHaveBeenCalledWith(req, '1234567890123456', '9876543210987654', {
      helpWithFees: expect.objectContaining({helpWithFeesRequested: 'yes'}),
    });

    mockedGetResponse.mockResolvedValueOnce(draft({helpWithFees: {helpWithFeesRequested: 'yes'}}));
    const loaded = await loadHelpWithFeesDraft(req);
    expect(loaded).toBeInstanceOf(GaHelpWithFees);
    expect(loaded?.helpWithFeesRequested).toBe('yes');

    mockedGetResponse.mockResolvedValueOnce(draft({}));
    await expect(loadHelpWithFeesDraft(req)).resolves.toBeNull();
  });

  it('deletes the durable response, application, and user drafts when the flag is on', async () => {
    await deleteDurableResponseDraft(req);
    await deleteDurableApplicationDraft(req, '1234567890123456');
    await deleteDurableApplicationDraftsForUser(req);

    expect(mockedDeleteResponse).toHaveBeenCalledWith(req, '9876543210987654');
    expect(mockedDeleteApplication).toHaveBeenCalledWith(req, '1234567890123456');
    expect(mockedDeleteUser).toHaveBeenCalledWith(req);
  });

  it('does not delete durable drafts when the flag is off or the id is unusable', async () => {
    mockedFlag.mockResolvedValue(false);
    await deleteDurableResponseDraft(req);
    await deleteDurableApplicationDraft(req, '1234567890123456');
    await deleteDurableApplicationDraftsForUser(req);
    await deleteDurableApplicationDraft(req, ' ');

    expect(mockedDeleteResponse).not.toHaveBeenCalled();
    expect(mockedDeleteApplication).not.toHaveBeenCalled();
    expect(mockedDeleteUser).not.toHaveBeenCalled();
  });

  it('writes an in-progress application', async () => {
    const claim = {generalApplication: {applicationTypes: [{option: 'STAY_THE_CLAIM'}]}} as unknown as Claim;

    await syncGeneralApplicationDraft(req, '1234567890123456', claim);

    expect(mockedSave).toHaveBeenCalledWith(req, '1234567890123456', undefined, {
      generalApplication: claim.generalApplication,
    });
  });

  it('does not write an application draft when there is nothing to save', async () => {
    await syncGeneralApplicationDraft(req, '1234567890123456', {} as Claim);
    mockedFlag.mockResolvedValue(false);
    await syncGeneralApplicationDraft(req, '1234567890123456', {generalApplication: {}} as Claim);

    expect(mockedSave).not.toHaveBeenCalled();
  });

  it('loads an application for a page that asks for it', async () => {
    mockedGetCase.mockResolvedValueOnce({
      application: draft({generalApplication: {applicationTypes: [{option: 'RESTORE'}]}}),
      responses: [],
    });

    const loaded = await loadDurableGeneralApplication(req, '1234567890123456');

    expect(loaded?.applicationTypes).toEqual([{option: 'RESTORE'}]);
    mockedGetCase.mockResolvedValueOnce({application: null, responses: []});
    await expect(loadDurableGeneralApplication(req, '1234567890123456')).resolves.toBeNull();
    await expect(loadDurableGeneralApplication(req, ' ')).resolves.toBeNull();
  });
});
