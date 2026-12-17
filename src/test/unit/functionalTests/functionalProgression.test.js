const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const {selected, workerSelection, requiredMappings, checkOperations} = require('../../../../bin/progression-inventory');
const {checkReport, compare, runOne} = require('../../../../bin/functional-progression');
const {baselineCursor, comparisonJournal, verifyTraffic} = require('../../../../bin/progression-interactions');
const inventory = require('../../../../docs/functional-progression.json');
const {identity} = require('../../../../bin/functional-baseline');

const root = path.resolve(__dirname, '../../../..');
const hearing = selected('help-with-fees');
const declarations = inventory.scenarios.map(row => ({...row, file: 'src/test/functionalTests/tests/ui_tests/' + row.file}));

describe('claim payment summaries', () => {
  const actions = {waitForContent: jest.fn(), waitForText: jest.fn(), waitForVisible: jest.fn(),
    see: jest.fn(), fillField: jest.fn(), click: jest.fn()};
  const originalActor = global.actor;
  global.actor = () => actions;
  const steps = require('../../functionalTests/citizenFeatures/createClaim/steps/createLipvLipClaimSteps');
  global.actor = originalActor;

  beforeEach(() => jest.clearAllMocks());

  it.each([[9000, 455], [1520, 115]])('checks the fee for a £%i claim on both card pages and the receipt', async (amount, fee) => {
    await steps.verifyAndPayClaimFee(amount, fee);
    expect(actions.waitForText).toHaveBeenNthCalledWith(2, `£${fee}.00`, 60);
    expect(actions.waitForText).toHaveBeenNthCalledWith(3, `£${fee}.00`, 60);
    expect(actions.waitForVisible).toHaveBeenCalledWith(`//dt[normalize-space(.)='Total amount']/following-sibling::dd[normalize-space(.)='£${fee}']`, 60);
  });

  it('stops before confirming a card payment with the wrong total', async () => {
    actions.waitForText.mockResolvedValueOnce().mockResolvedValueOnce().mockRejectedValueOnce(new Error('Missing £455.00'));
    await expect(steps.verifyAndPayClaimFee(9000, 455)).rejects.toThrow('Missing £455.00');
    expect(actions.click).not.toHaveBeenCalledWith('Confirm payment');
  });
});

it.each([
  ['cp_bundles_fast_track_tests.js', 'performBundleGeneration'],
  ['cp_latest_update_orders_fast_track_tests.js', 'performAnAssistedOrder'],
  ['cp_LiPvLiP_orders_small_claims_tests.js', 'performAnAssistedOrder'],
  ['cp_LiPvLiP_orders_small_claims_tests.js', 'performCaseProgressedToSDO'],
  ['LRvLip_response_rejectAll_AlreadyPaid_tests.js', 'createSDO'],
  ['LRvLip_response_rejectAll_AlreadyPaid_tests.js', 'EnterPersonalDetails'],
  ['LRvLip_response_admitAll_dateToPayOn_tests.js', 'EnterPersonalDetails'],
  ['LRvLip_response_rejectAll_DisputeAll_tests.js', 'mediationUnsuccessful'],
  ['LRvLip_response_rejectAll_DisputeAll_tests.js', 'askForMoreTimeCourtOrderGA'],
  ['cp_LiPvLiP_trial_arrangements_tests_fast_track_tests.js', 'triggerTrialArrangementsNotifications'],
  ['cp_LiPvLiP_trial_arrangements_tests_fast_track_tests.js', 'performTrialArrangementsCitizen'],
  ['cp_request_for_reconsideration_tests.js', 'performRequestForReconsideration'],
  ['cp_LiPvLiP_request_for_reconsideration_tests.js', 'initiateRequestForReconsideration'],
  ['LipvLip_fast_track_breathingSpace_tests.js', 'claimantLipRespondToDefence'],
  ['LipvLip_fast_track_breathingSpace_tests.js', 'performCitizenResponse'],
  ['LipvLip_UI_DJ_buffer_grant_welsh_tests.js', 'submitUploadTranslatedDoc'],
  ['LipvLip_UI_DJ_buffer_dismiss_scheduler_tests.js', 'triggerCaseDismissalScheduler'],
  ['cp_upload_evidence_trial_arrangements_fast_track_tests.js', 'initiateTrialArrangementJourney'],
  ['cp_upload_evidence_small_claims_tests.js', 'initiateUploadEvidenceJourney'],
  ['cp_LiPvLiP_hearing_fee_tests_fast_track_tests.js', 'performCaseProgressedToHearingInitiated'],
  ['LRvLiP_case_offline_tests.js', 'caseProceedsInCaseman'],
  ['LipVLR_NoC_e2e_tests.js', 'requestNoticeOfChangeForRespondent1Solicitor'],
  ['LipVLR_NoC_e2e_tests.js', 'defendantLRResponse'],
  ['LipVLR_NoC_e2e_tests.js', 'verifyAndPayClaimFee'],
  ['LipVLR_NoC_postDefResponse_tests.js', 'verifyAndPayClaimFee'],
  ['payment_hearing_fee_edge_cases_tests.js', 'payHearingFeeJourney'],
  ['payment_hearing_fee_edge_cases_tests.js', 'hearingFeePaidFull'],
  ['payment_hearing_fee_edge_cases_tests.js', 'verifyNotificationTitleAndContent'],
  ['LRvLip_UI_DJ_buffer_case_offline_tests.js', 'checkToggleEnabled'],
  ['LRvLip_UI_DJ_buffer_case_offline_tests.js', 'defaultJudgmentSpec'],
  ['LipvLip_UI_DJ_buffer_case_offline_tests.js', 'verifyDefaultJudgmentBuffer'],
  ['LRvLip_response_admitAll_dateToPayOn_tests.js', 'viewAndRespondToDefence'],
  ['LipvLip_UI_DJ_buffer_stay_lifted_tests.js', 'stayCase'],
  ['LipvLip_UI_DJ_buffer_stay_lifted_tests.js', 'liftStay'],
  ['LipvLip_UI_DJ_buffer_stay_lifted_tests.js', 'verifyDefaultJudgmentBufferReRequest'],
])('detects removal of a decision-defining operation from %s', (name, operation) => {
  const rows = declarations.filter(entry => entry.file.endsWith('/' + name));
  const [row] = rows;
  const source = fs.readFileSync(path.join(root, row.file), 'utf8');
  const check = text => rows.forEach(entry => checkOperations(entry, text));
  expect(() => check(source)).not.toThrow();
  // The excluded NoC and manual stay siblings come first. Leave their calls intact.
  const leaveFirst = name.startsWith('LipVLR') || name.endsWith('stay_lifted_tests.js');
  const target = leaveFirst ? source.lastIndexOf(operation + '(') : source.indexOf(operation + '(');
  expect(target).toBeGreaterThan(0);
  expect(() => check(source.slice(0, target) + 'removed' + source.slice(target))).toThrow(new RegExp('Review missing .*' + operation));
});

