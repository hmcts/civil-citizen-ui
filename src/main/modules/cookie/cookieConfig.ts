import cookieManager from '@hmcts/cookie-manager';

const pushCookiePreferencesEvent = (preferences: Preferences) => {
  const dataLayer = window.dataLayer || [];
  dataLayer.push({'event': 'Cookie Preferences', 'cookiePreferences': preferences});
};

// The IDAM user id is rendered into a meta tag by the base templates. It is the
// correlation key for claim creation business events, where there is no case id
// until the claim is submitted. Read from the DOM rather than an inline script so
// no CSP nonce is involved.
const getDynatraceUserId = (): string | undefined => {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="dt-user-id"]');
  return meta?.content || undefined;
};

// APM asked for the id in a cookie as well as on the session, so Dynatrace can
// capture it as a request attribute for business events. Session scoped, so it
// does not outlive the browser session, and written here rather than server side
// so it is only ever set after the citizen has accepted APM cookies.
const DT_USER_ID_COOKIE = 'dt-user-id';
const DT_SCRIPT_ID = 'dynatrace-rum-script';
const PREFERENCES_COOKIE_NAME = 'money-claims-cookie-preferences';
let localApmConsent = false;

const cookieAttributes = (): string =>
  `path=/; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;

const setDynatraceUserIdCookie = (userId: string): void => {
  document.cookie = `${DT_USER_ID_COOKIE}=${encodeURIComponent(userId)}; ${cookieAttributes()}`;
};

const clearDynatraceUserIdCookie = (): void => {
  document.cookie = `${DT_USER_ID_COOKIE}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; ${cookieAttributes()}`;
};

const hasPersistedApmConsent = (): boolean => {
  const prefix = `${PREFERENCES_COOKIE_NAME}=`;
  try {
    const cookie = document.cookie.split(/;\s*/).find(entry => entry.startsWith(prefix));
    if (!cookie) {
      return false;
    }
    const preferences = JSON.parse(decodeURIComponent(cookie.slice(prefix.length)));
    return preferences?.apm === 'on' && preferences.analytics !== undefined;
  } catch {
    return false;
  }
};

const stopWaitingForDynatrace = (): void => {
  document.removeEventListener('load', onDynatraceScriptEvent, true);
  document.removeEventListener('error', onDynatraceScriptEvent, true);
};

const onDynatraceScriptEvent = (event: Event): void => {
  const script = event.target as HTMLScriptElement;
  if (script.tagName !== 'SCRIPT') {
    return;
  }

  if (event.type === 'error') {
    // Only the initial script has our ID. The agent can fetch another script from Dynatrace.
    if (script.id === DT_SCRIPT_ID || /^https:\/\/[\w.-]+\.dynatrace\.com\//.test(script.src)) {
      stopWaitingForDynatrace();
      script.remove();
      document.getElementById(DT_SCRIPT_ID)?.remove();
    }
    return;
  }

  if (window.dtrum) {
    // Another tab can withdraw consent without sending a preference event here.
    applyDynatracePreference(localApmConsent && hasPersistedApmConsent());
  }
};

const applyDynatracePreference = (apmConsentGranted: boolean): void => {
  if (!apmConsentGranted) {
    clearDynatraceUserIdCookie();
  }

  const dtrum = window.dtrum;
  if (!dtrum) {
    return;
  }

  stopWaitingForDynatrace();
  if (apmConsentGranted) {
    dtrum.enable();
    dtrum.enableSessionReplay();

    // Must follow enable(): identifyUser is ignored while the agent is disabled.
    const userId = getDynatraceUserId();
    if (userId) {
      if (typeof dtrum.identifyUser === 'function') {
        dtrum.identifyUser(userId);
      }
      setDynatraceUserIdCookie(userId);
    }
  } else {
    dtrum.disableSessionReplay();
    dtrum.disable();
  }
};

const prepareDynatraceScript = (): void => {
  const existing = document.getElementById(DT_SCRIPT_ID);
  // A server-rendered agent may still need disabling if consent changed during page load.
  if (!existing && !localApmConsent) {
    return;
  }

  const url = document.querySelector<HTMLMetaElement>('meta[name="dt-script-url"]')?.content;
  if (!url) {
    return;
  }

  document.addEventListener('load', onDynatraceScriptEvent, true);
  document.addEventListener('error', onDynatraceScriptEvent, true);
  if (existing) {
    return;
  }

  const script = document.createElement('script');
  script.id = DT_SCRIPT_ID;
  script.type = 'text/javascript';
  script.crossOrigin = 'anonymous';
  script.src = url;
  document.head.appendChild(script);
};

const updateDynatracePreference = (preferences: Preferences): void => {
  localApmConsent = preferences.apm === 'on';
  if (!window.dtrum) {
    prepareDynatraceScript();
  }

  applyDynatracePreference(localApmConsent);
};

cookieManager.on('UserPreferencesLoaded', (preferences: Preferences) => {
  pushCookiePreferencesEvent(preferences);
  updateDynatracePreference(preferences);
});

cookieManager.on('UserPreferencesSaved', (preferences: Preferences) => {
  pushCookiePreferencesEvent(preferences);
  updateDynatracePreference(preferences);
});

const config = {
  userPreferences: {
    cookieName: PREFERENCES_COOKIE_NAME,
  },
  cookieManifest: [
    {
      categoryName: 'essential',
      optional: false,
      cookies: [
        'citizen-ui-session',
        'citizen-ui-session.sig',
        'eligibility',
        'firstContact',
        'caseReference',
        'lang',
        'newDeadlineDate',
      ],
    },
    {
      categoryName: 'analytics',
      cookies: [
        '_ga',
        '_gid',
        '_gat_UA-',
        '_gat',
      ],
    },
    {
      categoryName: 'apm',
      cookies: [
        DT_USER_ID_COOKIE,
        'dtCookie',
        'dtLatC',
        'dtPC',
        'dtSa',
        'rxVisitor',
        'rxvt',
      ],
    },
  ],
};

cookieManager.init(config);

declare global {
  interface Window {
    dataLayer: Record<string, unknown>[];
    dtrum?: DtrumApi;
  }
}

interface DtrumApi {
  enable(): void;
  enableSessionReplay(): void;
  disable(): void;
  disableSessionReplay(): void;
  // Optional on purpose: not every deployed agent version exposes identifyUser, and
  // this handler runs on UserPreferencesLoaded. An unguarded call against an older
  // agent would throw there and take out cookie handling for the whole page.
  identifyUser?(userId: string): void;
}

interface Preferences {
  analytics: string;
  apm: string;
}
