import * as path from 'path';
import * as nunjucks from 'nunjucks';

/**
 * Renders the real macro/dynatrace.njk partial. The base templates only include it,
 * so this covers the guard and the emitted markup without needing the application's
 * full nunjucks environment (govuk macros, translation globals and filters).
 */
describe('macro/dynatrace.njk', () => {
  const DYNATRACE_URL = 'https://dt.example/rum.js';
  const USER_ID = '1ab2c3d4-5e6f-7081-92a3-b4c5d6e7f809';
  const EMAIL = 'citizen@example.com';

  let env: nunjucks.Environment;

  beforeAll(() => {
    env = nunjucks.configure([path.join(process.cwd(), 'src/main/views')], {autoescape: true});
  });

  const render = (context: Record<string, unknown> = {}) =>
    env.render('macro/dynatrace.njk', {dynatraceUrl: DYNATRACE_URL, ...context});

  const metaTag = (html: string) => html.match(/<meta name="dt-user-id"[^>]*>/)?.[0];

  it('renders the user id as the correlation key for a signed in user', () => {
    const html = render({user: {id: USER_ID, email: EMAIL}});

    expect(metaTag(html)).toBe(`<meta name="dt-user-id" content="${USER_ID}">`);
  });

  it('omits the meta tag when there is no authenticated session', () => {
    expect(metaTag(render())).toBeUndefined();
  });

  it('omits the meta tag when the user has no id', () => {
    expect(metaTag(render({user: {email: EMAIL}}))).toBeUndefined();
  });

  it('never emits the email address', () => {
    const html = render({user: {id: USER_ID, email: EMAIL}});

    expect(html).not.toContain(EMAIL);
    expect(html).not.toContain('@');
  });

  it('escapes the id rather than emitting it raw', () => {
    const html = render({user: {id: '"><script>alert(1)</script>'}});

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&quot;&gt;&lt;script&gt;');
  });

  it('always loads the Dynatrace agent, signed in or not', () => {
    expect(render()).toContain(`src="${DYNATRACE_URL}"`);
    expect(render({user: {id: USER_ID}})).toContain(`src="${DYNATRACE_URL}"`);
  });

  describe('user type, for attributing the journeys both parties share (DTSCCI-7234)', () => {
    const NONCE = 'test-nonce-value';

    const userTypeScript = (html: string) =>
      html.match(/<script nonce="[^"]*">window\.hmctsUserType = [^<]*<\/script>/)?.[0];

    it('emits the variable for a claimant', () => {
      const html = render({hmctsUserType: 'claimant', nonceValue: NONCE});

      expect(userTypeScript(html)).toBe(`<script nonce="${NONCE}">window.hmctsUserType = "claimant";</script>`);
    });

    it('emits the variable for a defendant', () => {
      const html = render({hmctsUserType: 'defendant', nonceValue: NONCE});

      expect(userTypeScript(html)).toBe(`<script nonce="${NONCE}">window.hmctsUserType = "defendant";</script>`);
    });

    // Outside a claim there is no role to report, so the dashboard, the eligibility pages and the
    // claim creation journey emit nothing rather than guessing or defaulting to one party.
    it('emits nothing when there is no user type, which is every page outside a claim', () => {
      expect(userTypeScript(render({nonceValue: NONCE}))).toBeUndefined();
      expect(render({nonceValue: NONCE})).not.toContain('hmctsUserType');
    });

    // The inline script would be blocked by the Content Security Policy without a nonce.
    it('carries the nonce the policy requires', () => {
      expect(render({hmctsUserType: 'claimant', nonceValue: NONCE})).toContain(`nonce="${NONCE}"`);
    });

    it('escapes the value rather than emitting it raw', () => {
      const html = render({hmctsUserType: '"></script><script>alert(1)</script>', nonceValue: NONCE});

      expect(html).not.toContain('<script>alert(1)</script>');
    });
  });
});
