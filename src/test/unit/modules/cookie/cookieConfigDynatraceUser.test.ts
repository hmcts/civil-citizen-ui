/**
 * Uses manual JSDOM setup instead of @jest-environment jsdom, matching the
 * pattern in reindex-add-another-actions.test.ts (jsdom 28 incompatibility).
 */
// Aliased to avoid colliding with the top-level JSDOM declaration in other test files.
const {JSDOM: JsDom} = require('jsdom');

interface Preferences {
  analytics: string;
  apm: string;
}
type Handler = (preferences: Preferences) => void;

const handlers: Record<string, Handler> = {};

jest.mock('@hmcts/cookie-manager', () => ({
  on: (event: string, callback: Handler) => {
    handlers[event] = callback;
  },
  init: jest.fn(),
}));

describe('cookieConfig Dynatrace consent and user identification', () => {
  const USER_ID = '1ab2c3d4-5e6f-7081-92a3-b4c5d6e7f809';
  const scriptUrlMeta = '<meta name="dt-script-url" content="/rum.js">';
  const serverScript = '<script id="dynatrace-rum-script" src="/rum.js" defer></script>';
  const accepted = {analytics: 'off', apm: 'on'};
  const rejected = {analytics: 'on', apm: 'off'};

  let doc: Document;

  let dtrum: {
    enable: jest.Mock;
    enableSessionReplay: jest.Mock;
    disable: jest.Mock;
    disableSessionReplay: jest.Mock;
    identifyUser?: jest.Mock;
  };

  const load = (headHtml: string, withDtrum = true, withIdentifyUser = true) => {
    const dom = new JsDom(`<!DOCTYPE html><html><head>${headHtml}</head><body></body></html>`, {url: 'https://preview.example.test/claim/task-list'});
    dtrum = {
      enable: jest.fn(),
      enableSessionReplay: jest.fn(),
      disable: jest.fn(),
      disableSessionReplay: jest.fn(),
      ...(withIdentifyUser ? {identifyUser: jest.fn()} : {}),
    };
    Object.keys(handlers).forEach(key => delete handlers[key]);
    doc = dom.window.document;
    (global as unknown as Record<string, unknown>).document = dom.window.document;
    (global as unknown as Record<string, unknown>).location = dom.window.location;
    (global as unknown as Record<string, unknown>).window = {
      dataLayer: [],
      ...(withDtrum ? {dtrum} : {}),
    };
    jest.resetModules();
    require('modules/cookie/cookieConfig');
  };

  const metaTag = (id: string) => `<meta name="dt-user-id" content="${id}">`;
  const agentScript = () => doc.head.querySelector<HTMLScriptElement>('script#dynatrace-rum-script')!;
  const dispatchLoad = (script: HTMLScriptElement) => script.dispatchEvent(new doc.defaultView!.Event('load'));
  const persistPreferences = (value: string) => {
    doc.cookie = `money-claims-cookie-preferences=${value}; path=/`;
  };

  afterEach(() => {
    doc.defaultView?.close();
  });

  it('identifies the user to Dynatrace when APM consent is given', () => {
    load(metaTag(USER_ID));

    handlers['UserPreferencesSaved']({analytics: 'off', apm: 'on'});

    expect(dtrum.enable).toHaveBeenCalled();
    expect(dtrum.identifyUser).toHaveBeenCalledWith(USER_ID);
  });

  it('identifies the user only after enabling the agent', () => {
    load(metaTag(USER_ID));

    handlers['UserPreferencesSaved']({analytics: 'off', apm: 'on'});

    const enableOrder = dtrum.enable.mock.invocationCallOrder[0];
    const identifyUser = dtrum.identifyUser as jest.Mock;
    const identifyOrder = identifyUser.mock.invocationCallOrder[0];
    expect(identifyOrder).toBeGreaterThan(enableOrder);
  });

  it('does not identify the user when APM consent is refused', () => {
    load(metaTag(USER_ID));

    handlers['UserPreferencesSaved']({analytics: 'on', apm: 'off'});

    expect(dtrum.disable).toHaveBeenCalled();
    expect(dtrum.identifyUser).not.toHaveBeenCalled();
  });

  it('enables the agent without identifying when no user is signed in', () => {
    load('');

    handlers['UserPreferencesSaved']({analytics: 'off', apm: 'on'});

    expect(dtrum.enable).toHaveBeenCalled();
    expect(dtrum.identifyUser).not.toHaveBeenCalled();
  });

  it('does not identify the user when the meta tag is present but empty', () => {
    load(metaTag(''));

    handlers['UserPreferencesSaved']({analytics: 'off', apm: 'on'});

    expect(dtrum.identifyUser).not.toHaveBeenCalled();
  });

  it('does not throw when the agent does not expose identifyUser', () => {
    load(metaTag(USER_ID), true, false);

    expect(() => handlers['UserPreferencesSaved']({analytics: 'off', apm: 'on'})).not.toThrow();
    expect(dtrum.enable).toHaveBeenCalled();
    expect(dtrum.enableSessionReplay).toHaveBeenCalled();
  });

  const cookieValue = (): string | undefined => {
    const match = doc.cookie.match(/(?:^|;\s*)dt-user-id=([^;]*)/);
    return match ? decodeURIComponent(match[1]) : undefined;
  };

  it('writes the user id to the dt-user-id cookie when APM consent is given', () => {
    load(metaTag(USER_ID));

    handlers['UserPreferencesSaved']({analytics: 'off', apm: 'on'});

    expect(cookieValue()).toBe(USER_ID);
  });

  it('does not write the cookie when APM consent is refused', () => {
    load(metaTag(USER_ID));

    handlers['UserPreferencesSaved']({analytics: 'on', apm: 'off'});

    expect(cookieValue()).toBeUndefined();
  });

  it('clears an existing cookie when consent is withdrawn', () => {
    load(metaTag(USER_ID));
    handlers['UserPreferencesSaved']({analytics: 'off', apm: 'on'});
    expect(cookieValue()).toBe(USER_ID);

    handlers['UserPreferencesSaved']({analytics: 'off', apm: 'off'});

    expect(cookieValue()).toBeUndefined();
  });

  it('does not write the cookie when no user is signed in', () => {
    load('');

    handlers['UserPreferencesSaved']({analytics: 'off', apm: 'on'});

    expect(cookieValue()).toBeUndefined();
  });

  it('still writes the cookie when the agent lacks identifyUser', () => {
    load(metaTag(USER_ID), true, false);

    handlers['UserPreferencesSaved']({analytics: 'off', apm: 'on'});

    expect(cookieValue()).toBe(USER_ID);
  });

  it('does not request the agent or read the user ID before APM consent', () => {
    load(scriptUrlMeta + metaTag(USER_ID), false);
    doc.cookie = 'dt-user-id=stale; path=/';
    const query = jest.spyOn(doc, 'querySelector');

    handlers.UserPreferencesLoaded({analytics: 'off', apm: 'off'});
    handlers.UserPreferencesSaved(rejected);

    expect(doc.scripts).toHaveLength(0);
    expect(query).not.toHaveBeenCalledWith('meta[name="dt-user-id"]');
    expect(cookieValue()).toBeUndefined();
  });

  it('loads the agent once on first acceptance and identifies the user only after it loads', () => {
    load(scriptUrlMeta + metaTag(USER_ID), false);
    handlers.UserPreferencesLoaded(rejected);
    persistPreferences(JSON.stringify(accepted));
    handlers.UserPreferencesSaved(accepted);
    handlers.UserPreferencesSaved(accepted);

    const script = agentScript();
    expect(doc.scripts).toHaveLength(1);
    expect(script.getAttribute('src')).toBe('/rum.js');
    expect(script.type).toBe('text/javascript');
    expect(script.crossOrigin).toBe('anonymous');
    expect(cookieValue()).toBeUndefined();

    window.dtrum = dtrum;
    dispatchLoad(script);

    expect(dtrum.enable).toHaveBeenCalledTimes(1);
    expect(dtrum.enableSessionReplay).toHaveBeenCalledTimes(1);
    expect(dtrum.identifyUser).toHaveBeenCalledWith(USER_ID);
    expect(cookieValue()).toBe(USER_ID);
  });

  it('reuses the server-rendered script while the follow-up script initializes the API', () => {
    load(scriptUrlMeta + serverScript, false);
    persistPreferences(encodeURIComponent(JSON.stringify(accepted)));
    handlers.UserPreferencesLoaded(accepted);
    expect(doc.scripts).toHaveLength(1);
    dispatchLoad(agentScript());
    expect(dtrum.enable).not.toHaveBeenCalled();

    const followUp = doc.head.appendChild(doc.createElement('script'));
    window.dtrum = dtrum;
    dispatchLoad(followUp);
    expect(dtrum.enable).toHaveBeenCalledTimes(1);

    dispatchLoad(agentScript());
    expect(dtrum.enable).toHaveBeenCalledTimes(1);
  });

  it('reuses the loaded agent when consent is withdrawn and granted again', () => {
    load(scriptUrlMeta + metaTag(USER_ID) + serverScript);
    handlers.UserPreferencesLoaded(accepted);
    handlers.UserPreferencesSaved(rejected);
    expect(cookieValue()).toBeUndefined();

    handlers.UserPreferencesSaved(accepted);
    expect(doc.scripts).toHaveLength(1);
    expect(dtrum.disable).toHaveBeenCalledTimes(1);
    expect(dtrum.enable).toHaveBeenCalledTimes(2);
    expect(cookieValue()).toBe(USER_ID);
  });

  it('disables a pending server-rendered agent when the first client preference is already off', () => {
    load(scriptUrlMeta + serverScript + metaTag(USER_ID), false);
    handlers.UserPreferencesLoaded(rejected);
    expect(doc.scripts).toHaveLength(1);
    dispatchLoad(agentScript());

    window.dtrum = dtrum;
    dispatchLoad(doc.head.appendChild(doc.createElement('script')));

    expect(dtrum.disableSessionReplay).toHaveBeenCalledTimes(1);
    expect(dtrum.disable).toHaveBeenCalledTimes(1);
    expect(dtrum.enable).not.toHaveBeenCalled();
    expect(dtrum.identifyUser).not.toHaveBeenCalled();
    expect(cookieValue()).toBeUndefined();
  });

  it('reuses the pending script when consent is withdrawn and granted again before it loads', () => {
    load(scriptUrlMeta, false);
    handlers.UserPreferencesSaved(accepted);
    const pending = agentScript();
    handlers.UserPreferencesSaved(rejected);
    persistPreferences(JSON.stringify(accepted));
    handlers.UserPreferencesSaved(accepted);

    expect(doc.scripts).toHaveLength(1);
    expect(agentScript()).toBe(pending);
    window.dtrum = dtrum;
    dispatchLoad(pending);
    expect(dtrum.enable).toHaveBeenCalledTimes(1);
    expect(dtrum.disable).not.toHaveBeenCalled();
  });

  it.each(['initial', 'follow-up'])('honours local withdrawal during the %s script even if the cookie still says on', stage => {
    load(scriptUrlMeta + metaTag(USER_ID), false);
    persistPreferences(JSON.stringify(accepted));
    handlers.UserPreferencesSaved(accepted);
    let pending = agentScript();
    if (stage === 'follow-up') {
      dispatchLoad(pending);
      pending = doc.head.appendChild(doc.createElement('script'));
    }
    handlers.UserPreferencesSaved(rejected);
    window.dtrum = dtrum;
    dispatchLoad(pending);

    expect(dtrum.disableSessionReplay).toHaveBeenCalledTimes(1);
    expect(dtrum.disable).toHaveBeenCalledTimes(1);
    expect(dtrum.enable).not.toHaveBeenCalled();
    expect(dtrum.enableSessionReplay).not.toHaveBeenCalled();
    expect(dtrum.identifyUser).not.toHaveBeenCalled();
    expect(cookieValue()).toBeUndefined();
  });

  it.each([
    ['withdrawn', JSON.stringify(rejected)],
    ['cleared', '; Max-Age=0'],
    ['malformed', 'invalid JSON'],
    ['incorrectly encoded', '%zz'],
    ['incomplete', '{"apm":"on"}'],
  ])('does not activate a pending agent after preferences are %s in another tab', (_, value) => {
    load(scriptUrlMeta + metaTag(USER_ID), false);
    persistPreferences(JSON.stringify(accepted));
    handlers.UserPreferencesSaved(accepted);
    dispatchLoad(agentScript());

    // Another tab changes the shared cookie without emitting a local preference event.
    persistPreferences(value);
    window.dtrum = dtrum;
    dispatchLoad(doc.head.appendChild(doc.createElement('script')));

    expect(dtrum.enable).not.toHaveBeenCalled();
    expect(dtrum.enableSessionReplay).not.toHaveBeenCalled();
    expect(dtrum.identifyUser).not.toHaveBeenCalled();
    expect(dtrum.disableSessionReplay).toHaveBeenCalled();
    expect(dtrum.disable).toHaveBeenCalled();
    expect(cookieValue()).toBeUndefined();
  });

  it.each(['dynamic', 'server-rendered', 'follow-up'])('allows an explicit retry after a failed %s script', stage => {
    load(scriptUrlMeta + (stage === 'server-rendered' ? serverScript : ''), false);
    persistPreferences(JSON.stringify(accepted));
    handlers.UserPreferencesLoaded(accepted);
    const initial = agentScript();
    let failed = initial;
    if (stage === 'follow-up') {
      dispatchLoad(initial);
      failed = doc.head.appendChild(doc.createElement('script'));
      failed.src = 'https://js-cdn.dynatrace.com/agent.js';
    }
    failed.dispatchEvent(new doc.defaultView!.Event('error'));
    expect(agentScript()).toBeNull();

    window.dtrum = dtrum;
    dispatchLoad(doc.head.appendChild(doc.createElement('script')));
    expect(dtrum.enable).not.toHaveBeenCalled();
    window.dtrum = undefined;
    handlers.UserPreferencesSaved(accepted);
    expect(agentScript()).not.toBe(initial);
    window.dtrum = dtrum;
    dispatchLoad(agentScript());
    expect(dtrum.enable).toHaveBeenCalledTimes(1);
  });

  it('ignores unrelated resource loads and script failures while waiting for Dynatrace', () => {
    load(scriptUrlMeta, false);
    persistPreferences(JSON.stringify(accepted));
    handlers.UserPreferencesSaved(accepted);
    const pending = agentScript();
    const unrelated = doc.head.appendChild(doc.createElement('script'));
    unrelated.src = '/unrelated.js';
    unrelated.dispatchEvent(new doc.defaultView!.Event('error'));
    expect(agentScript()).toBe(pending);

    window.dtrum = dtrum;
    doc.body.appendChild(doc.createElement('img')).dispatchEvent(new doc.defaultView!.Event('load'));
    expect(dtrum.enable).not.toHaveBeenCalled();
    dispatchLoad(pending);
    expect(dtrum.enable).toHaveBeenCalledTimes(1);
  });

  it.each(['', '<meta name="dt-script-url" content="">'])('skips loading without a configured URL (%s)', head => {
    load(head, false);

    handlers.UserPreferencesSaved(accepted);
    expect(doc.scripts).toHaveLength(0);
  });
});
