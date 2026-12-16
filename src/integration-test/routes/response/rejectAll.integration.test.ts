import request from 'supertest';
import {NextFunction} from 'express';
process.env.NODE_ENV = 'test';
import '../../setup/testSetup';

jest.mock('routes/guards/allResponseTasksCompletedGuard', () => ({
  AllResponseTasksCompletedGuard: {
    apply: () => (_req: unknown, _res: unknown, next: NextFunction) => next(),
  },
}));

jest.mock('routes/guards/pcqGuard', () => ({
  isFirstTimeInPCQ: (_req: unknown, _res: unknown, next: NextFunction) => next(),
}));

jest.mock('services/features/common/responseDeadlineAgreedService', () => ({
  setResponseDeadline: jest.fn().mockResolvedValue(undefined),
}));

import {app} from '../../../main/app';
import {
  CITIZEN_REJECT_ALL_CLAIM_URL,
  CITIZEN_EVIDENCE_URL,
  CITIZEN_TIMELINE_URL,
  DQ_AVAILABILITY_DATES_FOR_HEARING_URL,
  DQ_CONFIRM_YOUR_DETAILS_URL,
  DQ_EXPERT_REPORT_DETAILS_URL,
  DQ_EXPERT_SMALL_CLAIMS_URL,
  DQ_GIVE_EVIDENCE_YOURSELF_URL,
  DQ_NEXT_12MONTHS_CAN_NOT_HEARING_URL,
  DQ_PHONE_OR_VIDEO_HEARING_URL,
  DQ_UNAVAILABLE_FOR_HEARING_URL,
  RESPONSE_CHECK_ANSWERS_URL,
  RESPONSE_TASK_LIST_URL,
  RESPONSE_YOUR_DEFENCE_URL,
  SEND_RESPONSE_BY_EMAIL_URL,
  CITIZEN_RESPONSE_TYPE_URL,
  CITIZEN_ALREADY_PAID_URL,
  CITIZEN_AMOUNT_YOU_PAID_URL,
  CITIZEN_OWED_AMOUNT_URL,
  CITIZEN_WHY_DO_YOU_DISAGREE_URL,
} from '../../../main/routes/urls';
import {
  createClaimWithBasicApplicantDetails,
  createClaimWithFullRejection,
} from '../../../test/utils/mockClaimForCheckAnswers';
import {mockDefendantResponseSmallClaimFullReject} from '../../../test/utils/mockDraftStore';
import * as draftStoreService from '../../../main/modules/draft-store/draftStoreService';
import {asUser, installSessionUserInjector} from '../../setup/sessionHelper';
import {
  isCarmEnabledForCase,
  isMintiEnabledForCase,
} from '../../../main/app/auth/launchdarkly/launchDarklyClient';
import {RejectAllOfClaimType} from '../../../main/common/form/models/rejectAllOfClaimType';
import {DefendantTimeline} from '../../../main/common/form/models/timeLineOfEvents/defendantTimeline';
import {TimelineRow} from '../../../main/common/form/models/timeLineOfEvents/timelineRow';
import {Evidence} from '../../../main/common/form/models/evidence/evidence';
import {EvidenceItem} from '../../../main/common/form/models/evidence/evidenceItem';
import {EvidenceType} from '../../../main/common/models/evidence/evidenceType';
import {GenericYesNo} from '../../../main/common/form/models/genericYesNo';
import {YesNo} from '../../../main/common/form/models/yesNo';
import {MediationCarm} from '../../../main/common/models/mediation/mediationCarm';
import {UnavailableDateType} from '../../../main/common/models/directionsQuestionnaire/hearing/unavailableDates';
import {PartyType} from '../../../main/common/models/partyType';
import {Claim} from '../../../main/common/models/claim';
import {ResponseType} from '../../../main/common/form/models/responseType';
import {toCUIPartialAdmission} from '../../../main/services/translation/convertToCUI/convertToCUIPartialAdmission';
import {toCUIRejectAllOfClaim} from '../../../main/services/translation/convertToCUI/convertToCUIRejectAllOfClaim';
import {CCDClaim} from '../../../main/common/models/civilClaimResponse';
import {JSDOM} from 'jsdom';

