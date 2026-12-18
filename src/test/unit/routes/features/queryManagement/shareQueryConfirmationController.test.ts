import {Response} from 'express';
import shareQueryConfirmationController from '../../../../../main/routes/features/queryManagement/shareQueryConfirmationController';
import {QUERY_MANAGEMENT_CREATE_QUERY} from 'routes/urls';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {getCancelUrl} from 'services/features/queryManagement/queryManagementService';
import {AppRequest} from 'models/AppRequest';
import {createMockResponse, createMockSession, getRouteHandler} from '../../../../utils/getRouteHandler';
import {SESSION_SAVE_FAILED_MESSAGE} from 'common/utils/sessionUtils';
import {failSessionSave, succeedSessionSave, trackSessionSave} from '../../../../utils/sessionSave';

jest.mock('services/features/queryManagement/queryManagementService', () => ({
  getCancelUrl: jest.fn(() => '/dashboard'),
}));
jest.mock('i18next', () => ({
  t: (key: string) => key,
}));

describe('Share query confirmation Controller', () => {
  const getHandler = getRouteHandler(shareQueryConfirmationController, 'get');
  const postHandler = getRouteHandler(shareQueryConfirmationController, 'post');
  const viewPath = 'features/queryManagement/qm-share-query-confirmation.njk';
  const claimId = '12345';
  let req: Partial<AppRequest>;
  let res: ReturnType<typeof createMockResponse>;
  let next: jest.Mock;

  beforeEach(() => {
    req = {params: {id: claimId}, body: {}, query: {}, cookies: {}, session: createMockSession({save: succeedSessionSave()})};
    res = createMockResponse();
    next = jest.fn();
  });

  describe('on GET', () => {
    it('should render the share query confirmation page', async () => {
      await getHandler(req as AppRequest, res as unknown as Response, next);

      expect(getCancelUrl).toHaveBeenCalledWith(claimId);
      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({claimId}));
    });
  });

  describe('on POST', () => {
    describe('when the session is saved', () => {
      beforeEach(() => {
        req.body = {confirmed: true};
      });

      it('should redirect only after the session is saved', async () => {
        const {save, events} = trackSessionSave(res);
        req.session.save = save;

        await postHandler(req as AppRequest, res as unknown as Response, next);

        expect(events).toEqual(['saved', 'redirected']);
        expect(next).not.toHaveBeenCalled();
      });

      it('should show the error page and not redirect when the session cannot be saved', async () => {
        req.session.save = failSessionSave();

        await postHandler(req as AppRequest, res as unknown as Response, next);

        expect(next).toHaveBeenCalledWith(new Error(SESSION_SAVE_FAILED_MESSAGE));
        expect(res.redirect).not.toHaveBeenCalled();
      });
    });

    it('should re-render when confirmation is missing', async () => {
      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.anything());
      expect((res.render as jest.Mock).mock.calls[0][1].form.hasErrors()).toBe(true);
    });

    it('should set the session flag and redirect when confirmed', async () => {
      req.body = {confirmed: true};

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(req.session.qmShareConfirmed).toBe(true);
      expect(res.redirect).toHaveBeenCalledWith(constructResponseUrlWithIdParams(claimId, QUERY_MANAGEMENT_CREATE_QUERY));
    });
  });
});
