/**
 * Uses manual JSDOM setup instead of @jest-environment jsdom to avoid
 * virtualConsole.sendTo incompatibility with jsdom 28.
 */
import {renderProductionPage} from '../../../utils/renderProductionPage';
import {formControlTranslate} from '../../../utils/renderFormControls';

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
    resetIdleTime: (immediate?: boolean) => void;
    checkIfShouldHaveTimedOut: () => void;
    extendTimeOnServer: () => void;
    redirect: () => Promise<void>;
    publishExpiry: (expiry: number) => Promise<void>;
    timeOutRedirectUrl: string;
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
  let createWarning: (element: HTMLDialogElement) => typeof moduleInstance;

  function setDeadline(expiresAt: number) {
    moduleInstance.sessionExpiresAt = expiresAt;
    window.localStorage.setItem('civilCitizenSessionExpiresAt', String(expiresAt));
  }

  function queueLocks() {
    const queued: Array<() => void> = [];
    Object.defineProperty(window.navigator, 'locks', {value: {
      request: (_key: string, action: () => void) => new Promise<void>(resolve => queued.push(() => { action(); resolve(); })),
    }});
    return () => queued.splice(0).forEach(run => run());
  }

  function mockRequest() {
    const xhr = {open: jest.fn(), setRequestHeader: jest.fn(), send: jest.fn(), onloadend: jest.fn(), status: 0, response: null as {extended: boolean; expiresAt?: number} | null};
    global.XMLHttpRequest = jest.fn(() => xhr) as unknown as typeof XMLHttpRequest;
    return xhr;
  }

  beforeEach(() => {
    const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
      url: 'http://localhost/',
      pretendToBeVisual: true,
    });
    (global as unknown as { window: Window }).window = dom.window as unknown as Window;
    (global as unknown as { document: Document }).document = dom.window.document;
    (global as unknown as { HTMLDialogElement: unknown }).HTMLDialogElement = dom.window.HTMLDialogElement;
    (global as unknown as { XMLHttpRequest: unknown }).XMLHttpRequest = dom.window.XMLHttpRequest;

    Object.defineProperty(window.navigator, 'locks', {
      configurable: true, value: {request: (_name: string, action: () => void) => Promise.resolve(action())},
    });
    jest.useFakeTimers();
    document.body.innerHTML = `
      <div id="main-content" class="govuk-modal-dialogue-inert-container"></div>
      <div class="govuk-timeout-warning-fallback"></div>
      <dialog class="govuk-timeout-warning"
        data-module="govuk-timeout-warning"
        data-minutes-idle-timeout="25"
        data-minutes-modal-visible="5"
        data-url-redirect="/session-timeout"
        data-url-extend="/session/extend"
        data-session-identity="1700000000"
        data-session-expires-at="${Date.now() + 30 * 60000}"
        data-csrf-token="page-token"
        data-timer-text="We will sign you out in "
        data-timer-extra-text="This is to protect your data."
        data-timer-redirect-text="You are about to be redirected">
        <h2 data-recovery-title="My account">You are about to be signed out</h2>
        <div class="govuk-timeout-warning__timer timer"></div>
        <div class="govuk-timeout-warning__at-timer at-timer"></div>
        <button type="button" class="govuk-button js-dialog-close">Stay signed in</button>
        <a href="/dashboard" class="js-dialog-dashboard" hidden>Go to your dashboard</a>
      </dialog>
    `;
    dialog = document.querySelector('[data-module="govuk-timeout-warning"]') as HTMLDialogElement;
    dialog.showModal = jest.fn(function (this: HTMLDialogElement) {
      this.open = true;
    });
    dialog.close = jest.fn(function (this: HTMLDialogElement) {
      this.open = false;
    });

    const {TimeoutWarning, initTimeoutWarning: initWarning} = require('../../../../main/assets/js/timeout-warning.js');
    initTimeoutWarning = initWarning;
    createWarning = element => new TimeoutWarning(element);
    moduleInstance = createWarning(dialog);
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    window.close();
  });

  it('converts numbers to words for screen readers', () => {
    expect(moduleInstance.numberToWords(0)).toBe('zero');
    expect(moduleInstance.numberToWords(21)).toBe('twenty one');
    expect(moduleInstance.numberToWords(105)).toBe('one hundred five');
    expect(moduleInstance.numberToWords(1001)).toBe('one thousand one');
    expect(moduleInstance.numberToWords(1000000000000)).toBe('');
  });

  it('initialises interaction listeners and shares the rendered deadline', () => {
    const addEventListener = jest.spyOn(window, 'addEventListener');

    moduleInstance.init();

    expect(addEventListener).toHaveBeenCalledWith('load', expect.any(Function), {passive: true});
    expect(window.localStorage.getItem('civilCitizenSessionExpiresAt')).toBe(dialog.dataset.sessionExpiresAt);
  });

  it('uses the default deadline and timeout URL when the page omits its settings', () => {
    window.localStorage.clear();
    const warning = createWarning(document.createElement('dialog'));
    expect(warning.sessionExpiresAt).toBe(Date.now() + 30 * 60000);
    expect(warning.minutesTimeOutModalVisible).toBe(5);
    expect(warning.timeOutRedirectUrl).toBe('/session-timeout');
  });

  it('ignores another tab reserving a renewal until the expiry changes', () => {
    const check = jest.spyOn(moduleInstance, 'checkIfShouldHaveTimedOut');
    moduleInstance.init();
    window.dispatchEvent(new window.StorageEvent('storage', {key: 'civilCitizenLastRenewalAt'}));
    expect(check).not.toHaveBeenCalled();
    window.dispatchEvent(new window.StorageEvent('storage', {key: 'civilCitizenSessionExpiresAt'}));
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('renews the session immediately when a form value changes', () => {
    const extend = jest.spyOn(moduleInstance, 'extendTimeOnServer').mockImplementation(() => undefined);

    moduleInstance.init();
    window.dispatchEvent(new window.Event('change'));

    expect(extend).toHaveBeenCalledTimes(1);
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

  it('uses the new page deadline without sending another POST during the shared minute', () => {
    const xhr = mockRequest();
    moduleInstance.resetIdleTime(true);
    jest.advanceTimersByTime(30000);
    dialog.dataset.sessionExpiresAt = String(Date.now() + 30 * 60000);
    const next = createWarning(dialog);
    next.init();
    jest.advanceTimersByTime(25 * 60000 - 1);
    expect(xhr.send).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(false);
    jest.advanceTimersByTime(1);
    expect(dialog.open).toBe(true);
  });

  it('extends the session after activity and opens after the idle period', () => {
    const extend = jest.spyOn(moduleInstance, 'extendTimeOnServer');
    const open = jest.spyOn(moduleInstance, 'openDialog');
    moduleInstance.sessionExpiresAt = Date.now() + 30 * 60000;
    extend.mockImplementation(() => undefined);

    moduleInstance.resetIdleTime();
    jest.advanceTimersByTime(3000);
    expect(extend).toHaveBeenCalled();

    jest.advanceTimersByTime(25 * 60000);
    expect(open).toHaveBeenCalled();
  });

  const renewalFailures = [
    {reason: 'a network failure', status: 0, response: null},
    {reason: 'a CSRF rejection', status: 403, response: {extended: false}},
  ];

  it.each(renewalFailures)('keeps the original warning deadline after $reason', ({status, response}) => {
    const xhr = mockRequest();
    const redirect = jest.spyOn(moduleInstance, 'redirect').mockResolvedValue(undefined);
    const warningAt = Date.now() + 21 * 60000;
    setDeadline(warningAt + 5 * 60000);

    moduleInstance.init();
    jest.advanceTimersByTime(3000);
    expect(xhr.send).toHaveBeenCalledTimes(1);
    xhr.status = status;
    xhr.response = response;
    xhr.onloadend();

    jest.advanceTimersByTime(warningAt - Date.now() - 1);
    expect(dialog.open).toBe(false);
    jest.advanceTimersByTime(1);
    expect(dialog.open).toBe(true);
    expect(redirect).not.toHaveBeenCalled();
  });

  it('re-arms an early warning timer when the wall clock moves back', () => {
    const now = Date.now();
    setDeadline(now + 6 * 60000);
    moduleInstance.scheduleWarningFromExpiry();
    jest.setSystemTime(now - 30000);
    jest.advanceTimersByTime(60000);
    expect(dialog.open).toBe(false);
    jest.advanceTimersByTime(30000);
    expect(dialog.open).toBe(true);
  });

  it('opens the dialog and starts the countdown', () => {
    moduleInstance.openDialog();
    expect(dialog.showModal).toHaveBeenCalled();
    expect(document.body.classList.contains('govuk-timeout-warning-overlay')).toBe(true);
    expect(moduleInstance.isDialogOpen()).toBe(true);
  });

  it('redirects when the countdown expires and announces the remaining time', () => {
    setDeadline(Date.now() + 1000);
    jest.spyOn(moduleInstance, 'numberToWords').mockImplementation(() => { throw new Error('unsupported'); });
    const redirect = jest.spyOn(moduleInstance, 'redirect').mockResolvedValue(undefined);

    moduleInstance.startUiCountdown();
    jest.advanceTimersByTime(2000);
    expect(redirect).toHaveBeenCalled();
    expect(dialog.querySelector('.govuk-timeout-warning__timer')?.textContent).toBe('You are about to be redirected');
  });

  it('counts down only the remaining store lifetime, then navigates on confirmed expiry', async () => {
    moduleInstance.timeOutRedirectUrl = '#timeout';
    setDeadline(Date.now() - 1);
    global.fetch = jest.fn()
      .mockResolvedValueOnce(Response.json({expired: false, remainingMs: 29000, expiresAt: Date.now() - 1000}, {status: 409}))
      .mockResolvedValueOnce(Response.json({expired: true}));
    moduleInstance.openDialog();
    await moduleInstance.redirect();
    expect(window.location.hash).toBe('');
    expect(dialog.open).toBe(true);
    expect(moduleInstance.sessionExpiresAt).toBe(Date.now() + 29000);
    await jest.advanceTimersByTimeAsync(30000);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(window.location.hash).toBe('#timeout');
  });

  it('ignores a delayed timeout page after another tab confirms renewal', async () => {
    moduleInstance.timeOutRedirectUrl = '#timeout';
    setDeadline(Date.now() - 1);
    let release: (response: Response) => void;
    global.fetch = jest.fn(() => new Promise<Response>(resolve => { release = resolve; }));
    const probe = moduleInstance.redirect();
    const later = Date.now() + 30 * 60000;
    window.localStorage.setItem('civilCitizenSessionExpiresAt', String(later));
    release(new Response('<main data-session-timeout-page></main>'));
    await probe;
    expect(window.location.hash).toBe('');
    expect(moduleInstance.sessionExpiresAt).toBe(later);
  });

  it('ignores an old expiry check when a different sign-in has a shorter deadline', async () => {
    moduleInstance.timeOutRedirectUrl = '#timeout';
    let release: (response: Response) => void;
    global.fetch = jest.fn(() => new Promise<Response>(resolve => { release = resolve; }));
    const probe = moduleInstance.redirect();
    window.localStorage.setItem('civilCitizenSessionIdentity', '1700000001');
    window.localStorage.setItem('civilCitizenSessionExpiresAt', String(Date.now() + 60000));
    release(Response.json({expired: true}));
    await probe;
    expect(window.location.hash).toBe('');
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector<HTMLAnchorElement>('.js-dialog-dashboard').hidden).toBe(false);
  });

  it('backs off when the remaining lifetime elapses during the status check', async () => {
    setDeadline(Date.now() - 1);
    global.fetch = jest.fn().mockImplementation(async () => {
      jest.advanceTimersByTime(100);
      return Response.json({expired: false, remainingMs: 50}, {status: 409});
    });
    await moduleInstance.redirect();
    await jest.advanceTimersByTimeAsync(59999);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('avoids keeping an idle session alive by polling an older rolling server', async () => {
    setDeadline(Date.now() - 1);
    moduleInstance.timeOutRedirectUrl = '#timeout';
    global.fetch = jest.fn()
      .mockResolvedValueOnce(Response.json({expired: false, expiresAt: Date.now() - 1}, {status: 409}))
      .mockResolvedValueOnce(Response.json({expired: true}));
    await moduleInstance.redirect();
    await jest.advanceTimersByTimeAsync(30 * 60000);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(moduleInstance.sessionExpiresAt).toBeLessThan(Date.now());
    await jest.advanceTimersByTimeAsync(1000);
    expect(window.location.hash).toBe('#timeout');
  });

  it('closes the warning when a queued probe publication adopts the other tab’s renewal', async () => {
    const other = createWarning(dialog.cloneNode(true) as HTMLDialogElement);
    setDeadline(Date.now() - 1);
    moduleInstance.openDialog();
    const releaseLocks = queueLocks();
    const later = Date.now() + 30 * 60000;
    const updates = [other.publishExpiry(later), moduleInstance.publishExpiry(Date.now() + 60000)];
    releaseLocks();
    await Promise.all(updates);
    expect(window.localStorage.getItem('civilCitizenSessionExpiresAt')).toBe(String(later));
    expect(moduleInstance.sessionExpiresAt).toBe(later);
    expect(dialog.open).toBe(false);
    moduleInstance.handleStorageChange({key: 'civilCitizenSessionExpiresAt', newValue: String(later)} as StorageEvent);
    expect(dialog.open).toBe(false);
    jest.advanceTimersByTime(25 * 60000);
    expect(dialog.open).toBe(true);
  });

  it.each([
    ['offline', () => Promise.reject(new TypeError('offline'))],
    ['503', () => Promise.resolve(new Response(null, {status: 503}))],
    ['unexpected HTML', () => Promise.resolve(new Response('<h1>Service unavailable</h1>'))],
    ['invalid JSON', () => Promise.resolve(new Response('{', {status: 409}))],
  ] as const)('backs off after an inconclusive timeout check on idle return (%s)', async (_failure, firstResponse) => {
    moduleInstance.timeOutRedirectUrl = '#timeout';
    setDeadline(Date.now() - 1);
    global.fetch = jest.fn().mockImplementationOnce(firstResponse)
      .mockResolvedValueOnce(new Response('<main data-session-timeout-page></main>'));
    const renewal = mockRequest();
    moduleInstance.init();
    await jest.advanceTimersByTimeAsync(0);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    for (const event of ['mousemove', 'scroll', 'focus', 'keyup', 'change']) {
      window.dispatchEvent(new window.Event(event));
      await jest.advanceTimersByTimeAsync(10000);
    }
    await jest.advanceTimersByTimeAsync(9999);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(renewal.send).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('');
    await jest.advanceTimersByTimeAsync(1);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(window.location.hash).toBe('#timeout');
  });

  it('skips a scheduled timeout retry if another tab renewed in the meantime', async () => {
    setDeadline(Date.now() - 1);
    global.fetch = jest.fn().mockRejectedValue(new TypeError('offline'));
    await moduleInstance.redirect();
    window.localStorage.setItem('civilCitizenSessionExpiresAt', String(Date.now() + 30 * 60000));
    await jest.advanceTimersByTimeAsync(60000);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(moduleInstance.sessionExpiresAt).toBeGreaterThan(Date.now());
  });

  it.each(['headers', 'body'])('aborts a stalled status response (%s) before the normal retry', async stall => {
    setDeadline(Date.now() - 1);
    moduleInstance.timeOutRedirectUrl = '#timeout';
    const aborted = jest.fn();
    global.fetch = jest.fn().mockImplementationOnce((_url, {signal}) => {
      const pending = new Promise((_resolve, reject) => signal.addEventListener('abort', () => {
        aborted();
        reject(signal.reason);
      }));
      return stall === 'headers' ? pending : {status: 409, json: () => pending};
    }).mockResolvedValueOnce(Response.json({expired: true}));
    const check = moduleInstance.redirect();
    await jest.advanceTimersByTimeAsync(29999);
    expect(aborted).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    await check;
    expect(aborted).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(59999);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe('');
    await jest.advanceTimersByTimeAsync(1);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(window.location.hash).toBe('#timeout');
  });

  it('returns focus to the form after a successful renewal', () => {
    const xhr = mockRequest();
    const field = document.createElement('input');
    document.querySelector('#main-content').append(field);
    field.focus();
    moduleInstance.openDialog();
    dialog.querySelector<HTMLButtonElement>('.js-dialog-close').focus();
    moduleInstance.closeDialog();
    xhr.status = 200;
    xhr.response = {extended: true, expiresAt: Date.now() + 30 * 60000};
    xhr.onloadend();
    jest.advanceTimersByTime(0);
    expect(document.activeElement).toBe(field);
  });

  it('initialises the warning module when present', () => {
    window.localStorage.removeItem('civilCitizenSessionExpiresAt');
    initTimeoutWarning();
    expect(window.localStorage.getItem('civilCitizenSessionExpiresAt')).toBe(dialog.dataset.sessionExpiresAt);
  });

  it('clears unowned shared state when the timeout page loads', () => {
    window.localStorage.removeItem('civilCitizenSessionIdentity');
    window.localStorage.setItem('civilCitizenLastRenewalAt', String(Date.now()));
    window.localStorage.setItem('civilCitizenSessionExpiresAt', String(Date.now() + 1000));
    window.localStorage.setItem('civilCitizenSignedOutAt', new Date().toISOString());
    document.body.innerHTML = '<main data-session-timeout-page></main>';

    initTimeoutWarning();

    expect(window.localStorage.getItem('civilCitizenLastRenewalAt')).toBeNull();
    expect(window.localStorage.getItem('civilCitizenSessionExpiresAt')).toBeNull();
    expect(window.localStorage.getItem('civilCitizenSignedOutAt')).toBeNull();
  });

  it('locks the originating page without confirming sign-out when logout leaves the document in place', () => {
    document.body.insertAdjacentHTML('beforeend', '<a href="/logout">Sign out</a>');
    const fresh = dialog.cloneNode(true) as HTMLDialogElement;
    const xhr = mockRequest();
    const attempt = String(Date.now() - 30000);
    window.localStorage.setItem('civilCitizenLastRenewalAt', attempt);
    moduleInstance.init();
    const click = new window.Event('click', {bubbles: true, cancelable: true});
    document.querySelector('a[href="/logout"]').dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);
    expect(dialog.querySelector('h2').textContent).toBe('My account');
    jest.advanceTimersByTime(60000);
    window.dispatchEvent(new window.Event('change'));
    expect(dialog.open).toBe(true);
    expect(document.querySelector<HTMLElement>('#main-content').inert).toBe(true);
    expect(dialog.querySelector('.js-dialog-close')).toBeNull();
    expect(document.activeElement).toBe(dialog.querySelector('.js-dialog-dashboard'));
    expect(xhr.send).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('civilCitizenSessionIdentity')).toBe(dialog.dataset.sessionIdentity);
    expect(window.localStorage.getItem('civilCitizenLastRenewalAt')).toBe(attempt);
    expect(window.localStorage.getItem('civilCitizenSessionExpiresAt')).toBeNull();
    expect(window.localStorage.getItem('civilCitizenSignedOutAt')).not.toBeNull();

    fresh.dataset.sessionIdentity = '1700000001';
    createWarning(fresh).resetIdleTime(true);
    expect(xhr.send).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem('civilCitizenSignedOutAt')).toBeNull();
  });

  it('preserves the newer sign-in’s shared deadline when an old tab handles a logout click', () => {
    document.body.insertAdjacentHTML('beforeend', '<a href="/logout">Sign out</a>');
    moduleInstance.init();
    const expiry = String(Date.now() + 30 * 60000);
    window.localStorage.setItem('civilCitizenSessionIdentity', '1700000001');
    window.localStorage.setItem('civilCitizenSessionExpiresAt', expiry);
    document.querySelector('a[href="/logout"]').dispatchEvent(new window.Event('click'));
    expect(window.localStorage.getItem('civilCitizenSignedOutAt')).toBeNull();
    expect(window.localStorage.getItem('civilCitizenSessionExpiresAt')).toBe(expiry);
  });

  it('renews from a minimal dialog without countdown or recovery elements', () => {
    dialog.innerHTML = '<button class="js-dialog-close">Stay signed in</button>';
    const warning = createWarning(dialog);
    const xhr = mockRequest();
    warning.init();
    warning.openDialog();
    warning.openDialog();
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    dialog.querySelector('button').click();
    xhr.status = 200;
    xhr.response = {extended: true, expiresAt: Date.now() + 40 * 60000};
    xhr.onloadend();
    expect(dialog.open).toBe(false);
    expect(warning.sessionExpiresAt).toBe(xhr.response.expiresAt);
  });

  it('retires a minimal dialog without probing expiry after another sign-in', async () => {
    dialog.innerHTML = '<button class="js-dialog-close">Stay signed in</button>';
    const warning = createWarning(dialog);
    global.fetch = jest.fn();
    window.localStorage.setItem('civilCitizenSessionIdentity', '1700000001');
    await warning.redirect();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('button')).toBeNull();
    expect(document.querySelector<HTMLElement>('#main-content').inert).toBe(true);
  });

  it('keeps the dialog open on Escape until renewal succeeds', () => {
    const xhr = mockRequest();
    moduleInstance.init();
    moduleInstance.openDialog();
    const cancel = new window.Event('cancel', {cancelable: true});
    dialog.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(dialog.open).toBe(true);
    expect(document.querySelector('#main-content')?.getAttribute('aria-hidden')).toBe('true');
    expect(xhr.send).toHaveBeenCalledTimes(1);
    xhr.status = 200;
    xhr.response = {extended: true, expiresAt: Date.now() + 30 * 60000};
    xhr.onloadend();
    expect(dialog.open).toBe(false);
    expect(document.querySelector('#main-content')?.getAttribute('aria-hidden')).toBeNull();
  });

  it('closes a warning opened while an automatic POST was pending', () => {
    const xhr = mockRequest();
    moduleInstance.resetIdleTime(true);
    moduleInstance.openDialog();
    moduleInstance.closeDialog();
    expect(xhr.send).toHaveBeenCalledTimes(1);
    xhr.status = 200;
    xhr.response = {extended: true, expiresAt: Date.now() + 30 * 60000};
    xhr.onloadend();
    expect(dialog.close).toHaveBeenCalledTimes(1);
    expect(document.body.classList.contains('govuk-timeout-warning-overlay')).toBe(false);
    expect(moduleInstance.sessionExpiresAt).toBe(xhr.response.expiresAt);
  });

  it('does not close an already closed dialog', () => {
    moduleInstance.closeDialog();
    expect(dialog.close).not.toHaveBeenCalled();
  });

  it('opens the warning when the idle time has elapsed', () => {
    setDeadline(Date.now() + 4 * 60000);
    const openDialog = jest.spyOn(moduleInstance, 'openDialog');

    moduleInstance.checkIfShouldHaveTimedOut();

    expect(openDialog).toHaveBeenCalled();
  });

  it('redirects when the idle time and warning period have elapsed', () => {
    setDeadline(Date.now() - 60000);
    const redirect = jest.spyOn(moduleInstance, 'redirect').mockResolvedValue(undefined);

    moduleInstance.checkIfShouldHaveTimedOut();

    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it('reschedules a closed tab when another tab publishes a later expiry', () => {
    const openDialog = jest.spyOn(moduleInstance, 'openDialog');
    const now = Date.now();
    const oldExpiry = now + 10 * 60000;
    const laterExpiry = now + 20 * 60000;
    setDeadline(oldExpiry);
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

  it('re-arms the warning if the timer observes a renewal before its storage event arrives', () => {
    const now = Date.now();
    setDeadline(now + 6 * 60000);
    moduleInstance.scheduleWarningFromExpiry();
    const later = now + 10 * 60000;
    window.localStorage.setItem('civilCitizenSessionExpiresAt', String(later));
    jest.advanceTimersByTime(60000);
    moduleInstance.handleStorageChange({key: 'civilCitizenSessionExpiresAt', newValue: String(later)} as StorageEvent);
    expect(dialog.open).toBe(false);
    jest.advanceTimersByTime(4 * 60000);
    expect(dialog.open).toBe(true);
  });

  it('rechecks shared expiry on back/forward restoration without sending another POST', () => {
    const xhr = mockRequest();
    setDeadline(Date.now() + 60000);
    moduleInstance.init();
    moduleInstance.openDialog();
    window.localStorage.setItem('civilCitizenSessionExpiresAt', String(Date.now() + 30 * 60000));
    window.dispatchEvent(new window.PageTransitionEvent('pageshow', {persisted: true}));
    expect(dialog.open).toBe(false);
    expect(xhr.send).not.toHaveBeenCalled();
  });

  it('keeps the cooldown and the expiry after a rejected renewal, without probing the timeout page', () => {
    const xhr = mockRequest();
    xhr.status = 403;
    xhr.response = {extended: false};
    const redirect = jest.spyOn(moduleInstance, 'redirect');
    const expiry = Date.now() + 30 * 60000;
    moduleInstance.sessionExpiresAt = expiry;
    moduleInstance.init();
    window.dispatchEvent(new window.Event('scroll'));
    expect(xhr.send).not.toHaveBeenCalled();
    jest.advanceTimersByTime(3000);
    xhr.onloadend();

    for (let i = 0; i < 21; i++) {
      window.dispatchEvent(new window.Event('change'));
      jest.advanceTimersByTime(3000);
    }
    expect(xhr.send).toHaveBeenCalledTimes(1);
    expect(moduleInstance.sessionExpiresAt).toBe(expiry);
    expect(redirect).not.toHaveBeenCalled();
    dialog.dataset.csrfToken = 'fresh-token';
    window.dispatchEvent(new window.Event('change'));
    expect(xhr.setRequestHeader).toHaveBeenCalledWith('CSRF-Token', 'fresh-token');
    expect(xhr.send).toHaveBeenCalledTimes(2);
  });

  it('reserves a single attempt when two tabs queue before either lock is granted', () => {
    const other = createWarning(dialog.cloneNode(true) as HTMLDialogElement);
    const xhr = mockRequest();
    const releaseLocks = queueLocks();
    moduleInstance.resetIdleTime(true);
    other.resetIdleTime(true);
    expect(xhr.send).not.toHaveBeenCalled();
    releaseLocks();
    expect(xhr.send).toHaveBeenCalledTimes(1);
  });

  it.each(['in flight', 'waiting to retry'])('drops a queued automatic renewal when the expiry check is %s', async state => {
    const xhr = mockRequest();
    const releaseLocks = queueLocks();
    moduleInstance.resetIdleTime(true);
    setDeadline(Date.now() - 1);
    global.fetch = jest.fn().mockResolvedValue(new Response(null, {status: 503}));
    const check = moduleInstance.redirect();
    if (state === 'waiting to retry') await check;
    releaseLocks();
    await check;
    expect(xhr.send).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('civilCitizenLastRenewalAt')).toBeNull();

    moduleInstance.openDialog();
    moduleInstance.closeDialog();
    releaseLocks();
    expect(xhr.send).toHaveBeenCalledTimes(1);
  });

  it.each(renewalFailures)('shares the cooldown with another page after $reason', ({status, response}) => {
    const other = createWarning(dialog.cloneNode(true) as HTMLDialogElement);
    const xhr = mockRequest();
    moduleInstance.resetIdleTime(true);
    expect(xhr.send).toHaveBeenCalledTimes(1);
    xhr.status = status;
    xhr.response = response;
    xhr.onloadend();

    jest.advanceTimersByTime(59999);
    other.resetIdleTime(true);
    expect(xhr.send).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    other.resetIdleTime(true);
    expect(xhr.send).toHaveBeenCalledTimes(2);
  });

  it('keeps a late-loading older page from replacing the new sign-in or reserving its next minute', () => {
    const xhr = mockRequest();
    moduleInstance.resetIdleTime(true);
    const newer = dialog.cloneNode(true) as HTMLDialogElement;
    newer.dataset.sessionIdentity = '1700000001';
    newer.dataset.sessionExpiresAt = String(Date.now() + 20 * 60000);
    const current = createWarning(newer);
    current.resetIdleTime(true);
    expect(xhr.send).toHaveBeenCalledTimes(2);
    const attempt = window.localStorage.getItem('civilCitizenLastRenewalAt');
    jest.advanceTimersByTime(60000);
    const old = createWarning(dialog);
    old.init();
    old.resetIdleTime(true);
    old.closeDialog();
    expect(window.localStorage.getItem('civilCitizenSessionIdentity')).toBe('1700000001');
    expect(window.localStorage.getItem('civilCitizenSessionExpiresAt')).toBe(newer.dataset.sessionExpiresAt);
    expect(window.localStorage.getItem('civilCitizenLastRenewalAt')).toBe(attempt);
    expect(xhr.send).toHaveBeenCalledTimes(2);
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('h2').textContent).toBe('My account');
    expect(dialog.querySelector('.js-dialog-close')).toBeNull();
    expect(dialog.querySelector<HTMLAnchorElement>('.js-dialog-dashboard').hidden).toBe(false);
    expect(document.activeElement).toBe(dialog.querySelector('.js-dialog-dashboard'));
  });

  it('rechecks sign-in ownership inside the lock and on back/forward restoration', () => {
    const xhr = mockRequest();
    moduleInstance.init();
    const releaseLocks = queueLocks();
    moduleInstance.resetIdleTime(true);
    moduleInstance.publishExpiry(Date.now() + 40 * 60000);
    window.localStorage.setItem('civilCitizenSessionIdentity', '1700000001');
    const expiry = String(Date.now() + 20 * 60000);
    window.localStorage.setItem('civilCitizenSessionExpiresAt', expiry);
    releaseLocks();
    window.dispatchEvent(new window.PageTransitionEvent('pageshow', {persisted: true}));
    expect(dialog.open).toBe(true);
    expect(xhr.send).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('civilCitizenLastRenewalAt')).toBeNull();
    expect(window.localStorage.getItem('civilCitizenSessionExpiresAt')).toBe(expiry);
  });

  it.each(['logout', 'new sign-in then logout'])('keeps recovery active after %s despite queued work and a late live reply', async sequence => {
    const xhr = mockRequest();
    let reply: (response: Response) => void;
    global.fetch = jest.fn(() => new Promise<Response>(resolve => { reply = resolve; }));
    moduleInstance.init();
    jest.advanceTimersByTime(1000);
    const releaseLocks = queueLocks();
    moduleInstance.resetIdleTime(true);
    moduleInstance.publishExpiry(Date.now() + 40 * 60000);
    const check = moduleInstance.redirect();
    const change = (key: string, newValue: string | null) => {
      if (newValue === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, newValue);
      window.dispatchEvent(new window.StorageEvent('storage', {key, newValue}));
    };
    if (sequence === 'new sign-in then logout') change('civilCitizenSessionIdentity', '1700000001');
    change('civilCitizenSignedOutAt', new Date().toISOString());
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('h2').textContent).toBe('My account');
    change('civilCitizenSessionExpiresAt', null);
    change('civilCitizenSessionIdentity', null);
    change('civilCitizenSignedOutAt', null);
    releaseLocks();
    reply(Response.json({expired: false, remainingMs: 5400000}, {status: 409}));
    await check;
    window.dispatchEvent(new window.Event('focus'));
    dialog.dispatchEvent(new window.Event('cancel', {cancelable: true}));
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('h2').textContent).toBe('My account');
    expect(dialog.querySelector('.js-dialog-close')).toBeNull();
    expect(document.activeElement).toBe(dialog.querySelector('.js-dialog-dashboard'));
    expect(window.localStorage.getItem('civilCitizenLastRenewalAt')).toBeNull();
    expect(window.localStorage.getItem('civilCitizenSessionExpiresAt')).toBeNull();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(xhr.send).not.toHaveBeenCalled();
  });

  it('discards a delayed renewal after another tab signs in', () => {
    const xhr = mockRequest();
    moduleInstance.init();
    moduleInstance.resetIdleTime(true);
    window.localStorage.setItem('civilCitizenSessionIdentity', '1700000001');
    const expiry = String(Date.now() + 10 * 60000);
    window.localStorage.setItem('civilCitizenSessionExpiresAt', expiry);
    window.dispatchEvent(new window.StorageEvent('storage', {key: 'civilCitizenSessionIdentity', newValue: '1700000001'}));
    expect(dialog.open).toBe(true);
    xhr.status = 200;
    xhr.response = {extended: true, expiresAt: Date.now() + 40 * 60000};
    xhr.onloadend();
    expect(dialog.open).toBe(true);
    expect(window.localStorage.getItem('civilCitizenSessionExpiresAt')).toBe(expiry);
  });

  it('resumes automatic renewal after an explicit retry succeeds with the same token', () => {
    const xhr = mockRequest();
    const link = dialog.querySelector<HTMLAnchorElement>('.js-dialog-dashboard')!;
    moduleInstance.resetIdleTime(true);
    xhr.status = 403;
    xhr.response = {extended: false};
    xhr.onloadend();

    moduleInstance.openDialog();
    moduleInstance.closeDialog();
    xhr.onloadend();
    expect(link.hidden).toBe(false);
    moduleInstance.closeDialog();
    xhr.status = 200;
    xhr.response = {extended: true, expiresAt: Date.now() + 30 * 60000};
    xhr.onloadend();
    expect(link.hidden).toBe(true);

    jest.advanceTimersByTime(60000);
    moduleInstance.resetIdleTime(true);
    expect(xhr.send).toHaveBeenCalledTimes(4);
  });

  it('preserves the minute across reload after a rejected explicit retry', async () => {
    const xhr = mockRequest();
    moduleInstance.openDialog();
    await moduleInstance.closeDialog();
    xhr.status = 403;
    xhr.response = {extended: false};
    xhr.onloadend();
    // A newly loaded document begins with the dialog closed.
    dialog.open = false;
    const fresh = createWarning(dialog);
    const send = jest.spyOn(fresh, 'extendTimeOnServer').mockImplementation(() => undefined);
    fresh.resetIdleTime(true);
    expect(send).not.toHaveBeenCalled();
    jest.advanceTimersByTime(60000);
    fresh.resetIdleTime(true);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('retains the cooldown but retries after an unrelated 403', () => {
    const xhr = mockRequest();
    moduleInstance.resetIdleTime(true);
    xhr.status = 403;
    xhr.onloadend();
    moduleInstance.resetIdleTime(true);
    expect(xhr.send).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(60000);
    moduleInstance.resetIdleTime(true);
    expect(xhr.send).toHaveBeenCalledTimes(2);
  });

  it.each(['no locks', 'lock denied', 'storage denied', 'write denied', 'write discarded'])(
    'keeps explicit renewal available with %s', async reason => {
      if (reason === 'no locks') Object.defineProperty(window.navigator, 'locks', {value: undefined});
      if (reason === 'lock denied') Object.defineProperty(window.navigator, 'locks', {value: {request: () => Promise.reject(new Error('denied'))}});
      if (reason === 'storage denied') Object.defineProperty(window, 'localStorage', {get: () => { throw new Error('denied'); }});
      if (reason === 'write denied') jest.spyOn(window.Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
      if (reason === 'write discarded') jest.spyOn(window.Storage.prototype, 'setItem').mockImplementation(() => undefined);
      const warning = createWarning(dialog);
      const xhr = mockRequest();
      warning.init();
      warning.resetIdleTime(true);
      jest.advanceTimersByTime(3000);
      await Promise.resolve();
      expect(xhr.send).not.toHaveBeenCalled();
      warning.openDialog();
      await warning.closeDialog();
      expect(xhr.send).toHaveBeenCalledTimes(1);
    });

  it.each(['en', 'cy'])('renders dashboard recovery inside the tokenless warning in %s', language => {
    const html = renderProductionPage('error.njk', {user: {id: 'citizen'}, sessionTimeout: {}, csrf: undefined}, language);
    const warning = JSDOM.fragment(html).querySelector('dialog');
    expect(warning.querySelector('h2').dataset.recoveryTitle).toBe(formControlTranslate(language)('COMMON.HEADER.MY_ACCOUNT'));
    expect(warning.querySelector('.js-dialog-close')).toBeNull();
    const link = warning.querySelector('a[href="/dashboard"]');
    expect(link.hidden).toBe(false);
    expect(link.target).toBe('_blank');
    expect(link.textContent).toContain(formControlTranslate(language)('PAGES.QM.CONFIRMATION_PAGE.GO_TO_DASHBOARD'));
  });

  it.each(['before opening', 'while open'])('offers dashboard recovery and keeps counting down if the token disappears %s', timing => {
    const xhr = mockRequest();
    const probe = jest.spyOn(moduleInstance, 'redirect').mockResolvedValue(undefined);
    setDeadline(Date.now() + 4000);
    moduleInstance.init();
    if (timing === 'before opening') {
      delete dialog.dataset.csrfToken;
      moduleInstance.resetIdleTime(true);
    }
    jest.advanceTimersByTime(0);
    if (timing === 'while open') {
      dialog.dataset.csrfToken = '';
      dialog.querySelector<HTMLButtonElement>('.js-dialog-close').click();
    }
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('.js-dialog-close')).toBeNull();
    expect(document.activeElement).toBe(dialog.querySelector('.js-dialog-dashboard'));
    expect(dialog.querySelector('h2').textContent).toBe('You are about to be signed out');
    expect(dialog.querySelector<HTMLElement>('.timer').hidden).toBe(false);
    const cancel = new window.Event('cancel', {cancelable: true});
    dialog.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    jest.advanceTimersByTime(5000);
    expect(xhr.send).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('civilCitizenLastRenewalAt')).toBeNull();
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('offers renewal at the next warning when a missing token has been restored', () => {
    const xhr = mockRequest();
    moduleInstance.init();
    delete dialog.dataset.csrfToken;
    moduleInstance.openDialog();
    dialog.dataset.csrfToken = 'restored';
    moduleInstance.checkIfShouldHaveTimedOut();
    moduleInstance.openDialog();
    dialog.querySelector<HTMLButtonElement>('.js-dialog-close').click();
    expect(xhr.setRequestHeader).toHaveBeenCalledWith('CSRF-Token', 'restored');
    expect(xhr.send).toHaveBeenCalledTimes(1);
  });

  it('requests JSON with the current token and skips missing tokens and duplicate requests', () => {
    const xhr = mockRequest();
    delete dialog.dataset.csrfToken;
    moduleInstance.extendTimeOnServer();
    expect(xhr.send).not.toHaveBeenCalled();

    dialog.dataset.csrfToken = 'current-token';
    moduleInstance.extendTimeOnServer();
    moduleInstance.extendTimeOnServer();
    expect(xhr.setRequestHeader).toHaveBeenCalledWith('Accept', 'application/json');
    expect(xhr.setRequestHeader).toHaveBeenCalledWith('CSRF-Token', 'current-token');
    expect(xhr.send).toHaveBeenCalledTimes(1);
  });
});
