import {Response} from 'express';
import notificationRedirectController from 'routes/features/dashboard/notificationRedirectController';
import {
  BUNDLES_URL,
  CASE_DOCUMENT_VIEW_URL,
  DASHBOARD_CLAIMANT_URL,
  DASHBOARD_NOTIFICATION_REDIRECT,
  DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT,
  DEFENDANT_SUMMARY_URL,
  QM_VIEW_QUERY_URL,
  VIEW_ORDERS_AND_NOTICES_URL,
} from 'routes/urls';
import {CivilServiceClient} from 'client/civilServiceClient';
import {generateRedisKey, saveDraftClaim} from 'modules/draft-store/draftStoreService';
import {getRedirectUrl} from 'services/features/caseProgression/hearingFee/applyHelpFeeSelectionService';
import {Claim, PreTranslationDocumentType} from 'models/claim';
import {CaseRole} from 'form/models/caseRoles';
import {CaseState} from 'form/models/claimDetails';
import {CaseProgressionHearing} from 'models/caseProgression/caseProgressionHearing';
import {DocumentType} from 'models/document/documentType';
import {ClaimBilingualLanguagePreference} from 'models/claimBilingualLanguagePreference';
import {AppRequest} from 'models/AppRequest';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {createMockResponse, createMockSession, getRouteHandler} from '../../../../utils/getRouteHandler';

jest.mock('client/civilServiceClient', () => {
  const methods = {
    retrieveClaimDetails: jest.fn(),
    recordClick: jest.fn(),
  };
  return {CivilServiceClient: jest.fn(() => methods)};
});
jest.mock('modules/draft-store/draftStoreService', () => ({
  generateRedisKey: jest.fn(),
  saveDraftClaim: jest.fn(),
}));
jest.mock('services/features/caseProgression/hearingFee/applyHelpFeeSelectionService', () => ({
  getRedirectUrl: jest.fn(),
}));
jest.mock('app/auth/launchdarkly/launchDarklyClient', () => ({
  isWelshEnabledForMainCase: jest.fn().mockResolvedValue(false),
}));

import {isWelshEnabledForMainCase} from 'app/auth/launchdarkly/launchDarklyClient';

const civilServiceMethods = new CivilServiceClient('http://localhost') as unknown as {
  retrieveClaimDetails: jest.Mock;
  recordClick: jest.Mock;
};

const claimId = '123';
const notificationId = '321';
const paymentUrl = 'https://card.payments.service.gov.uk/secure/7b0716b2-40c4-413e-b62e-72c599c91960';
const englishDocumentUrl = 'http://dm-store:8080/documents/456/binary';
const welshDocumentUrl = 'http://dm-store:8080/documents/ab5417ae-0004-4765-9b92-4c4680d7680e/binary';

const buildClaim = (caseRole: CaseRole = CaseRole.DEFENDANT): Claim => {
  const claim = new Claim();
  claim.id = claimId;
  claim.caseRole = caseRole;
  return claim;
};

const hearingWithDocuments = (englishUrl?: string, welshUrl?: string): CaseProgressionHearing => ({
  hearingDocuments: englishUrl === undefined
    ? undefined
    : [{value: {
      documentType: DocumentType.HEARING_FORM,
      documentLink: {document_binary_url: englishUrl},
    }}],
  hearingDocumentsWelsh: welshUrl
    ? [{value: {
      documentType: DocumentType.TRANSLATED_HEARING_NOTICE,
      documentLink: {document_binary_url: welshUrl},
    }}]
    : undefined,
} as unknown as CaseProgressionHearing);

const invoke = async (
  path: string,
  params: Record<string, string>,
  query: Record<string, string> = {},
) => {
  const res = createMockResponse();
  const next = jest.fn();
  await getRouteHandler(notificationRedirectController, 'get', path)(
    {
      params,
      query,
      cookies: {},
      body: {},
      session: createMockSession({user: {id: 'user-1'}}),
    } as unknown as AppRequest,
    res as unknown as Response,
    next,
  );
  return {res, next};
};

