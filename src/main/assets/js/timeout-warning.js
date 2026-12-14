import debounce from 'lodash/debounce';

const lastAttemptKey = 'civilCitizenLastRenewalAt';
const identityKey = 'civilCitizenSessionIdentity';
const expiryKey = 'civilCitizenSessionExpiresAt';
const signOutKey = 'civilCitizenSignedOutAt';
const requestTimeoutMs = 30000;

/**
 * Timeout warning based on the MoJ design pattern:
 * https://design-patterns.service.justice.gov.uk/components/timeout-warning/
 * (adapted from the accessible timeout warning prototype)
 */
function readShared(key) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function writeShared(key, value) {
  try {
    if (value === undefined) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // The local warning still works when storage is unavailable.
  }
}

function clearSharedTimeoutState() {
  for (const key of [lastAttemptKey, expiryKey, signOutKey]) writeShared(key);
}

function TimeoutWarning($module) {
  this.$module = $module;
  this.$lastFocusedEl = null;
  this.$closeButton = $module.querySelector('.js-dialog-close');
  this.overLayClass = 'govuk-timeout-warning-overlay';
  this.$fallBackElement = document.querySelector('.govuk-timeout-warning-fallback');
  this.timers = [];
  this.$countdown = $module.querySelector('.govuk-timeout-warning__timer') || $module.querySelector('.timer');
  this.$accessibleCountdown = $module.querySelector('.govuk-timeout-warning__at-timer') || $module.querySelector('.at-timer');
  const idleMinutes = Number($module.getAttribute('data-minutes-idle-timeout')) || 25;
  this.minutesTimeOutModalVisible = Number($module.getAttribute('data-minutes-modal-visible')) || 5;
  this.sessionLifetimeMs = (idleMinutes + this.minutesTimeOutModalVisible) * 60000;
  this.timeOutRedirectUrl = $module.getAttribute('data-url-redirect') || '/session-timeout';
  this.extendSessionUrl = $module.getAttribute('data-url-extend') || '/session/extend';
  this.sessionExpiresAt = Number($module.dataset.sessionExpiresAt) || Date.now() + this.sessionLifetimeMs;
  this.sessionIdentity = Number($module.dataset.sessionIdentity) || 0;
  this.retired = false;
  this.$dashboardLink = $module.querySelector('.js-dialog-dashboard');
  this.rejectedToken = null;
  this.timerText = $module.getAttribute('data-timer-text') || 'Your session will be reset in ';
  this.minuteText = $module.getAttribute('data-timer-minute') || 'minute';
  this.minutesText = $module.getAttribute('data-timer-minutes') || 'minutes';
  this.secondText = $module.getAttribute('data-timer-second') || 'second';
  this.secondsText = $module.getAttribute('data-timer-seconds') || 'seconds';
  this.timerExtraText = $module.getAttribute('data-timer-extra-text') || 'This is to protect your data.';
  this.timerRedirectText = $module.getAttribute('data-timer-redirect-text') || 'You are about to be redirected';
  this.idleTimeoutId = null;
  this.renewalInFlight = false;
  this.minimumRenewalInterval = 60000;
  this.debouncedRenewal = debounce(() => this.renewAfterActivity(), 3000, {maxWait: this.minimumRenewalInterval});
  this.redirectInFlight = false;
  this.expiryRetryId = null;
  this.previousAriaHidden = null;
  this.publishExpiry(this.sessionExpiresAt);
}

TimeoutWarning.prototype.isCurrentSession = function () {
  if (this.retired) return false;
  const current = Number(readShared(identityKey));
  // Retire open documents permanently. A fresh page can still recover if logout failed.
  if (current > this.sessionIdentity ||
      (current === this.sessionIdentity && Date.parse(readShared(signOutKey)) >= window.performance.timeOrigin)) {
    this.retired = true;
  }
  return !this.retired;
};

TimeoutWarning.prototype.readSharedExpiry = function () {
  return this.sessionIdentity === Number(readShared(identityKey)) ? Number(readShared(expiryKey)) : 0;
};

TimeoutWarning.prototype.publishExpiry = function (expiresAt) {
  if (!expiresAt || !this.isCurrentSession()) return;
  this.sessionExpiresAt = Math.max(Number(expiresAt), this.sessionExpiresAt);
  const publish = () => {
    // A newer page can finish loading while this tab is waiting for the lock.
    if (!this.isCurrentSession()) return;
    if (this.sessionIdentity > Number(readShared(identityKey))) {
      clearSharedTimeoutState();
      writeShared(identityKey, String(this.sessionIdentity));
    }
    if (this.readSharedExpiry() > this.sessionExpiresAt) this.checkIfShouldHaveTimedOut();
    else writeShared(expiryKey, String(this.sessionExpiresAt));
  };
  if (window.navigator.locks) return window.navigator.locks.request(lastAttemptKey, publish).catch(publish);
  publish();
};

