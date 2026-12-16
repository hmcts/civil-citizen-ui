#!/usr/bin/env node
const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {collect, identity, reconcile} = require('./functional-baseline');
const {checkInventory, selected, workerSelection, interactionKeys} = require('./progression-inventory');
const {baselineCursor, comparisonJournal, verifyMappingCounts, verifyTraffic} = require('./progression-interactions');
const inventory = require('../docs/functional-progression.json');

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function checkReport(row, report, outcome = {}) {
  const result = reconcile([row], [report]);
  if (result.outcomes[0].status === 'skipped') outcome.status = 'skipped';
  assert.ok(report.stats?.passes === 1 && report.stats.failures === 0 && !result.errors.length,
    'Expected one matching pass and no failures');
}

function comparisonEvidence(rows, mode) {
  return {
    retained: mode === 'standard' ? [...inventory.realServices, ...inventory.previewMocks] : inventory.realServices,
    mocked: mode === 'optimised' ? inventory.previewMocks : [],
    contracts: [...new Set(rows.flatMap(row => interactionKeys(row)))],
    contractEvidence: inventory.contractEvidence,
  };
}

function checkSuccessfulExecution(record) {
  assert.ok(!record.failureStage && !record.signal && (record.exitCode === undefined || record.exitCode === 0),
    'Successful comparison contains failure details');
  if (record.unmatched !== undefined) assert.equal(record.unmatched, 0, 'Unmatched WireMock requests');
}

function compare(standard, optimised) {
  assert.ok(standard.revision && standard.revision === optimised.revision, 'Different revisions');
  assert.equal(standard.selection, optimised.selection);
  assert.ok(standard.origin && standard.origin === optimised.origin, 'Missing or different preview origin');
  const rows = selected(standard.selection);
  for (const [mode, run] of [['standard', standard], ['optimised', optimised]]) {
    assert.equal(run.mode, mode);
    for (const [key, value] of Object.entries(comparisonEvidence(rows, mode))) {
      assert.deepEqual(run[key], value, 'Incorrect comparison evidence for ' + key);
    }
    assert.ok(run.success === true && Number.isFinite(run.durationMs) && run.durationMs > 0, 'Incomplete run');
    checkSuccessfulExecution(run);
    if (mode === 'optimised') {
      assert.deepEqual(run.baselineWiremock, {unmatched: 0, documentOwnershipConflicts: 0}, 'Missing clean WireMock baseline');
    }
    assert.deepEqual(run.counts, {selected: rows.length, passed: rows.length, failed: 0, skipped: 0, notRun: 0});
    assert.deepEqual(run.results.map(result => result.id), rows.map(identity));
    run.results.forEach((result, index) => {
      assert.equal(result.status, 'passed');
      checkSuccessfulExecution(result);
      if (mode === 'optimised') {
        assert.equal(result.unmatched, 0);
        if (rows[index].boundary === 'evidence') {
          assert.equal(result.setupPdfIssued, true, 'Missing setup PDF upload');
          assert.equal(result.jpegAttached, true, 'Missing JPEG evidence attachment');
        }
        verifyMappingCounts(rows[index], result.mappings);
      }
    });
  }
}

