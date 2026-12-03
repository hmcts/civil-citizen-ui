# Performance tests

A set of k6 load tests for Civil, run by hand from your laptop. Each suite is a small k6 script describing the traffic for one epic. `run.sh` supplies the rest: load profiles, thresholds, test citizens from IDAM, server metrics from the preview pods, an HTML report and a before/after comparison.

Nothing here runs in CI. There is no pipeline job or package script, and `run.sh` refuses to start if it sees `CI`, `JENKINS_URL`, `GITHUB_ACTIONS`, `BUILD_URL` or `TF_BUILD`.

## Before you start

- Install k6: `brew install k6` ([k6 docs](https://grafana.com/docs/k6/latest/)).
- Install Node, any recent version. The report and compare tools run on it. `run.sh` uses `node` from your PATH, or a version under `~/.nvm`.
- Connect to the VPN.
- For server metrics on a preview, point `kubectl` at the preview cluster (`cft-preview-00-aks`), either as your current context or with `KUBE_CONTEXT=cft-preview-00-aks`.
- Secrets: the defaults work against AAT IDAM. To change a credential, export it in your shell, for example `IDAM_ADMIN_USER`, `DEFAULT_PASSWORD`, `IDAM_API_URL`, `IDAM_TEST_SUPPORT_API_URL`. Don't pass secrets with `--env`, because everything passed that way is copied into `run-info.json`, and never paste a secret into a file in the repo.

## Run your first test

Use the smoke profile first, on a PR preview:

```bash
performance/run.sh draft-claim-store --pr <PR number> --profile smoke
```

`--pr` builds the URL `https://<service>-pr-<PR>.preview.platform.hmcts.net`, where the service comes from the suite's `suite.conf`. Check each suite's README for which PR to use.

You will see k6's console output while it runs, then a table of endpoints with p50, p95, p99 and failure rates, and a pass or fail line for each threshold. At the end `run.sh` prints the paths of two files:

```
Report: <results dir>/report.html
k6 dashboard: <results dir>/k6-dashboard.html
```

Results go to `test-results/performance/<UTC time>_<suite>_<label>_<profile>/`. Git ignores that folder. Open `report.html` first.

Options:

| Option | Default | Use |
|---|---|---|
| `--profile <name>` | `smoke` | the load shape, see below |
| `--label <text>` | `run` | name for the run, such as `before-fix` |
| `--env KEY=VALUE` | | a setting for the suite and its hooks (repeat it for more) |
| `--target <url>` | | a full URL instead of `--pr` |
| `--no-server-metrics` | | skip pod and database sampling |
| `--allow-shared` | | allow non-smoke profiles on AAT, demo or ITHC |

`performance/run.sh --help` lists the suites.

## Choose a profile

Each suite defines its normal traffic as 1x, usually from the NFR. Profiles scale it (definitions are in `core/load.js`).

| Profile | Use it to | Shape |
|---|---|---|
| `smoke` | check the script and environment work | 0.05x for about 1 minute |
| `nfr` | check you meet the NFR | 1x for 5 minutes |
| `load` | see if there is headroom | 2x for 10 minutes |
| `stress` | find where it starts to bend | 1x to 5x in 2.5 minute steps |
| `spike` | check it survives a burst and recovers | 1x, then 5x for 1 minute, then back to 1x |
| `soak` | look for leaks and connection build-up | 1x for 60 minutes |
| `breakpoint` | find where it breaks | ramps to 10x, stops when the first key endpoint passes 5 s at p95 |

Traffic is sent at a fixed arrival rate, not a fixed number of users. If the service slows down you see higher latency and dropped iterations, rather than k6 quietly sending less.

A run passes when:

- p95 is under 1,500 ms for every endpoint and the control call (change it with `--env NFR_P95_MS=<ms>`)
- the error rate is under 0.1%
- there are no dropped iterations on `nfr`, `load` and `soak`
- the suite's own extra thresholds hold

## Choose a target

- A PR preview (`--pr`, or a `*.preview.platform.hmcts.net` URL) takes any profile.
- Perftest (any host containing `perftest`) takes any profile.
- AAT, demo and ITHC (hosts containing `aat`, `demo` or `ithc`) are shared. Only `smoke` runs there unless you add `--allow-shared`. Use that flag sparingly and tell people first.
- Anything else is refused, which includes production. `run.sh` checks the hostname against that list and exits if it matches none of them. Never run these tests against production.

Suites that write data (seeded drafts, seeded cases) only do so on previews.

## Read the report

`report.html` shows the verdict, the key results, a table per endpoint, any failures, and timelines for latency, throughput, database connections and CPU. If the suite ran checks outside k6 (for example counting leftover rows), they appear in the Suite checks panel.

The other files in the run folder:

| File | What it holds |
|---|---|
| `k6-dashboard.html` | k6's own dashboard for the run |
| `summary.json`, `junit.xml` | the k6 summary and the threshold results |
| `timeseries.csv.gz` | every request sample |
| `server-metrics.csv` | pod and database samples, every 5 seconds |
| `suite.json`, `run-info.json` | what the suite tests, plus target, image, timings and `--env` values |
| `k6-console.log` | the console output |

IDAM tokens are not written to `summary.json`.

## Compare two runs

Run the same suite and profile twice with different labels, then compare:

```bash
performance/run.sh draft-claim-store --pr 8498 --profile nfr --label before-fix
performance/run.sh draft-claim-store --pr 8498 --profile nfr --label after-fix
node performance/tools/compare.js test-results/performance/<before folder> test-results/performance/<after folder>
```

This writes `compare.html` into the second folder. Pass a third argument to write it somewhere else. It shows the change in each endpoint plus the database and CPU figures. It skips any figure it can't compare fairly and says why, for example when one run had failures.

## Add a new suite

1. Copy `suites/_template` to `suites/<your-epic>`.
2. Set `SERVICE`, `SERVICE_POD_KIND` and `DB_NAME` in `suite.conf`. Leave `DB_NAME` empty if there is no SQL database to watch.
3. Edit `suite.js`: the `META` block, the traffic rates, the stream functions, and `setup` and `teardown`. The template's README lists the steps.
4. Optionally add `hooks.sh` with `suite_before_run` and `suite_after_run`. Inside them you can use `db_sql "<sql>"`, `add_result "<label>" "<value>"` and `$ENV_KIND`.
5. Run it with the smoke profile on a preview.

The suite must delete what it creates, including the IDAM users.

## Collect server metrics

On a preview, `run.sh` starts `tools/collect-server-metrics.sh` before k6 and stops it after. Every 5 seconds it writes a row to `server-metrics.csv` with:

- CPU and memory of the service pod (from `kubectl top`)
- CPU and memory of the Postgres pod
- open connections, total sessions, total transactions and active queries for the suite's database

You need:

- `--pr`, not `--target`. Metrics are skipped for any other target.
- `kubectl` access to the preview cluster. Set `KUBE_CONTEXT` if it is not your current context.
- A running service pod named `<service>-pr-<PR>-<java or nodejs>-...` in the `civil` namespace. If `run.sh` can't find one it says so and carries on without metrics.

If the suite has no `DB_NAME`, only service pod CPU and memory are recorded. Pass `--no-server-metrics` to skip all of it. `run.sh` waits 12 seconds before starting k6 and 12 seconds after, so the collector gets samples either side.

## Known limits

- The tool only runs by hand, and only from a machine with VPN access.
- Test users come from the AAT IDAM test-support API, so IDAM must be reachable from your machine.
- Sign-in, civil-service and Redis are shared with other users of the preview, so results move with what else is running.
- Suites that run a long way through a claim leave data behind that can't be deleted (see the cui-case-journeys README).
- `--env` values are visible to the suite and recorded in `run-info.json`.

## Suites

| Suite | Tests | Target PR |
|---|---|---|
| `draft-claim-store` | the civil-service draft claims API and the CMC database | civil-service |
| `cui-journeys` | civil-citizen-ui as a browser uses it: sign-in, dashboard, public pages, first nine claim pages | civil-citizen-ui |
| `cui-case-journeys` | the rest of the claim up to the fee page, and case dashboards and defendant response on seeded cases | civil-citizen-ui |

Each has its own README in `suites/<suite>/`.

## Layout

```
performance/
  run.sh                  entry point
  core/                   profiles and thresholds, IDAM users, HTTP helper, end-of-run summary
  suites/<suite>/         suite.js, suite.conf, optional hooks.sh and data
  suites/_template/       starting point for a new suite
  tools/                  server metrics collector, report.js, compare.js
```
