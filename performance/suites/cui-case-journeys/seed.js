'use strict';
// Seeds real issued LiP v LiP claims on a preview, so the dashboard and defendant response streams have cases to open.
//   node seed.js seed <civil-service url> [count]     writes data/cases.json
//   node seed.js cleanup                              deletes the IDAM users listed in data/cases.json
// Uses the functional tests' createLiPClaim payload and the same civil-service endpoints as their steps.js (createLiPClaim, assignCaseRoleToUser).
// Tokens come from IDAM /loginUser, like performance/core/idam.js, so no CCD gateway or S2S secret is needed.
const fs = require('fs');
const path = require('path');
const createLipClaim = require('../../../src/test/functionalTests/specClaimHelpers/fixtures/events/createLiPClaim.js');

const FILE = path.join(__dirname, 'data', 'cases.json');
const IDAM_API = process.env.IDAM_API_URL || 'https://idam-api.aat.platform.hmcts.net';
const IDAM_SUPPORT = process.env.IDAM_TEST_SUPPORT_API_URL || 'https://idam-testing-support-api.aat.platform.hmcts.net';
const ADMIN = process.env.IDAM_ADMIN_USER || 'ctsc_admin@justice.gov.uk';
const PASSWORD = process.env.DEFAULT_PASSWORD || 'Password12!';
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const loginToken = async (email) => {
  const response = await fetch(`${IDAM_API}/loginUser?username=${encodeURIComponent(email)}&password=${encodeURIComponent(PASSWORD)}`, {
    method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
  });
  if (response.status !== 200) {
    throw new Error(`IDAM login failed for ${email}: ${response.status}`);
  }
  return (await response.json()).access_token;
};

const userId = async (token) => {
  const response = await fetch(`${IDAM_API}/o/userinfo`, {headers: {Authorization: `Bearer ${token}`}});
  if (response.status !== 200) {
    throw new Error(`IDAM userinfo failed: ${response.status}`);
  }
  return (await response.json()).uid;
};

const createCitizen = async (adminToken, email) => {
  const response = await fetch(`${IDAM_SUPPORT}/test/idam/users`, {
    method: 'POST', headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
    body: JSON.stringify({password: PASSWORD, user: {email, forename: 'Perf', surname: 'Citizen', displayName: 'Perf Citizen', roleNames: ['citizen']}}),
  });
  if (response.status !== 201 && response.status !== 200) {
    throw new Error(`Could not create ${email}: ${response.status}`);
  }
};

const civil = async (base, token, method, url, body) => {
  const response = await fetch(`${base}${url}`, {
    method, headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`}, body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (response.status !== 200) {
    throw new Error(`${method} ${url.replace(/\/\d{10,}/g, '/<case>')} returned ${response.status}: ${text.slice(0, 200)}`);
  }
  return text ? JSON.parse(text) : {};
};

const waitForBusinessProcess = async (base, token, caseId) => {
  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await fetch(`${base}/testing-support/case/${caseId}/business-process`, {headers: {Authorization: `Bearer ${token}`}});
    if (response.status === 200) {
      const body = await response.json();
      if (body.incidentMessage) {
        throw new Error(`Business process failed for ${caseId}: ${body.incidentMessage}`);
      }
      if (!body.businessProcess || body.businessProcess.status === 'FINISHED') {
        return;
      }
    }
    await sleep(2000);
  }
  throw new Error(`Business process for ${caseId} did not finish in 60s`);
};

const seedOne = async (base, adminToken, runId, index) => {
  const claimant = `perf-seed-c-${runId}-${index}@gmail.com`;
  const defendant = `perf-seed-d-${runId}-${index}@gmail.com`;
  await createCitizen(adminToken, claimant);
  await createCitizen(adminToken, defendant);
  const entry = {claimant, defendant, caseId: null};
  const claimantToken = await loginToken(claimant);
  const uid = await userId(claimantToken);
  const created = await civil(base, claimantToken, 'POST', `/cases/draft/citizen/${uid}/event`, createLipClaim({email: claimant}, uid, '1500'));
  entry.caseId = String(created.id);
  await waitForBusinessProcess(base, claimantToken, entry.caseId);
  const now = new Date();
  await civil(base, claimantToken, 'POST', `/cases/${entry.caseId}/citizen/${uid}/event`, {
    event: 'CREATE_CLAIM_SPEC_AFTER_PAYMENT',
    caseDataUpdate: {claimIssuedPaymentDetails: {status: 'SUCCESS', reference: 'RC-1234-1234-1234-1234'}, issueDate: now, respondent1ResponseDeadline: now},
  });
  await sleep(1000);
  await waitForBusinessProcess(base, claimantToken, entry.caseId);
  await civil(base, await loginToken(defendant), 'POST', `/testing-support/assign-case/${entry.caseId}/DEFENDANT`, {});
  return entry;
};

const seed = async (base, count) => {
  const adminToken = await loginToken(ADMIN);
  const runId = Date.now();
  const cases = [];
  // citizens are listed in the file as soon as they exist, so cleanup also finds those of a seed that stopped half way
  const write = () => fs.writeFileSync(FILE, JSON.stringify({civilService: base, cases}, null, 2));
  fs.mkdirSync(path.dirname(FILE), {recursive: true});
  for (let index = 0; index < count; index++) {
    try {
      const entry = await seedOne(base, adminToken, runId, index);
      cases.push(entry);
      console.log(`seeded case ${entry.caseId} (${index + 1}/${count})`);
    } catch (error) {
      console.log(`seed ${index + 1}/${count} failed: ${error.message}`);
    }
    write();
  }
  if (cases.length === 0) {
    throw new Error('No case could be seeded');
  }
};

const cleanup = async () => {
  if (!fs.existsSync(FILE)) {
    console.log('nothing to clean up');
    return;
  }
  const {cases} = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const adminToken = await loginToken(ADMIN);
  let deleted = 0;
  for (const entry of cases) {
    for (const email of [entry.claimant, entry.defendant]) {
      const response = await fetch(`${IDAM_SUPPORT}/test/idam/users/${encodeURIComponent(email)}`, {method: 'DELETE', headers: {Authorization: `Bearer ${adminToken}`}});
      deleted += response.status === 204 || response.status === 200 ? 1 : 0;
    }
  }
  console.log(`deleted ${deleted} of ${cases.length * 2} IDAM users; ${cases.length} cases stay in CCD (cases cannot be deleted): ${cases.map(entry => entry.caseId).join(', ')}`);
  fs.renameSync(FILE, FILE.replace('.json', `-cleaned-${Date.now()}.json`));
};

const [command, argument, count] = process.argv.slice(2);
(command === 'seed' ? seed(argument, Number(count || 10)) : command === 'cleanup' ? cleanup() : Promise.reject(new Error('usage: node seed.js seed <civil-service url> [count] | cleanup')))
  .catch(error => {
    console.error(error.message);
    process.exit(1);
  });
