import debounce from 'lodash/debounce';

const lastSuccessfulRenewalKey = 'civilCitizenLastSuccessfulRenewal';

function sessionStartMilliseconds(identity) {
  // Older sessions store the ID token's issue time in seconds since the Unix epoch.
  const timestamp = Number(identity) || 0;
  return timestamp < 1e11 ? timestamp * 1000 : timestamp;
}

/**
 * Timeout warning based on the MoJ design pattern:
 * https://design-patterns.service.justice.gov.uk/components/timeout-warning/
 * (adapted from the accessible timeout warning prototype)
 */
function clearSharedTimeoutState() {
  if (!window.localStorage) return;
  window.localStorage.removeItem('timeUserLastInteractedWithPage');
  window.localStorage.removeItem(lastSuccessfulRenewalKey);
  window.localStorage.removeItem('civilCitizenSessionExpiresAt');
  window.localStorage.removeItem('civilCitizenTimeoutWarning');
  window.localStorage.removeItem('civilCitizenSignedOutAt');
  window.localStorage.removeItem('civilCitizenSessionIdentity');
}

function TimeoutWarning($module) {
  this.lastInteractionKey = 'timeUserLastInteractedWithPage';
  this.signOutKey = 'civilCitizenSignedOutAt';
  this.sessionExpiryKey = 'civilCitizenSessionExpiresAt';
  this.sessionIdentityKey = 'civilCitizenSessionIdentity';
  this.warningStateKey = 'civilCitizenTimeoutWarning';
  this.$module = $module;
  this.$lastFocusedEl = null;
  this.$closeButton = $module.querySelector('.js-dialog-close');
  this.$renewalError = $module.querySelector('.js-renewal-error');
  this.overLayClass = 'govuk-timeout-warning-overlay';
  this.$fallBackElement = document.querySelector('.govuk-timeout-warning-fallback');
  this.timers = [];
  this.$countdown = $module.querySelector('.govuk-timeout-warning__timer') || $module.querySelector('.timer');
  this.$accessibleCountdown = $module.querySelector('.govuk-timeout-warning__at-timer') || $module.querySelector('.at-timer');
  this.idleMinutesBeforeTimeOut = Number($module.getAttribute('data-minutes-idle-timeout')) || 25;
  this.minutesTimeOutModalVisible = Number($module.getAttribute('data-minutes-modal-visible')) || 5;
  this.timeOutRedirectUrl = $module.getAttribute('data-url-redirect') || '/session-timeout';
  this.extendSessionUrl = $module.getAttribute('data-url-extend') || '/session/extend';
  this.sessionExpiresAt = Number($module.getAttribute('data-session-expires-at')) || 0;
  const pageIdentity = $module.dataset.sessionIdentity;
  this.sessionIdentity = sessionStartMilliseconds(pageIdentity);
  if (window.localStorage) {
    // A page from an earlier session can finish loading after the user signs in again.
    var storedIdentity = sessionStartMilliseconds(window.localStorage.getItem(this.sessionIdentityKey));
    if (this.sessionIdentity > storedIdentity) {
      clearSharedTimeoutState();
      window.localStorage.setItem(this.sessionIdentityKey, pageIdentity);
    }
    if (this.isCurrentSession()) {
      this.sessionExpiresAt = Math.max(this.sessionExpiresAt, this.readSharedExpiry());
      this.publishExpiry(this.sessionExpiresAt);
    }
  }
  this.timerText = $module.getAttribute('data-timer-text') || 'Your session will be reset in ';
  this.minuteText = $module.getAttribute('data-timer-minute') || 'minute';
  this.minutesText = $module.getAttribute('data-timer-minutes') || 'minutes';
  this.secondText = $module.getAttribute('data-timer-second') || 'second';
  this.secondsText = $module.getAttribute('data-timer-seconds') || 'seconds';
  this.timerExtraText = $module.getAttribute('data-timer-extra-text') || 'This is to protect your data.';
  this.timerRedirectText = $module.getAttribute('data-timer-redirect-text') || 'You are about to be redirected';
  this.idleTimeoutId = null;
  this.renewalInFlight = false;
  this.activityRenewalPending = false;
  this.lastRenewalAt = 0;
  this.lastManualRenewalAt = 0;
  this.minimumRenewalInterval = 60000;
  this.debouncedRenewal = debounce(this.renewAfterActivity.bind(this), 3000, {maxWait: this.minimumRenewalInterval});
  this.renewalCallbacks = [];
  this.redirectInFlight = false;
  this.previousAriaHidden = null;
}

