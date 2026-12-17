const assert = require('node:assert/strict');
const fs = require('node:fs');
const {identity, normalise, verifySelection} = require('./functional-baseline');
const baseline = require('../docs/functional-baseline.json');
const inventory = require('../docs/functional-progression.json');

const uiRoot = 'src/test/functionalTests/tests/ui_tests/';
const expected = inventory.scenarios.map(row => ({...row, file: uiRoot + row.file}));

function interactionKeys(row, data = inventory) {
  return [...data.boundaries[row.boundary].interactions, ...(row.additionalInteractions || [])];
}

function matchesEndpoint(request, endpoint) {
  const [method, route] = endpoint.split(' ');
  const example = route.split('?')[0].replace('{documentId}', '11111111-1111-4111-8111-111111111111')
    .replace('{reference}', route.startsWith('/service-request/') ?
      '2026-THIN-CLIENT-11111111-1111-4111-8111-111111111111' : 'RC-THIN-CLIENT-HEARING-1111');
  if (method !== request.method) return false;
  if (method === 'DELETE' && route.startsWith('/cases/documents/')) {
    if (!route.endsWith('?permanent={boolean}') || request.queryParameters?.permanent?.matches !== 'true|false') return false;
  }
  if (endpoint.endsWith('[issue]') && request.queryParameters?.event?.equalTo !== 'issue') return false;
  if (endpoint.endsWith('[general application]') && request.queryParameters?.event?.equalTo !== 'general application') return false;
  if (request.urlPathPattern) return new RegExp('^(?:' + request.urlPathPattern + ')$').test(example);
  return request.urlPath === example;
}

// Each interaction needs all listed calls. Nested lists name alternative helpers.
const sourceOperations = {
  sdo: [['performCaseProgressedToSDO', 'createSDO']],
  'assisted-order': ['performAnAssistedOrder'],
  mediation: ['mediationUnsuccessful'],
  postcode: ['EnterPersonalDetails'],
  'ga-extension': ['askForMoreTimeCourtOrderGA'],
  'solicitor-reconsideration': ['performRequestForReconsideration'],
  'breathing-space-events': ['performCitizenResponse', 'claimantLipRespondToDefence', 'enterIntoBS', 'exitFromBS'],
  'hearing-fee': ['performCaseProgressedToHearingInitiated'],
  'real-bundle': ['performBundleGeneration'],
  'translated-issue': ['submitUploadTranslatedDoc'],
  caseman: ['caseProceedsInCaseman'],
  'solicitor-judgment': ['defaultJudgmentSpec'],
  'citizen-judgment': ['verifyDefaultJudgmentBuffer'],
  'judgment-dismissal': ['triggerCaseDismissalScheduler'],
  'judgment-grant': ['triggerJudgmentBufferScheduler'],
  'judgment-stay': ['stayCase', 'liftStay', 'verifyDefaultJudgmentBufferReRequest'],
  trial: ['initiateTrialArrangementJourney'],
  'trial-trigger': ['triggerTrialArrangementsNotifications'],
  'unpaid-trigger': ['performCaseHearingFeeUnpaid'],
  hwf: ['initiateApplyForHelpWithFeesJourney'],
};

