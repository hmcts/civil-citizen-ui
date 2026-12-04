// Example only. Shows the scheduler test kit on the JudgementBuffer scheduler (DTSCCI-7209).
// Needs a LiP v LiP case already in JUDGMENT_REQUESTED (claimant requested a CCJ), passed as CASE_ID.
// Seed one with the UI steps in tests/ui_tests/judgment-buffer/LipvLip_UI_DJ_buffer_tests.js.
// Run on a PR preview: see scheduler-testing/README.md.
const {assert} = require('chai');
const {londonDateTime, daysAgo, setCaseFields, runScheduler, getCase, waitForCase} = require('../../../specClaimHelpers/api/schedulerTestKit');

const caseId = process.env.CASE_ID;
const isIssued = ({state, case_data}) => state === 'All_FINAL_ORDERS_ISSUED' && (case_data.activeJudgment || {}).state === 'ISSUED';

Feature('Scheduler kit example - JudgementBuffer cut-off').tag('@scheduler-kit-example');

Scenario('A request made 10 days ago is issued by the scheduler', async () => {
  assert.ok(caseId, 'set CASE_ID to a case in JUDGMENT_REQUESTED');
  await setCaseFields(caseId, {joDJCreatedDate: londonDateTime(daysAgo(10))});

  await runScheduler('JudgementBuffer');

  const result = await waitForCase(caseId, isIssued, {timeoutSec: 120, retriggerScheduler: 'JudgementBuffer'});
  assert.isTrue(isIssued(result));
});

Scenario('A request made just now is not issued by the scheduler', async () => {
  assert.ok(caseId, 'set CASE_ID to a case in JUDGMENT_REQUESTED (a different one from the first scenario)');
  const before = await getCase(caseId);
  assert.strictEqual(before.state, 'JUDGMENT_REQUESTED');
  await setCaseFields(caseId, {joDJCreatedDate: londonDateTime()});

  await runScheduler('JudgementBuffer');
  await new Promise(resolve => setTimeout(resolve, 30000));

  const after = await getCase(caseId);
  assert.isFalse(isIssued(after), `expected still buffered, state=${after.state}`);
});
