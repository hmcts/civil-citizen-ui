import {NextFunction, Response} from 'express';
import {AppRequest} from 'common/models/AppRequest';
import {CivilServiceClient} from 'client/civilServiceClient';
import claimReferenceController from 'routes/features/public/firstContact/claimReferenceController';
import {DASHBOARD_URL, FIRST_CONTACT_CLAIM_REFERENCE_URL, FIRST_CONTACT_PIN_URL} from 'routes/urls';
import {createMockResponse, createMockSession, getRouteHandler} from '../../../../../utils/getRouteHandler';
import {SESSION_SAVE_FAILED_MESSAGE} from 'common/utils/sessionUtils';
import {failSessionSave, succeedSessionSave, trackSessionSave} from '../../../../../utils/sessionSave';

jest.mock('client/civilServiceClient', () => {
  const methods = {isDefendantLinked: jest.fn()};
  return {CivilServiceClient: jest.fn(() => methods)};
});

const civilServiceMethods = new CivilServiceClient('http://localhost') as unknown as {isDefendantLinked: jest.Mock};

const invoke = async (method: 'get' | 'post', req: Partial<AppRequest>, res = createMockResponse()) => {
  const next = jest.fn() as NextFunction;
  await getRouteHandler(claimReferenceController, method, FIRST_CONTACT_CLAIM_REFERENCE_URL)(
    req as AppRequest,
    res as unknown as Response,
    next,
  );
  return {res, next};
};

describe('Respond to Claim - Claim Reference Controller', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the claim reference view', async () => {
    const {res} = await invoke('get', {body: {}});

    expect(res.render).toHaveBeenCalledWith(
      'features/public/firstContact/claim-reference',
      expect.objectContaining({form: expect.anything()}),
    );
  });

  it('renders the form again when the claim number is blank', async () => {
    const {res, next} = await invoke('post', {body: {claimReferenceValue: ''}, session: createMockSession({save: succeedSessionSave()})});

    expect(res.render).toHaveBeenCalledWith(
      'features/public/firstContact/claim-reference',
      expect.objectContaining({form: expect.objectContaining({hasErrors: expect.any(Function)})}),
    );
    const renderedForm = res.render.mock.calls[0][1].form;
    expect(renderedForm.hasErrors()).toBe(true);
    expect(res.redirect).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    expect(civilServiceMethods.isDefendantLinked).not.toHaveBeenCalled();
  });

  it('stores the claim number and redirects to the pin page when the case is not linked', async () => {
    civilServiceMethods.isDefendantLinked.mockResolvedValue(false);
    const session = createMockSession({save: succeedSessionSave()});

    const {res} = await invoke('post', {body: {claimReferenceValue: '123JE123'}, session});

    expect(res.redirect).toHaveBeenCalledWith(FIRST_CONTACT_PIN_URL);
    expect(session.firstContact?.claimReference).toBe('123JE123');
  });

  it('redirects to the dashboard when the defendant is already linked', async () => {
    civilServiceMethods.isDefendantLinked.mockResolvedValue(true);
    const session = createMockSession({save: succeedSessionSave()});

    const {res} = await invoke('post', {body: {claimReferenceValue: '123KA123'}, session});

    expect(res.redirect).toHaveBeenCalledWith(DASHBOARD_URL);
    expect(session.firstContact?.claimReference).toBe('123KA123');
  });

  it('calls next with the error when the link check fails', async () => {
    const error = new Error('civil service down');
    civilServiceMethods.isDefendantLinked.mockRejectedValue(error);

    const {next, res} = await invoke('post', {body: {claimReferenceValue: '123JE123'}, session: createMockSession({save: succeedSessionSave()})});

    expect(next).toHaveBeenCalledWith(error);
    expect(res.redirect).not.toHaveBeenCalled();
  });

  it.each([true, false])('redirects only after the session is saved when linked is %s', async linked => {
    civilServiceMethods.isDefendantLinked.mockResolvedValue(linked);
    const res = createMockResponse();
    const {save, events} = trackSessionSave(res);

    await invoke('post', {body: {claimReferenceValue: '123JE123'}, session: createMockSession({save})}, res);

    expect(events).toEqual(['saved', 'redirected']);
  });

  it('shows the error page and does not redirect when the session cannot be saved', async () => {
    const {res, next} = await invoke('post', {
      body: {claimReferenceValue: '123JE123'}, session: createMockSession({save: failSessionSave()}),
    });

    expect(next).toHaveBeenCalledWith(new Error(SESSION_SAVE_FAILED_MESSAGE));
    expect(res.redirect).not.toHaveBeenCalled();
  });
});
