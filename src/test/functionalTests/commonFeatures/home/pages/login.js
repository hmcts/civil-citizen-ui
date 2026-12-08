const I = actor();
const config = require('../../../../config');
const cuiCookies = require('../../../specClaimHelpers/fixtures/cookies/cuiCookies');
const cmcCookies = require('../../../specClaimHelpers/fixtures/cookies/cmcCookies');
const idamCookies = require('../../../specClaimHelpers/fixtures/cookies/idamCookies');
const generateExuiCookies = require('../../../specClaimHelpers/fixtures/cookies/exuiCookies');

const fields = {
  username: 'input[id="username"]',
  email: 'input[id="email"], input[name="email"]', // new HMCTS Access
  password: 'input[id="password"], input[name="password"]',
};

const buttons = {
  submit: '#login-submit-btn, button[type="submit"], input[type="submit"], input.button',

  hmctsSignIn: 'a[href="/enter-email"]',
  continue: 'button.govuk-button[type="submit"]',

  acceptCookies: 'button[id="cookie-accept-submit"]',
  hideMessage: 'button[name="hide-accepted"]',
};

class LoginPage {
  async #signOutIfNeeded() {
    const isSignedIn = await I.grabNumberOfVisibleElements('a[href="/logout"]');

    if (isSignedIn) {
      // The timeout warning stores the expiry in localStorage, which survives
      // cookie clearing and is shared by the whole Playwright context.
      await I.executeScript(() => {
        try {
          window.localStorage.removeItem('civilCitizenSessionExpiresAt');
          window.localStorage.removeItem('civilCitizenTimeoutWarning');
          window.localStorage.removeItem('timeUserLastInteractedWithPage');
        } catch (error) {
          // Storage may be inaccessible on blank or restricted documents.
          if (error.name !== 'SecurityError') throw error;
          console.warn('Session localStorage is inaccessible');
        }
      });
      await I.usePlaywrightTo('complete citizen sign-out', async ({page}) => {
        const logoutUrl = await page.locator('a[href="/logout"]')
          .first().evaluate(element => element.href);
        let endSessionStatus;

        const trackEndSession = response => {
          if (new URL(response.url()).pathname === '/o/endSession') {
            endSessionStatus = response.status();
          }
        };

        page.on('response', trackEndSession);

        try {
          await page.goto(logoutUrl, {waitUntil: 'domcontentloaded'});
        } catch (error) {
          const cookies = await page.context().cookies(logoutUrl);
          const sessionCleared = !cookies.some(
            cookie => cookie.name === 'citizen-ui-session',
          );

          console.log(
            `Logout diagnostics: endSessionStatus=${endSessionStatus}, sessionCleared=${sessionCleared}`,
          );

          if (!String(error).includes('ERR_ABORTED') ||
              endSessionStatus !== 204 || !sessionCleared) {
            throw error;
          }

          console.log('IDAM logout completed with HTTP 204');
        } finally {
          page.off('response', trackEndSession);
        }
      });
      // Wait for sign-out redirects to complete before opening another page.
      // This prevents navigation cancellation in WebKit.
      for (let waited = 0; waited < 15; waited++) {
        if (await I.grabNumberOfVisibleElements(`${buttons.hmctsSignIn}, ${fields.email}, ${fields.username}`) > 0) {
          break;
        }
        await I.wait(1);
      }
    }
  }

  async openCitizenLogin() {
    const isPlaywrightActive = await I.isPlaywright();
    console.log('Is Playwright active?', isPlaywrightActive);

    if (isPlaywrightActive) {
      await this.#signOutIfNeeded();
      await I.clearCookie();
      await I.setCookie([...idamCookies, ...cuiCookies]);
    }
    await I.amOnPage('/');
  }

  async openOCMC() {
    await I.clearCookie();
    await I.setCookie([...idamCookies, ...cmcCookies]);
    await I.amOnPage('https://moneyclaims.aat.platform.hmcts.net');
  }

  async openManageCase() {
    await I.clearCookie();
    await I.setCookie(idamCookies);
    await I.amOnPage(config.url.manageCase);
  }

  async acceptCookies() {
    await I.click(buttons.acceptCookies);
    await I.click(buttons.hideMessage);
  }

  async #loginUsingHmctsAccess(email, password) {
    // LaunchDarkly flag: hmcts-access-migration-enabled
    // When enabled, HMCTS Access displays the new sign-in journey.

    const signInLinkVisible =
      await I.grabNumberOfVisibleElements(buttons.hmctsSignIn);

    // First screen: "Sign in or create an account"
    if (signInLinkVisible > 0) {
      await I.click(buttons.hmctsSignIn);
    }

    // Second screen: enter email address
    await I.waitForContent(
      'Enter your email address',
      config.WaitForText,
    );

    await I.waitForVisible(
      fields.email,
      config.WaitForText,
    );

    await I.fillField(fields.email, email);

    await I.waitForClickable(
      buttons.continue,
      config.WaitForText,
    );

    await I.click(buttons.continue);

    // Third screen: enter password
    await I.waitForContent(
      'Enter your password',
      config.WaitForText,
    );

    await I.waitForVisible(
      fields.password,
      config.WaitForText,
    );

    await I.fillField(fields.password, password);

    await I.waitForClickable(
      buttons.continue,
      config.WaitForText,
    );

    // Allow the authenticated redirect to finish before a step retry can resubmit.
    await I.click(buttons.continue, null, {timeout: config.WaitForText * 1000});
  }

  async #login(email, password, endpoint, attempts = 0) {
    const MAX_ATTEMPTS = 2;

    /*
     * LaunchDarkly flag:
     * hmcts-access-migration-enabled
     *
     * Toggle ON:
     * HMCTS Access displays the new sign-in journey.
     *
     * Toggle OFF:
     * Legacy IDAM displays the existing email and password form.
     *
     * LaunchDarkly controls which UI is displayed.
     * The automation detects the UI and selects the correct login flow.
     */
    // Wait for either HMCTS Access or legacy IDAM to become available.
    let isHmctsAccessMigrationEnabled = false;
    let loginScreenDetected = false;

    for (let waited = 0; waited < 60; waited += 2) {
      const url = await I.grabCurrentUrl();

      const hmctsAccessVisible =
        url.includes('/sign-in-or-create') ||
        url.includes('/enter-email') ||
        await I.grabNumberOfVisibleElements(buttons.hmctsSignIn) > 0 ||
        await I.grabNumberOfVisibleElements(fields.email) > 0;

      const legacyIdamVisible =
        await I.grabNumberOfVisibleElements(fields.username) > 0;

      if (hmctsAccessVisible || legacyIdamVisible) {
        isHmctsAccessMigrationEnabled = hmctsAccessVisible;
        loginScreenDetected = true;
        console.log(`Login screen detected: ${url}`);
        break;
      }

      await I.wait(2);
    }

    if (!loginScreenDetected) {
      const url = await I.grabCurrentUrl();
      throw new Error(
        `Neither HMCTS Access nor legacy IDAM login screen appeared: ${url}`,
      );
    }

    if (isHmctsAccessMigrationEnabled) {
      console.log(
        'hmcts-access-migration-enabled: ON - using HMCTS Access login',
      );

      await this.#loginUsingHmctsAccess(email, password);
    } else {
      console.log(
        'hmcts-access-migration-enabled: OFF - using legacy IDAM login',
      );

      // Existing legacy IDAM flow remains unchanged
      await I.waitForContent(
        'Email address',
        config.WaitForText,
      );

      await I.waitForVisible(fields.username);
      await I.fillField(fields.username, email);
      await I.fillField(fields.password, password);
      await I.waitForVisible(buttons.submit);
      await I.clickWithRetry(buttons.submit, 2);
    }

    // Wait for the sign-in to finish: until the browser has left the sign-in pages and the sign-in callback
    // (which can take over a minute on AAT), or an error page shows. Opening another page while the callback
    // was still running cancelled it, so the session was never saved; the next page then signed in again and
    // CUI sent it to the claims list instead.
    let url = await I.grabCurrentUrl();
    for (let waited = 0; waited < 90; waited += 3) {
      await I.wait(3);
      url = await I.grabCurrentUrl();
      const signingIn = /idam|hmcts-access/.test(new URL(url).hostname) || url.includes('/oauth2/callback');
      if (url.includes(endpoint) || !signingIn) {
        break;
      }
      if (await I.grabNumberOfVisibleElements('//*[contains(text(),"Something went wrong") or contains(text(),"504 Gateway Time-out")]') > 0) {
        break;
      }
    }

    if (!url.includes(endpoint)) {
      if (attempts >= MAX_ATTEMPTS) {
        throw new Error(`Login failed after ${MAX_ATTEMPTS} attempts`);
      }
      if (!await I.handleKnownErrorsAndGoBack([], {goBack: false})) {
        return;
      }
      // Open the page again rather than going back: going back after an HMCTS Access sign-in lands on its
      // password page, which the retry cannot sign in from, and in Chromium going back after the sign-in
      // POST fails with ERR_CACHE_MISS. The page signs in again only if the session was not set.
      const onSignInPage = /idam|hmcts-access/.test(new URL(url).hostname);
      await I.amOnPage(onSignInPage ? endpoint : new URL(endpoint, url).href);
      if ((await I.grabCurrentUrl()).includes(endpoint)) {
        await I.seeInCurrentUrl(endpoint);
        return;
      }
      await this.#login(email, password, endpoint, attempts + 1);
    }
    await I.seeInCurrentUrl(endpoint);
  }

  async citizenLogin(email, password) {
    await this.#login(email, password, '/dashboard');
  }

  async citizenLoginForClaimLinking(email, password) {
    const acceptAdditionalCookies =
      '//button[contains(normalize-space(.), "Accept additional cookies")]';

    const combinedSignInHeading =
      '//*[contains(normalize-space(.), "Sign in or create an account")]';

    const combinedEmailField =
      'input[id="username"], input[name="username"], input[id="email"], input[name="email"]';

    const combinedPasswordField =
      'input[id="password"], input[name="password"]';

    const maxWaitSeconds = Number(config.WaitForText) || 60;
    let currentUrl = '';

    for (let second = 0; second < maxWaitSeconds; second++) {
      currentUrl = await I.grabCurrentUrl();

      const cookieButtonVisible =
        await I.grabNumberOfVisibleElements(
          acceptAdditionalCookies,
        );

      if (cookieButtonVisible > 0) {
        await I.click(acceptAdditionalCookies);
        await I.wait(1);
        continue;
      }

      const combinedHeadingVisible =
        await I.grabNumberOfVisibleElements(
          combinedSignInHeading,
        );

      const combinedEmailVisible =
        await I.grabNumberOfVisibleElements(
          combinedEmailField,
        );

      const combinedPasswordVisible =
        await I.grabNumberOfVisibleElements(
          combinedPasswordField,
        );

      if (
        combinedHeadingVisible > 0 &&
        combinedEmailVisible > 0 &&
        combinedPasswordVisible > 0
      ) {
        console.log(
          'Claim-linking journey: using combined HMCTS Access sign-in form',
        );

        await I.fillField(combinedEmailField, email);
        await I.fillField(combinedPasswordField, password);
        await I.waitForVisible(buttons.submit);
        await I.clickWithRetry(buttons.submit, 2);

        /*
         * Do not wait for the security-code page here.
         * The claim-linking page object handles the PIN page.
         */
        return;
      }

      const signInLinkVisible =
        await I.grabNumberOfVisibleElements(
          buttons.hmctsSignIn,
        );

      const emailFieldVisible =
        await I.grabNumberOfVisibleElements(fields.email);

      if (signInLinkVisible > 0 || emailFieldVisible > 0) {
        await this.#login(
          email,
          password,
          '/first-contact',
        );
        return;
      }

      await I.wait(1);
    }

    throw new Error(
      `HMCTS Access sign-in page did not become available. Final URL: ${currentUrl}`,
    );
  }

  async ocmcLogin(email, password) {
    await this.#login(email, password, '/eligibility');
  }

  async caseworkerLogin(email, password) {
    const exuiCookies = await generateExuiCookies({email, password});
    await I.setCookie(exuiCookies);
    await this.#login(email, password, '/work/my-work/list');
  }
}

module.exports = new LoginPage();