const reconsiderationDocument = (documentId: string, documentType: DocumentType, createdDatetime: string) => ({
  id: `collection-${documentId}`,
  value: {
    createdBy: 'Civil',
    documentLink: {
      document_url: `http://dm-store:8080/documents/${documentId}`,
      document_filename: `${documentId}.pdf`,
      document_binary_url: `http://dm-store:8080/documents/${documentId}/binary`,
    },
    documentName: `${documentId}.pdf`,
    documentSize: 100,
    documentType,
    createdDatetime: new Date(createdDatetime),
  },
});

const redirectParams = (locationName: string): Record<string, string> => ({
  id: claimId,
  locationName,
  notificationId,
});

describe('Notification redirect controller', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    civilServiceMethods.recordClick.mockResolvedValue(undefined);
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(buildClaim());
    (generateRedisKey as jest.Mock).mockReturnValue('redis-key');
    (saveDraftClaim as jest.Mock).mockResolvedValue(undefined);
    (getRedirectUrl as jest.Mock).mockResolvedValue(paymentUrl);
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(false);
  });

  it('should redirect an orders and notices notification and record the click', async () => {
    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_ORDERS_AND_NOTICES'));

    expect(civilServiceMethods.recordClick).toHaveBeenCalledWith(notificationId, expect.anything());
    expect(res.redirect).toHaveBeenCalledWith(VIEW_ORDERS_AND_NOTICES_URL.replace(':id', claimId));
  });

  it('should redirect a bundle notification to the bundles page', async () => {
    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_BUNDLE'));

    expect(res.redirect).toHaveBeenCalledWith(BUNDLES_URL.replace(':id', claimId));
  });

  it('should redirect a query notification to the messages page', async () => {
    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('QM_VIEW_MESSAGES_URL_CLICK'));

    expect(res.redirect).toHaveBeenCalledWith(QM_VIEW_QUERY_URL.replace(':id', claimId));
  });

  it('should save the claim and redirect to the hearing fee payment url', async () => {
    const claim = buildClaim();
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('PAY_HEARING_FEE_URL'));

    expect(saveDraftClaim).toHaveBeenCalledWith('redis-key', claim, true, 'user-1');
    expect(getRedirectUrl).toHaveBeenCalledWith(claimId, expect.anything(), expect.anything());
    expect(res.redirect).toHaveBeenCalledWith(paymentUrl);
  });

  it('should redirect a final order to the document named on the claim', async () => {
    const claim = buildClaim();
    claim.id = '999';
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_FINAL_ORDER'),
      documentId: '1234',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      CASE_DOCUMENT_VIEW_URL.replace(':id', '999').replace(':documentId', '1234'),
    );
  });

  it('should show document-not-available for an English party when OrderMade has no document yet', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_FINAL_ORDER'),
      documentId: 'awaiting-translation',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL)}?errorDocumentNotAvailable`,
    );
  });

  it('should open a final order that appeared after an awaiting-translation OrderMade link was baked', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    claim.caseProgression = {
      finalOrderDocumentCollection: [{
        id: '2',
        value: {
          documentType: DocumentType.JUDGE_FINAL_ORDER,
          documentLink: {
            document_binary_url: 'http://dm/documents/en-final-order/binary',
            document_url: 'u',
            document_filename: 'fo.pdf',
          },
        },
      }],
    } as any;
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_FINAL_ORDER'),
      documentId: 'awaiting-translation',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId', 'en-final-order'),
    );
  });

  it('should open an SDO that appeared after an awaiting-translation order link was baked when no final order exists', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    claim.systemGeneratedCaseDocuments = [{
      id: '1',
      value: {
        documentType: DocumentType.SDO_ORDER,
        documentLink: {
          document_binary_url: 'http://dm/documents/en-sdo-live/binary',
          document_url: 'u',
          document_filename: 'sdo.pdf',
        },
      },
    }] as any;
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_FINAL_ORDER'),
      documentId: 'awaiting-translation',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId', 'en-sdo-live'),
    );
  });

  it('should show awaiting-translation for a Welsh party when OrderMade has no document yet', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH;
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_FINAL_ORDER'),
      documentId: 'awaiting-translation',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL)}?errorAwaitingTranslation`,
    );
  });

  it('should open the SDO language variant for an SDO notification even when a final order exists', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    claim.systemGeneratedCaseDocuments = [{
      id: '1',
      value: {
        documentType: DocumentType.SDO_ORDER,
        documentLink: {
          document_binary_url: 'http://dm/documents/en-sdo-after-upload/binary',
          document_url: 'u',
          document_filename: 'sdo.pdf',
        },
      },
    }] as any;
    claim.caseProgression = {
      finalOrderDocumentCollection: [{
        id: '2',
        value: {
          documentType: DocumentType.JUDGE_FINAL_ORDER,
          documentLink: {
            document_binary_url: 'http://dm/documents/en-final-order/binary',
            document_url: 'u',
            document_filename: 'fo.pdf',
          },
        },
      }],
    } as any;
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_FINAL_ORDER'),
      documentId: 'en-sdo-after-upload',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId', 'en-sdo-after-upload'),
    );
  });

  it('should show awaiting-translation for a Welsh final-order notification even when a translated SDO exists', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH;
    claim.systemGeneratedCaseDocuments = [{
      id: '1',
      value: {
        documentType: DocumentType.SDO_TRANSLATED_DOCUMENT,
        documentLink: {
          document_binary_url: 'http://dm/documents/cy-sdo/binary',
          document_url: 'u',
          document_filename: 'sdo-cy.pdf',
        },
      },
    }] as any;
    claim.caseProgression = {
      finalOrderDocumentCollection: [{
        id: '2',
        value: {
          documentType: DocumentType.JUDGE_FINAL_ORDER,
          documentLink: {
            document_binary_url: 'http://dm/documents/en-final-order/binary',
            document_url: 'u',
            document_filename: 'fo.pdf',
          },
        },
      }],
    } as any;
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_FINAL_ORDER'),
      documentId: 'en-final-order',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL)}?errorAwaitingTranslation`,
    );
  });

  it('should show awaiting-translation for Welsh awaiting-translation OrderMade when English FO exists and only SDO is translated', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH;
    claim.systemGeneratedCaseDocuments = [{
      id: '1',
      value: {
        documentType: DocumentType.SDO_TRANSLATED_DOCUMENT,
        documentLink: {
          document_binary_url: 'http://dm/documents/cy-sdo/binary',
          document_url: 'u',
          document_filename: 'sdo-cy.pdf',
        },
      },
    }] as any;
    claim.caseProgression = {
      finalOrderDocumentCollection: [{
        id: '2',
        value: {
          documentType: DocumentType.JUDGE_FINAL_ORDER,
          documentLink: {
            document_binary_url: 'http://dm/documents/en-final-order/binary',
            document_url: 'u',
            document_filename: 'fo.pdf',
          },
        },
      }],
    } as any;
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_FINAL_ORDER'),
      documentId: 'awaiting-translation',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL)}?errorAwaitingTranslation`,
    );
  });

  it('should not open SDO for BOTH defendant when final order is held in preTranslationDocuments', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.DEFENDANT);
    claim.respondent1LiPResponse = {respondent1ResponseLanguage: 'BOTH'} as any;
    claim.systemGeneratedCaseDocuments = [{
      id: '1',
      value: {
        documentType: DocumentType.SDO_BILINGUAL_DOCUMENT,
        documentLink: {
          document_binary_url: 'http://dm/documents/bi-sdo/binary',
          document_url: 'u',
          document_filename: 'sdo-bi.pdf',
        },
      },
    }] as any;
    claim.preTranslationDocuments = [{
      id: '2',
      value: {
        documentType: DocumentType.JUDGE_FINAL_ORDER,
        documentLink: {
          document_binary_url: 'http://dm/documents/en-final-order-held/binary',
          document_url: 'u',
          document_filename: 'fo.pdf',
        },
      },
    }] as any;
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_FINAL_ORDER'),
      documentId: 'awaiting-translation',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DEFENDANT_SUMMARY_URL)}?errorAwaitingTranslation`,
    );
  });

  it('should not open SDO for English claimant when final orders are issued but no final order is visible yet (bilingual defendant)', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    claim.respondent1LiPResponse = {respondent1ResponseLanguage: 'BOTH'} as any;
    claim.ccdState = CaseState.All_FINAL_ORDERS_ISSUED;
    claim.systemGeneratedCaseDocuments = [{
      id: '1',
      value: {
        documentType: DocumentType.SDO_ORDER,
        documentLink: {
          document_binary_url: 'http://dm/documents/en-sdo/binary',
          document_url: 'u',
          document_filename: 'sdo.pdf',
        },
      },
    }] as any;
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_FINAL_ORDER'),
      documentId: 'awaiting-translation',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL)}?errorAwaitingTranslation`,
    );
  });

  it('should show the being-translated message for English claimant when final order is held for bilingual translation', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    claim.systemGeneratedCaseDocuments = [{
      id: '1',
      value: {
        documentType: DocumentType.SDO_ORDER,
        documentLink: {
          document_binary_url: 'http://dm/documents/en-sdo/binary',
          document_url: 'u',
          document_filename: 'sdo.pdf',
        },
      },
    }] as any;
    claim.preTranslationDocuments = [{
      id: '2',
      value: {
        documentType: DocumentType.JUDGE_FINAL_ORDER,
        documentLink: {
          document_binary_url: 'http://dm/documents/en-final-order-held/binary',
          document_url: 'u',
          document_filename: 'fo.pdf',
        },
      },
    }] as any;
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_FINAL_ORDER'),
      documentId: 'awaiting-translation',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL)}?errorAwaitingTranslation`,
    );
  });

  it('should redirect an awaiting-translation final order to the latest system document if available', async () => {
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.systemGeneratedCaseDocuments = [{
      id: '1',
      value: {
        createdBy: 'Civil',
        documentLink: {
          document_url: 'http://dm-store:8080/documents/sdo-doc',
          document_filename: 'sdo.pdf',
          document_binary_url: 'http://dm-store:8080/documents/sdo-doc/binary',
        },
        documentName: 'sdo.pdf',
        documentSize: 100,
        documentType: DocumentType.SDO_ORDER,
        createdDatetime: new Date('2022-06-21'),
      },
    }];
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_FINAL_ORDER'),
      documentId: 'awaiting-translation',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId', 'sdo-doc'),
    );
  });

  it('should redirect a hearing notice to the English document', async () => {
    const claim = buildClaim();
    claim.caseProgressionHearing = hearingWithDocuments(englishDocumentUrl, welshDocumentUrl);
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_HEARING_NOTICE'));

    expect(res.redirect).toHaveBeenCalledWith(
      CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId', '456'),
    );
  });

  it('should keep the English hearing document for an English-preference claimant', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    claim.caseProgressionHearing = hearingWithDocuments(englishDocumentUrl, welshDocumentUrl);
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_HEARING_NOTICE'));

    expect(res.redirect).toHaveBeenCalledWith(
      CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId', '456'),
    );
  });

  it('should redirect a Welsh-preference claimant to the Welsh hearing notice', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH;
    claim.caseProgressionHearing = hearingWithDocuments(englishDocumentUrl, welshDocumentUrl);
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_HEARING_NOTICE'));

    expect(res.redirect).toHaveBeenCalledWith(
      CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId', 'ab5417ae-0004-4765-9b92-4c4680d7680e'),
    );
  });

  it('should redirect a bilingual claimant to the stitched hearing notice', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH_AND_ENGLISH;
    claim.caseProgressionHearing = {
      hearingDocuments: [
        {value: {
          documentType: DocumentType.HEARING_FORM,
          documentLink: {document_binary_url: englishDocumentUrl},
        }},
        {value: {
          documentType: DocumentType.HEARING_NOTICE_BILINGUAL_DOCUMENT,
          documentLink: {document_binary_url: 'http://dm-store:8080/documents/bi-hearing/binary'},
        }},
      ],
      hearingDocumentsWelsh: [{value: {
        documentType: DocumentType.TRANSLATED_HEARING_NOTICE,
        documentLink: {document_binary_url: welshDocumentUrl},
      }}],
    } as unknown as CaseProgressionHearing;
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_HEARING_NOTICE'));

    expect(res.redirect).toHaveBeenCalledWith(
      CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId', 'bi-hearing'),
    );
  });

  it('should fall back to the dashboard when hearing notice binary url is missing', async () => {
    const claim = buildClaim();
    claim.caseProgressionHearing = {
      hearingDocuments: [{value: {documentLink: {}}}],
    } as unknown as CaseProgressionHearing;
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_HEARING_NOTICE'));

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DEFENDANT_SUMMARY_URL)}?errorDocumentNotAvailable`,
    );
  });

  it('should fall back to the dashboard when hearing notice document id is null', async () => {
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.caseProgressionHearing = hearingWithDocuments('http://dm-store:8080/documents/null/binary');
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_HEARING_NOTICE'));

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL)}?errorDocumentNotAvailable`,
    );
  });

  it('should redirect a missing hearing notice to the defendant dashboard', async () => {
    const claim = buildClaim(CaseRole.DEFENDANT);
    claim.caseProgressionHearing = hearingWithDocuments(undefined);
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_HEARING_NOTICE'));

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DEFENDANT_SUMMARY_URL)}?errorDocumentNotAvailable`,
    );
  });

  it('should show document-not-available for an English party when hearing notice is held for Welsh translation', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    claim.preTranslationDocumentType = PreTranslationDocumentType.HEARING_NOTICE;
    claim.caseProgressionHearing = hearingWithDocuments(undefined);
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_HEARING_NOTICE'));

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL)}?errorDocumentNotAvailable`,
    );
  });

  it('should redirect a missing hearing notice awaiting Welsh translation to the awaiting-translation banner', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH;
    claim.preTranslationDocumentType = PreTranslationDocumentType.HEARING_NOTICE;
    claim.caseProgressionHearing = hearingWithDocuments(undefined);
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_HEARING_NOTICE'));

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL)}?errorAwaitingTranslation`,
    );
  });

  it('should show document-not-available for a Welsh party when no hearing notice exists and none is in translation', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH;
    claim.caseProgressionHearing = hearingWithDocuments(undefined);
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_HEARING_NOTICE'));

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL)}?errorDocumentNotAvailable`,
    );
  });

  it('should open a hearing notice that is available on click even if it was missing earlier', async () => {
    (isWelshEnabledForMainCase as jest.Mock).mockResolvedValue(true);
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.ENGLISH;
    claim.caseProgressionHearing = hearingWithDocuments(englishDocumentUrl, welshDocumentUrl);
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_HEARING_NOTICE'));

    expect(res.redirect).toHaveBeenCalledWith(
      CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId', '456'),
    );
  });

  it('should redirect a decision reconsideration notification to the document when available', async () => {
    const claim = buildClaim();
    claim.systemGeneratedCaseDocuments = [{
      id: '1',
      value: {
        createdBy: 'Civil',
        documentLink: {
          document_url: 'http://dm-store:8080/documents/decision-doc',
          document_filename: 'decision.pdf',
          document_binary_url: 'http://dm-store:8080/documents/decision-doc/binary',
        },
        documentName: 'decision.pdf',
        documentSize: 100,
        documentType: DocumentType.DECISION_MADE_ON_APPLICATIONS,
        createdDatetime: new Date('2022-06-21'),
      },
    }];
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_DECISION_RECONSIDERATION'));

    expect(res.redirect).toHaveBeenCalledWith(
      CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId', 'decision-doc'),
    );
  });

  it('should fall back to the defendant dashboard when decision reconsideration document is missing', async () => {
    const claim = buildClaim(CaseRole.DEFENDANT);
    claim.systemGeneratedCaseDocuments = [];
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_DECISION_RECONSIDERATION'));

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DEFENDANT_SUMMARY_URL)}?errorDocumentNotAvailable`,
    );
  });

  it('should fall back to the claimant dashboard when decision reconsideration document is missing', async () => {
    const claim = buildClaim(CaseRole.CLAIMANT);
    claim.systemGeneratedCaseDocuments = [];
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_DECISION_RECONSIDERATION'));

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL)}?errorDocumentNotAvailable`,
    );
  });

  it('should ignore the documentId in a decision reconsideration link when the claim has no matching document', async () => {
    const claim = buildClaim();
    claim.id = '999';
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_DECISION_RECONSIDERATION'),
      documentId: 'custom-decision-doc',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      `${constructResponseUrlWithIdParams(claimId, DEFENDANT_SUMMARY_URL)}?errorDocumentNotAvailable`,
    );
  });

  it('should redirect a decision reconsideration link carrying the original SDO id to the latest SDO', async () => {
    const claim = buildClaim();
    claim.systemGeneratedCaseDocuments = [
      reconsiderationDocument('original-sdo', DocumentType.SDO_ORDER, '2022-06-20'),
      reconsiderationDocument('new-sdo', DocumentType.SDO_ORDER, '2022-06-22'),
    ];
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_DECISION_RECONSIDERATION'),
      documentId: 'original-sdo',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId', 'new-sdo'),
    );
  });

  it('should redirect an awaiting-translation decision reconsideration link to the latest SDO', async () => {
    const claim = buildClaim();
    claim.systemGeneratedCaseDocuments = [
      reconsiderationDocument('original-sdo', DocumentType.SDO_ORDER, '2022-06-20'),
      reconsiderationDocument('new-sdo', DocumentType.SDO_ORDER, '2022-06-22'),
    ];
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_DECISION_RECONSIDERATION'),
      documentId: 'awaiting-translation',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId', 'new-sdo'),
    );
  });

  it('should prefer the decision document over a newer SDO for a decision reconsideration link', async () => {
    const claim = buildClaim();
    claim.systemGeneratedCaseDocuments = [
      reconsiderationDocument('decision-doc', DocumentType.DECISION_MADE_ON_APPLICATIONS, '2022-06-21'),
      reconsiderationDocument('new-sdo', DocumentType.SDO_ORDER, '2022-06-22'),
    ];
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, {
      ...redirectParams('VIEW_DECISION_RECONSIDERATION'),
      documentId: 'new-sdo',
    });

    expect(res.redirect).toHaveBeenCalledWith(
      CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId', 'decision-doc'),
    );
  });

  it('should redirect a decision reconsideration notification to the latest document when multiple exist', async () => {
    const claim = buildClaim();
    claim.systemGeneratedCaseDocuments = [
      {
        id: '1',
        value: {
          createdBy: 'Civil',
          documentLink: {
            document_url: 'http://dm-store:8080/documents/old-sdo',
            document_filename: 'sdo1.pdf',
            document_binary_url: 'http://dm-store:8080/documents/old-sdo/binary',
          },
          documentName: 'sdo1.pdf',
          documentSize: 100,
          documentType: DocumentType.SDO_ORDER,
          createdDatetime: new Date('2022-06-20'),
        },
      },
      {
        id: '2',
        value: {
          createdBy: 'Civil',
          documentLink: {
            document_url: 'http://dm-store:8080/documents/latest-sdo',
            document_filename: 'sdo2.pdf',
            document_binary_url: 'http://dm-store:8080/documents/latest-sdo/binary',
          },
          documentName: 'sdo2.pdf',
          documentSize: 100,
          documentType: DocumentType.SDO_ORDER,
          createdDatetime: new Date('2022-06-22'),
        },
      },
    ];
    civilServiceMethods.retrieveClaimDetails.mockResolvedValue(claim);

    const {res} = await invoke(DASHBOARD_NOTIFICATION_REDIRECT, redirectParams('VIEW_DECISION_RECONSIDERATION'));

    expect(res.redirect).toHaveBeenCalledWith(
      CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId', 'latest-sdo'),
    );
  });
});