TimeoutWarning.prototype.isCurrentSession = function () {
  var storedIdentity = sessionStartMilliseconds(window.localStorage?.getItem(this.sessionIdentityKey));
  return !window.localStorage || !this.sessionIdentity ||
    (storedIdentity > 0 && this.sessionIdentity >= storedIdentity);
};

TimeoutWarning.prototype.readSharedExpiry = function () {
  if (!window.localStorage) return this.sessionExpiresAt;
  return Number(window.localStorage.getItem(this.sessionExpiryKey)) || this.sessionExpiresAt;
};

TimeoutWarning.prototype.publishExpiry = function (expiresAt) {
  if (!expiresAt) return;
  this.sessionExpiresAt = Number(expiresAt);
  if (window.localStorage) window.localStorage.setItem(this.sessionExpiryKey, String(this.sessionExpiresAt));
};

TimeoutWarning.prototype.clearWarningTimers = function () {
  clearTimeout(this.idleTimeoutId);
  this.debouncedRenewal.cancel();
};

TimeoutWarning.prototype.init = function () {
  if (!this.$module || !this.dialogSupported()) {
    return;
  }

  this.countIdleTime();
  if (this.$closeButton) {
    this.$closeButton.addEventListener('click', this.closeDialog.bind(this));
  }
  this.$module.addEventListener('cancel', function (event) {
    event.preventDefault();
    this.closeDialog();
  }.bind(this));
  window.addEventListener('focus', this.checkIfShouldHaveTimedOut.bind(this));
  window.addEventListener('pageshow', event => {
    if (event.persisted) this.checkIfShouldHaveTimedOut();
  });
  window.addEventListener('storage', this.handleStorageChange.bind(this));

  var signOutLink = document.querySelector('a[href="/logout"]');
  if (signOutLink) {
    signOutLink.addEventListener('click', function () {
      // Let the explicit logout navigation win over any warning countdown
      // that may already be scheduled on this page.
      this.clearWarningTimers();
      this.clearTimers();
      clearSharedTimeoutState();
      window.localStorage.setItem(this.signOutKey, new Date().toISOString());
    }.bind(this));
  }
};

