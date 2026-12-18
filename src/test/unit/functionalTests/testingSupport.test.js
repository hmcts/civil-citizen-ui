jest.mock('../../config', () => ({
  url: {civilService: 'https://civil.example.test'},
  applicantSolicitorUser: {id: 'solicitor'},
}));
jest.mock('../../functionalTests/specClaimHelpers/api/idamHelper', () => ({accessToken: jest.fn()}));
jest.mock('../../functionalTests/specClaimHelpers/api/restHelper', () => ({request: jest.fn()}));

const {accessToken} = require('../../functionalTests/specClaimHelpers/api/idamHelper');
const {request} = require('../../functionalTests/specClaimHelpers/api/restHelper');
const support = require('../../functionalTests/specClaimHelpers/api/testingSupport');

const response = (body, status = 200) => ({status, json: async () => body});
const headers = {'Content-Type': 'application/json', Authorization: 'Bearer synthetic-token'};

beforeEach(() => {
  jest.resetAllMocks();
  jest.useFakeTimers();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  accessToken.mockResolvedValue('synthetic-token');
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('Civil Service notification audit', () => {
  const endpoint = 'https://civil.example.test/testing-support/notifications/sent';
  const recipientEmail = 'party+one@example.test';

  it('can return the creation email again until a distinct response appears for the same recipient', async () => {
    const creation = {notificationId: 'issued', templateId: 'claim-created'};
    const reply = {notificationId: 'defence', templateId: 'response-received'};
    request.mockResolvedValueOnce(response([creation]))
      .mockResolvedValueOnce(response([creation]))
      .mockResolvedValueOnce(response([creation, reply]));
    const original = await support.assertEmailSent('case-A', {recipientEmail});
    const stale = await support.assertEmailSent('case-A', {recipientEmail});
    expect(stale.notificationId).toBe(original.notificationId);
    expect(request).toHaveBeenCalledTimes(2);
    const next = await support.assertEmailSent('case-A', {recipientEmail});
    expect(next).toEqual(reply);
    expect(next.notificationId).not.toBe(original.notificationId);
  });

  it('preserves the case, template and recipient across polls and returns the latest notification', async () => {
    const latest = {notificationId: 'second'};
    request.mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response([{notificationId: 'first'}, latest]));

    const result = support.assertEmailSent('case&A', {templateId: 'a/b', recipientEmail});
    await jest.advanceTimersByTimeAsync(2999);
    expect(request).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toEqual(latest);
    expect(accessToken).toHaveBeenCalledWith({id: 'solicitor'});
    const url = endpoint + '?caseId=case%26A&templateId=a%2Fb&recipientEmail=party%2Bone%40example.test';
    expect(request.mock.calls).toEqual([[url, headers, null, 'GET'], [url, headers, null, 'GET']]);
  });

  it('reports the case and template when the notification search exhausts its retries', async () => {
    request.mockResolvedValue(response([]));
    const result = support.assertEmailSent('case-A', {templateId: 'missing-template', timeoutMs: 6000});
    const failure = expect(result).rejects.toThrow(/timed out after 6000ms.*case-A.*missing-template/);
    await jest.runAllTimersAsync();
    await failure;
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('filters the returned references locally and waits past unrelated notifications', async () => {
    const match = {reference: 'issued-case-A-claimant'};
    const other = {reference: 'issued-case-B-claimant'};
    request.mockResolvedValueOnce(response([{}, other])).mockResolvedValueOnce(response([other, match, {}]));
    const result = support.assertEmailSentByReference('case-A', {reference: 'case-A', recipientEmail});
    await jest.runAllTimersAsync();
    await expect(result).resolves.toEqual(match);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith(
      endpoint + '?caseId=case-A&recipientEmail=party%2Bone%40example.test', headers, null, 'GET',
    );
  });

  it('waits through the observation window and omits absent filters for an unknown case', async () => {
    request.mockResolvedValue(response([]));
    const result = support.assertNoEmailSent('unknown', {withinMs: 2000});
    await jest.advanceTimersByTimeAsync(1999);
    expect(request).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBeUndefined();
    expect(request.mock.calls).toEqual([[endpoint + '?caseId=unknown', headers, null, 'GET']]);
  });

  it.each([
    [response([{notificationId: 'unexpected'}]), 'expected no email'],
    [response([], 503), 'status 503'],
  ])('rejects unexpected mail or a failed lookup during an absence check', async (reply, message) => {
    request.mockResolvedValue(reply);
    const failure = expect(support.assertNoEmailSent('case-A', {templateId: 'notice', recipientEmail})).rejects.toThrow(message);
    await jest.runAllTimersAsync();
    await failure;
    expect(request).toHaveBeenCalledWith(
      endpoint + '?caseId=case-A&templateId=notice&recipientEmail=party%2Bone%40example.test', headers, null, 'GET',
    );
  });
});

describe.each(['waitForFinishedBusinessProcess', 'waitForGAFinishedBusinessProcess'])('%s', method => {
  const user = {id: 'actor'};

  it('keeps polling the same case through READY and STARTED until FINISHED', async () => {
    for (const status of ['READY', 'STARTED', 'FINISHED']) {
      request.mockResolvedValueOnce(response({businessProcess: {status}}));
    }
    const result = support[method]('case-A', user);
    await jest.runAllTimersAsync();
    await expect(result).resolves.toBeUndefined();
    expect(accessToken).toHaveBeenCalledWith(user);
    expect(request.mock.calls).toEqual(Array(3).fill([
      'https://civil.example.test/testing-support/case/case-A/business-process', headers, null, 'GET',
    ]));
  });

  it('propagates an incident and keeps the next case independent', async () => {
    request.mockResolvedValueOnce(response({incidentMessage: 'synthetic incident'}))
      .mockResolvedValueOnce(response({businessProcess: {status: 'FINISHED'}}));
    await expect(support[method]('case-A', user)).rejects.toThrow(/case-A.*synthetic incident/);
    await expect(support[method]('case-B', user)).resolves.toBeUndefined();
    expect(request.mock.calls).toEqual([
      ['https://civil.example.test/testing-support/case/case-A/business-process', headers, null, 'GET'],
      ['https://civil.example.test/testing-support/case/case-B/business-process', headers, null, 'GET'],
    ]);
  });
});
