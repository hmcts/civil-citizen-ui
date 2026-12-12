#!/usr/bin/env node
// Triggers /testing-support/run-scheduler/<name> on the civil-service in CIVIL_SERVICE_URL.
// Auth comes from the repo's own helpers: an IDAM token for config.applicantSolicitorUser.
// Needs the same env vars as the functional tests (IDAM / user passwords). Nothing is printed except the result.
const config = require('../src/test/config');
const idamHelper = require('../src/test/functionalTests/specClaimHelpers/api/idamHelper');
const restHelper = require('../src/test/functionalTests/specClaimHelpers/api/restHelper');

const name = process.argv[2];
if (!name || !/^[A-Za-z0-9]+$/.test(name)) {
  console.error('Usage: node scheduler-testing/run-scheduler.js <SchedulerName>');
  process.exit(1);
}
if (!/^https:\/\/civil-citizen-ui-pr-\d+-civil-service\.preview\.platform\.hmcts\.net$/.test(config.url.civilService || '')) {
  console.error('CIVIL_SERVICE_URL must be a PR preview civil-service URL. Refusing to run.');
  process.exit(1);
}

(async () => {
  const token = await idamHelper.accessToken(config.applicantSolicitorUser);
  const response = await restHelper.request(
    `${config.url.civilService}/testing-support/run-scheduler/${name}`,
    {'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`}, null, 'GET');
  console.log(`run-scheduler/${name} status: ${response.status}, body: ${await response.text()}`);
  process.exit(response.ok ? 0 : 1);
})().catch(error => {
  console.error(error.message);
  process.exit(1);
});