it.each([
  ['orders', 'sdo'],
  ['response-sdo', 'ga-extension'],
  ['response-sdo', 'payment'],
  ['judgment-offline', 'solicitor-judgment'],
  ['judgment-offline', 'citizen-judgment'],
])('rejects missing %s interaction metadata with the source unchanged', (selection, key) => {
  const row = selected(selection).find(item => item.additionalInteractions?.includes(key));
  const source = fs.readFileSync(path.join(root, row.file), 'utf8');
  const changed = {...row, additionalInteractions: row.additionalInteractions.filter(name => name !== key)};
  expect(() => checkOperations(changed, source)).toThrow('Missing interaction ' + key);
});

it.each([
  ['response-sdo', 'postcode'], ['admission-offline', 'postcode'],
  ['admission-offline', 'offline-response'], ['noc-response', 'offline-response'],
  ['noc-response', 'notice-of-change'], ['noc-offline', 'notice-of-change'],
  ['evidence', 'evidence'], ['bundles', 'evidence'], ['reconsideration', 'reconsideration'],
])('rejects removal from %s of the %s interaction', (selection, interaction) => {
  const data = structuredClone(inventory);
  const boundary = data.boundaries[selection];
  boundary.interactions = boundary.interactions.filter(key => key !== interaction);
  const rows = declarations.filter(row => row.boundary === selection);
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    const source = fs.readFileSync(path.join(root, row.file), 'utf8');
    expect(() => checkOperations(row, source, data)).toThrow('Missing interaction ' + interaction);
  }
});

it('credits only the eight historical progression overlaps to DTSCCI-6133', () => {
  // From the delivery manifest at 40da630818. Later PR additions do not change this set.
  const historical = [
    'case-offline/LRvLiP_case_offline_tests.js::LR v Lip - Case Offline Tests: 01 Case is offline after caseworker performs Case proceeds in caseman event',
    'case-offline/LRvLiP_case_offline_tests.js::LR v Lip - Case Offline Tests: 02 Case is taken offline after SDO for non early adopters',
    'case-offline/LiPvLiP_case_offline_tests.js::Lip v Lip - Case Offline Tests: 01 Case is offline after caseworker performs Case proceeds in caseman event',
    'case-progression/cp_LiPvLiP_orders_fast_track_tests.js::Case progression journey - Lip v Lip - Verify Dashboard For an Order being Created - Fast Track: Case progression journey - Fast Track - Claimant and Defendant verify Dashboard an Order being Created',
    'case-struck-out/cp_LiPvLiP_case_struck_out_fast_track_tests.js::Case progression - Lip v Lip - Case Struck Out journey - Fast Track: Fast Track LiPvLiP case is struck out due to hearing fee not being paid',
    'hearings/cp_LiPvLiP_hearing_fee_tests_fast_track_tests.js::Case progression - Lip v Lip - Hearing Fee journey - Fast Track: Pay the Hearing Fee Journey - Fast Track',
    'hearings/cp_LiPvLiP_hearing_fee_tests_small_claims_tests.js::Case progression - Lip v Lip - Hearing Fee journey - Small Claims: Pay the Hearing Fee Journey - Small Claims',
    'hearings/cp_upload_evidence_trial_arrangements_fast_track_tests.js::Case progression journey - Upload Evidence and Trial Arrangements - Fast Track: Fast Track Response with RejectAll and DisputeAll - both parties upload docs and complete trial arrangements',
  ];
  expect(inventory.scenarios.filter(row => row.decision === 'delivered').map(identity).sort()).toEqual(historical);
});

