/**
 * Timeout warning based on the MoJ design pattern:
 * https://design-patterns.service.justice.gov.uk/components/timeout-warning/
 * (adapted from the accessible timeout warning prototype)
 */
function clearSharedTimeoutState() {
  if (!window.localStorage) return;
  window.localStorage.removeItem('timeUserLastInteractedWithPage');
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
  this.overLayClass = 'govuk-timeout-warning-overlay';
  this.$fallBackElement = document.querySelector('.govuk-timeout-warning-fallback');
  this.timers = [];
  this.$countdown = $module.querySelector('.govuk-timeout-warning__timer') || $module.querySelector('.timer');
  this.$accessibleCountdown = $module.querySelector('.govuk-timeout-warning__at-timer') || $module.querySelector('.at-timer');
  this.idleMinutesBeforeTimeOut = Number($module.dataset.minutesIdleTimeout) || 25;
  this.minutesTimeOutModalVisible = Number($module.dataset.minutesModalVisible) || 5;
  this.timeOutRedirectUrl = $module.dataset.urlRedirect || '/session-timeout';
  this.extendSessionUrl = $module.dataset.urlExtend || '/session/extend';
  this.sessionExpiresAt = Number($module.dataset.sessionExpiresAt) || 0;
  this.sessionIdentity = $module.dataset.sessionIdentity || '';
  this.csrfToken = $module.dataset.csrfToken || '';
  if (window.localStorage) {
    var storedIdentity = window.localStorage.getItem(this.sessionIdentityKey) || '';
    if (this.sessionIdentity && storedIdentity && storedIdentity !== this.sessionIdentity) {
      clearSharedTimeoutState();
    }
    if (this.sessionIdentity) window.localStorage.setItem(this.sessionIdentityKey, this.sessionIdentity);
    this.sessionExpiresAt = Math.max(this.sessionExpiresAt, this.readSharedExpiry());
    this.publishExpiry(this.sessionExpiresAt);
  }
  this.timerText = $module.dataset.timerText || 'Your session will be reset in ';
  this.minuteText = $module.dataset.timerMinute || 'minute';
  this.minutesText = $module.dataset.timerMinutes || 'minutes';
  this.secondText = $module.dataset.timerSecond || 'second';
  this.secondsText = $module.dataset.timerSeconds || 'seconds';
  this.timerExtraText = $module.dataset.timerExtraText || 'This is to protect your data.';
  this.timerRedirectText = $module.dataset.timerRedirectText || 'You are about to be redirected';
  this.idleTimeoutId = null;
  this.extendDebounceId = null;
  this.renewalInFlight = false;
  this.lastRenewalAt = 0;
  this.minimumRenewalInterval = 60000;
  this.renewalCallbacks = [];
  this.redirectInFlight = false;
  this.previousAriaHidden = null;
}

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
  clearTimeout(this.extendDebounceId);
};

