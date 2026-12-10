import {Claim} from 'models/claim';
import {CaseState} from 'form/models/claimDetails';
import config from 'config';
import {DocumentType} from 'models/document/documentType';
import {isReviewClosed} from 'services/features/caseProgression/requestForReconsideration/reviewOrder';

describe('review deadline', () => {
  afterEach(() => jest.restoreAllMocks());

  it('applies the configured state rule before the deadline', () => {
    const claim = Object.assign(new Claim(), {ccdState: CaseState.HEARING_READINESS});
    expect(isReviewClosed(claim)).toBe(true);
    jest.spyOn(Object.getPrototypeOf(config), 'get').mockReturnValueOnce(['*']);
    expect(isReviewClosed(claim)).toBe(false);
  });

  it('uses the explicit CCD date even when a later SDO is present', () => {
    const claim = {caseProgression: {requestForReconsiderationDeadline: new Date('2026-12-01T16:00:00Z')},
      systemGeneratedCaseDocuments: [{value: {documentType: DocumentType.SDO_ORDER, createdDatetime: '2026-12-02T16:00:00'}}]} as unknown as Claim;
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-02T16:00:00Z'));
    expect(isReviewClosed(claim)).toBe(true);
  });

  it('keeps the review open when no SDO has a usable creation date', () => {
    const claim = {systemGeneratedCaseDocuments: [
      null, {value: null},
      {value: {documentType: DocumentType.SDO_ORDER}}, {value: {documentType: DocumentType.SDO_ORDER, createdDatetime: 'invalid'}},
      {value: {documentType: DocumentType.HEARING_NOTICE, createdDatetime: '2025-12-01T16:00:00'}},
    ]} as unknown as Claim;
    expect(isReviewClosed(claim)).toBe(false);
  });

  it.each([
    ['2026-07-15T16:00:00', '2026-07-15T15:00:00Z'],
    ['2026-11-27T16:00:00', '2026-11-27T16:00:00Z'],
    ['2026-07-15T16:00:00Z', '2026-07-15T16:00:00Z'],
  ])('allows submission through the CCD deadline %s', (deadline, instant) => {
    const claim = {caseProgression: {requestForReconsiderationDeadline: deadline}} as unknown as Claim;
    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.parse(instant));
    expect(isReviewClosed(claim)).toBe(false);
    now.mockReturnValue(Date.parse(instant) + 1);
    expect(isReviewClosed(claim)).toBe(true);
  });

  it('uses seven London calendar days from the latest SDO across the clock change', () => {
    const claim = {systemGeneratedCaseDocuments: [
      {value: {documentType: DocumentType.SDO_ORDER, createdDatetime: '2026-03-25T16:00:00'}},
      {value: {documentType: DocumentType.SDO_ORDER, createdDatetime: '2026-03-01T16:00:00'}},
    ]} as unknown as Claim;
    const cutoff = Date.parse('2026-04-01T15:00:00Z');
    const now = jest.spyOn(Date, 'now').mockReturnValue(cutoff);
    expect(isReviewClosed(claim)).toBe(false);
    now.mockReturnValue(cutoff + 1);
    expect(isReviewClosed(claim)).toBe(true);
  });
});