it('requires the judgment buffer in both the inventory and the selected scenario', () => {
  const [row] = selected('judgment-stay');
  const source = fs.readFileSync(path.join(root, row.file), 'utf8');
  expect(() => checkOperations({...row, toggle: undefined}, source)).toThrow(/Missing judgment buffer/);
  const changed = source.replaceAll('checkToggleEnabled(\'judgment-buffer\')', 'checkToggleEnabled(\'other\')');
  expect(() => checkOperations(row, changed)).toThrow(/Review toggle/);
});

it('follows invoked local helpers and accepts either SDO helper, ignoring unused nested functions', () => {
  const row = declarations.find(entry => entry.file.endsWith('/cp_latest_update_orders_fast_track_tests.js'));
  const source = fs.readFileSync(path.join(root, row.file), 'utf8');
  const check = text => checkOperations(row, text);
  const viaHelper = source.replace('await api.performCaseProgressedToSDO(',
    'const prepare = async () => api.createSDO(); await prepare(); await api.removed(');
  expect(viaHelper).not.toBe(source);
  expect(() => check(viaHelper)).not.toThrow();
  expect(() => check(viaHelper.replace('await prepare();', ''))).toThrow(/Review missing .*SDO/);
});

it('reconciles the real progression declarations and existing skips without running scenarios', () => {
  const log = execFileSync(process.execPath, ['bin/functional-progression.js', 'check'], {cwd: root, encoding: 'utf8'});
  expect(log).toContain('Progression inventory and PR/master selection verified');
});

it('selects both HWF journeys and excludes their active pay siblings and similarly named journeys', () => {
  const current = hearing.map(row => ({...row, fullTitle: row.title + ' @ui-hearings'}));
  const others = current.map(row => ({...row, title: row.title.replace('Apply for Help with Fees', 'Pay the Hearing Fee'),
    fullTitle: row.fullTitle.replace('Apply for Help with Fees', 'Pay the Hearing Fee')}));
  const {files, grep} = workerSelection(hearing, [...current, ...others]);
  expect(files).toEqual(hearing.map(row => row.file));
  const matcher = new RegExp(grep);
  expect(current.every(row => matcher.test(row.fullTitle))).toBe(true);
  expect(others.some(row => matcher.test(row.fullTitle))).toBe(false);
  expect(matcher.test(current[0].fullTitle + ' extra')).toBe(false);
  expect(() => selected('bundles')).toThrow();
});

