const config = require('../../../config');
const idamHelper = require('./idamHelper');
const restHelper = require('./restHelper');
const apiRequest = require('./apiRequest');
const {updateCaseData} = require('./testingSupport');

// CCD needs Europe/London wall-clock time, ISO local, with no offset and no fractional seconds.
const londonDateTime = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date).reduce((acc, p) => ({...acc, [p.type]: p.value}), {});
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
};

const daysAgo = (days, from = new Date()) => new Date(from.getTime() - days * 86400000);

// Build a London time for a given London calendar date and time, e.g. at('2026-11-27', '14:30:00').
// Written as a string on purpose: there is no timezone maths to get wrong.
const at = (isoDate, time = '12:00:00') => `${isoDate}T${time}`;

// Fields cannot be cleared to null through testing support, so only set values.
const setCaseFields = async (caseId, fields) => {
  await updateCaseData(caseId, fields);
  console.log(`Case ${caseId} updated: ${JSON.stringify(fields)}`);
};

const runScheduler = async (name, user = config.applicantSolicitorUser) => {
  const token = await idamHelper.accessToken(user);
  const response = await restHelper.request(
    `${config.url.civilService}/testing-support/run-scheduler/${name}`,
    {'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`}, null, 'GET');
  const body = await response.text();
  console.log(`run-scheduler/${name} status: ${response.status}, body: ${body}`);
  return {status: response.status, body};
};

const getCase = async (caseId, user = config.adminUser) => apiRequest.fetchCaseDetails(user, caseId);

// Polls the case until predicate({state, case_data}) is true. Returns the case, or throws on timeout.
const waitForCase = async (caseId, predicate, {timeoutSec = 120, intervalSec = 5, retriggerScheduler, retriggerEverySec = 30} = {}) => {
  const deadline = Date.now() + timeoutSec * 1000;
  let lastTrigger = Date.now();
  let current = await getCase(caseId);
  while (!predicate(current)) {
    if (Date.now() > deadline) {
      throw new Error(`Case ${caseId} did not match within ${timeoutSec}s. state=${current.state}`);
    }
    await new Promise(resolve => setTimeout(resolve, intervalSec * 1000));
    if (retriggerScheduler && Date.now() - lastTrigger >= retriggerEverySec * 1000) {
      await runScheduler(retriggerScheduler);
      lastTrigger = Date.now();
    }
    current = await getCase(caseId);
  }
  return current;
};

module.exports = {londonDateTime, daysAgo, at, setCaseFields, runScheduler, getCase, waitForCase};