TimeoutWarning.prototype.clearWarningTimers = function () {
  clearTimeout(this.idleTimeoutId);
  clearTimeout(this.expiryRetryId);
  this.expiryRetryId = null;
  this.debouncedRenewal.cancel();
};

TimeoutWarning.prototype.init = function () {
  if (!this.$module || !this.dialogSupported()) {
    return;
  }

  if (this.$closeButton) {
    this.$closeButton.addEventListener('click', this.closeDialog.bind(this));
  }
  this.$module.addEventListener('cancel', event => {
    event.preventDefault();
    this.closeDialog();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) this.checkIfShouldHaveTimedOut();
  });
  window.addEventListener('focus', this.checkIfShouldHaveTimedOut.bind(this));
  window.addEventListener('storage', this.handleStorageChange.bind(this));

  if (!this.isCurrentSession()) return this.showDashboardRecovery();
  this.countIdleTime();

  var signOutLink = document.querySelector('a[href="/logout"]');
  if (signOutLink) {
    signOutLink.addEventListener('click', function () {
      if (!this.isCurrentSession()) return;
      this.retired = true;
      // Keep the owner and cooldown until a newer sign-in replaces them.
      writeShared(signOutKey, new Date().toISOString());
      writeShared(expiryKey);
      // A 204 from IDAM leaves this document in place after logout.
      this.showDashboardRecovery();
    }.bind(this));
  }
};

TimeoutWarning.prototype.handleStorageChange = function (event) {
  if (event.key === signOutKey || event.key === expiryKey || event.key === identityKey) {
    this.checkIfShouldHaveTimedOut();
  }
};

TimeoutWarning.prototype.dialogSupported = function () {
  if (typeof HTMLDialogElement === 'function') {
    return true;
  }

  try {
    if (window.dialogPolyfill && typeof window.dialogPolyfill.registerDialog === 'function') {
      window.dialogPolyfill.registerDialog(this.$module);
      return true;
    }
  } catch {
    // Fall through to fallback UI
  }

  if (this.$fallBackElement) {
    this.$fallBackElement.classList.add('govuk-!-display-block');
  }
  return false;
};

TimeoutWarning.prototype.canRenewAutomatically = function () {
  return !this.retired && !this.isDialogOpen() && !this.redirectInFlight && this.expiryRetryId === null;
};

TimeoutWarning.prototype.resetIdleTime = function (renewImmediately) {
  if (!this.canRenewAutomatically()) return;

  // Keep the existing warning timer until renewal succeeds. If the request
  // fails, the old server-expiry warning remains the safety net.
  if (this.idleTimeoutId === null) this.scheduleWarningFromExpiry();
  if (renewImmediately === true) {
    this.debouncedRenewal.cancel();
    this.renewAfterActivity();
  } else {
    this.debouncedRenewal();
  }
};

TimeoutWarning.prototype.renewAfterActivity = async function (explicit = false) {
  const canRenew = () => {
    const token = this.$module.dataset.csrfToken;
    if (!token && explicit) this.showDashboardLink();
    return token && this.isCurrentSession() && !this.renewalInFlight
      && (explicit || (this.canRenewAutomatically() && token !== this.rejectedToken));
  };
  if (!canRenew()) return;
  if (window.navigator.locks) {
    try {
      await window.navigator.locks.request(lastAttemptKey, () => {
        if (!canRenew()) return;
        const now = Date.now();
        const storage = window.localStorage;
        if (!explicit && now - Number(storage.getItem(lastAttemptKey)) < this.minimumRenewalInterval) return;
        storage.setItem(lastAttemptKey, String(now));
        if (explicit || storage.getItem(lastAttemptKey) === String(now)) this.extendTimeOnServer();
      });
      return;
    } catch {
      // Without a shared reservation the dialog still permits an explicit retry.
    }
  }
  if (explicit && canRenew()) this.extendTimeOnServer();
};

TimeoutWarning.prototype.scheduleWarningFromExpiry = function () {
  clearTimeout(this.idleTimeoutId);
  const delay = Math.max(0, this.sessionExpiresAt - Date.now() - this.minutesTimeOutModalVisible * 60000);
  this.idleTimeoutId = setTimeout(function () {
    this.idleTimeoutId = null;
    this.checkIfShouldHaveTimedOut();
  }.bind(this), Math.ceil(delay));
};

