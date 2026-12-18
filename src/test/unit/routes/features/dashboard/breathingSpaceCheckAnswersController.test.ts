import request from 'supertest';
import nock from 'nock';
import config from 'config';
import {RedisStore} from 'connect-redis';
import Redis from 'ioredis';
import {app} from '../../../../../main/app';
import {
  getClaimById,
  getRedisStoreForSession,
} from 'modules/utilityService';
import {Claim} from 'common/models/claim';
import claim from '../../../../utils/mocks/civilClaimResponseMock.json';
import {
  BREATHING_SPACE_CANCEL_URL,
  BREATHING_SPACE_CONFIRMATION_URL,
  BREATHING_SPACE_CYA_URL,
  BREATHING_SPACE_ENTER_URL,
  BREATHING_SPACE_START_DATE_URL,
} from 'routes/urls';
import {BreathingSpaceType} from 'models/breathingSpace/breathingSpaceType';
import {BreathingSpaceEnterDraft} from 'models/breathingSpace/breathingSpaceEnterDraft';
import {CivilServiceClient} from 'client/civilServiceClient';
import * as breathingSpaceEntryService from 'services/features/dashboard/breathingSpaceEntryService';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {saveDraftClaim} from 'modules/draft-store/draftStoreService';
import {BreathingSpaceEnterInfo} from 'models/breathingSpace/breathingSpaceEnterInfo';
import {TTLCategory} from 'modules/draft-store/ttlConfig';
import {NextFunction, Request, Response} from 'express';
import breathingSpaceCheckAnswersController from 'routes/features/dashboard/breathingSpaceCheckAnswersController';
import {SESSION_SAVE_FAILED_MESSAGE} from 'common/utils/sessionUtils';
import {createMockResponse, createMockSession, getRouteHandler} from '../../../../utils/getRouteHandler';
import {failSessionSave, trackSessionSave} from '../../../../utils/sessionSave';

jest.mock('../../../../../main/modules/oidc');
jest.mock('../../../../../main/modules/draft-store');

jest.mock('modules/utilityService', () => ({
  getClaimById: jest.fn(),
  getRedisStoreForSession: jest.fn(),
}));

jest.mock('modules/draft-store/draftStoreService', () => {
  const actual = jest.requireActual('modules/draft-store/draftStoreService');
  return {
    ...actual,
    saveDraftClaim: jest.fn(),
    generateRedisKey: jest.fn(() => 'redis-key'),
  };
});