const CLAIM_ID = '1645882162449409';
const USER_ID = 'integration-user';
const withUser = (): Record<string, string> => asUser(USER_ID);
const FUTURE_RESPONSE_DEADLINE = new Date('2050-05-15T00:00:00.000Z');
const SUBMITTED_DATE = '2026-01-02T09:00:00.000Z';

const route = (url: string, claimId = CLAIM_ID): string => url.replace(':id', claimId);

const createDraftStoreClient = (claim: Claim) => ({
  set: jest.fn(() => Promise.resolve({})),
  get: jest.fn(() => Promise.resolve(JSON.stringify({
    id: claim.id,
    case_data: claim,
  }))),
  del: jest.fn(() => Promise.resolve({})),
  ttl: jest.fn(() => Promise.resolve({})),
  expireat: jest.fn(() => Promise.resolve({})),
});

const setDraftClaim = (claim: Claim) => {
  app.locals.draftStoreClient = createDraftStoreClient(claim);
};

const withCommonClaimMetadata = (claim: Claim): Claim => {
  claim.id = CLAIM_ID;
  claim.legacyCaseReference = CLAIM_ID;
  claim.submittedDate = new Date(SUBMITTED_DATE);
  claim.respondent1ResponseDeadline = FUTURE_RESPONSE_DEADLINE;
  claim.applicant1 = createClaimWithBasicApplicantDetails().applicant1;
  return claim;
};

const buildRejectAllDisputeClaim = () => {
  const claim = withCommonClaimMetadata(createClaimWithFullRejection(RejectAllOfClaimType.DISPUTE));
  claim.totalClaimAmount = 9000;
  claim.rejectAllOfClaim = {
    ...claim.rejectAllOfClaim,
    defence: {
      text: 'The claim amount is disputed in full.',
    },
  };
  return claim;
};

const buildRejectAllAlreadyPaidLessClaim = () => {
  const claim = withCommonClaimMetadata(createClaimWithFullRejection(RejectAllOfClaimType.ALREADY_PAID, 800));
  claim.totalClaimAmount = 1000;
  claim.rejectAllOfClaim = {
    ...claim.rejectAllOfClaim,
    timeline: new DefendantTimeline([
      new TimelineRow(1, 1, 2024, 'Invoice sent'),
      new TimelineRow(14, 2, 2024, 'Payment made'),
    ], 'Timeline note'),
  } as typeof claim.rejectAllOfClaim;
  claim.evidence = new Evidence('Evidence note', [
    new EvidenceItem(EvidenceType.CONTRACTS_AND_AGREEMENTS, 'Contract bundle'),
  ]);
  claim.mediationCarm = new MediationCarm();
  claim.mediationCarm.hasTelephoneMeditationAccessed = true;
  claim.mediationCarm.hasAvailabilityMediationFinished = true;
  claim.mediationCarm.isMediationPhoneCorrect = new GenericYesNo(YesNo.NO);
  claim.mediationCarm.alternativeMediationTelephone = {alternativeTelephone: '07000000000'};
  claim.mediationCarm.isMediationEmailCorrect = new GenericYesNo(YesNo.NO);
  claim.mediationCarm.alternativeMediationEmail = {alternativeEmailAddress: 'alt@example.com'};
  claim.mediationCarm.hasUnavailabilityNextThreeMonths = new GenericYesNo(YesNo.YES);
  claim.mediationCarm.unavailableDatesForMediation = {
    items: [
      {
        date: new Date('2024-01-01T00:00:00.000Z'),
        from: new Date('2024-01-01T00:00:00.000Z'),
        until: new Date('2024-01-02T00:00:00.000Z'),
        unavailableDateType: UnavailableDateType.SINGLE_DATE,
      },
    ],
  };
  return claim;
};

const buildFutureSingleUnavailableDate = () => {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  return {
    items: [{
      type: UnavailableDateType.SINGLE_DATE,
      single: {
        start: {
          day: date.getDate(),
          month: date.getMonth() + 1,
          year: date.getFullYear(),
        },
      },
    }],
  };
};

const buildLongUnavailablePeriod = () => {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  const end = new Date(start);
  end.setDate(start.getDate() + 31);
  return {
    items: [{
      type: UnavailableDateType.LONGER_PERIOD,
      period: {
        start: {
          day: start.getDate(),
          month: start.getMonth() + 1,
          year: start.getFullYear(),
        },
        end: {
          day: end.getDate(),
          month: end.getMonth() + 1,
          year: end.getFullYear(),
        },
      },
    }],
  };
};

