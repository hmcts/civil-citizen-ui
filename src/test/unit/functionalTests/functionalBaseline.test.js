const {execFileSync} = require('child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('path');
const {normalise, workerPlan, verifySelection, reconcile} = require('../../../../bin/functional-baseline');

const row = (title = 'Feature: Journey', skipped = false) => ({file: 'src/test/functionalTests/tests/ui_tests/example.js', title, skipped, tags: ['@civil-citizen-pr', '@civil-citizen-master', '@thin-full-stack']});
const report = tests => ({results: [{file: '/src/test/functionalTests/tests/ui_tests/example.js', tests}]});
const result = (title = 'Feature @civil-citizen-pr: Journey @thin-full-stack', status = 'pass') => ({fullTitle: title, pass: status === 'pass', fail: status === 'fail', pending: status === 'pending', skipped: status === 'excluded'});
const root = path.resolve(__dirname, '../../../..');
const suite = row => ({file: row.file, tests: [result(row.title, row.skipped ? 'pending' : 'pass')]});
const pr = require('../../../../docs/functional-baseline.json').scenarios.filter(row => row.tags.includes('@civil-citizen-pr'));

// Only replace the workers and the remote journal. Exercise the actual shell, report reader and comparison entry point.
function runComparison(dir, mode) {
  const workers = 'yarn() { cp "$REPORT_DIR/current" "$REPORT_DIR/${MOCHAWESOME_REPORTFILENAME:-civil-citizen-pr}-new.json"; }';
  const mock = path.join(dir, 'journal.cjs');
  fs.writeFileSync(mock, `
    global.fetch = async () => {
      const requests = [{id: 'before', wasMatched: false}];
      if (process.argv[2] === 'run') requests.unshift({id: 'late', wasMatched: false, request: {body: 'private data'}});
      return {status: 200, json: async () => ({requests, meta: {total: requests.length}})};
    };
  `);
  execFileSync('bash', ['-c', workers + '\nsource src/test/functionalTests/run-functional-tests.sh'], {
    cwd: root, stdio: 'pipe',
    env: {...process.env, ENVIRONMENT: 'preview', PROGRESSION_COMPARISON: 'orders', PR_FT_GROUPS: '',
      NODE_OPTIONS: '--require="' + mock + '"', TEST_URL: 'https://preview.invalid', WIREMOCK_URL: 'https://wiremock.invalid',
      GIT_COMMIT: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
      RUN_ALL_FUNCTIONAL_TESTS: 'true', OPTIMISED_FUNCTIONAL_TESTS: String(mode === 'optimised'), REPORT_DIR: dir, SKIP_FUNCTIONAL_TESTS: 'false'},
  });
}

describe('Historical functional baseline', () => {
  it('uses the current comparison prefix or the usual PR filename in the package command', () => {
    expect(require('../../../../package.json').scripts['test:civil-citizen-pr'])
      .toContain('MOCHAWESOME_REPORTFILENAME=${PROGRESSION_BASELINE_PREFIX:-civil-citizen-pr}');
  });

  it('stops after passing worker reports if unexpected traffic arrives before comparison startup', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'progression-baseline-'));
    try {
      fs.writeFileSync(path.join(dir, 'current'), JSON.stringify({results: pr.map(suite)}));
      expect(() => runComparison(dir, 'optimised')).toThrow(/Unmatched WireMock requests/);
      const summary = JSON.parse(fs.readFileSync(path.join(dir, 'progression-orders-optimised.json'), 'utf8'));
      expect(summary).toMatchObject({failureStage: 'baseline-journal', baselineWiremock: {unmatched: 1}, counts: {notRun: 1, passed: 0}});
      expect(summary.success).toBeUndefined();
      expect(JSON.stringify(summary)).not.toContain('private data');
    } finally {
      fs.rmSync(dir, {recursive: true, force: true});
    }
  });

  it.each(['standard', 'optimised'])('cannot borrow an absent %s comparison result from a previous baseline', mode => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'progression-baseline-'));
    try {
      const [missing, ...fresh] = pr;
      const prefix = mode === 'standard' ? 'civil-citizen-pr' : 'optimised-thin-client';
      const stale = path.join(dir, `progression-orders-${mode}.json`);
      fs.writeFileSync(stale, JSON.stringify({success: true}));
      fs.writeFileSync(path.join(dir, prefix + '-old.json'), JSON.stringify({results: [suite(missing)]}));
      fs.writeFileSync(path.join(dir, 'current'), JSON.stringify({results: fresh.map(suite)}));
      expect(() => runComparison(dir, mode)).toThrow(/Functional outcomes do not reconcile/);
      expect(fs.existsSync(stale)).toBe(false);
      const summary = JSON.parse(fs.readFileSync(path.join(dir, 'baseline-results.json'), 'utf8'));
      expect(summary.errors).toEqual(['Expected one result, found 0: ' + missing.file + '::' + missing.title]);
    } finally {
      fs.rmSync(dir, {recursive: true, force: true});
    }
  });

  it('loads the real Codecept configuration and preserves the scenario inventory without running journeys', () => {
    const output = execFileSync(process.execPath, ['bin/functional-baseline.js', 'check'], {
      cwd: path.resolve(__dirname, '../../../..'),
      encoding: 'utf8',
      timeout: 30000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    expect(output).toContain('PR/master selection matches the current approved manifest');
  });

  it('keeps skipped baseline files and excludes unrelated suites from worker allocation', () => {
    const active = row();
    const skipped = {...row('Skipped feature: Existing skip', true), file: 'src/test/functionalTests/tests/skipped.js'};
    const unrelated = {...row('Nightly: Other'), file: 'src/test/functionalTests/tests/nightly.js', tags: ['@civil-citizen-nightly']};
    const plan = workerPlan({scenarios: [skipped, active, {...active, title: 'Feature: Second'}, unrelated]}, 'pr');
    expect(plan.files).toEqual([active.file, skipped.file]);
    expect(plan.workers).toBeGreaterThanOrEqual(13);
  });

  it.each(['pr', 'master'])('gives every %s baseline file its own worker', pipeline => {
    const baseline = require('../../../../docs/functional-baseline.json');
    const expectedFiles = new Set(baseline.scenarios.filter(row => row.tags.includes(`@civil-citizen-${pipeline}`)).map(row => row.file));
    const plan = workerPlan(baseline, pipeline);
    expect(new Set(plan.files)).toEqual(expectedFiles);
    expect(plan.workers).toBeGreaterThanOrEqual(expectedFiles.size);
  });

  it('ignores routing metadata and spacing when comparing identities', () => {
    expect(normalise('Feature @ui-example : Journey  @thin-full-stack')).toBe('Feature: Journey');
    expect(() => verifySelection({scenarios: [row()]}, [row()])).not.toThrow();
  });

  it.each([
    ['omitted', []],
    ['added', [row(), row('Feature: Added')]],
    ['duplicated', [row(), row()]],
    ['newly skipped', [row('Feature: Journey', true)]],
    ['unmigrated', [{...row(), tags: ['@civil-citizen-pr', '@civil-citizen-master']}]],
  ])('rejects %s baseline scenarios', (_name, current) => {
    expect(() => verifySelection({scenarios: [row()]}, current)).toThrow();
  });

  it('accounts for existing skips while ignoring grep-excluded non-baseline tests', () => {
    const evidence = reconcile([row(), row('Feature: Disabled', true)], [report([result(), result('Feature: Disabled', 'pending'), result('Nightly: Other', 'excluded')])]);
    expect(evidence).toMatchObject({selected: 2, passed: 1, failed: 0, skipped: 1, errors: []});
  });

  it.each([
    ['missing', []],
    ['duplicated', [result(), result()]],
    ['failed', [result(undefined, 'fail')]],
    ['unexpectedly skipped', [result(undefined, 'pending')]],
    ['unexpectedly executed', [result(), result('Nightly: Other')]],
  ])('rejects %s execution results', (_name, tests) => {
    expect(reconcile([row()], [report(tests)]).errors.length).toBeGreaterThan(0);
  });
});
