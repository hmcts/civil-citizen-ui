import {courtOrdersService, validateCourtOrders}
  from 'services/features/response/statementOfMeans/courtOrders/courtOrdersService';
import {getResponseClaimById, getResponseDraft, updateResponseDraft} from 'modules/draft-store/response/responseDraftStoreService';
import {StatementOfMeans} from 'models/statementOfMeans';
import {CourtOrders} from 'form/models/statementOfMeans/courtOrders/courtOrders';
import {CourtOrder} from 'form/models/statementOfMeans/courtOrders/courtOrder';
import {Claim} from 'models/claim';
import {GenericForm} from 'form/models/genericForm';
import {AppRequest} from 'models/AppRequest';
import {TestMessages} from '../../../../../../utils/errorMessageTestConstants';

jest.mock('modules/draft-store/response/responseDraftStoreService');

const mockGetResponseClaimById = getResponseClaimById as jest.Mock;
const mockGetResponseDraft = getResponseDraft as jest.Mock;
const mockUpdateResponseDraft = updateResponseDraft as jest.Mock;

const caseId = '1645882162449409';
const mockReq = {
  params: {id: caseId},
  session: {user: {id: 'user-1', accessToken: 'token'}},
} as unknown as AppRequest;

const mockDraftResult = (claim: Claim) => ({
  claimResponse: {id: 'draft-123', case_data: claim},
  rawResponse: {draftId: 'draft-123', payload: claim},
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '',
  expiresAt: '',
});

