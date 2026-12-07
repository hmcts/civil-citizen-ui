import {Request, Response} from 'express';
import whyDoYouDisagreeFullRejectionController from '../../../../../../../main/routes/features/response/admission/fullRejection/whyDoYouDisagreeFullRejectionController';
import {
  getWhyDoYouDisagreeForm,
  saveWhyDoYouDisagreeData,
} from 'services/features/response/admission/whyDoYouDisagreeService';
import {WhyDoYouDisagree} from 'form/models/admission/partialAdmission/whyDoYouDisagree';
import {WhyDoYouDisagreeForm} from 'models/whyDoYouDisagreeForm';
import {CITIZEN_TIMELINE_URL} from 'routes/urls';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {ResponseType} from 'form/models/responseType';
import {createMockResponse, getRouteHandler} from '../../../../../../utils/getRouteHandler';

jest.mock('services/features/response/admission/whyDoYouDisagreeService');

type MockResponse = ReturnType<typeof createMockResponse> & {
  status: jest.Mock;
  send: jest.Mock;
};

const createFullRejectionMockResponse = (): MockResponse => {
  const res = {
    ...createMockResponse(),
    status: jest.fn(),
    send: jest.fn(),
  };
  res.status.mockReturnValue(res);
  return res;
};

describe('Why do you disagree Full Rejection Controller', () => {
  const getHandler = getRouteHandler(whyDoYouDisagreeFullRejectionController, 'get');
  const postHandler = getRouteHandler(whyDoYouDisagreeFullRejectionController, 'post');
  const viewPath = 'features/response/admission/why-do-you-disagree';
  const claimId = '12345';
  let req: Partial<Request>;
  let res: MockResponse;
  let next: jest.Mock;
  const mockGetWhyDoYouDisagreeForm = getWhyDoYouDisagreeForm as jest.Mock;
  const mockSaveWhyDoYouDisagreeData = saveWhyDoYouDisagreeData as jest.Mock;

  const stubForm = (): WhyDoYouDisagreeForm => {
    const form = new WhyDoYouDisagreeForm();
    form.claimAmount = 110;
    form.whyDoYouDisagree = new WhyDoYouDisagree();
    return form;
  };

  beforeEach(async () => {
    req = {params: {id: claimId}, body: {}, query: {}, cookies: {}};
    res = createFullRejectionMockResponse();
    next = jest.fn();
    jest.clearAllMocks();
    mockGetWhyDoYouDisagreeForm.mockResolvedValue(stubForm());
    mockSaveWhyDoYouDisagreeData.mockResolvedValue(undefined);
    // Prime module-level claimAmount used by POST
    await getHandler(req as Request, res as unknown as Response, next);
    res = createFullRejectionMockResponse();
    next = jest.fn();
  });

  describe('on GET', () => {
    it('should render the why do you disagree page', async () => {
      await getHandler(req as Request, res as unknown as Response, next);

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
        form: expect.anything(),
        claimAmount: 110,
      }));
      expect(mockGetWhyDoYouDisagreeForm).toHaveBeenCalledWith(expect.anything(), ResponseType.FULL_DEFENCE);
      expect(res.status).not.toHaveBeenCalled();
    });

    it('should pass a load failure to the error handler', async () => {
      const failure = new Error('draft failure');
      mockGetWhyDoYouDisagreeForm.mockRejectedValue(failure);

      await getHandler(req as Request, res as unknown as Response, next);

      expect(next).toHaveBeenCalledWith(failure);
      expect(res.status).not.toHaveBeenCalled();
      expect(res.send).not.toHaveBeenCalled();
    });
  });

  describe('on POST', () => {
    it('should re-render when the reason is empty', async () => {
      await postHandler(req as Request, res as unknown as Response, next);

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
        form: expect.anything(),
      }));
      expect((res.render as jest.Mock).mock.calls[0][1].form.hasErrors()).toBe(true);
      expect(res.redirect).not.toHaveBeenCalled();
      expect(mockSaveWhyDoYouDisagreeData).not.toHaveBeenCalled();
    });

    it('should save and redirect to the timeline when a reason is provided', async () => {
      req.body = {text: 'Test'};

      await postHandler(req as Request, res as unknown as Response, next);

      expect(mockSaveWhyDoYouDisagreeData).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({text: 'Test'}),
        ResponseType.FULL_DEFENCE,
      );
      expect(res.redirect).toHaveBeenCalledWith(constructResponseUrlWithIdParams(claimId, CITIZEN_TIMELINE_URL));
    });

    it('should pass a save failure to the error handler', async () => {
      const failure = new Error('draft failure');
      mockSaveWhyDoYouDisagreeData.mockRejectedValue(failure);
      req.body = {text: 'Test'};

      await postHandler(req as Request, res as unknown as Response, next);

      expect(next).toHaveBeenCalledWith(failure);
      expect(res.status).not.toHaveBeenCalled();
      expect(res.send).not.toHaveBeenCalled();
    });
  });

  describe('claim amount on re-render', () => {
    it('should show the submitting users claim amount and not the amount from the last page load', async () => {
      const expectedClaimAmount = 5000;
      await getHandler(req as Request, res as unknown as Response, next);
      mockGetWhyDoYouDisagreeForm.mockResolvedValue({
        claimAmount: expectedClaimAmount,
        whyDoYouDisagree: new WhyDoYouDisagree(),
      });
      res = createFullRejectionMockResponse();
      req.body = {};

      await postHandler(req as Request, res as unknown as Response, next);

      expect(mockGetWhyDoYouDisagreeForm).toHaveBeenLastCalledWith(expect.anything(), ResponseType.FULL_DEFENCE);
      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({claimAmount: expectedClaimAmount}));
    });
  });
});
