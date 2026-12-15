import {Claim} from 'models/claim';
import {ClaimBilingualLanguagePreference} from 'models/claimBilingualLanguagePreference';
import {DocumentType} from 'models/document/documentType';
import {CaseProgression} from 'models/caseProgression/caseProgression';
import {CaseState} from 'form/models/claimDetails';
import {
  identifyOrderDocumentKind,
  isFinalOrderPendingRelease,
  resolveLanguageVariantForOrderNotification,
  resolveOrderDocumentId,
} from 'services/features/dashboard/bilingualOrderDocumentService';

const doc = (type: DocumentType, binaryUrl: string) => ({
  id: '1',
  value: {
    documentType: type,
    documentLink: {document_binary_url: binaryUrl, document_url: 'u', document_filename: 'f.pdf'},
  },
});

describe('resolveOrderDocumentId (OCCC-827)', () => {
  it('returns English SDO for English claimant', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    claim.systemGeneratedCaseDocuments = [
      doc(DocumentType.SDO_ORDER, 'http://dm/documents/en-sdo/binary') as any,
      doc(DocumentType.SDO_TRANSLATED_DOCUMENT, 'http://dm/documents/cy-sdo/binary') as any,
    ];

    expect(resolveOrderDocumentId(claim, true, 'SDO')).toBe('en-sdo');
  });

  it('returns Welsh SDO for Welsh claimant', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH;
    claim.systemGeneratedCaseDocuments = [
      doc(DocumentType.SDO_ORDER, 'http://dm/documents/en-sdo/binary') as any,
      doc(DocumentType.SDO_TRANSLATED_DOCUMENT, 'http://dm/documents/cy-sdo/binary') as any,
    ];

    expect(resolveOrderDocumentId(claim, true, 'SDO')).toBe('cy-sdo');
  });

  it('returns bilingual SDO for BOTH preference', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH_AND_ENGLISH;
    claim.systemGeneratedCaseDocuments = [
      doc(DocumentType.SDO_ORDER, 'http://dm/documents/en-sdo/binary') as any,
      doc(DocumentType.SDO_TRANSLATED_DOCUMENT, 'http://dm/documents/cy-sdo/binary') as any,
      doc(DocumentType.SDO_BILINGUAL_DOCUMENT, 'http://dm/documents/bi-sdo/binary') as any,
    ];

    expect(resolveOrderDocumentId(claim, true, 'SDO')).toBe('bi-sdo');
  });

  it('returns undefined for Welsh claimant when translated SDO missing', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH;
    claim.systemGeneratedCaseDocuments = [
      doc(DocumentType.SDO_ORDER, 'http://dm/documents/en-sdo/binary') as any,
    ];

    expect(resolveOrderDocumentId(claim, true, 'SDO')).toBeUndefined();
  });

  it('returns bilingual final order for BOTH defendant', () => {
    const claim = new Claim();
    claim.respondent1LiPResponse = {respondent1ResponseLanguage: 'BOTH'} as any;
    claim.caseProgression = new CaseProgression();
    claim.caseProgression.finalOrderDocumentCollection = [
      doc(DocumentType.JUDGE_FINAL_ORDER, 'http://dm/documents/en-order/binary') as any,
      doc(DocumentType.FINAL_ORDER_TRANSLATED_DOCUMENT, 'http://dm/documents/cy-order/binary') as any,
      doc(DocumentType.FINAL_ORDER_BILINGUAL_DOCUMENT, 'http://dm/documents/bi-order/binary') as any,
    ];

    expect(resolveOrderDocumentId(claim, false, 'FINAL_ORDER')).toBe('bi-order');
  });

  it('ignores Welsh preference when welshEnabled is false', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH;
    claim.systemGeneratedCaseDocuments = [
      doc(DocumentType.SDO_ORDER, 'http://dm/documents/en-sdo/binary') as any,
      doc(DocumentType.SDO_TRANSLATED_DOCUMENT, 'http://dm/documents/cy-sdo/binary') as any,
    ];

    expect(resolveOrderDocumentId(claim, true, 'SDO', false)).toBe('en-sdo');
  });

  it('identifyOrderDocumentKind recognises SDO and final order refs', () => {
    const claim = new Claim();
    claim.systemGeneratedCaseDocuments = [
      doc(DocumentType.SDO_ORDER, 'http://dm/documents/en-sdo/binary') as any,
    ];
    claim.caseProgression = new CaseProgression();
    claim.caseProgression.finalOrderDocumentCollection = [
      doc(DocumentType.JUDGE_FINAL_ORDER, 'http://dm/documents/en-order/binary') as any,
    ];

    expect(identifyOrderDocumentKind(claim, 'en-sdo')).toBe('SDO');
    expect(identifyOrderDocumentKind(claim, 'http://dm/documents/en-order/binary')).toBe('FINAL_ORDER');
    expect(identifyOrderDocumentKind(claim, 'awaiting-translation')).toBeUndefined();
  });

  it('resolveLanguageVariantForOrderNotification keeps SDO identity when a final order also exists', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    claim.systemGeneratedCaseDocuments = [
      doc(DocumentType.SDO_ORDER, 'http://dm/documents/en-sdo/binary') as any,
    ];
    claim.caseProgression = new CaseProgression();
    claim.caseProgression.finalOrderDocumentCollection = [
      doc(DocumentType.JUDGE_FINAL_ORDER, 'http://dm/documents/en-order/binary') as any,
    ];

    expect(resolveLanguageVariantForOrderNotification(claim, true, 'en-sdo')).toBe('en-sdo');
  });

  it('resolveLanguageVariantForOrderNotification returns Welsh SDO for an SDO notification', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH;
    claim.systemGeneratedCaseDocuments = [
      doc(DocumentType.SDO_ORDER, 'http://dm/documents/en-sdo/binary') as any,
      doc(DocumentType.SDO_TRANSLATED_DOCUMENT, 'http://dm/documents/cy-sdo/binary') as any,
    ];
    claim.caseProgression = new CaseProgression();
    claim.caseProgression.finalOrderDocumentCollection = [
      doc(DocumentType.JUDGE_FINAL_ORDER, 'http://dm/documents/en-order/binary') as any,
    ];

    expect(resolveLanguageVariantForOrderNotification(
      claim,
      true,
      'http://dm/documents/en-sdo/binary',
    )).toBe('cy-sdo');
  });

  it('resolveLanguageVariantForOrderNotification does not open SDO when final-order translation is missing', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH;
    claim.systemGeneratedCaseDocuments = [
      doc(DocumentType.SDO_ORDER, 'http://dm/documents/en-sdo/binary') as any,
      doc(DocumentType.SDO_TRANSLATED_DOCUMENT, 'http://dm/documents/cy-sdo/binary') as any,
    ];
    claim.caseProgression = new CaseProgression();
    claim.caseProgression.finalOrderDocumentCollection = [
      doc(DocumentType.JUDGE_FINAL_ORDER, 'http://dm/documents/en-order/binary') as any,
    ];

    expect(resolveLanguageVariantForOrderNotification(claim, true, 'en-order')).toBeUndefined();
  });

  it('resolveLanguageVariantForOrderNotification falls back to a live final order when the notification has no document id yet', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    claim.systemGeneratedCaseDocuments = [
      doc(DocumentType.SDO_ORDER, 'http://dm/documents/en-sdo/binary') as any,
    ];
    claim.caseProgression = new CaseProgression();
    claim.caseProgression.finalOrderDocumentCollection = [
      doc(DocumentType.JUDGE_FINAL_ORDER, 'http://dm/documents/en-order/binary') as any,
    ];

    expect(resolveLanguageVariantForOrderNotification(claim, true, 'awaiting-translation')).toBe('en-order');
    expect(resolveLanguageVariantForOrderNotification(claim, true, undefined)).toBe('en-order');
  });

  it('resolveLanguageVariantForOrderNotification falls back to a live SDO when no final order exists', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    claim.systemGeneratedCaseDocuments = [
      doc(DocumentType.SDO_ORDER, 'http://dm/documents/en-sdo/binary') as any,
    ];

    expect(resolveLanguageVariantForOrderNotification(claim, true, 'awaiting-translation')).toBe('en-sdo');
  });

  it('resolveLanguageVariantForOrderNotification does not open SDO when English final order awaits Welsh translation', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH;
    claim.systemGeneratedCaseDocuments = [
      doc(DocumentType.SDO_ORDER, 'http://dm/documents/en-sdo/binary') as any,
      doc(DocumentType.SDO_TRANSLATED_DOCUMENT, 'http://dm/documents/cy-sdo/binary') as any,
    ];
    claim.caseProgression = new CaseProgression();
    claim.caseProgression.finalOrderDocumentCollection = [
      doc(DocumentType.JUDGE_FINAL_ORDER, 'http://dm/documents/en-order/binary') as any,
    ];

    expect(resolveLanguageVariantForOrderNotification(claim, true, 'awaiting-translation')).toBeUndefined();
    expect(resolveLanguageVariantForOrderNotification(claim, true, undefined)).toBeUndefined();
  });

  it('does not open SDO when final order is held in preTranslationDocuments pending bilingual release', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    claim.respondent1LiPResponse = {respondent1ResponseLanguage: 'BOTH'} as any;
    claim.systemGeneratedCaseDocuments = [
      doc(DocumentType.SDO_ORDER, 'http://dm/documents/en-sdo/binary') as any,
      doc(DocumentType.SDO_TRANSLATED_DOCUMENT, 'http://dm/documents/cy-sdo/binary') as any,
      doc(DocumentType.SDO_BILINGUAL_DOCUMENT, 'http://dm/documents/bi-sdo/binary') as any,
    ];
    // EN FO is held until translation upload — not yet in finalOrderDocumentCollection.
    claim.preTranslationDocuments = [
      doc(DocumentType.JUDGE_FINAL_ORDER, 'http://dm/documents/en-order-held/binary') as any,
    ] as any;

    // Defendant BOTH: must await bilingual FO, not open the stitched SDO.
    expect(resolveLanguageVariantForOrderNotification(claim, false, 'awaiting-translation')).toBeUndefined();
    // English claimant: FO not released yet — do not fall through to SDO either.
    expect(resolveLanguageVariantForOrderNotification(claim, true, 'awaiting-translation')).toBeUndefined();
  });

  it('does not open SDO when final orders are issued but no final order is visible for a bilingual party', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    claim.respondent1LiPResponse = {respondent1ResponseLanguage: 'BOTH'} as any;
    claim.ccdState = CaseState.All_FINAL_ORDERS_ISSUED;
    claim.systemGeneratedCaseDocuments = [
      doc(DocumentType.SDO_ORDER, 'http://dm/documents/en-sdo/binary') as any,
    ];

    expect(isFinalOrderPendingRelease(claim, true)).toBe(true);
    expect(resolveLanguageVariantForOrderNotification(claim, true, 'awaiting-translation')).toBeUndefined();
    expect(resolveLanguageVariantForOrderNotification(claim, false, 'awaiting-translation')).toBeUndefined();
  });

  it('isFinalOrderPendingRelease is false when Welsh is disabled or no final order is pending', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    claim.preTranslationDocuments = [
      doc(DocumentType.JUDGE_FINAL_ORDER, 'http://dm/documents/en-order-held/binary') as any,
    ] as any;

    expect(isFinalOrderPendingRelease(claim, true)).toBe(true);
    expect(isFinalOrderPendingRelease(claim, false)).toBe(false);
    expect(isFinalOrderPendingRelease(new Claim(), true)).toBe(false);
  });

  it('returns bilingual hearing notice for BOTH preference', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH_AND_ENGLISH;
    claim.caseProgressionHearing = {
      hearingDocuments: [
        doc(DocumentType.HEARING_FORM, 'http://dm/documents/en-hearing/binary') as any,
        doc(DocumentType.HEARING_NOTICE_BILINGUAL_DOCUMENT, 'http://dm/documents/bi-hearing/binary') as any,
      ],
      hearingDocumentsWelsh: [
        doc(DocumentType.TRANSLATED_HEARING_NOTICE, 'http://dm/documents/cy-hearing/binary') as any,
      ],
    } as any;

    expect(resolveOrderDocumentId(claim, true, 'HEARING_NOTICE')).toBe('bi-hearing');
  });

  it('returns Welsh hearing notice for Welsh preference', () => {
    const claim = new Claim();
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH;
    claim.caseProgressionHearing = {
      hearingDocuments: [
        doc(DocumentType.HEARING_FORM, 'http://dm/documents/en-hearing/binary') as any,
      ],
      hearingDocumentsWelsh: [
        doc(DocumentType.TRANSLATED_HEARING_NOTICE, 'http://dm/documents/cy-hearing/binary') as any,
      ],
    } as any;

    expect(resolveOrderDocumentId(claim, true, 'HEARING_NOTICE')).toBe('cy-hearing');
  });
});