TimeoutWarning.prototype.countIdleTime = function () {
  var resetIdleTime = this.resetIdleTime.bind(this);

  ['load', 'mousemove', 'mousedown', 'click', 'scroll', 'keypress', 'keyup', 'touchstart'].forEach(function (eventName) {
    window.addEventListener(eventName, resetIdleTime, {passive: true});
  });
  window.addEventListener('change', function () {
    resetIdleTime(true);
  }, {passive: true});

  resetIdleTime();
};

TimeoutWarning.prototype.showDashboardLink = function () {
  this.$closeButton?.remove();
  if (this.$dashboardLink) {
    this.$dashboardLink.hidden = false;
    this.$dashboardLink.focus();
  }
};

TimeoutWarning.prototype.showDashboardRecovery = function () {
  this.clearWarningTimers();
  this.clearTimers();
  const title = this.$module.querySelector('[data-recovery-title]');
  if (title) title.textContent = title.dataset.recoveryTitle;
  if (this.$countdown) this.$countdown.hidden = true;
  if (this.$accessibleCountdown) this.$accessibleCountdown.hidden = true;
  this.$module.removeAttribute('aria-describedby');
  this.openDialog();
  this.showDashboardLink();
};

TimeoutWarning.prototype.openDialog = function () {
  if (this.isDialogOpen()) {
    return;
  }

  this.debouncedRenewal.cancel();
  clearTimeout(this.idleTimeoutId);

  document.body.classList.add(this.overLayClass);
  this.saveLastFocusedEl();
  this.makePageContentInert();
  this.$module.showModal();
  if (this.isCurrentSession()) {
    if (!this.$module.dataset.csrfToken) this.showDashboardLink();
    this.startUiCountdown();
  }
};

TimeoutWarning.prototype.startUiCountdown = function () {
  this.clearTimers();
  var $module = this;
  var $countdown = this.$countdown;
  var $accessibleCountdown = this.$accessibleCountdown;
  if (!$countdown || !$accessibleCountdown) {
    return;
  }
  var seconds = Math.max(0, Math.ceil((this.sessionExpiresAt - Date.now()) / 1000));
  var minutes = Math.ceil(seconds / 60);
  var timerRunOnce = false;
  var iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  $countdown.textContent = minutes + ' ' + (minutes > 1 ? this.minutesText : this.minuteText);

  (function runTimer() {
    seconds = Math.max(0, Math.ceil(($module.sessionExpiresAt - Date.now()) / 1000));
    var minutesLeft = parseInt(seconds / 60, 10);
    var secondsLeft = parseInt(seconds % 60, 10);
    var timerExpired = minutesLeft < 1 && secondsLeft < 1;
    var minutesText = minutesLeft > 0
      ? '<span class="tabular-numbers">' + minutesLeft + '</span> ' + ($module.minutesText && minutesLeft > 1 ? $module.minutesText : $module.minuteText)
      : '';
    var secondsText = secondsLeft >= 1
      ? ' <span class="tabular-numbers">' + secondsLeft + '</span> ' + ($module.secondsText && secondsLeft > 1 ? $module.secondsText : $module.secondText)
      : '';
    var atMinutesNumberAsText;
    var atSecondsNumberAsText;

    try {
      atMinutesNumberAsText = $module.numberToWords(minutesLeft);
      atSecondsNumberAsText = $module.numberToWords(secondsLeft);
    } catch {
      atMinutesNumberAsText = minutesLeft;
      atSecondsNumberAsText = secondsLeft;
    }

    var atMinutesText = minutesLeft > 0
      ? atMinutesNumberAsText + ' ' + ($module.minutesText && minutesLeft > 1 ? $module.minutesText : $module.minuteText)
      : '';
    var atSecondsText = secondsLeft >= 1
      ? ' ' + atSecondsNumberAsText + ' second' + (secondsLeft > 1 ? 's' : '')
      : '';

    var atText = $module.timerText + atMinutesText;
    if (atSecondsText) {
      if (minutesLeft > 0) {
        atText += ' and';
      }
      atText += atSecondsText + '.';
    } else {
      atText += '.';
    }

    if (timerExpired) {
      $countdown.textContent = $module.timerRedirectText;
      $accessibleCountdown.textContent = $module.timerRedirectText;
      $module.timers.push(setTimeout($module.redirect.bind($module), 1000));
      return;
    }

    var text = document.createElement('p');
    text.appendChild(document.createTextNode($module.timerText));
    var countdown = document.createElement('span');
    countdown.setAttribute('class', 'countdown');
    countdown.innerHTML = ' ' + minutesText + secondsText + '.';
    text.appendChild(countdown);

    $countdown.innerHTML = '';
    $countdown.appendChild(text);
    if ($module.timerExtraText) {
      var extraText = document.createElement('p');
      extraText.textContent = $module.timerExtraText;
      $countdown.appendChild(extraText);
    }

    if (minutesLeft < 1 && secondsLeft < 20) {
      $accessibleCountdown.setAttribute('aria-live', 'assertive');
    }

    if (!timerRunOnce) {
      timerRunOnce = true;
      $module.timers.push(setTimeout(function () {
        // Read out extra content once after the modal opens (skipped on iOS VoiceOver).
        $accessibleCountdown.textContent = iOS
          ? atText
          : atText + ' ' + $module.timerExtraText;
      }, 1000));
    } else if (secondsLeft % 15 === 0) {
      $accessibleCountdown.textContent = atText;
    }

    $module.timers.push(setTimeout(runTimer, 1000));
  })();
};

