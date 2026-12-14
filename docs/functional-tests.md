# Functional tests

## Running tests

Configure the environment URLs and credentials as described in the [README](../README.md).

| Run | Command or PR label |
| --- | --- |
| Standard PR / master baseline | `yarn test:civil-citizen-pr` / `yarn test:civil-citizen-master` |
| Default PR preview | Optimised deployment; no label required |
| Standard preview comparison | Add `pr-values:noWiremock`; remove it to restore the default |
| Full baseline rerun | Rebuild without `pr_ft_*` group labels; no `runAllFunctionalTests` label is needed |
| Selected functional group | Add `pr-values:noWiremock` (or `fullDeployment`) with the existing `pr_ft_ui-*` / `pr_ft_api-*` labels |
| Nightly suite | `yarn test:civil-citizen-nightly` |
| Local mocked create-claim journey | `yarn test:mocked-functional` (requires Java and `yarn playwright install chromium`) |

The local mocked runner starts CUI, WireMock and in-memory session/draft stores. Logs go to `${TMPDIR:-/tmp}/civil-citizen-ui-mocked-functional`. It is separate from the optimised preview baseline.

## Optimised preview

Both modes run the same baseline journeys and assertions. Optimised execution loads only baseline files and gives each file its own worker: 18 for PRs and 16 for master, compared with 13 standard workers. PR previews use optimised execution by default. `pr-values:noWiremock` restores the previous standard deployment and complete baseline selection; it does not enable extra Work Allocation or messaging services. Both modes run the complete baseline again on reruns. Master and nightly deployment remain unchanged.

| Real boundaries | Mocked boundaries |
| --- | --- |
| CUI, Redis, Civil Service, CCD, Camunda, identity/authentication, access/role assignment and required data stores | Fees, Payments/GovPay, Docmosis, CDAM and CUI address lookup |

Real services supply persisted case/workflow state, notifications and access changes. Mock payments and documents do not prove provider settlement, PDF content or inbox delivery. Shared reference services and the Civil Service notification audit remain in use. XUI, the CCD browser gateway, EM stitching, EM CCD orchestration and deployed CDAM are disabled in the default preview. `pr-values:fullDeployment` also restores standard dependencies and enables its additional Work Allocation, messaging and hearing integrations. Grouped runs require a standard deployment and fail early without its label; the default never silently filters requested groups.

## Baseline and coverage checks

[functional-baseline.json](functional-baseline.json) records the pre-migration source revision, exact scenario identities and existing skips. PR selects 19 scenarios (14 active, five skips); master selects 17 (12 active, five skips). Nightly/on-demand coverage, including bundles and defendant linking, is outside this baseline.

Welsh, general-application Welsh, intermediate-track and multi-track journeys outside that baseline are marked `@thin-full-stack` and keep their existing nightly or unselected greps. They are not part of the PR or master selection. They can run on the optimised preview and still require real Civil Service, CCD, Camunda, identity and data stores. The synthetic card page carries the English and Welsh payment labels the general-application journeys wait for; payment initiation stays covered by the existing consumer contracts, and the card page is not GovPay compatibility evidence. Address lookup, Docmosis and CDAM stay mocked and are unused by these browser steps unless an unmatched request says otherwise. The commented caseworker translation upload is not a scenario. It needs Work Allocation, which this preview does not run. The claimant English-document Welsh scenario already in the baseline is unchanged.

```sh
yarn test:functional-baseline
```

The baseline check reads the complete source inventory before worker filtering. Default and standard comparison runs reconcile results against it and fail for missing, duplicate, failed, newly skipped or unexpectedly executed journeys. Compare the archived results from opposite modes on the same revision with:

```sh
node bin/functional-baseline.js compare standard-baseline-results.json optimised-baseline-results.json
```

Use [test-pyramid.md](test-pyramid.md) for unit and integration ownership. Keep migration plans, approval records and run-by-run evidence in Jira/PRs.

The baseline inventory check establishes scenario selection, not successful CodeceptJS startup. CodeceptJS 4 loads configured plugins through native module import: local plugin paths must include the filename extension. The enabled `failedAndNotExecutedTestFilesPlugin` entry in [codecept.conf.js](../codecept.conf.js) names its `.js` file explicitly. The offline [plugin-loading regression](../src/test/unit/bin/codeceptPluginLoading.test.ts) covers the native loader and scenario identities in failed, passed/retried and unexecuted file reports using Codecept-created tests. It awaits reporting handlers directly without launching workers or browsers. Full worker execution remains a separate check.

## Maintaining mocks and contracts

Preview mappings and synthetic fixtures live in [charts/civil-citizen-ui/wiremock](../charts/civil-citizen-ui/wiremock). Update the production client tests, mappings and fixtures together when a boundary changes. Run:

```sh
yarn wiremock:validate
yarn test:wiremock-contracts
yarn test:pact
```

Mapping validation rejects missing fixtures, conflicting rules and generic catch-alls. Contract checks exercise valid and invalid requests against the complete mapping set. The [Pact interaction inventory](../src/test/contract/interaction-inventory.json) lists covered interactions and provider states; consumer tests live in [src/test/contract/consumers](../src/test/contract/consumers). Provider verification remains necessary: a mocked browser response alone does not prove compatibility.

WireMock and its state extension are pinned by the preview bootstrap. Keep one mock instance: payment state is keyed by unique payment reference, so parallel journeys must never reset global state. Payment contract checks interleave twice as many payments as PR workers and verify independent completion. Do not hide unmatched requests with fallback mappings.

## Investigating failures

Start with `test-results/functional/functional-failure-summary.json`, then follow its artifact links to screenshots, traces, Mochawesome and Allure results. Failure classification is advisory; the original test failure remains authoritative even if report publication also fails.

If no reports exist, first inspect the earlier startup error. A plugin import failure can stop execution before any scenario runs; a subsequent `No functional reports found` assertion then describes the missing output, not a second journey failure. Deprecation warnings alone do not establish that cause.

Optimised runs archive sanitised unmatched requests, near misses and request journals under `test-results/functional/wiremock/`. Any unmatched request fails verification, even if the browser passed. Raw logs may contain credentials or personal data; use the sanitised artifacts when sharing evidence.