TimeoutWarning.prototype.handleStorageChange = function (event) {
  if (event.storageArea && event.newValue !== event.storageArea.getItem(event.key)) return;
  if (event.key === this.signOutKey && event.newValue) {
    // By the time this sign-out event arrives, another tab may have started a new session.
    if (!window.localStorage.getItem(this.sessionIdentityKey)) void this.redirect(true);
    return;
  }
  if (!this.isCurrentSession()) return;
  if (event.key === this.warningStateKey && event.newValue && !this.isDialogOpen()) {
    // Keep the warning visible in every tab. This is only a UI signal;
    // session validity still comes from the server expiry value.
    this.openDialog(false);
  } else if (event.key === this.sessionExpiryKey && Number(event.newValue) > this.sessionExpiresAt) {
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

TimeoutWarning.prototype.resetIdleTime = function (renewImmediately) {
  if (this.isDialogOpen() || !this.isCurrentSession()) {
    return;
  }

  // Keep the existing warning timer until renewal succeeds. If the request
  // fails, the old server-expiry warning remains the safety net.
  if (this.idleTimeoutId === null) {
    this.scheduleWarningFromExpiry();
  }

  // A radio/select change is often followed immediately by form navigation.
  // Do not defer renewal in that case because navigation can cancel the timer
  // before the request reaches the server.
  if (renewImmediately) {
    this.debouncedRenewal.cancel();
    void this.renewAfterActivity();
  } else {
    this.debouncedRenewal();
  }

  if (window.localStorage) {
    window.localStorage.setItem(this.lastInteractionKey, new Date().toISOString());
  }
};

TimeoutWarning.prototype.renewAfterActivity = async function () {
  var renewIfDue = () => {
    if (this.isDialogOpen() || !this.isCurrentSession()) return;
    var lastSuccess = Number(window.localStorage?.getItem(lastSuccessfulRenewalKey)) || 0;
    var now = Date.now();
    var elapsed = now - Math.max(this.lastRenewalAt, lastSuccess <= now ? lastSuccess : 0);
    if (elapsed >= 0 && elapsed < this.minimumRenewalInterval) return;
    return new Promise(resolve => this.extendTimeOnServer(resolve));
  };

  // Check again after acquiring the lock. If another tab renewed the session,
  // this tab can skip the request. If that renewal failed, this tab can still try.
  if (this.activityRenewalPending) return;
  try {
    var locks = window.navigator.locks;
    if (!locks) return renewIfDue();
    this.activityRenewalPending = true;
    await locks.request('civil-citizen-renewal-' + this.sessionIdentity, renewIfDue);
  } catch (error) {
    // A cancelled request or an inactive document should wait for fresh activity.
    // If the lock service is unavailable, the per-tab cooldown still applies.
    if (error.name !== 'AbortError' && error.name !== 'InvalidStateError') await renewIfDue();
  } finally {
    this.activityRenewalPending = false;
  }
};

TimeoutWarning.prototype.scheduleWarningFromExpiry = function () {
  clearTimeout(this.idleTimeoutId);
  var delay = this.sessionExpiresAt
    ? Math.max(0, this.sessionExpiresAt - Date.now() - (this.minutesTimeOutModalVisible * 60000))
    : this.idleMinutesBeforeTimeOut * 60000;
  this.idleTimeoutId = setTimeout(this.checkIfShouldHaveTimedOut.bind(this), delay);
};

TimeoutWarning.prototype.countIdleTime = function () {
  var resetIdleTime = this.resetIdleTime.bind(this, false);

  ['load', 'mousemove', 'mousedown', 'click', 'scroll', 'keypress', 'keyup', 'touchstart'].forEach(function (eventName) {
    window.addEventListener(eventName, resetIdleTime, {passive: true});
  });
  window.addEventListener('change', this.resetIdleTime.bind(this, true), {passive: true});

  resetIdleTime();
};

TimeoutWarning.prototype.openDialog = function (broadcast) {
  if (this.isDialogOpen()) {
    return;
  }

  if (broadcast !== false && window.localStorage && this.isCurrentSession()) {
    window.localStorage.setItem(this.warningStateKey, String(Date.now()));
  }

  this.clearWarningTimers();

  document.body.classList.add(this.overLayClass);
  this.saveLastFocusedEl();
  this.makePageContentInert();
  this.$module.showModal();
  if (this.isCurrentSession()) this.startUiCountdown();
  else this.showRenewalError();
};

TimeoutWarning.prototype.startUiCountdown = function () {
  this.clearTimers();
  var $module = this;
  var $countdown = this.$countdown;
  var $accessibleCountdown = this.$accessibleCountdown;
  if (!$countdown || !$accessibleCountdown) {
    return;
  }
  var seconds = this.sessionExpiresAt
    ? Math.max(0, Math.ceil((this.sessionExpiresAt - Date.now()) / 1000))
    : 60 * this.minutesTimeOutModalVisible;
  var minutes = Math.ceil(seconds / 60);
  var timerRunOnce = false;
  var iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  $countdown.textContent = minutes + ' ' + (minutes > 1 ? this.minutesText : this.minuteText);

  (function runTimer() {
    if ($module.sessionExpiresAt) seconds = Math.max(0, Math.ceil(($module.sessionExpiresAt - Date.now()) / 1000));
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

    seconds--;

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
      setTimeout(function () {
        // Read out extra content once after the modal opens (skipped on iOS VoiceOver).
        $accessibleCountdown.textContent = iOS
          ? atText
          : atText + ' ' + $module.timerExtraText;
      }, 1000);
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
  if (!this.isDialogOpen()) {
    return;
  }

  // Track clicks on "Stay signed in" separately so the user can retry
  // immediately after a background renewal fails.
  var elapsed = Date.now() - this.lastManualRenewalAt;
  if (elapsed >= 0 && elapsed < this.minimumRenewalInterval) return;
  this.lastManualRenewalAt = Date.now();
  this.extendTimeOnServer(function (response) {
    if (!response && this.isDialogOpen()) this.showRenewalError();
  }.bind(this));
};

TimeoutWarning.prototype.showRenewalError = function () {
  if (this.$renewalError) this.$renewalError.hidden = false;
};

TimeoutWarning.prototype.completeRenewal = function () {
  if (this.$renewalError) this.$renewalError.hidden = true;
  document.body.classList.remove(this.overLayClass);
  this.$module.close();
  this.setFocusOnLastFocusedEl();
  this.removeInertFromPageContent();
  this.clearTimers();
  this.scheduleWarningFromExpiry();
  if (window.localStorage) {
    window.localStorage.removeItem(this.warningStateKey);
  }
};

TimeoutWarning.prototype.clearTimers = function () {
  for (var i = 0; i < this.timers.length; i++) {
    clearTimeout(this.timers[i]);
  }
  this.timers = [];
};

TimeoutWarning.prototype.checkIfShouldHaveTimedOut = function () {
  if (!this.isCurrentSession()) {
    this.openDialog(false);
    this.showRenewalError();
    return;
  }
  if (!window.localStorage) {
    return;
  }

  // When a tab resumes, its timer or focus handler may run before it receives a storage event.
  var sharedExpiry = this.readSharedExpiry();
  if (sharedExpiry > this.sessionExpiresAt && sharedExpiry > Date.now()) {
    this.sessionExpiresAt = sharedExpiry;
    if (this.isDialogOpen()) this.completeRenewal();
    else this.scheduleWarningFromExpiry();
    return;
  }

  var timeUserLastInteractedWithPage = new Date(window.localStorage.getItem(this.lastInteractionKey));
  if (Number.isNaN(timeUserLastInteractedWithPage.getTime())) {
    return;
  }

  // A timestamp written by another tab can be slightly ahead of this tab's
  // clock. It must not be treated as elapsed idle time.
  var seconds = Math.max(0, (new Date() - timeUserLastInteractedWithPage) / 1000);
  var hasServerExpiry = Boolean(this.sessionExpiresAt);
  var expirySeconds = hasServerExpiry ? (this.sessionExpiresAt - Date.now()) / 1000 : (this.idleMinutesBeforeTimeOut + this.minutesTimeOutModalVisible) * 60;
  if (expirySeconds <= 0 || (!this.sessionExpiresAt && seconds > expirySeconds)) {
    void this.redirect();
  } else if (expirySeconds <= this.minutesTimeOutModalVisible * 60 || (!hasServerExpiry && seconds > this.idleMinutesBeforeTimeOut * 60)) {
    this.openDialog();
  } else if (this.isDialogOpen()) {
    // Activity in another tab is not proof that the server session was
    // renewed. Keep this warning open until a confirmed expiry is published.
  }
};

TimeoutWarning.prototype.redirect = async function (signedOut) {
  if (this.redirectInFlight) return;
  const sharedIdentity = () => window.localStorage?.getItem(this.sessionIdentityKey);
  const identity = sharedIdentity();
  if (!this.isCurrentSession() && !(signedOut === true && !identity)) {
    this.openDialog(false);
    this.showRenewalError();
    return;
  }

  const previousExpiry = this.sessionExpiresAt;
  this.redirectInFlight = true;
  try {
    if (this.renewalInFlight && await new Promise(resolve => this.renewalCallbacks.push(resolve))) return;
    if (identity !== sharedIdentity()) return;
    const response = await fetch(this.timeOutRedirectUrl, {headers: {Accept: 'application/json'}, credentials: 'same-origin'});
    const data = response.status === 409 ? await response.json().catch(() => null) : null;

    // The user may have signed in again or renewed the session while this tab
    // waited for the response.
    if (this.renewalInFlight && await new Promise(resolve => this.renewalCallbacks.push(resolve))) return;
    if (identity !== sharedIdentity() || Math.max(this.sessionExpiresAt, this.readSharedExpiry()) > previousExpiry) return;
    if (response.status === 409) {
      this.handleSessionExpiry(data?.expiresAt);
    } else if (response.status === 200) {
      window.location.replace(this.timeOutRedirectUrl);
    }
  } catch {
    // The tab can check again when it next receives focus.
  } finally {
    this.redirectInFlight = false;
  }
};

TimeoutWarning.prototype.handleSessionExpiry = function (expiresAt) {
  if (!Number.isFinite(expiresAt)) {
    this.showRenewalError();
    return;
  }
  if (expiresAt <= Date.now()) {
    this.redirectToTimeoutPage();
    return;
  }
  this.publishExpiry(expiresAt);
  if (this.isDialogOpen()) this.completeRenewal();
  else this.scheduleWarningFromExpiry();
};

TimeoutWarning.prototype.redirectToTimeoutPage = function () {
  if (this.isCurrentSession()) window.location.replace(this.timeOutRedirectUrl + '?loggedOut=1');
};

TimeoutWarning.prototype.extendTimeOnServer = function (onSuccess) {
  if (this.renewalInFlight) {
    if (onSuccess) this.renewalCallbacks.push(onSuccess);
    return;
  }
  var csrfToken = this.$module.dataset.csrfToken;
  if (!this.isCurrentSession() || !csrfToken) {
    if (onSuccess) onSuccess(null);
    return;
  }

  this.renewalInFlight = true;
  this.lastRenewalAt = Date.now();
  if (onSuccess) this.renewalCallbacks.push(onSuccess);
  try {
    var request = new XMLHttpRequest();
    request.open('POST', this.extendSessionUrl, true);
    request.timeout = 30000;
    request.responseType = 'json';
    request.onloadend = () => {
      this.finishRenewal(request.status === 200 ? request.response : null);
      if (request.status === 401 && this.isCurrentSession()) void this.redirect();
    };
    request.setRequestHeader('CSRF-Token', csrfToken);
    request.setRequestHeader('Accept', 'application/json');
    request.send();
  } catch {
    this.finishRenewal(null);
  }
};

TimeoutWarning.prototype.finishRenewal = function (response) {
  this.renewalInFlight = false;
  if (this.isCurrentSession() && response?.extended === true && Number.isFinite(response.expiresAt) && response.expiresAt > Date.now()) {
    if (window.localStorage) window.localStorage.setItem(lastSuccessfulRenewalKey, String(Date.now()));
    this.publishExpiry(Math.max(this.sessionExpiresAt, this.readSharedExpiry(), response.expiresAt));
    if (this.isDialogOpen()) this.completeRenewal();
    else this.scheduleWarningFromExpiry();
  } else {
    response = null;
  }
  var callbacks = this.renewalCallbacks.splice(0);
  callbacks.forEach(function (callback) { callback(response); });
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
  // A timeout page can finish loading after the user signs in again in another tab.
  // Keep the new session's timeout details if that happens.
  if (document.querySelector('[data-session-timeout-page]') && !window.localStorage?.getItem('civilCitizenSessionIdentity')) {
    clearSharedTimeoutState();
  }

  var $timeoutWarning = document.querySelector('[data-module="govuk-timeout-warning"]');
  if ($timeoutWarning) {
    new TimeoutWarning($timeoutWarning).init();
  }
}

export {TimeoutWarning, initTimeoutWarning};
export default initTimeoutWarning;