TimeoutWarning.prototype.saveLastFocusedEl = function () {
  this.$lastFocusedEl = document.activeElement;
  if (!this.$lastFocusedEl || this.$lastFocusedEl === document.body) {
    this.$lastFocusedEl = null;
  } else if (document.querySelector) {
    this.$lastFocusedEl = document.querySelector(':focus');
  }
};

TimeoutWarning.prototype.setFocusOnLastFocusedEl = function () {
  if (this.$lastFocusedEl) {
    window.setTimeout(function () {
      this.$lastFocusedEl.focus();
    }.bind(this), 0);
  }
};

TimeoutWarning.prototype.getInertTarget = function () {
  return document.querySelector('.govuk-modal-dialogue-inert-container') ||
    document.querySelector('#main-content') ||
    document.querySelector('#content');
};

TimeoutWarning.prototype.makePageContentInert = function () {
  var $content = this.getInertTarget();
  if ($content) {
    this.previousAriaHidden = $content.getAttribute('aria-hidden');
    $content.inert = true;
    $content.setAttribute('aria-hidden', 'true');
  }
};

TimeoutWarning.prototype.removeInertFromPageContent = function () {
  var $content = this.getInertTarget();
  if ($content) {
    $content.inert = false;
    if (this.previousAriaHidden === null) $content.removeAttribute('aria-hidden');
    else $content.setAttribute('aria-hidden', this.previousAriaHidden);
    this.previousAriaHidden = null;
  }
};

TimeoutWarning.prototype.isDialogOpen = function () {
  return Boolean(this.$module.open);
};

TimeoutWarning.prototype.closeDialog = function () {
  if (this.isDialogOpen()) return this.renewAfterActivity(true);
};

TimeoutWarning.prototype.completeRenewal = function () {
  document.body.classList.remove(this.overLayClass);
  this.$module.close();
  // A live page can have a usable token again at its next warning.
  if (this.$closeButton && !this.$closeButton.isConnected) this.$dashboardLink?.before(this.$closeButton);
  this.setFocusOnLastFocusedEl();
  this.removeInertFromPageContent();
  this.clearTimers();
  this.scheduleWarningFromExpiry();
};

TimeoutWarning.prototype.clearTimers = function () {
  for (var i = 0; i < this.timers.length; i++) {
    clearTimeout(this.timers[i]);
  }
  this.timers = [];
};

TimeoutWarning.prototype.checkIfShouldHaveTimedOut = function () {
  if (!this.isCurrentSession()) return this.showDashboardRecovery();
  this.sessionExpiresAt = Math.max(this.sessionExpiresAt, this.readSharedExpiry());
  const remainingMs = this.sessionExpiresAt - Date.now();
  if (remainingMs <= 0) return this.redirect();
  clearTimeout(this.expiryRetryId);
  this.expiryRetryId = null;
  if (remainingMs <= this.minutesTimeOutModalVisible * 60000) {
    if (this.isDialogOpen()) this.startUiCountdown();
    else this.openDialog();
  } else if (this.isDialogOpen()) this.completeRenewal();
  else this.scheduleWarningFromExpiry();
};