describe('Breathing Space Check Answers Controller', () => {
  const citizenRoleToken: string = config.get('citizenRoleToken');
  const idamUrl: string = config.get('idamUrl');
  const claimId = '1645882162449409';

  beforeAll(() => {
    nock(idamUrl)
      .post('/o/token')
      .reply(200, {id_token: citizenRoleToken});
    (getRedisStoreForSession as jest.Mock).mockReturnValue(new RedisStore({
      client: new Redis(),
    }));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should render check your answers with draft values', async () => {
    const caseData = Object.assign(new Claim(), claim.case_data, {
      breathingSpaceEnterDraft: new BreathingSpaceEnterDraft(
        BreathingSpaceType.STANDARD,
        'REF123',
        new Date(2024, 0, 15),
      ),
    });
    (getClaimById as jest.Mock).mockResolvedValueOnce(caseData);

    await request(app)
      .get(BREATHING_SPACE_CYA_URL)
      .expect((res) => {
        expect(res.status).toBe(200);
        expect(res.text).toContain('Check your answers - Enter breathing space - Your money claims account');
        expect(res.text).toContain('Check your answers');
        expect(res.text).toContain('What type is it?');
        expect(res.text).toContain('Standard Breathing Space');
        expect(res.text).toContain('Reference number (optional)');
        expect(res.text).toContain('REF123');
        expect(res.text).toContain('Start date (optional)');
        expect(res.text).toContain('15 January 2024');
        expect(res.text).toContain('Change');
        expect(res.text).toContain('Continue');
        expect(res.text).not.toContain('Previous');
        expect(res.text).toContain('Cancel');
        expect(res.text).toContain(BREATHING_SPACE_ENTER_URL);
        expect(res.text).toContain(BREATHING_SPACE_START_DATE_URL);
        expect(res.text).toContain(BREATHING_SPACE_CANCEL_URL);
      });
  });

  it('should link back to the start date page', async () => {
    const caseData = Object.assign(new Claim(), claim.case_data, {
      breathingSpaceEnterDraft: new BreathingSpaceEnterDraft(
        BreathingSpaceType.STANDARD,
        'REF123',
        new Date(2024, 0, 15),
      ),
    });
    (getClaimById as jest.Mock).mockResolvedValueOnce(caseData);

    await request(app)
      .get(BREATHING_SPACE_CYA_URL)
      .expect((res) => {
        expect(res.status).toBe(200);
        expect(res.text).toContain(BREATHING_SPACE_START_DATE_URL);
        expect(res.text).toContain('Change');
        expect(res.text).toContain(BREATHING_SPACE_ENTER_URL);
      });
  });

  it('should render mental health type label', async () => {
    const caseData = Object.assign(new Claim(), claim.case_data, {
      breathingSpaceEnterDraft: new BreathingSpaceEnterDraft(
        BreathingSpaceType.MENTAL_HEALTH,
        '',
        new Date(2024, 5, 1),
      ),
    });
    (getClaimById as jest.Mock).mockResolvedValueOnce(caseData);

    await request(app)
      .get(BREATHING_SPACE_CYA_URL)
      .expect((res) => {
        expect(res.status).toBe(200);
        expect(res.text).toContain('Mental Health Crisis Moratorium');
        expect(res.text).toContain('1 June 2024');
      });
  });

  it('should submit enter breathing space and redirect to confirmation', async () => {
    const caseData = Object.assign(new Claim(), claim.case_data, {
      breathingSpaceEnterDraft: new BreathingSpaceEnterDraft(
        BreathingSpaceType.STANDARD,
        'REF123',
        new Date(2024, 0, 15),
      ),
    });
    const submittedClaim = Object.assign(new Claim(), claim.case_data, {
      enterBreathing: new BreathingSpaceEnterInfo(
        BreathingSpaceType.STANDARD,
        'REF123',
        new Date('2024-01-15'),
      ),
    });
    (getClaimById as jest.Mock).mockResolvedValueOnce(caseData);
    const submitSpy = jest
      .spyOn(CivilServiceClient.prototype, 'submitEnterBreathingSpace')
      .mockResolvedValue(submittedClaim);
    const cancelSpy = jest
      .spyOn(breathingSpaceEntryService, 'cancelBreathingSpaceEntry')
      .mockResolvedValue();

    await request(app)
      .post(BREATHING_SPACE_CYA_URL.replace(':id', claimId))
      .expect((res) => {
        expect(res.status).toBe(302);
        expect(res.header.location).toEqual(
          constructResponseUrlWithIdParams(claimId, BREATHING_SPACE_CONFIRMATION_URL),
        );
        expect(submitSpy).toHaveBeenCalledWith(
          claimId,
          {
            enterBreathing: {
              type: BreathingSpaceType.STANDARD,
              reference: 'REF123',
              start: '2024-01-15',
            },
          },
          expect.anything(),
        );
        expect(cancelSpy).toHaveBeenCalled();
        expect(saveDraftClaim).toHaveBeenCalledWith(
          'redis-key',
          expect.objectContaining({
            enterBreathing: expect.objectContaining({
              type: BreathingSpaceType.STANDARD,
            }),
            breathingSpaceEnterDraft: undefined,
          }),
          true,
          undefined,
          TTLCategory.JOURNEY_CACHE,
        );
      });
  });

  describe('when the session is saved', () => {
    const postHandler = getRouteHandler(breathingSpaceCheckAnswersController, 'post');
    let res: ReturnType<typeof createMockResponse>;
    let next: jest.Mock;
    let submit: jest.SpyInstance;

    const post = async (save: jest.Mock): Promise<void> => {
      (getClaimById as jest.Mock).mockResolvedValueOnce(new Claim());
      const req = {params: {id: claimId}, body: {}, session: createMockSession({save})};
      await postHandler(req as unknown as Request, res as unknown as Response, next as NextFunction);
    };

    beforeEach(() => {
      res = createMockResponse();
      next = jest.fn();
      submit = jest.spyOn(CivilServiceClient.prototype, 'submitEnterBreathingSpace');
      jest.spyOn(breathingSpaceEntryService, 'cancelBreathingSpaceEntry').mockResolvedValue();
    });

    it('should submit and redirect only after the session is saved', async () => {
      const {save, events} = trackSessionSave(res);
      submit.mockImplementation(async () => {
        events.push('submitted');
        return new Claim();
      });

      await post(save);

      expect(events).toEqual(['saved', 'submitted', 'redirected']);
      expect(next).not.toHaveBeenCalled();
    });

    it('should not submit or redirect when the session cannot be saved', async () => {
      await post(failSessionSave());

      expect(next).toHaveBeenCalledWith(new Error(SESSION_SAVE_FAILED_MESSAGE));
      expect(submit).not.toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalled();
    });
  });
});