describe('Court Orders service', () => {
  describe('Serialisation', () => {
    it('should set declared to true when \'Yes\' option is selected', async () => {
      //Given
      const value = {
        declared: 'yes',
      };
      //When
      const courtOrders = courtOrdersService.buildCourtOrders(value);
      //Then
      expect(courtOrders.declared).toBe(true);
    });
    it('should set declared to false when \'No\' option is selected', async () => {
      //Given
      const value = {declared: 'no'};
      //When
      const courtOrders = courtOrdersService.buildCourtOrders(value);
      //Then
      expect(courtOrders.declared).toBe(false);
    });
    it('should set declared to undefined when no option is selected', async () => {
      //Given
      const value = {};
      //When
      const courtOrders = courtOrdersService.buildCourtOrders(value);
      //Then
      expect(courtOrders.declared).toBe(undefined);
    });
    it('should set courtOrders object to undefined when the form input value is undefined', async () => {
      //Given
      const courtOrders = courtOrdersService.buildCourtOrders(undefined);
      //Then
      expect(courtOrders).toBeUndefined();
    });
    it('should set rows attribute of courtOrders object to undefined when the rows unspecified in form', async () => {
      //Given
      const value = {
        declared: 'yes',
      };
      const courtOrders = courtOrdersService.buildCourtOrders(value);
      //Then
      expect(courtOrders.declared).toBe(true);
      expect(courtOrders.rows).toEqual([]);
    });
  });
  describe('Validation', () => {
    it('should raise any error if declared is unspecified', async () => {
      //Given
      const courtOrders = new CourtOrders(undefined);
      const form = new GenericForm(courtOrders);
      //When
      form.validateSync();
      //Then
      expect(form.getErrors().length).toBe(1);
      expect(form.errorFor('declared')).toBe('ERRORS.VALID_YES_NO_SELECTION');
      expect(form.errorFor('rows')).toBeUndefined();
      expect(form.errorFor('rows[0][claimNumber]')).toBeUndefined();
      expect(form.errorFor('rows[0][amount]')).toBeUndefined();
      expect(form.errorFor('rows[0][instalmentAmount]')).toBeUndefined();
    });
    it('should not raise any error if declared is false and rows unspecified', async () => {
      //Given
      const courtOrders = new CourtOrders(false, undefined);
      const form = new GenericForm(courtOrders);
      //When
      form.validateSync();
      //Then
      expect(form.getErrors().length).toBe(0);
    });
    it('should raise an error if declared true and rows are empty', async () => {
      //Given
      const courtOrders = new CourtOrders(true, []);
      const form = new GenericForm(courtOrders);
      //When
      form.validateSync();
      //Then
      expect(form.getErrors().length).toBe(1);
      expect(form.errorFor('declared')).toBeUndefined();
      expect(form.errorFor('rows')).toBe('ERRORS.VALID_ENTER_AT_LEAST_ONE_COURT_ORDER');
      expect(form.errorFor('rows[0][claimNumber]')).toBeUndefined();
      expect(form.errorFor('rows[0][amount]')).toBeUndefined();
      expect(form.errorFor('rows[0][instalmentAmount]')).toBeUndefined();
    });
    it('should raise an error if declared true and claim number is empty', async () => {
      //Given
      const rows = [
        new CourtOrder(120, 10, ''),
      ];
      const courtOrders = new CourtOrders(true, rows);
      const form = new GenericForm(courtOrders);
      //When
      form.validateSync();
      //Then
      expect(form.errorFor('declared')).toBeUndefined();
      expect(form.errorFor('rows')).toBeUndefined();
      expect(form.errorFor('rows[0][claimNumber]')).toBe('ERRORS.VALID_CLAIM_NUMBER');
      expect(form.errorFor('rows[0][amount]')).toBeUndefined();
      expect(form.errorFor('rows[0][instalmentAmount]')).toBeUndefined();
    });
    it('should raise an error if declared true and claim number contains non-alphanumeric characters', async () => {
      //Given
      const rows = [
        new CourtOrder(120, 10, 'ABC-123'),
      ];
      const courtOrders = new CourtOrders(true, rows);
      const form = new GenericForm(courtOrders);
      //When
      form.validateSync();
      //Then
      expect(form.errorFor('declared')).toBeUndefined();
      expect(form.errorFor('rows')).toBeUndefined();
      expect(form.errorFor('rows[0][claimNumber]')).toBe('ERRORS.VALID_CLAIM_NUMBER_ALPHANUMERIC');
      expect(form.errorFor('rows[0][amount]')).toBeUndefined();
      expect(form.errorFor('rows[0][instalmentAmount]')).toBeUndefined();
    });
    it('should raise an error if declared true and the amount is unspecified', async () => {
      //Given
      const rows = [
        new CourtOrder(undefined, 1, 'abc1'),
      ];
      const courtOrders = new CourtOrders(true, rows);
      const form = new GenericForm(courtOrders);
      //When
      form.validateSync();
      //Then
      expect(form.errorFor('declared')).toBeUndefined();
      expect(form.errorFor('rows')).toBeUndefined();
      expect(form.errorFor('rows[0][claimNumber]')).toBeUndefined();
      expect(form.errorFor('rows[0][amount]')).toBe('ERRORS.AMOUNT_REQUIRED');
      expect(form.errorFor('rows[0][instalmentAmount]')).toBeUndefined();
    });
    it('should raise an error if declared true and the amount is less than 1', async () => {
      //Given
      const rows = [
        new CourtOrder(.99, 1, 'abc1'),
      ];
      const courtOrders = new CourtOrders(true, rows);
      const form = new GenericForm(courtOrders);
      //When
      form.validateSync();
      //Then
      expect(form.errorFor('declared')).toBeUndefined();
      expect(form.errorFor('rows')).toBeUndefined();
      expect(form.errorFor('rows[0][claimNumber]')).toBeUndefined();
      expect(form.errorFor('rows[0][amount]')).toBe('ERRORS.AMOUNT_REQUIRED');
      expect(form.errorFor('rows[0][instalmentAmount]')).toBeUndefined();
    });
    it('should raise an error if declared true and the amount has more than 2 decimals', async () => {
      //Given
      const rows = [
        new CourtOrder(1.001, 1, 'abc1'),
      ];
      const courtOrders = new CourtOrders(true, rows);
      const form = new GenericForm(courtOrders);
      //When
      form.validateSync();
      //Then
      expect(form.errorFor('declared')).toBeUndefined();
      expect(form.errorFor('rows')).toBeUndefined();
      expect(form.errorFor('rows[0][claimNumber]')).toBeUndefined();
      expect(form.errorFor('rows[0][amount]')).toBe('ERRORS.VALID_TWO_DECIMAL_NUMBER');
      expect(form.errorFor('rows[0][instalmentAmount]')).toBeUndefined();
    });
    it('should raise an error if declared true and the instalment amount is unspecified', async () => {
      //Given
      const rows = [
        new CourtOrder(1, undefined, 'abc1'),
      ];
      const form = new GenericForm(new CourtOrders(true, rows));
      //When
      form.validateSync();
      //Then
      expect(form.errorFor('declared')).toBeUndefined();
      expect(form.errorFor('rows')).toBeUndefined();
      expect(form.errorFor('rows[0][claimNumber]')).toBeUndefined();
      expect(form.errorFor('rows[0][amount]')).toBeUndefined();
      expect(form.errorFor('rows[0][instalmentAmount]')).toBe('ERRORS.VALID_STRICTLY_POSITIVE_NUMBER');
    });
    it('should not raise an error if declared true and the instalment amount is 0', async () => {
      //Given
      const rows = [
        new CourtOrder(1, 0, 'abc1'),
      ];
      const courtOrders = new CourtOrders(true, rows);
      const form = new GenericForm(courtOrders);
      //When
      form.validateSync();
      //Then
      expect(form.errorFor('declared')).toBeUndefined();
      expect(form.errorFor('rows')).toBeUndefined();
      expect(form.errorFor('rows[0][claimNumber]')).toBeUndefined();
      expect(form.errorFor('rows[0][amount]')).toBeUndefined();
      expect(form.errorFor('rows[0][instalmentAmount]')).toBeUndefined();
    });
    it('should raise an error if declared true and the instalment amount has more than 2 decimals', async () => {
      //Given
      const rows = [
        new CourtOrder(1, 0.001, 'abc1'),
      ];
      const courtOrders = new CourtOrders(true, rows);
      const form = new GenericForm(courtOrders);
      //When
      form.validateSync();
      //Then
      expect(form.errorFor('declared')).toBeUndefined();
      expect(form.errorFor('rows')).toBeUndefined();
      expect(form.errorFor('rows[0][claimNumber]')).toBeUndefined();
      expect(form.errorFor('rows[0][amount]')).toBeUndefined();
      expect(form.errorFor('rows[0][instalmentAmount]')).toBe('ERRORS.VALID_TWO_DECIMAL_NUMBER');
    });
    it('should raise an error if declared true and none of the total and instalment amounts aren\'t specified', async () => {
      //Given
      const form = new GenericForm(new CourtOrders(true, [new CourtOrder(undefined, undefined, 'abc1')]));
      //When
      form.validateSync();
      //Then
      expect(form.errorFor('declared')).toBeUndefined();
      expect(form.errorFor('rows')).toBeUndefined();
      expect(form.errorFor('rows[0][claimNumber]')).toBeUndefined();
      expect(form.errorFor('rows[0][amount]')).toBe('ERRORS.AMOUNT_REQUIRED');
      expect(form.errorFor('rows[0][instalmentAmount]')).toBe('ERRORS.VALID_STRICTLY_POSITIVE_NUMBER');
    });
  });
  describe('Remove Empty Court Orders', () => {

    it('should remove empty court orders form submitted form', async () => {
      //Given
      const courtOrder: CourtOrder = new CourtOrder(120, 10, 'abc1');
      const emptyCourtOrder: CourtOrder = new CourtOrder(undefined, undefined, undefined);
      const rows = [
        emptyCourtOrder,
        courtOrder,
        emptyCourtOrder,
      ];
      const courtOrders = new CourtOrders(true, rows);
      //When
      courtOrdersService.removeEmptyCourtOrders(courtOrders);
      //Then
      expect(courtOrders.rows.length).toBe(1);
      expect(courtOrders.rows[0].claimNumber).toBe('abc1');
      expect(courtOrders.rows[0].amount).toBe(120);
      expect(courtOrders.rows[0].instalmentAmount).toBe(10);
    });
  });
  describe('Get Court Orders', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should return empty court orders when none are set', async () => {
      mockGetResponseClaimById.mockResolvedValue(new Claim());

      const courtOrders = await courtOrdersService.getCourtOrders(mockReq);

      expect(courtOrders).toEqual(new CourtOrders());
      expect(mockGetResponseClaimById).toHaveBeenCalledWith(mockReq, caseId);
    });

    it('should return court orders from response draft if present', async () => {
      mockGetResponseClaimById.mockResolvedValue(createClaimWithCourtOrders());

      const courtOrders = await courtOrdersService.getCourtOrders(mockReq);

      expect(courtOrders.declared).toBe(true);
      expect(courtOrders.rows).toEqual([]);
    });
  });

  describe('Save Court Orders', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should throw when no response draft is found', async () => {
      mockGetResponseDraft.mockResolvedValue(null);

      await expect(courtOrdersService.saveCourtOrders(mockReq, new CourtOrders(true, [])))
        .rejects.toThrow('[courtOrdersService] no response draft found');
      expect(mockUpdateResponseDraft).not.toHaveBeenCalled();
    });

    it('should save court orders onto the response draft', async () => {
      mockGetResponseDraft.mockResolvedValue(mockDraftResult(new Claim()));
      mockUpdateResponseDraft.mockResolvedValue({});
      const courtOrders = new CourtOrders(true, [new CourtOrder(120, 10, 'abc1')]);

      await courtOrdersService.saveCourtOrders(mockReq, courtOrders);

      expect(mockUpdateResponseDraft).toHaveBeenCalledWith(
        mockReq,
        caseId,
        expect.objectContaining({
          statementOfMeans: expect.objectContaining({
            courtOrders: expect.objectContaining({declared: true}),
          }),
          draftClaimCreatedAt: new Date('2026-01-01T00:00:00.000Z'),
        }),
        'draft-123',
      );
    });
  });

  describe('Exception Handling', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should throw when getResponseClaimById fails', async () => {
      mockGetResponseClaimById.mockRejectedValue(new Error(TestMessages.REDIS_FAILURE));

      await expect(courtOrdersService.getCourtOrders(mockReq)).rejects.toThrow(TestMessages.REDIS_FAILURE);
    });

    it('should throw when updateResponseDraft fails', async () => {
      mockGetResponseDraft.mockResolvedValue(mockDraftResult(new Claim()));
      mockUpdateResponseDraft.mockRejectedValue(new Error(TestMessages.REDIS_FAILURE));

      await expect(courtOrdersService.saveCourtOrders(mockReq, new CourtOrders()))
        .rejects.toThrow(TestMessages.REDIS_FAILURE);
    });
  });
});