TimeoutWarning.prototype.redirect = async function () {
  if (!this.isCurrentSession()) return this.showDashboardRecovery();
  if (this.redirectInFlight || this.expiryRetryId !== null) return;
  this.debouncedRenewal.cancel();
  const previous = this.sessionExpiresAt;
  const startedAt = Date.now();
  this.redirectInFlight = true;
  let status;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
  try {
    const response = await fetch(this.timeOutRedirectUrl, {
      headers: {Accept: 'application/json'}, credentials: 'same-origin', signal: controller.signal,
    });
    if (response.status === 409 || (response.ok && response.headers.get('content-type')?.includes('application/json'))) {
      status = await response.json();
    } else if (response.ok && (await response.text()).includes('data-session-timeout-page')) {
      // During rollout an older server can still return the timeout page.
      status = {expired: true};
    }
  } catch {
    // A failed status check cannot confirm expiry.
  } finally {
    clearTimeout(timeout);
    this.redirectInFlight = false;
  }

  if (!this.isCurrentSession() || Math.max(this.sessionExpiresAt, this.readSharedExpiry()) > previous) {
    return this.checkIfShouldHaveTimedOut();
  }
  if (status?.expired === true) return window.location.replace(this.timeOutRedirectUrl);
  if (status?.expired === false) {
    const deadline = Number.isFinite(status.remainingMs) ? startedAt + status.remainingMs : status.expiresAt;
    if (deadline > Date.now()) {
      this.publishExpiry(deadline);
      return this.checkIfShouldHaveTimedOut();
    }
  }

  // An older server rolls the cookie on a live 409. Polling its stale timestamp
  // every minute would keep an idle session alive throughout a rollback.
  const legacyLive = status?.expired === false && status.remainingMs === undefined;
  this.expiryRetryId = setTimeout(() => {
    this.expiryRetryId = null;
    this.checkIfShouldHaveTimedOut();
  }, legacyLive ? this.sessionLifetimeMs + 1000 : this.minimumRenewalInterval);
};

TimeoutWarning.prototype.extendTimeOnServer = function () {
  const token = this.$module.dataset.csrfToken;
  if (!token || this.renewalInFlight) return;
  this.renewalInFlight = true;
  const request = new XMLHttpRequest();
  request.onloadend = () => {
    this.renewalInFlight = false;
    if (!this.isCurrentSession()) return this.showDashboardRecovery();
    if (request.status === 200 && request.response?.extended === true) {
      this.rejectedToken = null;
      if (this.$dashboardLink) this.$dashboardLink.hidden = true;
      this.publishExpiry(request.response.expiresAt);
      this.checkIfShouldHaveTimedOut();
    } else {
      if (request.status === 403 && request.response?.extended === false) this.rejectedToken = token;
      if (this.isDialogOpen() && this.$dashboardLink) this.$dashboardLink.hidden = false;
    }
  };
  request.open('POST', this.extendSessionUrl, true);
  request.responseType = 'json';
  request.timeout = requestTimeoutMs;
  request.setRequestHeader('CSRF-Token', token);
  request.setRequestHeader('Accept', 'application/json');
  request.send();
};

TimeoutWarning.prototype.numberToWords = function (n) {
  var string = n.toString();
  var units;
  var tens;
  var scales;
  var start;
  var end;
  var chunks;
  var chunksLen;
  var chunk;
  var ints;
  var i;
  var word;
  var words;

  if (parseInt(string, 10) === 0) {
    return 'zero';
  }

  units = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  scales = ['', 'thousand', 'million', 'billion'];

  start = string.length;
  chunks = [];
  while (start > 0) {
    end = start;
    chunks.push(string.slice((start = Math.max(0, start - 3)), end));
  }

  chunksLen = chunks.length;
  if (chunksLen > scales.length) {
    return '';
  }

  words = [];
  for (i = 0; i < chunksLen; i++) {
    chunk = parseInt(chunks[i], 10);

    if (chunk) {
      ints = chunks[i].split('').reverse().map(parseFloat);

      if (ints[1] === 1) {
        ints[0] += 10;
      }

      if ((word = scales[i])) {
        words.push(word);
      }
      if ((word = units[ints[0]])) {
        words.push(word);
      }
      if ((word = tens[ints[1]])) {
        words.push(word);
      }
      if ((word = units[ints[2]])) {
        words.push(word + ' hundred');
      }
    }
  }
  return words.reverse().join(' ');
};

function initTimeoutWarning() {
  if (document.querySelector('[data-session-timeout-page]') && !readShared(identityKey)) clearSharedTimeoutState();

  var $timeoutWarning = document.querySelector('[data-module="govuk-timeout-warning"]');
  if ($timeoutWarning) {
    new TimeoutWarning($timeoutWarning).init();
  }
}

export {TimeoutWarning, initTimeoutWarning};
export default initTimeoutWarning;
