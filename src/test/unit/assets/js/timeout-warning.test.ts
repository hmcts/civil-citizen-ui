/**
 * Uses manual JSDOM setup instead of @jest-environment jsdom to avoid
 * virtualConsole.sendTo incompatibility with jsdom 28.
 */
const {JSDOM} = require('jsdom');

export {};

describe('TimeoutWarning', () => {
  let dialog: HTMLDialogElement;
  let moduleInstance: {
    numberToWords: (n: number) => string;
    init: () => void;
    openDialog: () => void;
    closeDialog: () => void;
    completeRenewal: () => void;
    isDialogOpen: () => boolean;
    resetIdleTime: () => void;
    renewAfterActivity: () => Promise<void> | undefined;
    checkIfShouldHaveTimedOut: () => void;
    extendTimeOnServer: (callback?: (response: {extended: boolean; expiresAt: number}) => void) => void;
    redirect: () => Promise<void>;
    redirectToTimeoutPage: () => void;
    clearWarningTimers: () => void;
    clearTimers: () => void;
    handleStorageChange: (event: StorageEvent) => void;
    sessionExpiresAt: number;
    scheduleWarningFromExpiry: () => void;
    dialogSupported: () => boolean;
    startUiCountdown: () => void;
    minutesTimeOutModalVisible: number;
  };
  let initTimeoutWarning: () => void;
  let TimeoutWarning: new (dialog: HTMLDialogElement) => typeof moduleInstance;

  function anotherTab(issuedAt: number) {
    const other = dialog.cloneNode(true) as HTMLDialogElement;
    other.dataset.sessionIdentity = String(issuedAt);
    return new TimeoutWarning(other);
  }

  function mockRenewalResponse(status: number) {
    const send = jest.fn(function (this: {status: number; response: object; onloadend: () => void}) {
      this.status = status;
      this.response = status === 200 ? {extended: true, expiresAt: Date.now() + 5400000} : {extended: false};
      this.onloadend();
    });
    const open = jest.fn();
    const setRequestHeader = jest.fn();
    (global as unknown as {XMLHttpRequest: unknown}).XMLHttpRequest = jest.fn(() => ({open, send, setRequestHeader}));
    return {open, send, setRequestHeader};
  }

  function pendingRenewal() {
    const request = {open: jest.fn(), setRequestHeader: jest.fn(), send: jest.fn(), status: 200, response: {}, onloadend: () => {}};
    (global as unknown as {XMLHttpRequest: unknown}).XMLHttpRequest = jest.fn(() => request);
    return request;
  }

  function dispatchStorage(key: string, newValue: string | null) {
    window.dispatchEvent(new window.StorageEvent('storage', {key, newValue, storageArea: window.localStorage}));
  }

  // A same-document URL lets JSDOM perform the actual navigation.
  function useTimeoutFragment() {
    dialog.dataset.urlRedirect = '#session-timeout';
    moduleInstance = new TimeoutWarning(dialog);
  }

  beforeEach(() => {
    jest.useFakeTimers();
    const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
      url: 'http://localhost/',
      pretendToBeVisual: true,
    });
    (global as unknown as { window: Window }).window = dom.window as unknown as Window;
    (global as unknown as { document: Document }).document = dom.window.document;
    (global as unknown as { HTMLDialogElement: unknown }).HTMLDialogElement = dom.window.HTMLDialogElement;
    mockRenewalResponse(200);
    global.fetch = jest.fn();
    document.body.innerHTML = `
      <div id="main-content" class="govuk-modal-dialogue-inert-container"></div>
      <div class="govuk-timeout-warning-fallback"></div>
      <dialog class="govuk-timeout-warning"
        data-module="govuk-timeout-warning"
        data-minutes-idle-timeout="25"
        data-minutes-modal-visible="5"
        data-url-redirect="/session-timeout"
        data-url-extend="/session/extend"
        data-session-identity="100"
        data-csrf-token="page-token"
        data-timer-text="We will sign you out in "
        data-timer-extra-text="This is to protect your data."
        data-timer-redirect-text="You are about to be redirected">
        <div class="govuk-timeout-warning__timer timer"></div>
        <div class="govuk-timeout-warning__at-timer at-timer"></div>
        <button type="button" class="js-dialog-close">Stay signed in</button>
        <div class="js-renewal-error" hidden></div>
      </dialog>
    `;
    dialog = document.querySelector('[data-module="govuk-timeout-warning"]') as HTMLDialogElement;
    dialog.showModal = jest.fn(function (this: HTMLDialogElement) {
      this.open = true;
    });
    dialog.close = jest.fn(function (this: HTMLDialogElement) {
      this.open = false;
    });

    ({TimeoutWarning, initTimeoutWarning} = require('../../../../main/assets/js/timeout-warning.js'));
    moduleInstance = new TimeoutWarning(dialog);
  });

  afterEach(() => {
    window.close();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('converts numbers to words for screen readers', () => {
    expect(moduleInstance.numberToWords(0)).toBe('zero');
    expect(moduleInstance.numberToWords(21)).toBe('twenty one');
    expect(moduleInstance.numberToWords(105)).toBe('one hundred five');
    expect(moduleInstance.numberToWords(1001)).toBe('one thousand one');
    expect(moduleInstance.numberToWords(1000000000000)).toBe('');
  });

  it('initialises interaction listeners and records activity', () => {
    const addEventListener = jest.spyOn(window, 'addEventListener');
    const checkExpiry = jest.spyOn(moduleInstance, 'checkIfShouldHaveTimedOut');

    moduleInstance.init();
    window.dispatchEvent(new window.PageTransitionEvent('pageshow', {persisted: false}));

    expect(checkExpiry).not.toHaveBeenCalled();
    expect(addEventListener).toHaveBeenCalledWith('load', expect.any(Function), {passive: true});
    expect(window.localStorage.getItem('timeUserLastInteractedWithPage')).not.toBeNull();
  });

  it('renews the session immediately when a form value changes', () => {
    const extend = jest.spyOn(moduleInstance, 'extendTimeOnServer').mockImplementation((callback) => {
      callback?.({extended: true, expiresAt: Date.now() + 120000});
    });

    moduleInstance.init();
    window.dispatchEvent(new window.Event('change'));

    expect(extend).toHaveBeenCalledTimes(1);
  });

  it.each([403, 503])('debounces activity and preserves the cooldown and expiry after HTTP %i', (status) => {
    const {send} = mockRenewalResponse(status);
    const expiry = Date.now() + 30 * 60000;
    moduleInstance.sessionExpiresAt = expiry;
    moduleInstance.init();
    window.dispatchEvent(new window.Event('mousemove'));
    jest.advanceTimersByTime(2000);
    window.dispatchEvent(new window.Event('scroll'));
    jest.advanceTimersByTime(2999);
    expect(send).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(send).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new window.Event('change'));
    window.dispatchEvent(new window.Event('keyup'));
    jest.advanceTimersByTime(59000);
    expect(send).toHaveBeenCalledTimes(1);
    expect(moduleInstance.sessionExpiresAt).toBe(expiry);
    expect(global.fetch).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1000);
    window.dispatchEvent(new window.Event('change'));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('renews during continuous activity even without a three-second pause', () => {
    const {send} = mockRenewalResponse(200);
    moduleInstance.init();
    for (let seconds = 0; seconds < 60; seconds++) {
      window.dispatchEvent(new window.Event('mousemove'));
      jest.advanceTimersByTime(1000);
    }
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps a failed attempt local and shares a subsequent success with both tabs', async () => {
    const healthy = anotherTab(100);
    const failed = mockRenewalResponse(403);
    await moduleInstance.renewAfterActivity();
    await moduleInstance.renewAfterActivity();
    expect(failed.send).toHaveBeenCalledTimes(1);
    const ok = mockRenewalResponse(200);
    await healthy.renewAfterActivity();
    await anotherTab(100).renewAfterActivity();
    expect(ok.send).toHaveBeenCalledTimes(1);
  });

  it('serializes simultaneous automatic attempts when Web Locks are available', async () => {
    const healthy = anotherTab(100);
    let queue = Promise.resolve();
    const request = jest.fn((_name: string, run: () => Promise<void>) => {
      queue = queue.then(run);
      return queue;
    });
    Object.defineProperty(window.navigator, 'locks', {value: {request}});
    const {send} = mockRenewalResponse(200);
    await Promise.all([moduleInstance.renewAfterActivity(), moduleInstance.renewAfterActivity(), healthy.renewAfterActivity()]);
    expect(request).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('falls back to the per-tab cooldown when the browser denies Web Locks', async () => {
    const request = jest.fn().mockRejectedValue(new window.DOMException('Locks disabled', 'SecurityError'));
    Object.defineProperty(window.navigator, 'locks', {value: {request}});
    const {send} = mockRenewalResponse(403);
    await moduleInstance.renewAfterActivity();
    await moduleInstance.renewAfterActivity();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it.each(['AbortError', 'InvalidStateError'])('waits for fresh activity after a %s from Web Locks', async name => {
    const request = jest.fn().mockRejectedValueOnce(new window.DOMException('Lock cancelled', name))
      .mockImplementation((_name, run) => run());
    Object.defineProperty(window.navigator, 'locks', {value: {request}});
    const {send} = mockRenewalResponse(200);
    await moduleInstance.renewAfterActivity();
    expect(send).not.toHaveBeenCalled();
    await moduleInstance.renewAfterActivity();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('renews once when the shared success time is ahead of the local clock', async () => {
    window.localStorage.setItem('civilCitizenLastSuccessfulRenewal', String(Date.now() + 60000));
    const {send} = mockRenewalResponse(200);
    await moduleInstance.renewAfterActivity();
    await moduleInstance.renewAfterActivity();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps the per-tab cooldown when local storage is unavailable', async () => {
    Object.defineProperty(window, 'localStorage', {value: undefined});
    const {send} = mockRenewalResponse(200);
    await moduleInstance.renewAfterActivity();
    await moduleInstance.renewAfterActivity();
    expect(send).toHaveBeenCalledTimes(1);
    expect(moduleInstance.sessionExpiresAt).toBeGreaterThan(Date.now());
  });

  it('keeps the warning deadline on a page without a renewal token', () => {
    dialog.removeAttribute('data-csrf-token');
    const {send} = mockRenewalResponse(200);
    moduleInstance.extendTimeOnServer();
    moduleInstance.sessionExpiresAt = Date.now() + 6 * 60000;
    moduleInstance.init();
    jest.advanceTimersByTime(60000);
    expect(send).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(dialog.open).toBe(true);
    moduleInstance.closeDialog();
    expect(dialog.querySelector<HTMLElement>('.js-renewal-error')!.hidden).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it('skips renewal and timeout checks from a restored page after another tab signs in', async () => {
    const {send} = mockRenewalResponse(200);
    window.localStorage.setItem('civilCitizenSessionIdentity', '200');
    moduleInstance.init();
    window.dispatchEvent(new window.Event('change'));
    window.localStorage.setItem('civilCitizenTimeoutWarning', 'warning');
    dispatchStorage('civilCitizenTimeoutWarning', 'warning');
    expect(dialog.open).toBe(false);
    window.dispatchEvent(new window.Event('focus'));
    await moduleInstance.redirect();
    moduleInstance.redirectToTimeoutPage();
    expect(send).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector<HTMLElement>('.js-renewal-error')!.hidden).toBe(false);
    expect(window.localStorage.getItem('civilCitizenSessionIdentity')).toBe('200');
  });

  it('preserves the newer sign-in when an older page finishes loading late', async () => {
    const current = anotherTab(200);
    window.localStorage.setItem('civilCitizenSessionExpiresAt', '9999999999999');
    const old = anotherTab(100);
    const {send} = mockRenewalResponse(200);
    await old.renewAfterActivity();
    expect(send).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('civilCitizenSessionIdentity')).toBe('200');
    expect(window.localStorage.getItem('civilCitizenSessionExpiresAt')).toBe('9999999999999');
    await current.renewAfterActivity();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('discards a delayed renewal response after a new sign-in', async () => {
    const xhr = pendingRenewal();
    const previous = moduleInstance.renewAfterActivity();
    const current = anotherTab(200);
    xhr.response = {extended: true, expiresAt: Date.now() + 5400000};
    xhr.onloadend();
    await previous;
    expect(window.localStorage.getItem('civilCitizenLastSuccessfulRenewal')).toBeNull();
    expect(window.localStorage.getItem('civilCitizenSessionExpiresAt')).toBeNull();
    const {send} = mockRenewalResponse(200);
    await current.renewAfterActivity();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('orders legacy sign-in seconds and newer millisecond timestamps during a rolling deployment', async () => {
    const first = anotherTab(1800000000123);
    const latest = anotherTab(1800000001);
    const {send} = mockRenewalResponse(200);
    await first.renewAfterActivity();
    expect(send).not.toHaveBeenCalled();
    await latest.renewAfterActivity();
    expect(send).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem('civilCitizenSessionIdentity')).toBe('1800000001');
  });

  it.each([null, {extended: true}, {extended: true, expiresAt: 1}])('requires a future server expiry before dismissing the warning', response => {
    const xhr = pendingRenewal();
    moduleInstance.openDialog();
    moduleInstance.closeDialog();
    xhr.response = response;
    xhr.onloadend();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector<HTMLElement>('.js-renewal-error')!.hidden).toBe(false);
    expect(window.localStorage.getItem('civilCitizenLastSuccessfulRenewal')).toBeNull();
  });

  it('retries immediately on Stay signed in after a background failure, then backs off until the next attempt succeeds', async () => {
    const {send} = mockRenewalResponse(403);
    moduleInstance.init();
    await moduleInstance.renewAfterActivity();
    expect(send).toHaveBeenCalledTimes(1);

    moduleInstance.openDialog();
    const staySignedIn = dialog.querySelector<HTMLButtonElement>('.js-dialog-close')!;
    staySignedIn.click();
    expect(send).toHaveBeenCalledTimes(2);
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector<HTMLElement>('.js-renewal-error')!.hidden).toBe(false);
    expect(global.fetch).not.toHaveBeenCalled();

    const retry = mockRenewalResponse(200);
    staySignedIn.click();
    jest.advanceTimersByTime(3000);
    staySignedIn.click();
    expect(retry.send).not.toHaveBeenCalled();
    jest.advanceTimersByTime(57000);
    staySignedIn.click();
    expect(retry.send).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(false);
    expect(dialog.querySelector<HTMLElement>('.js-renewal-error')!.hidden).toBe(true);
  });

  it('checks the session when the renewal endpoint returns 401', () => {
    mockRenewalResponse(401);
    const redirect = jest.spyOn(moduleInstance, 'redirect').mockResolvedValue(undefined);
    moduleInstance.extendTimeOnServer();
    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it('uses the polyfill or displays the fallback when dialogs are unsupported', () => {
    (global as unknown as {HTMLDialogElement: unknown}).HTMLDialogElement = undefined;
    const registerDialog = jest.fn();
    (window as unknown as {dialogPolyfill: {registerDialog: jest.Mock}}).dialogPolyfill = {registerDialog};

    expect(moduleInstance.dialogSupported()).toBe(true);
    expect(registerDialog).toHaveBeenCalledWith(dialog);

    registerDialog.mockImplementation(() => { throw new Error('unsupported'); });
    expect(moduleInstance.dialogSupported()).toBe(false);
    expect(document.querySelector('.govuk-timeout-warning-fallback')?.classList.contains('govuk-!-display-block')).toBe(true);
  });

  it('returns early for an invalid stored interaction time', () => {
    window.localStorage.setItem('timeUserLastInteractedWithPage', 'invalid');
    const open = jest.spyOn(moduleInstance, 'openDialog');
    moduleInstance.checkIfShouldHaveTimedOut();
    expect(open).not.toHaveBeenCalled();
  });

  it('extends the session after activity and opens after the idle period', () => {
    const extend = jest.spyOn(moduleInstance, 'extendTimeOnServer');
    const open = jest.spyOn(moduleInstance, 'openDialog');
    moduleInstance.sessionExpiresAt = Date.now() + 30 * 60000;
    extend.mockImplementation((callback?: (response: {extended: boolean; expiresAt: number}) => void) => {
      callback?.({extended: true, expiresAt: moduleInstance.sessionExpiresAt});
    });

    moduleInstance.resetIdleTime();
    jest.advanceTimersByTime(3000);
    expect(extend).toHaveBeenCalled();

    jest.advanceTimersByTime(25 * 60000);
    expect(open).toHaveBeenCalled();
  });

  it('keeps the original warning deadline when the initial renewal fails', () => {
    const open = jest.spyOn(moduleInstance, 'openDialog');
    moduleInstance.sessionExpiresAt = Date.now() + 26 * 60000;
    jest.spyOn(moduleInstance, 'extendTimeOnServer').mockImplementation((callback) => callback?.(null as never));

    moduleInstance.resetIdleTime();
    jest.advanceTimersByTime(3000);
    jest.advanceTimersByTime(21 * 60000);

    expect(open).toHaveBeenCalled();
  });

  it('keeps the original warning deadline after a renewal network failure', () => {
    const open = jest.spyOn(moduleInstance, 'openDialog');
    const redirect = jest.spyOn(moduleInstance, 'redirect').mockImplementation(() => undefined);
    moduleInstance.sessionExpiresAt = Date.now() + 26 * 60000;
    (global as unknown as {XMLHttpRequest: unknown}).XMLHttpRequest = jest.fn(() => ({
      open: jest.fn(),
      setRequestHeader: jest.fn(),
      status: 0,
      send: function (this: {onloadend: () => void}) { this.onloadend(); },
    }));

    moduleInstance.resetIdleTime();
    jest.advanceTimersByTime(3000);
    jest.advanceTimersByTime(21 * 60000);

    expect(open).toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('opens the dialog and starts the countdown', () => {
    moduleInstance.openDialog();
    expect(dialog.showModal).toHaveBeenCalled();
    expect(document.body.classList.contains('govuk-timeout-warning-overlay')).toBe(true);
    expect(moduleInstance.isDialogOpen()).toBe(true);
  });

  it('redirects when the countdown expires and announces the remaining time', () => {
    moduleInstance.sessionExpiresAt = 0;
    moduleInstance.minutesTimeOutModalVisible = 1 / 60;
    jest.spyOn(moduleInstance, 'numberToWords').mockImplementation(() => { throw new Error('unsupported'); });
    const redirect = jest.spyOn(moduleInstance, 'redirect').mockImplementation(() => undefined);

    moduleInstance.startUiCountdown();
    jest.advanceTimersByTime(2000);
    expect(redirect).toHaveBeenCalled();
    expect(dialog.querySelector('.govuk-timeout-warning__timer')?.textContent).toBe('You are about to be redirected');
  });

  it.each([false, true])('synchronises a future expiry when the warning is open: %s', async open => {
    const expiresAt = Date.now() + 120000;
    const completeRenewal = jest.spyOn(moduleInstance, 'completeRenewal');
    if (open) moduleInstance.openDialog();
    (global as unknown as {fetch: jest.Mock}).fetch = jest.fn().mockResolvedValue({
      status: 409,
      json: jest.fn().mockResolvedValue({expiresAt}),
    });

    await moduleInstance.redirect();

    expect(moduleInstance.sessionExpiresAt).toBe(expiresAt);
    expect(completeRenewal).toHaveBeenCalledTimes(open ? 1 : 0);
    expect(dialog.open).toBe(false);
  });

  it('redirects when the server returns an elapsed expiry', async () => {
    useTimeoutFragment();
    (global as unknown as {fetch: jest.Mock}).fetch = jest.fn().mockResolvedValue({
      status: 409,
      json: jest.fn().mockResolvedValue({expiresAt: Date.now() - 1000}),
    });

    await moduleInstance.redirect();

    expect(window.location.hash).toBe('#session-timeout?loggedOut=1');
  });

  it('keeps the warning open when the live-session response has no readable expiry', async () => {
    moduleInstance.openDialog();
    const redirect = jest.spyOn(moduleInstance, 'redirectToTimeoutPage').mockImplementation(() => undefined);
    global.fetch = jest.fn().mockResolvedValue({status: 409, json: jest.fn().mockRejectedValue(new SyntaxError())});
    await moduleInstance.redirect();
    expect(redirect).not.toHaveBeenCalled();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector<HTMLElement>('.js-renewal-error')!.hidden).toBe(false);
  });

  it('discards an old expiry check when a renewal completes before the response arrives', async () => {
    let finishCheck: (reply: object) => void;
    global.fetch = jest.fn(() => new Promise(resolve => { finishCheck = resolve; })) as jest.Mock;
    const redirect = jest.spyOn(moduleInstance, 'redirectToTimeoutPage').mockImplementation(() => undefined);
    const check = moduleInstance.redirect();
    moduleInstance.extendTimeOnServer();
    finishCheck({status: 409, json: async () => ({expiresAt: Date.now() - 1000})});
    await check;
    expect(redirect).not.toHaveBeenCalled();
  });

  it('waits for an in-flight stay-signed-in request before checking for expiry', async () => {
    const xhr = pendingRenewal();
    moduleInstance.openDialog();
    moduleInstance.closeDialog();
    const check = moduleInstance.redirect();
    xhr.response = {extended: true, expiresAt: Date.now() + 5400000};
    xhr.onloadend();
    await check;
    expect(global.fetch).not.toHaveBeenCalled();
    expect(dialog.open).toBe(false);
  });

  it('drops a queued expiry check if the session changes while renewal is pending', async () => {
    const xhr = pendingRenewal();
    moduleInstance.extendTimeOnServer();
    const check = moduleInstance.redirect();
    anotherTab(200);
    xhr.onloadend();
    await check;
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('waits for a renewal started during the expiry check before acting on its reply', async () => {
    useTimeoutFragment();
    global.fetch = jest.fn().mockResolvedValue({status: 200});
    const check = moduleInstance.redirect();
    const xhr = pendingRenewal();
    moduleInstance.extendTimeOnServer();
    await Promise.resolve();
    expect(window.location.hash).toBe('');
    xhr.response = {extended: true, expiresAt: Date.now() + 60000};
    xhr.onloadend();
    await check;
    expect(window.location.hash).toBe('');
  });

  it('restores focus after closing the dialog', () => {
    const button = document.createElement('button');
    document.querySelector('#main-content')!.appendChild(button);
    button.focus();
    moduleInstance.openDialog();
    dialog.querySelector<HTMLElement>('.js-dialog-close')!.focus();
    moduleInstance.closeDialog();
    jest.advanceTimersByTime(0);
    expect(document.activeElement).toBe(button);
  });

  it('initialises the warning module when present', () => {
    initTimeoutWarning();
    expect(window.localStorage.getItem('timeUserLastInteractedWithPage')).not.toBeNull();
  });

  it('clears shared timeout state when the timeout page loads', () => {
    window.localStorage.removeItem('civilCitizenSessionIdentity');
    window.localStorage.setItem('timeUserLastInteractedWithPage', new Date().toISOString());
    window.localStorage.setItem('civilCitizenSessionExpiresAt', String(Date.now() + 1000));
    window.localStorage.setItem('civilCitizenTimeoutWarning', 'warning');
    window.localStorage.setItem('civilCitizenSignedOutAt', new Date().toISOString());
    document.body.innerHTML = '<main data-session-timeout-page></main>';

    initTimeoutWarning();

    expect(window.localStorage.getItem('timeUserLastInteractedWithPage')).toBeNull();
    expect(window.localStorage.getItem('civilCitizenSessionExpiresAt')).toBeNull();
    expect(window.localStorage.getItem('civilCitizenTimeoutWarning')).toBeNull();
    expect(window.localStorage.getItem('civilCitizenSignedOutAt')).toBeNull();
  });

  it('preserves the active sign-in when a signed-out page finishes loading in another tab', async () => {
    const current = anotherTab(200);
    document.body.innerHTML = '<main data-session-timeout-page></main>';
    initTimeoutWarning();
    expect(window.localStorage.getItem('civilCitizenSessionIdentity')).toBe('200');
    const {send} = mockRenewalResponse(200);
    await current.renewAfterActivity();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('clears timeout state and broadcasts explicit logout', () => {
    document.body.insertAdjacentHTML('beforeend', '<a href="/logout">Sign out</a>');
    window.localStorage.setItem('timeUserLastInteractedWithPage', new Date().toISOString());
    window.localStorage.setItem('civilCitizenSessionExpiresAt', String(Date.now() + 1000));
    window.localStorage.setItem('civilCitizenTimeoutWarning', 'warning');

    moduleInstance.init();
    const clearWarningTimers = jest.spyOn(moduleInstance, 'clearWarningTimers');
    const clearTimers = jest.spyOn(moduleInstance, 'clearTimers');
    document.querySelector('a[href="/logout"]')?.dispatchEvent(new window.Event('click'));

    expect(clearWarningTimers).toHaveBeenCalled();
    expect(clearTimers).toHaveBeenCalled();
    expect(window.localStorage.getItem('timeUserLastInteractedWithPage')).toBeNull();
    expect(window.localStorage.getItem('civilCitizenSessionExpiresAt')).toBeNull();
    expect(window.localStorage.getItem('civilCitizenTimeoutWarning')).toBeNull();
    expect(window.localStorage.getItem('civilCitizenSignedOutAt')).not.toBeNull();
  });

  it('shows the current warning from another tab only once and ignores superseded events', () => {
    moduleInstance.init();
    const key = 'civilCitizenTimeoutWarning';
    window.localStorage.setItem(key, 'current');
    dispatchStorage(key, 'old');
    expect(dialog.open).toBe(false);
    dispatchStorage(key, 'current');
    dispatchStorage(key, 'current');
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    window.localStorage.removeItem(key);
    dispatchStorage(key, null);
    expect(dialog.open).toBe(true);
  });

  it('follows a sign-out broadcast only when no newer sign-in is active', async () => {
    useTimeoutFragment();
    moduleInstance.init();
    global.fetch = jest.fn().mockResolvedValue({status: 200});
    const key = 'civilCitizenSignedOutAt';
    window.localStorage.setItem(key, 'signed-out');
    dispatchStorage(key, 'signed-out');
    expect(global.fetch).not.toHaveBeenCalled();
    window.localStorage.removeItem('civilCitizenSessionIdentity');
    dispatchStorage(key, 'signed-out');
    await Promise.resolve();
    expect(window.location.hash).toBe('#session-timeout');
  });

  it('handles missing countdown elements and an already open dialog', () => {
    const showModal = dialog.showModal;
    moduleInstance.openDialog();
    expect(showModal).toHaveBeenCalledTimes(1);
    moduleInstance.openDialog();
    expect(showModal).toHaveBeenCalledTimes(1);
  });

  it('prevents native Escape dismissal until the renewal succeeds', () => {
    moduleInstance.init();
    moduleInstance.openDialog();
    mockRenewalResponse(403);
    expect(dialog.dispatchEvent(new window.Event('cancel', {cancelable: true}))).toBe(false);
    expect(dialog.open).toBe(true);
    jest.advanceTimersByTime(60000);
    mockRenewalResponse(200);
    dialog.dispatchEvent(new window.Event('cancel', {cancelable: true}));
    expect(dialog.close).toHaveBeenCalled();
    expect(document.querySelector('#main-content')?.getAttribute('aria-hidden')).toBeNull();
  });

  it('closes the dialog and extends the session', () => {
    const {open, send} = mockRenewalResponse(200);

    moduleInstance.openDialog();
    moduleInstance.closeDialog();

    expect(dialog.close).toHaveBeenCalled();
    expect(document.body.classList.contains('govuk-timeout-warning-overlay')).toBe(false);
    expect(open).toHaveBeenCalledWith('POST', '/session/extend', true);
    expect(send).toHaveBeenCalled();
  });

  it('does not close an already closed dialog', () => {
    moduleInstance.closeDialog();
    expect(dialog.close).not.toHaveBeenCalled();
  });

  it('opens the warning when the idle time has elapsed', () => {
    window.localStorage.setItem('timeUserLastInteractedWithPage', new Date(Date.now() - 26 * 60000).toISOString());
    const openDialog = jest.spyOn(moduleInstance, 'openDialog');

    moduleInstance.checkIfShouldHaveTimedOut();

    expect(openDialog).toHaveBeenCalled();
  });

  it('redirects when the idle time and warning period have elapsed', () => {
    window.localStorage.setItem('timeUserLastInteractedWithPage', new Date(Date.now() - 31 * 60000).toISOString());
    const redirect = jest.spyOn(moduleInstance, 'redirect').mockImplementation(() => undefined);

    moduleInstance.checkIfShouldHaveTimedOut();

    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it('reschedules a closed tab when another tab publishes a later expiry', () => {
    const openDialog = jest.spyOn(moduleInstance, 'openDialog');
    const now = Date.now();
    const oldExpiry = now + 10 * 60000;
    const laterExpiry = now + 20 * 60000;
    moduleInstance.sessionExpiresAt = oldExpiry;
    window.localStorage.setItem('timeUserLastInteractedWithPage', new Date(now).toISOString());
    moduleInstance.scheduleWarningFromExpiry();

    window.localStorage.setItem('civilCitizenSessionExpiresAt', String(laterExpiry));
    moduleInstance.handleStorageChange({
      key: 'civilCitizenSessionExpiresAt',
      newValue: String(laterExpiry),
    } as StorageEvent);

    jest.advanceTimersByTime(6 * 60000);
    expect(openDialog).not.toHaveBeenCalled();

    jest.advanceTimersByTime(9 * 60000);
    expect(openDialog).toHaveBeenCalled();
  });

  it('rearms the warning when its timer runs before a queued storage event', () => {
    const now = Date.now();
    moduleInstance.sessionExpiresAt = now + 6 * 60000;
    moduleInstance.scheduleWarningFromExpiry();
    const sharedExpiry = String(now + 12 * 60000);
    window.localStorage.setItem('civilCitizenSessionExpiresAt', sharedExpiry);
    jest.advanceTimersByTime(60000);
    moduleInstance.handleStorageChange({key: 'civilCitizenSessionExpiresAt', newValue: sharedExpiry} as StorageEvent);
    expect(dialog.open).toBe(false);
    jest.advanceTimersByTime(6 * 60000);
    expect(dialog.open).toBe(true);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each(['focus', 'pageshow'])('adopts the shared deadline on %s after a tab resumes', eventName => {
    const now = Date.now();
    moduleInstance.sessionExpiresAt = now - 1000;
    moduleInstance.init();
    window.localStorage.setItem('civilCitizenSessionExpiresAt', String(now + 12 * 60000));
    const event = eventName === 'pageshow'
      ? new window.PageTransitionEvent(eventName, {persisted: true})
      : new window.Event(eventName);
    window.dispatchEvent(event);
    expect(moduleInstance.sessionExpiresAt).toBe(now + 12 * 60000);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('waits for confirmed expiry from the active tab before closing the warning', () => {
    const {send} = mockRenewalResponse(200);
    moduleInstance.openDialog();
    moduleInstance.handleStorageChange({key: 'timeUserLastInteractedWithPage', newValue: new Date().toISOString()} as StorageEvent);

    expect(send).not.toHaveBeenCalled();
    expect(dialog.open).toBe(true);
    const sharedExpiry = String(Date.now() + 60000);
    window.localStorage.setItem('civilCitizenSessionExpiresAt', sharedExpiry);
    moduleInstance.handleStorageChange({key: 'civilCitizenSessionExpiresAt', newValue: sharedExpiry} as StorageEvent);
    expect(dialog.open).toBe(false);
  });

  it('does not retry a failed expiry check for each interaction in another tab', async () => {
    moduleInstance.sessionExpiresAt = Date.now() - 1;
    global.fetch = jest.fn().mockResolvedValue({status: 503});
    await moduleInstance.redirect();
    for (let i = 0; i < 3; i++) {
      jest.advanceTimersByTime(3000);
      const timestamp = new Date().toISOString();
      window.localStorage.setItem('timeUserLastInteractedWithPage', timestamp);
      moduleInstance.handleStorageChange({key: 'timeUserLastInteractedWithPage', newValue: timestamp} as StorageEvent);
      await Promise.resolve();
    }
    expect(global.fetch).toHaveBeenCalledTimes(1);
    moduleInstance.checkIfShouldHaveTimedOut();
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('sends the token from the dialog and accepts JSON', () => {
    const {send, setRequestHeader} = mockRenewalResponse(200);

    moduleInstance.extendTimeOnServer();

    expect(setRequestHeader).toHaveBeenCalledWith('Accept', 'application/json');
    expect(setRequestHeader).toHaveBeenCalledWith('CSRF-Token', 'page-token');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('allows another explicit attempt after the browser fails to send a request', () => {
    // A page cached before the recovery message was added can still retry.
    dialog.querySelector('.js-renewal-error')!.remove();
    moduleInstance = new TimeoutWarning(dialog);
    const xhr = pendingRenewal();
    xhr.send.mockImplementationOnce(() => { throw new Error('Request unavailable'); });
    moduleInstance.openDialog();
    moduleInstance.closeDialog();
    expect(dialog.open).toBe(true);
    jest.advanceTimersByTime(60000);
    const retry = mockRenewalResponse(200);
    moduleInstance.closeDialog();
    expect(retry.send).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(false);
  });
});
