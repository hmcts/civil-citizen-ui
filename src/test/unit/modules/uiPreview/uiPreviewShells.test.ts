import config from 'config';
import {JSDOM} from 'jsdom';
import {renderPresentation} from '../../../utils/renderPresentationPages';

const original = {...process.env};
const dynatraceUrl = config.get<string>('services.dynatrace.url');
const dynatraceScripts = (root: ParentNode) => Array.from(root.querySelectorAll('script[src]'))
  .filter(script => script.getAttribute('src') === dynatraceUrl);

afterEach(() => {process.env = {...original};});
describe('preview telemetry exclusion preserves real production shells', () => {
  it.each([
    'claim-details-tpl.njk', 'claim-details-tpl-dashboard.njk', 'features/dashboard/dashboard.njk',
    'features/public/cookies/cookies-view.njk', 'features/public/contact-cnbc.njk', 'features/public/contact-mediation.njk',
  ])(
    'gates script and noscript external telemetry in %s', view => {
      const locals = {user: {id: 'synthetic-user'}, nonceValue: 'nonce-value', nonceDataLayer: 'nonce-data', nonceWebChat: 'nonce-chat', webChatEnabled: true, webChatConfig: {buttonContainerId: 'chat', uuid: 'test', tenant: 'test', channel: 'test', channelUuid: 'test'}};
      process.env.NODE_ENV = 'production'; process.env.UI_PREVIEW_ENABLED = 'true';
      const optedIn = {...locals, apmConsentGranted: true};
      const production = renderPresentation(view, optedIn);
      const withoutConsent = renderPresentation(view, locals);
      expect(withoutConsent).toContain('dt-script-url');
      expect(dynatraceScripts(JSDOM.fragment(withoutConsent))).toHaveLength(0);
      expect(dynatraceScripts(JSDOM.fragment(production))).toHaveLength(1);
      process.env.NODE_ENV = 'e2eTest'; process.env.UI_PREVIEW_ENABLED = 'true';
      const preview = renderPresentation(view, optedIn);
      expect(production).toContain('googletagmanager.com/gtm.js'); expect(production).toContain('googletagmanager.com/ns.html');
      expect(production).toContain('dt-user-id'); expect(production).toContain('nonce-value');
      expect(preview).not.toMatch(/googletagmanager|js-cdn\.dynatrace|dynatrace-rum-script|dt-script-url|dt-user-id|vcc-eu4\.8x8/);
      if (view.includes('contact-')) expect(production).toContain('vcc-eu4.8x8');
      const dom = new JSDOM(preview);
      try {
        expect(dynatraceScripts(dom.window.document)).toHaveLength(0);
        const main = dom.window.document.querySelector('script[src^="/main"][src$=".js"]');
        expect(main).not.toBeNull(); expect(production).toContain(`src="${main!.getAttribute('src')}"`);
      } finally {dom.window.close();}
      // False/missing flags preserve exact production markup despite e2e auth.
      process.env.UI_PREVIEW_ENABLED = 'false';
      expect(renderPresentation(view, optedIn)).toBe(production);
    });
});