TimeoutWarning.prototype.init = function () {
  if (!this.$module || !this.dialogSupported()) {
    return;
  }

  this.countIdleTime();
  if (this.$closeButton) {
    this.$closeButton.addEventListener('click', this.closeDialog.bind(this));
  }
  this.$module.addEventListener('keydown', this.escClose.bind(this));
  window.addEventListener('focus', this.checkIfShouldHaveTimedOut.bind(this));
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
  if (event.key === this.signOutKey) {
    this.redirect();
  } else if (event.key === this.warningStateKey && event.newValue && !this.isDialogOpen()) {
    // Keep the warning visible in every tab. This is only a UI signal;
    // session validity still comes from the server expiry value.
    this.openDialog(false);
  } else if (event.key === this.sessionExpiryKey && event.newValue) {
    var updatedExpiry = Number(event.newValue);
    if (!updatedExpiry || updatedExpiry <= this.sessionExpiresAt) {
      return;
    }
    this.sessionExpiresAt = updatedExpiry;
    // A different tab may dismiss this warning only after it has persisted a
    // successful renewal and published the new expiry.
    if (this.isDialogOpen()) {
      this.completeRenewal();
    } else {
      this.scheduleWarningFromExpiry();
      this.checkIfShouldHaveTimedOut();
    }
  } else if (event.key === this.lastInteractionKey) {
    if (this.isDialogOpen()) {
      // Activity in another tab is useful only when it results in a
      // confirmed server renewal; closeDialog handles that confirmation.
      this.closeDialog();
    } else {
      this.checkIfShouldHaveTimedOut();
    }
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
  if (this.isDialogOpen()) {
    return;
  }

  // Keep the existing warning timer until renewal succeeds. If the request
  // fails, the old server-expiry warning remains the safety net.
  clearTimeout(this.extendDebounceId);
  if (this.idleTimeoutId === null) {
    this.scheduleWarningFromExpiry();
  }

  var renew = function () {
    // Mouse/scroll events can continue after the debounce window. Do not
    // renew the same session more than once per minute; one renewal is enough
    // to keep an active 90-minute sliding session alive.
    if (Date.now() - this.lastRenewalAt < this.minimumRenewalInterval) return;
    this.lastRenewalAt = Date.now();
    this.extendTimeOnServer(function (response) {
      if (response?.extended !== true) {
        this.lastRenewalAt = 0;
        return;
      }
      if (response.expiresAt) {
        this.publishExpiry(response.expiresAt);
      }
      this.scheduleWarningFromExpiry();
    }.bind(this));
  }.bind(this);

  // A radio/select change is often followed immediately by form navigation.
  // Do not defer renewal in that case because navigation can cancel the timer
  // before the request reaches the server.
  if (renewImmediately) {
    renew();
  } else {
    this.extendDebounceId = setTimeout(renew, 3000);
  }

  if (window.localStorage) {
    window.localStorage.setItem(this.lastInteractionKey, new Date().toISOString());
  }
};

TimeoutWarning.prototype.scheduleWarningFromExpiry = function () {
  clearTimeout(this.idleTimeoutId);
  var delay = this.sessionExpiresAt
    ? Math.max(0, this.sessionExpiresAt - Date.now() - (this.minutesTimeOutModalVisible * 60000))
    : this.idleMinutesBeforeTimeOut * 60000;
  this.idleTimeoutId = setTimeout(function () {
    this.sessionExpiresAt = this.readSharedExpiry();
    this.checkIfShouldHaveTimedOut();
  }.bind(this), delay);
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

TimeoutWarning.prototype.openDialog = function (broadcast) {
  if (this.isDialogOpen()) {
    return;
  }

  if (broadcast !== false && window.localStorage) {
    window.localStorage.setItem(this.warningStateKey, String(Date.now()));
  }

  clearTimeout(this.extendDebounceId);
  clearTimeout(this.idleTimeoutId);

  document.body.classList.add(this.overLayClass);
  this.saveLastFocusedEl();
  this.makePageContentInert();
  this.$module.showModal();
  this.startUiCountdown();
};

function pluralised(count, plural, singular) {
  return count > 1 ? plural : singular;
}

function visibleCountdownMarkup(warning, minutesLeft, secondsLeft) {
  const minuteLabel = pluralised(minutesLeft, warning.minutesText, warning.minuteText);
  const secondLabel = pluralised(secondsLeft, warning.secondsText, warning.secondText);
  const minutesText = minutesLeft > 0
    ? '<span class="tabular-numbers">' + minutesLeft + '</span> ' + minuteLabel
    : '';
  const secondsText = secondsLeft >= 1
    ? ' <span class="tabular-numbers">' + secondsLeft + '</span> ' + secondLabel
    : '';
  return ' ' + minutesText + secondsText + '.';
}

function accessibleCountdownText(warning, minutesLeft, secondsLeft, minutesAsWords, secondsAsWords) {
  const minuteLabel = pluralised(minutesLeft, warning.minutesText, warning.minuteText);
  const minutesText = minutesLeft > 0 ? minutesAsWords + ' ' + minuteLabel : '';
  const secondsText = secondsLeft >= 1
    ? ' ' + secondsAsWords + ' second' + (secondsLeft > 1 ? 's' : '')
    : '';
  let text = warning.timerText + minutesText;
  if (secondsText) {
    if (minutesLeft > 0) {
      text += ' and';
    }
    return text + secondsText + '.';
  }
  return text + '.';
}

function wordsForRemainingTime(warning, minutesLeft, secondsLeft) {
  try {
    return {
      minutes: warning.numberToWords(minutesLeft),
      seconds: warning.numberToWords(secondsLeft),
    };
  } catch {
    return {minutes: minutesLeft, seconds: secondsLeft};
  }
}

TimeoutWarning.prototype.startUiCountdown = function () {
  this.clearTimers();
  var warning = this;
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
  $countdown.textContent = minutes + ' ' + pluralised(minutes, this.minutesText, this.minuteText);

  (function runTimer() {
    if (warning.sessionExpiresAt) seconds = Math.max(0, Math.ceil((warning.sessionExpiresAt - Date.now()) / 1000));
    var minutesLeft = Number.parseInt(seconds / 60, 10);
    var secondsLeft = Number.parseInt(seconds % 60, 10);
    var timerExpired = minutesLeft < 1 && secondsLeft < 1;
    var spoken = wordsForRemainingTime(warning, minutesLeft, secondsLeft);
    var atText = accessibleCountdownText(warning, minutesLeft, secondsLeft, spoken.minutes, spoken.seconds);

    if (timerExpired) {
      $countdown.textContent = warning.timerRedirectText;
      $accessibleCountdown.textContent = warning.timerRedirectText;
      setTimeout(warning.redirect.bind(warning), 1000);
      return;
    }

    seconds--;

    var text = document.createElement('p');
    text.appendChild(document.createTextNode(warning.timerText));
    var countdown = document.createElement('span');
    countdown.setAttribute('class', 'countdown');
    countdown.innerHTML = visibleCountdownMarkup(warning, minutesLeft, secondsLeft);
    text.appendChild(countdown);

    $countdown.innerHTML = '';
    $countdown.appendChild(text);
    if (warning.timerExtraText) {
      var extraText = document.createElement('p');
      extraText.textContent = warning.timerExtraText;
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
          : atText + ' ' + warning.timerExtraText;
      }, 1000);
    } else if (secondsLeft % 15 === 0) {
      $accessibleCountdown.textContent = atText;
    }

    warning.timers.push(setTimeout(runTimer, 1000));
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

  this.extendTimeOnServer(function (response) {
    if (response?.extended !== true) return;
    if (response.expiresAt) {
      this.publishExpiry(response.expiresAt);
    }
    this.completeRenewal();
  }.bind(this));
};

TimeoutWarning.prototype.completeRenewal = function () {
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
  for (const timer of this.timers) {
    clearTimeout(timer);
  }
  this.timers = [];
};

TimeoutWarning.prototype.escClose = function (event) {
  if (this.isDialogOpen() && event.keyCode === 27) {
    this.closeDialog();
  }
};

TimeoutWarning.prototype.checkIfShouldHaveTimedOut = function () {
  if (!window.localStorage) {
    return;
  }

  var timeUserLastInteractedWithPage = new Date(window.localStorage.getItem(this.lastInteractionKey));
  if (Number.isNaN(timeUserLastInteractedWithPage.getTime())) {
    return;
  }

  // A timestamp written by another tab can be slightly ahead of this tab's
  // clock. It must not be treated as elapsed idle time.
  var seconds = Math.max(0, (Date.now() - timeUserLastInteractedWithPage.getTime()) / 1000);
  var hasServerExpiry = Boolean(this.sessionExpiresAt);
  var expirySeconds = hasServerExpiry ? (this.sessionExpiresAt - Date.now()) / 1000 : (this.idleMinutesBeforeTimeOut + this.minutesTimeOutModalVisible) * 60;
  if (expirySeconds <= 0 || (!this.sessionExpiresAt && seconds > expirySeconds)) {
    this.redirect();
  } else if (expirySeconds <= this.minutesTimeOutModalVisible * 60 || (!hasServerExpiry && seconds > this.idleMinutesBeforeTimeOut * 60)) {
    this.openDialog();
  } else if (this.isDialogOpen()) {
    // Activity in another tab is not proof that the server session was
    // renewed. Keep this warning open until a confirmed expiry is published.
  }
};

TimeoutWarning.prototype.redirect = function () {
  if (this.redirectInFlight) return;
  this.redirectInFlight = true;
  fetch(this.timeOutRedirectUrl, {headers: {Accept: 'application/json'}, credentials: 'same-origin'})
    .then(function (response) {
      if (response.status === 409) {
        // Another tab may have renewed the session. Keep the user signed in
        // only when the server provides a future expiry; otherwise the
        // timeout really has elapsed and must end the session.
        response.json().then(function (data) {
          if (data?.expiresAt > Date.now()) {
            this.publishExpiry(data.expiresAt);
            if (this.isDialogOpen()) this.completeRenewal();
            else this.scheduleWarningFromExpiry();
            this.redirectInFlight = false;
            return;
          }
          this.redirectToTimeoutPage();
        }.bind(this)).catch(function () {
          this.redirectToTimeoutPage();
        }.bind(this));
        return;
      }
      window.location.replace(this.timeOutRedirectUrl);
    }.bind(this))
    .catch(function () {
      this.redirectInFlight = false;
    }.bind(this));
};

TimeoutWarning.prototype.redirectToTimeoutPage = function () {
  window.location.replace(this.timeOutRedirectUrl + '?loggedOut=1');
};

TimeoutWarning.prototype.extendTimeOnServer = function (onSuccess) {
  if (this.renewalInFlight) {
    if (onSuccess) this.renewalCallbacks.push(onSuccess);
    return;
  }
  this.renewalInFlight = true;
  if (onSuccess) this.renewalCallbacks.push(onSuccess);
  var request = new XMLHttpRequest();
  var completed = false;
  request.onreadystatechange = function () {
    if (request.readyState !== 4 || completed) return;
    if (request.status >= 200 && request.status < 300) {
      var response;
      try { response = JSON.parse(request.responseText); } catch { response = null; }
      completed = true;
      this.finishRenewal(response);
    } else {
      this.failRenewal(request.status !== 0, function () { completed = true; });
    }
  }.bind(this);
  request.onerror = function () {
    if (!completed) this.failRenewal(false, function () { completed = true; });
  }.bind(this);
  request.ontimeout = function () {
    if (!completed) this.failRenewal(false, function () { completed = true; });
  }.bind(this);
  request.open('POST', this.extendSessionUrl, true);
  request.timeout = 30000;
  if (this.csrfToken) request.setRequestHeader('CSRF-Token', this.csrfToken);
  request.setRequestHeader('Accept', 'application/json');
  request.send();
};

TimeoutWarning.prototype.finishRenewal = function (response) {
  this.renewalInFlight = false;
  var callbacks = this.renewalCallbacks.splice(0);
  callbacks.forEach(function (callback) { callback(response); });
};

TimeoutWarning.prototype.failRenewal = function (shouldRedirect, markCompleted) {
  if (markCompleted) markCompleted();
  this.renewalInFlight = false;
  var callbacks = this.renewalCallbacks.splice(0);
  callbacks.forEach(function (callback) { callback(null); });
  if (shouldRedirect) this.redirect();
};

function nextNumberChunk(digits) {
  const end = digits.start;
  const start = Math.max(0, end - 3);
  digits.start = start;
  return digits.value.slice(start, end);
}

function wordsForChunk(chunk, scale, units, tens) {
  const value = Number.parseInt(chunk, 10);
  if (!value) {
    return [];
  }
  const ints = chunk.split('').map(digit => Number.parseFloat(digit));
  ints.reverse();
  if (ints[1] === 1) {
    ints[0] += 10;
  }
  const words = [];
  if (scale) {
    words.push(scale);
  }
  if (units[ints[0]]) {
    words.push(units[ints[0]]);
  }
  if (tens[ints[1]]) {
    words.push(tens[ints[1]]);
  }
  if (units[ints[2]]) {
    words.push(units[ints[2]] + ' hundred');
  }
  return words;
}

TimeoutWarning.prototype.numberToWords = function (n) {
  const string = n.toString();
  if (Number.parseInt(string, 10) === 0) {
    return 'zero';
  }

  const units = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const scales = ['', 'thousand', 'million', 'billion'];
  const digits = {value: string, start: string.length};
  const chunks = [];
  while (digits.start > 0) {
    chunks.push(nextNumberChunk(digits));
  }
  if (chunks.length > scales.length) {
    return '';
  }

  const words = [];
  for (let index = 0; index < chunks.length; index++) {
    for (const word of wordsForChunk(chunks[index], scales[index], units, tens)) {
      words.push(word);
    }
  }
  return words.toReversed().join(' ');
};

function initTimeoutWarning() {
  if (document.querySelector('[data-session-timeout-page]')) clearSharedTimeoutState();

  var $timeoutWarning = document.querySelector('[data-module="govuk-timeout-warning"]');
  if ($timeoutWarning) {
    new TimeoutWarning($timeoutWarning).init();
  }
}

export {TimeoutWarning, initTimeoutWarning};
export default initTimeoutWarning;