// Inspect only this scenario, its setup and invoked local helpers. A sibling
// or an unused function must not satisfy an operation in the inventory.
function checkOperations(row, source, data = inventory) {
  const ts = require('typescript');
  const tree = ts.createSourceFile(row.file, source, ts.ScriptTarget.Latest, true);
  const calls = new Set(), visited = new Set();
  // Resolve named callbacks only in the blocks surrounding their call.
  function bodyOf(expression) {
    if (!expression) return;
    if (ts.isFunctionLike(expression)) return expression.body;
    if (!ts.isIdentifier(expression)) return;
    for (let scope = expression.parent; scope; scope = scope.parent) {
      for (const statement of scope.statements || []) {
        if (ts.isFunctionDeclaration(statement) && statement.name?.text === expression.text) return statement.body;
        if (!ts.isVariableStatement(statement)) continue;
        const local = statement.declarationList.declarations.find(decl => decl.name.text === expression.text);
        if (local) return local.initializer?.body;
      }
    }
  }
  function collect(node) {
    if (!node || visited.has(node) || ts.isFunctionLike(node)) return;
    visited.add(node);
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = callee.name?.text || callee.text;
      calls.add(name);
      if (name === 'submitUploadTranslatedDoc') {
        assert.equal(node.arguments[0]?.text, 'CLAIM_ISSUE', 'Review translated issue operation');
      }
      if (name === 'checkToggleEnabled' && row.toggle) {
        assert.equal(node.arguments[0]?.text, row.toggle, 'Review toggle in ' + identity(row));
      }
      collect(bodyOf(callee));
    }
    ts.forEachChild(node, collect);
  }
  let matches = 0;
  function visit(node) {
    if (ts.isFunctionLike(node)) return;
    if (ts.isCallExpression(node)) {
      const name = node.expression.getText(tree);
      if (name === 'Before' || name === 'BeforeSuite') collect(bodyOf(node.arguments.at(-1)));
      if (['Scenario', 'Scenario.skip'].includes(name) && node.arguments[0]?.text &&
          row.title.endsWith(': ' + normalise(node.arguments[0].text))) {
        matches++;
        collect(bodyOf(node.arguments.at(-1)));
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  assert.equal(matches, 1, 'Review declaration for ' + identity(row));
  const keys = interactionKeys(row, data);
  const required = keys.flatMap(key => sourceOperations[key] || []);
  const invoked = call => (Array.isArray(call) ? call : [call]).some(name => calls.has(name));
  const requireInteraction = key => assert.ok(keys.includes(key), 'Missing interaction ' + key + ' in ' + identity(row));
  if (invoked(['requestNoticeOfChangeForLipRespondent', 'requestNoticeOfChangeForRespondent1Solicitor'])) requireInteraction('notice-of-change');
  if (invoked('defendantLRResponse') || (row.boundary === 'admission-offline' && invoked('viewAndRespondToDefence'))) requireInteraction('offline-response');
  if (invoked(['performEvidenceUpload', 'performEvidenceUploadCitizen', 'initiateUploadEvidenceJourney'])) requireInteraction('evidence');
  if (invoked(['initiateRequestForReconsideration', 'initiateAddYourComments'])) requireInteraction('reconsideration');
  if (invoked('performRequestForReconsideration')) requireInteraction('solicitor-reconsideration');
  if (row.decision === 'thin-comparison') {
    // Check the reverse direction too. Deleting an interaction must not disable its source check.
    for (const [key, operations] of Object.entries(sourceOperations)) {
      if (operations.every(invoked)) requireInteraction(key);
    }
    if (row.boundary === 'hearing-payment') required.push('payHearingFeeJourney', 'hearingFeePaidFull', 'verifyNotificationTitleAndContent');
    if (row.boundary === 'noc-response' || row.boundary === 'noc-offline') required.push('verifyAndPayClaimFee');
    if (['payHearingFeeJourney', 'verifyAndPayClaimFee', 'askForMoreTimeCourtOrderGA'].some(invoked)) {
      requireInteraction('payment');
    }
    if (row.boundary === 'judgment-offline' || row.boundary === 'judgment-stay') {
      assert.ok(keys.includes('judgment-state') && row.toggle === 'judgment-buffer', 'Missing judgment buffer in ' + identity(row));
      required.push('checkToggleEnabled');
    }
  }
  if (keys.includes('offline-response')) required.push(row.boundary === 'noc-response' ? 'defendantLRResponse' : 'viewAndRespondToDefence');
  if (keys.includes('trial')) required.push(row.boundary === 'combined' ? 'performTrialArrangements' : 'performTrialArrangementsCitizen');
  if (keys.includes('reconsideration')) {
    if (!keys.includes('solicitor-reconsideration')) required.push('initiateRequestForReconsideration', 'initiateAddYourComments');
    else required.push(row.title.includes('Claimant LR performs') ? 'initiateAddYourComments' : 'initiateRequestForReconsideration');
  }
  if (keys.includes('evidence')) {
    required.push(row.file.includes('LiPvLiP') ? 'performEvidenceUploadCitizen' : 'performEvidenceUpload');
    if (row.boundary !== 'bundles') required.push('initiateUploadEvidenceJourney');
  }
  if (keys.includes('notice-of-change')) required.push(row.boundary === 'offline' ?
    'requestNoticeOfChangeForLipRespondent' : 'requestNoticeOfChangeForRespondent1Solicitor');
  for (const call of required) {
    const aliases = Array.isArray(call) ? call : [call];
    assert.ok(invoked(aliases), 'Review missing ' + aliases.join(' or ') + ' in ' + identity(row));
  }
}

function requiredMappings(row) {
  return [...inventory.comparisonMappings, ...(inventory.boundaries[row.boundary].requiredMappings || []),
    ...(row.requiredMappings || []), ...(inventory.setupProfiles[row.setup].lookup ? ['thin-client-claim-issue-fee'] : []),
    ...(row.feeLookup ? [row.feeLookup] : [])];
}

function checkInventory(current) {
  verifySelection(baseline, current);
  const excluded = inventory.excludedScenarios.map(row => ({...row, file: uiRoot + row.file}));
  const registered = [...expected, ...excluded];
  const files = new Set(registered.map(row => row.file));
  const directories = [...inventory.scopeDirectories, ...inventory.adjacentJudgmentDirectories];
  const covered = current.filter(row => files.has(row.file) || row.tags.some(tag => inventory.scopeTags.includes(tag)) ||
    directories.some(dir => row.file.startsWith(uiRoot + dir + '/')));
  const project = rows => rows.map(row => [identity(row), row.skipped, [...row.tags].sort()]).sort();
  assert.equal(new Set(registered.map(identity)).size, registered.length, 'Duplicate inventory identity');
  assert.deepEqual(project(covered), project(registered), 'Review changed progression selections or exclusions');
  assert.ok(excluded.every(row => row.owner && row.reason));
  const mappings = new Set();
  const used = new Set(expected.flatMap(row => interactionKeys(row)));
  assert.deepEqual(used, new Set(Object.keys(inventory.interactions)), 'Missing or unused contract decision');
  for (const interaction of Object.values(inventory.interactions)) {
    assert.ok(interaction.decision && interaction.endpoints.length);
    const assets = interaction.assets || (interaction.asset ? [interaction.asset] : []);
    if (!assets.length) {
      assert.ok(interaction.service, 'Identify the real service');
      continue;
    }
    const rules = assets.flatMap(file => {
      const asset = require('../charts/civil-citizen-ui/wiremock/mappings/' + file);
      return asset.mappings || [asset];
    });
    for (const rule of rules) mappings.add(rule.name);
    for (const endpoint of interaction.endpoints) {
      assert.ok(rules.some(rule => matchesEndpoint(rule.request, endpoint)), 'Missing WireMock endpoint ' + endpoint);
    }
  }
  const existing = new Set(baseline.scenarios.map(identity));
  for (const row of expected) {
    const boundary = inventory.boundaries[row.boundary];
    assert.ok(boundary.retain && row.owner && inventory.evidence[row.decision], 'Missing decision for ' + identity(row));
    for (const key of boundary.coverage || []) assert.ok(fs.existsSync(inventory.supplementaryCoverage[key]), key);
    checkOperations(row, fs.readFileSync(row.file, 'utf8'));
    if (row.decision === 'delivered') {
      assert.ok(existing.has(identity(row)) && row.owner === 'DTSCCI-6133');
    } else if (row.decision === 'thin-comparison') {
      const profile = inventory.setupProfiles[row.setup];
      if (profile.lookup || row.feeLookup) assert.ok((row.claimAmount ?? profile.claimAmount) > 0, 'Missing fee lookup amount');
      assert.ok(!row.skipped && !existing.has(identity(row)), 'Cannot claim a skip or existing PR journey');
      for (const name of requiredMappings(row)) assert.ok(mappings.has(name), 'Missing mapping ' + name);
    } else {
      assert.equal(row.skipped, row.decision === 'existing-skip');
      assert.ok(row.skipped ? row.skipReason : row.prerequisites?.length, 'Missing justification for ' + identity(row));
    }
  }
}

function selected(boundary) {
  const rows = expected.filter(row => row.decision === 'thin-comparison' && row.boundary === boundary);
  assert.ok(rows.length, 'Unknown or empty progression selection: ' + boundary);
  return rows;
}

function workerSelection(rows, current) {
  const ids = new Set(rows.map(identity));
  const files = [...new Set(rows.map(row => row.file))];
  const titles = current.filter(row => ids.has(identity(row))).map(row => row.fullTitle);
  const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const grep = '^(?:' + titles.map(escape).join('|') + ')$';
  const pattern = new RegExp(grep);
  const matches = current.filter(row => files.includes(row.file) && pattern.test(row.fullTitle));
  assert.deepEqual(matches.map(identity).sort(), [...ids].sort(), 'File and title filters must select the exact journeys');
  return {files, grep};
}

module.exports = {checkInventory, checkOperations, interactionKeys, requiredMappings, selected, workerSelection};