it('keeps recorded comparison choices available as Jenkins PR parameters', () => {
  const choices = [...new Set(inventory.scenarios.filter(row => row.decision === 'thin-comparison').map(row => row.boundary))];
  const parameter = fs.readFileSync(path.join(root, 'Jenkinsfile_CNP'), 'utf8').match(/name: 'PROGRESSION_COMPARISON', choices: \[([^\]]+)\]/)[1];
  expect(parameter.startsWith('\'off\', ')).toBe(true);
  expect(parameter.split(', ').map(item => item.replace(/'/g, '')).sort()).toEqual(['off', ...choices].sort());
});

it('leaves ordinary runs alone and clears stale summaries before a requested comparison can fail', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'progression-skip-'));
  const run = selection => execFileSync('bash', ['src/test/functionalTests/run-functional-tests.sh'], {
    cwd: root, stdio: 'pipe', env: {...process.env, REPORT_DIR: dir, SKIP_FUNCTIONAL_TESTS: 'true', PROGRESSION_COMPARISON: selection},
  });
  try {
    const files = ['progression-baseline-old-123.json', 'progression-hearing-payment-standard.json', 'progression-orders-optimised.json'];
    for (const file of files) fs.writeFileSync(path.join(dir, file), JSON.stringify({success: true}));
    run('off');
    expect(fs.readdirSync(dir).sort()).toEqual(files);
    expect(() => run('orders')).toThrow(/Cannot skip a requested progression comparison/);
    expect(fs.readdirSync(dir)).toEqual(['progression-baseline-old-123.json']);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

it('requires a single passing result for the exact identity, excluding pending siblings', () => {
  const [row] = hearing;
  const pass = {fullTitle: row.title, pass: true};
  const report = (...tests) => ({stats: {passes: 1, failures: 0}, results: [{file: row.file, tests}]});
  const other = {fullTitle: 'other', pending: true};
  expect(() => checkReport(row, report(pass, other))).not.toThrow();
  for (const tests of [[], [other], [pass, pass], [pass, {...other, pass: true}], [{...pass, pending: true}]]) {
    expect(() => checkReport(row, report(...tests))).toThrow();
  }
});

it.each([
  ['help-with-fees', ['claim-setup', 'hearing-fee', 'hwf', 'documents', 'render', 'dashboard', 'sdo', 'mediation'], [2, 2]],
  ['evidence', ['claim-setup', 'evidence', 'documents', 'render', 'dashboard', 'sdo', 'mediation'], [1, 1, 1]],
  ['response-sdo', ['claim-setup', 'sdo', 'documents', 'render', 'dashboard', 'mediation', 'postcode', 'ga-extension', 'payment'], [1, 2]],
  ['hearing-payment', ['claim-setup', 'hearing-fee', 'payment', 'documents', 'render', 'dashboard', 'sdo'], [2]],
  ['noc-offline', ['claim-setup', 'payment', 'notice-of-change', 'dashboard', 'documents', 'render'], [1, 1]],
])('pairs only complete same-revision results with clean mock evidence for %s', (selection, contracts, serviceCounts) => {
  const rows = selected(selection);
  const standard = {mode: 'standard', selection, revision: 'abc', origin: 'https://preview.test',
    counts: {selected: rows.length, passed: rows.length, failed: 0, skipped: 0, notRun: 0}, success: true, durationMs: 20,
    retained: [...inventory.realServices, ...inventory.previewMocks], mocked: [],
    contracts,
    contractEvidence: inventory.contractEvidence,
    results: rows.map(row => ({id: identity(row), status: 'passed'}))};
  const results = standard.results.map((result, i) => {
    const mappings = Object.fromEntries(requiredMappings(rows[i]).map(name => [name, 1]));
    mappings['thin-client-create-service-request'] = serviceCounts[i];
    if (selection === 'noc-offline' || selection === 'hearing-payment' || mappings['thin-client-general-application-fee']) {
      mappings['thin-client-card-entry-page'] = selection === 'hearing-payment' ? 2 : 1;
      mappings['thin-client-confirm-card-payment-page'] = 1;
      mappings['thin-client-complete-card-payment'] = 1;
    }
    if (selection === 'hearing-payment') mappings['thin-client-initiated-hearing-card-payment-status'] = 2;
    return {...result, unmatched: 0, mappings};
  });
  if (selection === 'evidence') results.forEach(result => {
    result.mappings['thin-client-case-document-upload'] = 2;
    result.setupPdfIssued = true;
    result.jpegAttached = true;
  });
  const optimised = {...standard, mode: 'optimised', results, retained: inventory.realServices, mocked: inventory.previewMocks,
    baselineWiremock: {unmatched: 0, documentOwnershipConflicts: 0}};
  expect(() => compare(standard, optimised)).not.toThrow();
  const withCounts = (index, changes) => {
    const changed = results.map((result, i) => i === index ? {...result, mappings: {...result.mappings, ...changes}} : result);
    return () => compare(standard, {...optimised, results: changed});
  };
  serviceCounts.forEach((count, i) => {
    expect(withCounts(i, {'thin-client-create-service-request': count === 2 ? 1 : 2})).toThrow(/service request/);
  });
  if (selection === 'hearing-payment') {
    expect(withCounts(0, {'thin-client-create-hearing-card-payment': 2})).not.toThrow();
    expect(withCounts(0, {'thin-client-create-hearing-card-payment': 3})).toThrow();
    expect(withCounts(0, {'thin-client-initiated-hearing-card-payment-status': 1})).toThrow();
    expect(withCounts(0, {'thin-client-card-entry-page': 1})).toThrow();
    expect(withCounts(0, {'thin-client-confirm-card-payment-page': 2})).toThrow();
    expect(withCounts(0, {'thin-client-complete-card-payment': 2})).toThrow();
  }
  if (selection === 'help-with-fees') expect(withCounts(0, {'thin-client-create-hearing-card-payment': 1})).toThrow();
  for (const change of [{revision: 'old'}, {mode: 'standard'}, {selection: 'orders'}, {success: false},
    {contracts: ['claim-setup']}, {mocked: []}, {retained: undefined}, {contractEvidence: undefined},
    {baselineWiremock: undefined}, {baselineWiremock: {unmatched: 1, documentOwnershipConflicts: 0}},
    {baselineWiremock: {unmatched: 0, documentOwnershipConflicts: 1}},
    {durationMs: 0}, {counts: {...standard.counts, skipped: 1}}, {results: results.slice(1)}, {unmatched: 1}, {failureStage: 'journal'}]) {
    expect(() => compare(standard, {...optimised, ...change})).toThrow();
  }
  const [mapping] = requiredMappings(rows[0]);
  const invalidCounts = [0, '1', 1.5].map(count => ({mappings: {...results[0].mappings, [mapping]: count}}));
  for (const change of [{id: 'other'}, {unmatched: 1}, {mappings: {}}, {status: 'skipped'},
    {exitCode: 1}, {signal: 'SIGTERM'}, {failureStage: 'codecept'}, ...invalidCounts]) {
    const changed = [{...results[0], ...change}, ...results.slice(1)];
    expect(() => compare(standard, {...optimised, results: changed})).toThrow();
  }
  if (selection === 'evidence') {
    expect(withCounts(1, {'thin-client-case-document-upload': 1})).toThrow(/separate PDF and JPEG/);
    delete results[1].setupPdfIssued;
    expect(() => compare(standard, optimised)).toThrow(/PDF/);
    results[1].setupPdfIssued = true;
    delete results[1].jpegAttached;
    expect(() => compare(standard, optimised)).toThrow(/JPEG/);
  }
});

const claim = {id: '1111222233334444', legacy: '123AB123', hearing: 'hearing'};
const event = (name, body, result, url = '/', status = 200) => ({wasMatched: true, stubMapping: {name: 'thin-client-' + name},
  request: {body: JSON.stringify(body), url}, response: {status, body: JSON.stringify(result)}});
const service = (ref, code, amount, version, id = claim.id) => event('create-service-request', {
  ccd_case_number: id, case_reference: id === claim.id ? claim.legacy : id,
  fees: [{code, calculated_amount: amount, version, volume: 1}],
}, {service_request_reference: ref}, '/service-request', 201);
const lookup = (name, amount) => event(name, {}, {}, '/fees-register/fees/lookup?amount_or_volume=' + amount);
const issueDocument = (id, mimeType) => event('case-document-upload', {}, {
  documents: [{mimeType, hashToken: 'token-' + id, _links: {self: {href: '/documents/' + id}}}],
});
const attachDocuments = (ids, caseId = claim.id) => event('attach-documents-to-case', {
  caseTypeId: 'CIVIL', caseId, documentHashTokens: ids.map(id => ({id, hashToken: 'token-' + id})),
});
const upload = issueDocument('doc', 'application/pdf');
const attach = attachDocuments(['doc']);
const setup = [event('docmosis-render'), upload, attach];

const probe = (name, url) => ({wasMatched: true, stubMapping: {name}, request: {method: 'GET', url}, response: {status: 200}});
const ready = probe('health-readiness', '/health/readiness');
const live = probe('health-liveness', '/health/liveness');

// The previous run left an unmatched request before the start of this baseline.
function mockJournal() {
  const events = [{id: 'baseline', ...upload}, {id: 'previous', wasMatched: false}];
  const summary = {};
  const read = comparisonJournal(summary, 'previous', async () => events);
  const append = (...entries) => entries.forEach(entry => events.unshift({...entry, id: String(events.length)}));
  return {read, append, events, summary};
}

it('allows a clean baseline and a passing comparison without counting earlier unmatched requests', async () => {
  const {read, append, summary} = mockJournal();
  const [row] = selected('orders');
  const result = {};
  append(live, attach);
  await read();
  expect(summary).toEqual({baselineWiremock: {unmatched: 0, documentOwnershipConflicts: 0}});
  const spawn = jest.spyOn(require('node:child_process'), 'spawnSync').mockImplementation((_cmd, _args, {env}) => {
    append(ready, lookup('claim-issue-fee', 20000), service('issue', 'FEE0209', 455, '1'), ...setup);
    fs.writeFileSync(env.PROGRESSION_CASE_FILE, JSON.stringify({...claim, issue: 'issue'}));
    fs.writeFileSync(path.join(env.REPORT_DIR, 'journey-1.json'), JSON.stringify({stats: {passes: 1, failures: 0},
      results: [{file: row.file, tests: [{fullTitle: row.title, pass: true}]}]}));
    return {status: 0};
  });
  try {
    await runOne(row, [{...row, fullTitle: row.title}], {}, result, read);
    expect(result).toMatchObject({status: 'passed', unmatched: 0, mappings: {'thin-client-case-document-upload': 1}});
    await expect(read()).resolves.toEqual([]);
  } finally {
    spawn.mockRestore();
  }
});

it.each([
  [{wasMatched: false, request: {body: 'private'}}, {unmatched: 1, documentOwnershipConflicts: 0}],
  [{...attach, response: {status: 409}}, {unmatched: 0, documentOwnershipConflicts: 1}],
])('stops before the first journey when the baseline has invalid traffic', async (bad, counts) => {
  const {read, append, summary} = mockJournal();
  append(bad);
  await expect(read()).rejects.toThrow(/Unmatched|ownership conflict/);
  expect(summary).toEqual({failureStage: 'baseline-journal', baselineWiremock: counts});
});

it('requires a complete, available journal with the original cursor and business traffic', async () => {
  const original = global.fetch;
  const response = (requests, total = requests.length) => ({status: 200, json: async () => ({requests, meta: {total}})});
  const first = {id: 'start', ...ready};
  try {
    jest.replaceProperty(process, 'env', {...process.env, WIREMOCK_URL: 'https://wiremock.invalid'});
    global.fetch = jest.fn().mockResolvedValueOnce(response([])).mockResolvedValueOnce({status: 200})
      .mockResolvedValueOnce(response([first]));
    const cursor = await baselineCursor();
    expect(cursor).toBe('start');
    for (const invalid of [{status: 503}, response([first], 2), response([first, first]), response([]),
      response([{id: 'evicted', ...upload}]), response([{id: 'probe', ...ready}, first]),
      response([{id: 'partial', wasMatched: true}, first])]) {
      global.fetch.mockResolvedValueOnce(invalid);
      await expect(comparisonJournal({}, cursor)()).rejects.toThrow();
    }
  } finally {
    global.fetch = original;
    jest.restoreAllMocks();
  }
});

it('preserves the child exit details when the journal also fails', async () => {
  const {read, append} = mockJournal();
  await read();
  append({wasMatched: false, request: {body: 'private data'}});
  const spawn = jest.spyOn(require('node:child_process'), 'spawnSync').mockReturnValue({status: 1, signal: null});
  const [row] = hearing;
  const result = {};
  try {
    await expect(runOne(row, [{...row, fullTitle: row.title}], {}, result, read)).rejects.toThrow(/Unmatched/);
    expect(result).toEqual({durationMs: expect.any(Number), exitCode: 1, signal: null, failureStage: 'journal', unmatched: 1});
  } finally {
    spawn.mockRestore();
  }
});

it.each(selected('evidence'))('requires an issued JPEG attached to the selected case for $file', row => {
  const creation = {
    'lip-fast': [service('issue', 'FEE0209', 750, '3')],
    'lip-small': [service('issue', 'FEE0206', 80, '6')],
    specified: [lookup('claim-issue-fee', 1500), service('issue', 'FEE0209', 455, '1')],
  }[row.setup];
  const check = (...events) => {
    const result = {};
    verifyTraffic(row, {...claim, issue: 'issue', evidenceId: 'opposing-party'}, [...creation, ...setup, ...events], result);
    return result;
  };
  const jpeg = issueDocument('photo', 'image/jpeg');
  const pdf = issueDocument('opposing-party', 'application/pdf');
  expect(() => check(jpeg, attachDocuments(['photo']))).toThrow(/PDF/);
  expect(() => check(issueDocument('opposing-party', 'text/plain'), jpeg, attachDocuments(['photo']))).toThrow(/PDF/);
  expect(() => check(pdf, attachDocuments(['opposing-party']))).toThrow(/JPEG/);
  expect(() => check(pdf, jpeg, attach)).toThrow(/JPEG/);
  expect(() => check(pdf, jpeg, attachDocuments(['photo'], '9999888877776666'))).toThrow(/owner/);
  expect(check(pdf, jpeg, attachDocuments(['photo']))).toMatchObject({setupPdfIssued: true, jpegAttached: true});
  const result = check(pdf, jpeg, attachDocuments(['opposing-party', 'photo']));
  expect(result.jpegAttached).toBe(true);
  expect(JSON.stringify(result)).not.toMatch(/photo|opposing-party|token-|11112222/);
});

it('checks every interval without crediting late traffic to the next journey', async () => {
  for (const late of [{wasMatched: false}, {...attach, response: {status: 409}}, lookup('claim-issue-fee', 1500)]) {
    const {read, append, summary} = mockJournal();
    await read();
    append(upload);
    await read({});
    append(late);
    await expect(read()).rejects.toThrow(/Unmatched|between journeys/);
    expect(summary.failureStage).toBe('journal');
    if (!late.wasMatched) expect(summary.unmatched).toBe(1);
  }
  const {read, events} = mockJournal();
  await read();
  events.shift();
  await expect(read({})).rejects.toThrow(/evicted/);
});

it('only exempts known, successful health probes, which cannot satisfy a journey', async () => {
  const {read, append} = mockJournal();
  await read();
  append(ready, live, probe('health', '/health'));
  const onlyProbes = await read({});
  expect(onlyProbes).toEqual([]);
  expect(() => verifyTraffic(hearing[0], claim, onlyProbes, {})).toThrow(/Missing service/);
  append(ready);
  await expect(read()).resolves.toEqual([]);
  for (const bad of [{...ready, wasMatched: false}, {...ready, response: {status: 503}},
    {...ready, request: {...ready.request, method: 'POST'}}, probe('health', '/other'), probe('other', '/health')]) {
    append(bad);
    await expect(read()).rejects.toThrow();
  }
});

it('limits evidence to this journey and publishes counts only', async () => {
  const row = hearing.find(item => item.file.includes('fast_track'));
  const issue = service('issue', 'FEE0209', 750, '3');
  const fee = lookup('fast-track-hearing-fee', '15000.00');
  const scheduled = service('hearing', 'FEE0444', 619, '1');
  const extra = service('extra', 'FEE0209', 750, '3');
  const summary = {};
  const check = events => verifyTraffic(row, claim, events, summary);
  const valid = [issue, ...setup, fee, scheduled];
  const {read, append} = mockJournal();
  await read();
  append(issue, ready, ...setup, fee, live, scheduled);
  check(await read(summary));
  expect(summary.unmatched).toBe(0);
  expect(summary.mappings).not.toHaveProperty('health-readiness');
  expect(JSON.stringify(summary)).not.toMatch(/11112222|token-doc|123AB123/);
  expect(() => check([...valid, lookup('fast-track-hearing-fee', 15000)])).not.toThrow();
  expect(() => check([...valid, lookup('fast-track-hearing-fee', 20000)])).toThrow(/amount/);
  for (const events of [[...valid, extra], [issue, fee, extra, scheduled, ...setup], [issue, ...setup, fee],
    [issue, scheduled, fee, ...setup], [fee, issue, scheduled, ...setup], [issue, attach, ...setup, fee, scheduled],
    [...valid, {...attach, response: {status: 409}}], [...valid, event('card-entry-page')]]) {
    expect(() => check(events)).toThrow();
  }
});

it('checks both fee lookups against the specified fast-track claim amount', () => {
  const row = selected('strike-out').find(item => item.feeLookup.includes('fast-track'));
  const check = (issue, hearing) => verifyTraffic(row, {...claim, issue: 'issue'}, [
    lookup('claim-issue-fee', issue), service('issue', 'FEE0209', 455, '1'), ...setup,
    lookup('fast-track-hearing-fee', hearing), service('hearing', 'FEE0444', 619, '1'),
  ], {});
  expect(() => check('20000.00', 20000)).not.toThrow();
  expect(() => check(1500, 20000)).toThrow(/amount/);
  expect(() => check(20000, 15000)).toThrow(/amount/);
});

it('allows a hearing payment replacement on the same service after abandonment', () => {
  const [row] = selected('hearing-payment');
  const start = [service('issue', 'FEE0209', 750, '3'), ...setup,
    lookup('fast-track-hearing-fee', '15000.0'), service('hearing', 'FEE0444', 619, '1')];
  const create = (ref, owner = 'hearing') => event('create-hearing-card-payment', {}, {payment_reference: ref},
    '/service-request/' + owner + '/card-payments', 201);
  const page = (operation, ref) => event(operation, {}, {}, '/thin-pay/card?payment_ref=' + ref, operation === 'complete-card-payment' ? 303 : 200);
  const pending = ref => event('initiated-hearing-card-payment-status', {}, {}, '/card-payments/' + ref + '/statuses');
  const first = [create('first'), pending('first'), page('card-entry-page', 'first')];
  const last = ref => [pending(ref), page('card-entry-page', ref), page('confirm-card-payment-page', ref),
    page('complete-card-payment', ref), event('successful-hearing-card-payment-status', {}, {}, '/card-payments/' + ref + '/statuses')];
  const check = events => verifyTraffic(row, claim, [...start, ...events], {});
  expect(() => check([...first, ...last('first')])).not.toThrow();
  expect(() => check([...first, ...last('first').slice(1)])).toThrow(/pending hearing/);
  expect(() => check([...first, create('replacement'), ...last('replacement')])).not.toThrow();
  expect(() => check([...first, create('replacement', 'issue'), ...last('replacement')])).toThrow();
  expect(() => check([create('first'), create('replacement'), ...last('replacement')])).toThrow();
});

it('rejects extra GA and claim services even after a valid card completion', () => {
  const row = selected('response-sdo').find(item => item.file.includes('DisputeAll'));
  const app = '2222333344445555';
  const issued = {...claim, issue: 'issue'};
  const card = parent => event('create-general-application-card-payment', {
    'return-url': 'https://preview.test/general-application/payment-confirmation/' + parent + '/gaid/' + app,
  }, {payment_reference: 'pay'}, '/service-request/ga/card-payments', 201);
  const payment = card(claim.id);
  const journal = [
    lookup('claim-issue-fee', '1500.00'), service('issue', 'FEE0209', 455, '1'), ...setup,
    event('general-application-fee'), service('ga', 'FEE0442', 126, '1', app),
    payment,
    event('card-entry-page', {}, {}, '/thin-pay/card?payment_ref=pay'),
    event('confirm-card-payment-page', {}, {}, '/thin-pay/confirm?payment_ref=pay'),
    event('complete-card-payment', {}, {}, '/thin-pay/complete?payment_ref=pay', 303),
    event('successful-general-application-card-payment-status', {}, {}, '/card-payments/pay/statuses'),
    {...event('address'), stubMapping: {name: 'response-claim-address-validation'}},
  ];
  const check = events => verifyTraffic(row, issued, events, {});
  expect(() => check(journal)).not.toThrow();
  expect(() => check([lookup('claim-issue-fee', 15000), ...journal.slice(1)])).toThrow(/amount/);
  expect(() => check(journal.map(item => item === payment ? card('9999888877776666') : item))).toThrow(/GA parent/);
  for (const extra of [service('unused', 'FEE0442', 126, '1', app), service('unused', 'FEE0209', 455, '1')]) {
    expect(() => check([...journal, extra])).toThrow(/Extra/);
  }
});

jest.mock('../../config', () => ({url: {civilService: 'https://civil.invalid'}, applicantSolicitorUser: {}}));
jest.mock('../../functionalTests/specClaimHelpers/api/idamHelper', () => ({accessToken: async () => 'synthetic'}));
jest.mock('../../functionalTests/specClaimHelpers/api/restHelper', () => ({request: jest.fn()}));

describe('business process polling and scheduler triggers', () => {
  const {request} = require('../../functionalTests/specClaimHelpers/api/restHelper');
  const {waitForFinishedBusinessProcess, waitForGAFinishedBusinessProcess, triggerJudgmentBufferScheduler} =
    require('../../functionalTests/specClaimHelpers/api/testingSupport');
  const ok = data => ({status: 200, json: async () => data});
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    request.mockReset();
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it.each([404, 500])('requires scheduler acceptance during comparisons and rejects HTTP %i', async status => {
    jest.replaceProperty(process, 'env', {...process.env, PROGRESSION_CASE_FILE: 'synthetic'});
    request.mockResolvedValueOnce({status: 202, text: async () => 'accepted'}).mockResolvedValue({status, text: async () => 'error'});
    await expect(triggerJudgmentBufferScheduler()).resolves.toBe('accepted');
    await expect(triggerJudgmentBufferScheduler()).rejects.toThrow('HTTP ' + status);
    delete process.env.PROGRESSION_CASE_FILE;
    await expect(triggerJudgmentBufferScheduler()).resolves.toBe('error');
  });

  it('retries HTTP errors and unfinished processes until completion', async () => {
    const errorBody = jest.fn(async () => ({status: 503}));
    request.mockResolvedValueOnce({status: 503, json: errorBody})
      .mockResolvedValueOnce(ok({businessProcess: {status: 'READY'}}))
      .mockResolvedValueOnce(ok({businessProcess: {status: 'FINISHED'}}));
    const done = waitForFinishedBusinessProcess('case');
    await jest.runAllTimersAsync();
    await done;
    expect(errorBody).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('fails after persistent GA lookup errors', async () => {
    request.mockResolvedValue({status: 500, json: async () => ({message: 'Unavailable'})});
    const failed = expect(waitForGAFinishedBusinessProcess('case', {})).rejects.toThrow(/HTTP 500/);
    await jest.runAllTimersAsync();
    await failed;
  });

  it('accepts no active process on success and fails immediately on an incident', async () => {
    request.mockResolvedValueOnce(ok({})).mockResolvedValueOnce(ok({incidentMessage: 'incident'}));
    await expect(waitForFinishedBusinessProcess('case')).resolves.toBeUndefined();
    await expect(waitForFinishedBusinessProcess('case')).rejects.toThrow(/Business process failed/);
    expect(request).toHaveBeenCalledTimes(2);
  });
});

it('reads payment fields as the system user only in comparisons and preserves the submitting actor', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'progression-case-'));
  const caseFile = path.join(dir, 'case.json');
  try {
    // Load the actual async Chai helpers in Node, replacing external calls before steps captures them.
    execFileSync(process.execPath, ['-e', `
      const assert = require('node:assert/strict');
      const helpers = './src/test/functionalTests/specClaimHelpers/api/';
      const api = require(helpers + 'apiRequest');
      const config = require('./src/test/config');
      const id = '1111222233334444';
      const actor = {role: 'admin'};
      const data = {legacyCaseReference: '123AB123', hearingDueDate: '2027-01-01',
        hearingFeePBADetails: {serviceReqReference: 'hearing'},
        claimIssuedPBADetails: {serviceReqReference: 'issue', fee: {calculatedAmountInPence: 45500}}};
      let details = {id, case_data: data}, reads = 0, callback, unfinished = false;
      const operations = [];
      Object.assign(api, {
        setupTokens: user => assert.equal(user, actor),
        startEvent: () => {},
        submitEvent: event => ({status: 201, json: () => ({id, state: event === 'CREATE_CLAIM_SPEC' ?
          'PENDING_CASE_ISSUED' : config.claimState.HEARING_READINESS})}),
        fetchCaseDetails: () => ({id, case_data: {hearingDueDate: data.hearingDueDate}}),
        fetchCaseDetailsAsSystemUser: target => {assert.equal(target, id); reads++; return details;},
        paymentUpdate: (target, url, body) => {operations.push(['payment', target]); callback = body;},
        startEventForCitizen: () => {},
      });
      const support = require(helpers + 'testingSupport');
      support.waitForFinishedBusinessProcess = target => {
        operations.push(['wait', target]);
        if (unfinished) throw new Error('Unfinished creation');
      };
      support.uploadDocument = () => ({document_url: '/documents/setup-pdf', document_hash: 'token-setup-pdf'});
      require(helpers + 'caseRoleAssignmentHelper').addUserCaseMapping = () => {};
      require(helpers + '../fixtures/events/createClaimSpec').createClaim = () => ({userInput: {}});
      require(helpers + '../fixtures/events/createClaimSpecLRvLR').createClaim = () => ({userInput: {}});
      const steps = require(helpers + 'steps');
      const schedule = () => steps.performCaseProgressedToHearingInitiated(actor, id);
      (async () => {
        await import('chai');
        delete process.env.PROGRESSION_CASE_FILE;
        for (const create of [() => steps.createSpecifiedClaim(actor, '', 'SmallClaims', true, undefined, true),
          () => steps.createSpecifiedClaimLRvLR(actor, '', 'pinInPost')]) {
          unfinished = true;
          await assert.rejects(create, /Unfinished creation/);
          assert.deepEqual(operations.splice(0), [['wait', id]]);
          unfinished = false;
          await create();
          assert.deepEqual(operations.splice(0), [['wait', id], ['payment', id], ['wait', id]]);
        }
        await steps.setCaseId(id);
        await schedule();
        assert.equal(reads, 0);
        process.env.PROGRESSION_CASE_FILE = process.argv[1];
        await steps.createSpecifiedClaim(actor, '', 'SmallClaims', true, undefined, true);
        assert.equal(callback.service_request_reference, 'issue');
        assert.equal(callback.service_request_amount, '455.00');
        assert.equal(callback.payment.payment_amount, 455);
        await schedule();
        assert.equal(reads, 2);
        assert.deepEqual(JSON.parse(require('node:fs').readFileSync(process.argv[1], 'utf8')),
          {id, issue: 'issue', hearing: 'hearing', legacy: '123AB123'});
        for (const upload of [steps.performEvidenceUpload, steps.performEvidenceUploadCitizen]) {
          require('node:fs').writeFileSync(process.argv[1], JSON.stringify({id}));
          await upload(actor, id, 'FastTrack');
          assert.equal(JSON.parse(require('node:fs').readFileSync(process.argv[1], 'utf8')).evidenceId, 'setup-pdf');
        }
        details = {id: 'wrong', case_data: data};
        await assert.rejects(schedule, /mismatched comparison case/);
        details = {id, case_data: {...data, hearingFeePBADetails: {}}};
        await assert.rejects(schedule, /Missing hearing service/);
        details = {id, case_data: {...data, claimIssuedPBADetails: {}}};
        await assert.rejects(() => steps.createSpecifiedClaim(actor), /Missing specified claim service/);
      })().catch(err => {console.error(err); process.exitCode = 1;});
    `, caseFile], {cwd: root, env: {...process.env, TEST_PASSWORD: 'synthetic'}});
    // Rejected payment lookups must leave the last valid evidence record intact.
    expect(JSON.parse(fs.readFileSync(caseFile, 'utf8'))).toEqual({
      id: '1111222233334444',
      evidenceId: 'setup-pdf',
    });
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});