describe('validateCourtOrders', () => {
  it('should return no errors when court orders are not stored', () => {
    expect(validateCourtOrders(undefined)).toEqual([]);
  });

  it('should return no errors when court orders are not declared', () => {
    expect(validateCourtOrders(new CourtOrders(false, []))).toEqual([]);
  });

  it('should return no errors when stored claim numbers are alphanumeric', () => {
    const storedCourtOrders = {declared: true, rows: [{amount: 120, instalmentAmount: 10, claimNumber: 'H0QZ1234'}]};

    expect(validateCourtOrders(storedCourtOrders as CourtOrders)).toEqual([]);
  });

  it('should return a claim number error for a stored draft with a non-alphanumeric claim number', () => {
    const storedCourtOrders = {declared: true, rows: [{amount: 120, instalmentAmount: 10, claimNumber: 'H0QZ/1234'}]};

    const errors = validateCourtOrders(storedCourtOrders as CourtOrders);

    expect(errors.map(error => error.property)).toEqual(['rows[0][claimNumber]']);
    expect(Object.values(errors[0].constraints)).toEqual(['ERRORS.VALID_CLAIM_NUMBER_ALPHANUMERIC']);
  });

  it('should return one error per invalid court order row', () => {
    const storedCourtOrders = {declared: true, rows: [
      {amount: 120, instalmentAmount: 10, claimNumber: 'ABC 1234'},
      {amount: 50, instalmentAmount: 5, claimNumber: 'ABC1234'},
      {amount: 80, instalmentAmount: 8, claimNumber: '12-3456'},
    ]};

    const errors = validateCourtOrders(storedCourtOrders as CourtOrders);

    expect(errors.map(error => error.property)).toEqual(['rows[0][claimNumber]', 'rows[2][claimNumber]']);
  });
});

function createClaimWithCourtOrders(): Claim {
  const claim = new Claim();
  const statementOfMeans = new StatementOfMeans();
  statementOfMeans.courtOrders = new CourtOrders(true, []);
  claim.statementOfMeans = statementOfMeans;
  return claim;
}