const expectTaskList = (res: request.Response, includes: string[], excludes: string[] = []): void => {
  expect(res.status).toBe(200);
  includes.forEach(text => expect(res.text).toContain(text));
  excludes.forEach(text => expect(res.text).not.toContain(text));
};

describe('Integration: reject-all response coverage', () => {
  beforeAll(() => {
    installSessionUserInjector();
    jest.spyOn(draftStoreService, 'generateRedisKey').mockReturnValue('12345');
  });

  beforeEach(() => {
    (isCarmEnabledForCase as jest.Mock).mockResolvedValue(false);
    (isMintiEnabledForCase as jest.Mock).mockResolvedValue(false);
  });

  it('renders the reject-all selection page with the claimant name', async () => {
    setDraftClaim(buildRejectAllDisputeClaim());

    await request(app)
      .get(route(CITIZEN_REJECT_ALL_CLAIM_URL))
      .set(withUser())
      .expect((res) => {
        expect(res.status).toBe(200);
        expect(res.text).toContain('Why do you believe you don');
        expect(res.text).toContain('any money?');
      });
  });

  it('shows a validation error when the reject-all reason is missing', async () => {
    setDraftClaim(buildRejectAllDisputeClaim());

    await request(app)
      .post(route(CITIZEN_REJECT_ALL_CLAIM_URL))
      .set(withUser())
      .send({})
      .expect((res) => {
        expect(res.status).toBe(200);
        expect(res.text).toContain('govuk-error-message');
        expect(res.text).toMatch(/Select why you don(?:'|\u2019|&#39;|&apos;)t believe you owe/);
      });
  });

  it('redirects dispute selections back to the response task list', async () => {
    setDraftClaim(buildRejectAllDisputeClaim());

    await request(app)
      .post(route(CITIZEN_REJECT_ALL_CLAIM_URL))
      .set(withUser())
      .send({option: RejectAllOfClaimType.DISPUTE})
      .expect(302)
      .expect('Location', route(RESPONSE_TASK_LIST_URL));
  });

  it('redirects counter claims to the email response flow', async () => {
    setDraftClaim(buildRejectAllDisputeClaim());

    await request(app)
      .post(route(CITIZEN_REJECT_ALL_CLAIM_URL))
      .set(withUser())
      .send({option: RejectAllOfClaimType.COUNTER_CLAIM})
      .expect(302)
      .expect('Location', route(SEND_RESPONSE_BY_EMAIL_URL));
  });

  it('renders the reject-all dispute task list with the non-CARM mediation path', async () => {
    app.locals.draftStoreClient = mockDefendantResponseSmallClaimFullReject;

    await request(app)
      .get(route(RESPONSE_TASK_LIST_URL))
      .set(withUser())
      .expect((res) => {
        expectTaskList(
          res,
          ['Tell us why you disagree with the claim', 'Free telephone mediation', 'Give us details in case there&#39;s a hearing'],
          ['Telephone mediation', 'Availability for mediation'],
        );
      });
  });

  it('renders the reject-all already-paid task list with the non-CARM mediation path', async () => {
    setDraftClaim(buildRejectAllAlreadyPaidLessClaim());

    await request(app)
      .get(route(RESPONSE_TASK_LIST_URL))
      .set(withUser())
      .expect((res) => {
        expectTaskList(
          res,
          ['Tell us how much you&#39;ve paid', 'Why do you disagree with the amount claimed?', 'Free telephone mediation', 'Give us details in case there&#39;s a hearing'],
          ['Tell us why you disagree with the claim', 'Telephone mediation', 'Availability for mediation'],
        );
      });
  });

  it('renders the reject-all dispute task list with explicit CARM tasks', async () => {
    (isCarmEnabledForCase as jest.Mock).mockResolvedValue(true);
    app.locals.draftStoreClient = mockDefendantResponseSmallClaimFullReject;

    await request(app)
      .get(route(RESPONSE_TASK_LIST_URL))
      .set(withUser())
      .expect((res) => {
        expectTaskList(
          res,
          ['Tell us why you disagree with the claim', 'Telephone mediation', 'Availability for mediation'],
          ['Free telephone mediation'],
        );
      });
  });

  it('renders the reject-all already-paid task list with explicit CARM tasks', async () => {
    (isCarmEnabledForCase as jest.Mock).mockResolvedValue(true);
    setDraftClaim(buildRejectAllAlreadyPaidLessClaim());

    await request(app)
      .get(route(RESPONSE_TASK_LIST_URL))
      .set(withUser())
      .expect((res) => {
        expectTaskList(
          res,
          ['Tell us how much you&#39;ve paid', 'Why do you disagree with the amount claimed?', 'Telephone mediation', 'Availability for mediation'],
          ['Tell us why you disagree with the claim', 'Free telephone mediation'],
        );
      });
  });

  it('renders reject-all check answers with timeline, evidence, and CARM mediation details', async () => {
    (isCarmEnabledForCase as jest.Mock).mockResolvedValue(true);
    setDraftClaim(buildRejectAllAlreadyPaidLessClaim());

    await request(app)
      .get(route(RESPONSE_CHECK_ANSWERS_URL))
      .set(withUser())
      .expect((res) => {
        expect(res.status).toBe(200);
        expect(res.text).toContain('Check your answers');
        expect(res.text).toContain('Invoice sent');
        expect(res.text).toContain('Timeline note');
        expect(res.text).toContain('Contract bundle');
        expect(res.text).toContain('Evidence note');
        expect(res.text).toContain('Availability for mediation');
        expect(res.text).toContain('07000000000');
        expect(res.text).toContain('alt@example.com');
        expect(res.text).toContain('Reasons for disagree');
      });
  });

  it.each([undefined, {}])('recovers missing partial-admission answers through the task list and response choice: %p', async partialAdmission => {
    const claim = buildRejectAllDisputeClaim();
    claim.respondent1.responseType = ResponseType.PART_ADMISSION;
    claim.partialAdmission = partialAdmission;
    setDraftClaim(claim);
    for (const url of [CITIZEN_AMOUNT_YOU_PAID_URL, CITIZEN_OWED_AMOUNT_URL, CITIZEN_WHY_DO_YOU_DISAGREE_URL]) {
      await request(app).get(route(url)).set(withUser()).expect(302).expect('Location', route(RESPONSE_TASK_LIST_URL));
    }
    const taskList = await request(app).get(route(RESPONSE_TASK_LIST_URL)).set(withUser()).expect(200);
    const document = new JSDOM(taskList.text);
    try {
      expect(document.window.document.querySelector(`a[href="${route(CITIZEN_RESPONSE_TYPE_URL)}"]`)).not.toBeNull();
    } finally {document.window.close();}
    await request(app).post(route(CITIZEN_RESPONSE_TYPE_URL)).set(withUser()).send({responseType: ResponseType.PART_ADMISSION})
      .expect(302).expect('Location', route(CITIZEN_ALREADY_PAID_URL));
    const question = await request(app).get(route(CITIZEN_ALREADY_PAID_URL)).set(withUser()).expect(200);
    const questionDocument = new JSDOM(question.text);
    try {
      expect(questionDocument.window.document.querySelector('input[name="option"]:checked')).toBeNull();
      expect(questionDocument.window.document.querySelectorAll('input[name="option"]')).toHaveLength(2);
    } finally {questionDocument.window.close();}
  });

  it.each([ResponseType.PART_ADMISSION, ResponseType.FULL_DEFENCE])('retains a translated comment-only timeline on GET and invalid POST for %s', async responseType => {
    const claim = buildRejectAllDisputeClaim();
    const ccd = {respondent1LiPResponse: {timelineComment: 'Stored comment & details'}} as CCDClaim;
    claim.respondent1.responseType = responseType;
    claim.partialAdmission = toCUIPartialAdmission(ccd);
    claim.rejectAllOfClaim = toCUIRejectAllOfClaim(ccd);
    setDraftClaim(claim);
    const initial = await request(app).get(route(CITIZEN_TIMELINE_URL)).set(withUser()).expect(200);
    const initialDom = new JSDOM(initial.text);
    try {
      expect(initialDom.window.document.querySelector<HTMLTextAreaElement>('[name="comment"]')!.value).toBe('Stored comment & details');
      expect(initialDom.window.document.querySelectorAll('textarea[name$="[description]"]')).toHaveLength(4);
    } finally {initialDom.window.close();}
    setDraftClaim(claim);
    const invalid = await request(app).post(route(CITIZEN_TIMELINE_URL)).set(withUser()).send({
      rows: [{day: 12, month: 1, year: 2024, description: ''}], comment: 'Edited comment & details',
    }).expect(200);
    const invalidDom = new JSDOM(invalid.text);
    try {
      expect(invalidDom.window.document.querySelector<HTMLTextAreaElement>('[name="comment"]')!.value).toBe('Edited comment & details');
      expect(invalidDom.window.document.querySelector<HTMLInputElement>('input[name="rows[0][day]"]')!.value).toBe('12');
      expect(invalidDom.window.document.querySelector('.govuk-error-summary')).not.toBeNull();
    } finally {invalidDom.window.close();}
  });

  it('moves the dispute branch from defence to timeline to evidence to task list', async () => {
    const claim = buildRejectAllDisputeClaim();
    setDraftClaim(claim);
    await request(app)
      .post(route(RESPONSE_YOUR_DEFENCE_URL))
      .set(withUser())
      .send({text: 'A detailed defence for the reject-all dispute branch'})
      .expect(302)
      .expect('Location', route(CITIZEN_TIMELINE_URL));

    setDraftClaim(claim);
    await request(app)
      .post(route(CITIZEN_TIMELINE_URL))
      .set(withUser())
      .send({
        rows: [{
          day: 17,
          month: 11,
          year: 2024,
          description: 'Payment dispute raised',
        }],
        comment: 'Timeline comment',
      })
      .expect(302)
      .expect('Location', route(CITIZEN_EVIDENCE_URL));

    setDraftClaim(claim);
    await request(app)
      .post(route(CITIZEN_EVIDENCE_URL))
      .set(withUser())
      .send({
        comment: 'Evidence comment',
        evidenceItem: [{
          type: EvidenceType.CONTRACTS_AND_AGREEMENTS,
          description: 'Bank statement',
        }],
      })
      .expect(302)
      .expect('Location', route(RESPONSE_TASK_LIST_URL));
  });

  it('routes small-claim DQ availability decisions to the correct next page', async () => {
    setDraftClaim(buildRejectAllDisputeClaim());

    await request(app)
      .post(route(DQ_NEXT_12MONTHS_CAN_NOT_HEARING_URL))
      .set(withUser())
      .send({option: YesNo.YES})
      .expect(302)
      .expect('Location', route(DQ_AVAILABILITY_DATES_FOR_HEARING_URL));

    await request(app)
      .post(route(DQ_AVAILABILITY_DATES_FOR_HEARING_URL))
      .set(withUser())
      .send(buildFutureSingleUnavailableDate())
      .expect(302)
      .expect('Location', route(DQ_PHONE_OR_VIDEO_HEARING_URL));

    await request(app)
      .post(route(DQ_AVAILABILITY_DATES_FOR_HEARING_URL))
      .set(withUser())
      .send(buildLongUnavailablePeriod())
      .expect(302)
      .expect('Location', route(DQ_UNAVAILABLE_FOR_HEARING_URL));
  });

  it('routes small-claim expert and self-evidence branches for individual and company defendants', async () => {
    setDraftClaim(buildRejectAllDisputeClaim());
    await request(app)
      .post(route(DQ_EXPERT_SMALL_CLAIMS_URL))
      .set(withUser())
      .send({expertYes: YesNo.YES})
      .expect(302)
      .expect('Location', route(DQ_EXPERT_REPORT_DETAILS_URL));

    await request(app)
      .post(route(DQ_EXPERT_SMALL_CLAIMS_URL))
      .set(withUser())
      .send({})
      .expect(302)
      .expect('Location', route(DQ_GIVE_EVIDENCE_YOURSELF_URL));

    const companyClaim = buildRejectAllDisputeClaim();
    companyClaim.respondent1.type = PartyType.COMPANY;
    setDraftClaim(companyClaim);
    await request(app)
      .post(route(DQ_GIVE_EVIDENCE_YOURSELF_URL))
      .set(withUser())
      .send({option: YesNo.YES})
      .expect(302)
      .expect('Location', route(DQ_CONFIRM_YOUR_DETAILS_URL));
  });
});
