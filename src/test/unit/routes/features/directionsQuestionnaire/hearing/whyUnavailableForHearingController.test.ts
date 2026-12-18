import {Response} from 'express';
import whyUnavailableForHearingController from '../../../../../../main/routes/features/directionsQuestionnaire/hearing/whyUnavailableForHearingController';
import {DQ_PHONE_OR_VIDEO_HEARING_URL} from 'routes/features/directionsQuestionnaire/urls';
import {Claim} from 'models/claim';
import {PartyType} from 'models/partyType';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import * as draftStoreService from 'modules/draft-store/draftStoreService';
import {
  UnavailableDatePeriod,
  UnavailableDates,
  UnavailableDateType,
} from 'models/directionsQuestionnaire/hearing/unavailableDates';
import {createMockResponse, getRouteHandler} from '../../../../../utils/getRouteHandler';

jest.mock('modules/draft-store/draftStoreService');

describe('Why Unavailable for Hearing Controller', () => {
  const getHandler = getRouteHandler(whyUnavailableForHearingController, 'get');
  const postHandler = getRouteHandler(whyUnavailableForHearingController, 'post');
  const viewPath = 'features/directionsQuestionnaire/hearing/why-unavailable-for-hearing';
  const claimId = '12345';
  let req: {params: {id: string}; body: Record<string, unknown>};
  let res: ReturnType<typeof createMockResponse>;
  let next: jest.Mock;
  const mockGetCaseData = draftStoreService.getCaseDataFromStore as jest.Mock;
  const mockSaveDraftClaim = draftStoreService.saveDraftClaim as jest.Mock;

  const buildClaim = (): Claim => {
    const claim = new Claim();
    claim.applicant1 = {
      type: PartyType.INDIVIDUAL,
      partyDetails: {title: 'Mr', firstName: 'Jan', lastName: 'Clark'},
    } as Claim['applicant1'];
    return claim;
  };

  beforeEach(() => {
    req = {params: {id: claimId}, body: {}};
    res = createMockResponse();
    next = jest.fn();
    (draftStoreService.generateRedisKey as jest.Mock).mockReturnValue(claimId);
    mockGetCaseData.mockResolvedValue(buildClaim());
    mockSaveDraftClaim.mockResolvedValue(undefined);
  });

  describe('on GET', () => {
    it('should render the why unavailable for hearing page', async () => {
      await getHandler(req as never, res as unknown as Response, next);

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
        pageTitle: 'PAGES.WHY_UNAVAILABLE_FOR_HEARING.PAGE_TITLE',
      }));
      expect(next).not.toHaveBeenCalled();
    });

    it('should call next when loading the claim fails', async () => {
      const error = new Error('redis failure');
      mockGetCaseData.mockRejectedValue(error);

      await getHandler(req as never, res as unknown as Response, next);

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  describe('on POST', () => {
    it('should re-render when the reason is missing', async () => {
      await postHandler(req as never, res as unknown as Response, next);

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.anything());
      expect((res.render as jest.Mock).mock.calls[0][1].form.hasErrors()).toBe(true);
      expect(mockSaveDraftClaim).not.toHaveBeenCalled();
    });

    it('should save and redirect to phone or video hearing when a reason is provided', async () => {
      req.body = {reason: 'reason'};

      await postHandler(req as never, res as unknown as Response, next);

      expect(mockSaveDraftClaim).toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith(constructResponseUrlWithIdParams(claimId, DQ_PHONE_OR_VIDEO_HEARING_URL));
    });

    it('should call next when saving fails', async () => {
      const error = new Error('redis failure');
      mockSaveDraftClaim.mockRejectedValue(error);
      req.body = {reason: 'reason'};

      await postHandler(req as never, res as unknown as Response, next);

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  describe('unavailable days on re-render', () => {
    const claimWithUnavailableDates = (items: UnavailableDatePeriod[]): Claim => {
      const claim = buildClaim();
      claim.directionQuestionnaire = {
        hearing: {unavailableDatesForHearing: new UnavailableDates(items)},
      } as unknown as Claim['directionQuestionnaire'];
      return claim;
    };

    it('should show the submitting users number of unavailable days and not the number from the last page load', async () => {
      const daysOnPageLoad = 1;
      const claimOnPageLoad = claimWithUnavailableDates([
        {type: UnavailableDateType.SINGLE_DATE, from: new Date('2027-01-01')} as UnavailableDatePeriod,
      ]);

      const daysOnSubmit = 5; // 1–5 January inclusive
      const claimOnSubmit = claimWithUnavailableDates([
        {type: UnavailableDateType.LONGER_PERIOD, from: new Date('2027-01-01'), until: new Date('2027-01-05')} as UnavailableDatePeriod,
      ]);

      mockGetCaseData.mockResolvedValue(claimOnPageLoad);
      await getHandler(req as never, res as unknown as Response, next);
      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({days: daysOnPageLoad}));

      mockGetCaseData.mockResolvedValue(claimOnSubmit);
      res = createMockResponse();
      req.body = {};

      await postHandler(req as never, res as unknown as Response, next);

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({days: daysOnSubmit}));
    });
  });
});