// Use Codecept's ordinary single-file command and the existing baseline result
// reader. Keep private reports out of the Jenkins artifact tree.
async function runOne(row, current, env, result, traffic) {
  const {grep} = workerSelection([row], current);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cui-progression-'));
  const caseFile = path.join(dir, 'case.json');
  const options = {plugins: {allure: {enabled: false}, screenshotOnFail: {enabled: false}},
    helpers: {Playwright: {video: false, trace: false, contextOptions: {recordVideo: null}}}};
  try {
    result.failureStage = 'codecept';
    const start = Date.now();
    const child = childProcess.spawnSync(process.execPath, ['node_modules/codeceptjs/bin/codecept.js', 'run', row.file,
      '--grep', grep, '--reporter', 'mocha-multi', '--override', JSON.stringify(options)], {
      stdio: 'ignore', env: {...env, REPORT_DIR: dir, REPORT_FILE: path.join(dir, 'results.xml'),
        PROGRESSION_CASE_FILE: caseFile, MOCHAWESOME_REPORTFILENAME: 'journey'},
    });
    result.durationMs = Date.now() - start;
    if (child.status !== 0) {
      result.exitCode = child.status;
      result.signal = child.signal;
    }
    const events = traffic && await traffic(result);
    result.failureStage = 'codecept';
    assert.equal(child.status, 0, 'Codecept failed');
    result.failureStage = 'report';
    const files = fs.readdirSync(dir).filter(file => /^journey-.*\.json$/.test(file));
    assert.equal(files.length, 1, 'Expected one Codecept report');
    checkReport(row, read(path.join(dir, files[0])), result);
    result.failureStage = 'case-setup';
    const claim = read(caseFile);
    assert.match(claim.id, /^\d{16}$/, 'Missing case setup');
    result.failureStage = 'mock-interactions';
    if (traffic) verifyTraffic(row, claim, events, result);
    delete result.failureStage;
    result.status = 'passed';
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

async function run(selection, current, env, baselineStart) {
  assert.ok(env.ENVIRONMENT === 'preview' && env.RUN_ALL_FUNCTIONAL_TESTS === 'true' &&
    !env.PR_FT_GROUPS && env.SKIP_FUNCTIONAL_TESTS !== 'true', 'Run after the full PR baseline');
  assert.ok(['true', 'false'].includes(env.OPTIMISED_FUNCTIONAL_TESTS));
  const mode = env.OPTIMISED_FUNCTIONAL_TESTS === 'true' ? 'optimised' : 'standard';
  const revision = childProcess.execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
  assert.equal(revision, env.GIT_COMMIT, 'Wrong Jenkins revision');
  const directory = env.REPORT_DIR || 'test-results/functional';
  const baseline = read(path.join(directory, 'baseline-results.json'));
  assert.ok(baseline.pipeline === 'pr' && baseline.revision === revision && baseline.mode === mode &&
    !baseline.errors.length && !baseline.failed, 'Missing successful prerequisite baseline');
  const rows = selected(selection);
  const results = rows.map(row => ({id: identity(row), status: 'not-run'}));
  const summary = {revision, selection, mode, origin: new URL(env.TEST_URL).origin, results, ...comparisonEvidence(rows, mode)};
  const traffic = mode === 'optimised' && comparisonJournal(summary, baselineStart);
  const output = path.join(directory, 'progression-' + selection + '-' + mode + '.json');
  delete env.FUNCTIONAL; // the worker retry plugin belongs to the ordinary baseline
  delete env.FUNCTIONAL_WORKER_PLAN;
  try {
    for (const [index, row] of rows.entries()) {
      if (traffic) await traffic();
      console.log('Running ' + identity(row));
      results[index].status = 'failed';
      await runOne(row, current, env, results[index], traffic);
    }
    if (traffic) await traffic();
    summary.success = true;
  } finally {
    summary.durationMs = results.reduce((sum, result) => sum + (result.durationMs || 0), 0);
    summary.counts = {selected: rows.length, passed: results.filter(r => r.status === 'passed').length,
      failed: results.filter(r => r.status === 'failed').length, skipped: results.filter(r => r.status === 'skipped').length,
      notRun: results.filter(r => r.status === 'not-run').length};
    fs.writeFileSync(output, JSON.stringify(summary, null, 2) + '\n');
  }
}

async function main([command, first, second]) {
  if (command === 'baseline-start') {
    console.log(await baselineCursor());
    return;
  }
  if (command === 'compare') {
    compare(read(first), read(second));
    console.log('Standard and optimised progression results match.');
    return;
  }
  const env = {...process.env}; // collect supplies defaults only for declaration loading
  const current = await collect();
  checkInventory(current);
  if (command === 'check') console.log('Progression inventory and PR/master selection verified.');
  else if (command === 'run') await run(first, current, env, second);
  else throw new Error('Use check, run SELECTION or compare STANDARD OPTIMISED');
}

if (require.main === module) main(process.argv.slice(2)).catch(error => {
  // Assertion details can include private WireMock or CCD data.
  console.error(error.code === 'ERR_ASSERTION' && !error.generatedMessage ? error.message.split('\n')[0] : 'Progression verification failed');
  process.exitCode = 1;
});
module.exports = {checkReport, compare, runOne};
