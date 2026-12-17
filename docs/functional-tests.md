# Functional tests

This guide covers browser functional tests and deployed PR preview environments. The local `/ui-preview` catalogue is a separate tool for browsing pages with synthetic data.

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

## Optimised PR preview

Both modes run the same baseline journeys and assertions. Optimised execution requests one worker per selected declaration file, including files with existing skips. The current manifest selects 21 files for PR and 16 for master. Standard execution requests 13 workers. PR previews use optimised execution by default. `pr-values:noWiremock` restores the previous standard deployment and complete baseline selection; it does not enable extra Work Allocation or messaging services. Both modes run the complete baseline again on reruns. Master and nightly deployment remain unchanged.

| Real boundaries | Mocked boundaries |
| --- | --- |
| CUI, Redis, Civil Service, CCD, Camunda, identity/authentication, access/role assignment and required data stores | Fees, Payments/GovPay, Docmosis, CDAM and CUI address lookup |

Real services supply persisted case/workflow state, notifications and access changes. Mock payments and documents do not prove provider settlement, PDF content or inbox delivery. Shared reference services and the Civil Service notification audit remain in use. XUI, the CCD browser gateway, EM stitching, EM CCD orchestration and deployed CDAM are disabled in the default preview. `pr-values:fullDeployment` also restores standard dependencies and enables its additional Work Allocation, messaging and hearing integrations. Grouped runs require a standard deployment and fail early without its label; the default never silently filters requested groups.

## Baseline and coverage checks

[functional-baseline.json](functional-baseline.json) records the pre-migration source revision, exact scenario identities and existing skips. DTSCCI-6133 delivered 19 PR scenarios (14 active, five skips) and 17 master scenarios (12 active, five skips). The current manifest selects 23 for PR (18 active, five skips) and 17 for master (12 active, five skips). Nightly/on-demand coverage, including bundles and defendant linking, is outside this baseline.

```sh
yarn test:functional-baseline
```

The baseline check reads the complete source inventory before worker filtering. Default and standard comparison runs reconcile results against it and fail for missing, duplicate, failed, newly skipped or unexpectedly executed journeys. Compare the archived results from opposite modes on the same revision with:

```sh
node bin/functional-baseline.js compare standard-baseline-results.json optimised-baseline-results.json
```

Use [test-pyramid.md](test-pyramid.md) for unit and integration ownership. Keep migration plans, approval records and run-by-run evidence in Jira/PRs.

The baseline check loads declarations through CodeceptJS and Mocha to verify selection without running scenarios, hooks, workers or browsers.

CodeceptJS 4 imports plugins through the native module loader. Keep the `.js` extension on the reporting plugin path in [codecept.conf.js](../codecept.conf.js). The [plugin-loading regression](../src/test/unit/bin/codeceptPluginLoading.test.ts) checks loading and failed, passed/retried and unexecuted reports using Codecept-created scenario identities. It awaits the reporting handlers directly, without starting workers or browsers.

## Case progression comparisons (OCCC-869)

The [scenario inventory](functional-progression.json) records exact file and title, selection tags, skips, owner and decision. Combine each row’s boundary and additional interactions to find its dependencies, endpoints and contract decisions. The 52 journeys include eight DTSCCI-6133 overlaps, eight other existing skips, ten retained journeys and 26 comparison candidates. Another 23 adjacent declarations have explicit exclusions. No candidate has paired execution evidence here.

Run `node bin/functional-progression.js check` to reconcile the inventory with Codecept and the approved PR/master manifest. It checks named operations in declarations, setup hooks and invoked local helpers. Review dynamic calls and new adjacent areas manually.

For one selection, run the same PR revision twice with the same `PROGRESSION_COMPARISON` choice. Use `pr-values:noWiremock` for standard and the default preview for optimised. Leave group, skip and full-deployment labels off. The default choice `off` leaves normal execution unchanged. Each requested comparison clears previous comparison summaries from the report directory before checking the complete PR baseline. A unique report prefix keeps results from earlier runs out of that baseline. Existing nightly and on-demand selectors stay in place.

Keep the preview free of unrelated traffic because fee and postcode lookups have no case identifier. For an optimised comparison the runner records the latest WireMock journal entry before starting the baseline workers. Before running any extra journeys it checks all subsequent requests, even when the workers passed. Unmatched requests, document ownership conflicts, a missing starting entry or an incomplete journal stop the comparison. The summary records the current baseline counts in `baselineWiremock`. Earlier traffic stays in the journal and is excluded from those counts.

Codecept runs each selected identity separately. The runner continues from the same journal entry through the final check. Only successful GETs matching the three known health probes are allowed between journeys. Checks cover claim amounts, service and payment order, issued document references, required mappings and unmatched requests.

For each optimised `evidence` journey, the runner matches the opposing party’s setup document ID to an issued PDF and checks that a separately issued JPEG was attached to the selected case with the correct token. The summary records `setupPdfIssued`, `jpegAttached` and mapping counts. The document IDs stay private. The check does not identify the individual browser field or verify file contents.

The summary records configured dependencies and contract decisions. Mapping names and counts show observed mock traffic. Failures include the stage and a count of unexecuted journeys. A failed Codecept process retains its exit code or signal even if the journal check also fails. Functional assertions cover browser and real business outcomes, including the claim fee shown on both card pages and the receipt. The summary supplies no separate proof of workflow completion, document persistence or payment settlement.

Check `documentOwnershipConflicts` in `wiremock/request-journal.json` for matched attachment requests that returned HTTP 409. This count covers the available journal, which may include earlier runs. A conflict during a comparison journey fails that journey.

Download both `test-results/functional/progression-<selection>-<mode>.json` files from Jenkins. The comparison checks each journey’s expected service request and card payment counts. A hearing retry requires two card visits and allows either reuse of the pending payment or one replacement. For example, run

```sh
node bin/functional-progression.js compare progression-orders-standard.json progression-orders-optimised.json
```

Run the complete mapping harness with `yarn test:wiremock-contracts` on the same revision. Record its result, both runs, durations, provider results, unmatched diagnostics and any original failures in the ticket. A successful pair covers only its named selection. New PR gating needs separate approval and ten consecutive first-attempt Jenkins passes on one revision with retries and original failures visible.

## General Applications, Notice of Change, linking and Query Management

OCCC-870 marks the journeys below with `@thin-full-stack`. They stay in their existing nightly or on-demand selection. They are not added to the PR or master baseline, and the nightly deployment is unchanged. Grouped `pr_ft_*` runs still require `pr-values:noWiremock` or `fullDeployment`, including the skipped case-offline scenario that is also tagged `@ui-noc`.

These journeys still use real CUI, Redis, IDAM and test users, Civil Service, CCD, Camunda, role assignment and data stores. Fees, Payments/GovPay, Docmosis, CDAM and address lookup stay mocked. No journey in this set runs without those real services, so there is no additional host guard rejecting CCD or Camunda. The preview boundary check already rejects real Fees, Payments, Docmosis and deployed CDAM on the default preview. Work Allocation, service bus, XUI and hearing integrations stay off that preview. None of these scenarios call the Work Allocation helper.

The five-working-day scenarios still read the deadline from Civil Service and compare it with the public `www.gov.uk` bank-holiday feed. That feed is an allowed reference, not a mocked business service.

Already delivered on the baseline, and left unchanged:

- `LipvLip Applicant GA creation e2e tests - Dismiss an Order: LipvLip Applicant GA creation e2e tests - Dismiss an Order`
- `Lip v LR e2e Tests: LipVLR - NoC and DefendantLR respond as DefenceAll`
- `QM - LIP - Follow up tests: Claimant and Defendant send message to court and follow up and admin closes query`

Already marked, and still outside the baseline: `Defendant linking through CUI: Defendant links a LiP claim using claim number and security code through CUI`. Its selection remains on-demand `@ui-defendant-linking`.

Retained without a new tag:

- `Defendant linking through CUI: CTSC admin links a defendant to a LiP claim through Manage Case` stays skipped. It needs Manage Case / XUI, which `pr-values:fullDeployment` enables. The skip is not execution evidence.
- The three `@ui-ga-welsh` scenarios stay with DTSCCI-6261.
- The four `Query management - WLU Scenarios` identities stay on-demand and untagged. The preview definition store has Welsh translation disabled, and this change does not turn that flag on.

Newly marked for the optimised preview, without a selection change:

- GA orders that pay the existing £126 without-notice fee, including the defendant GA followed by Notice of Change, and the four GA upload rate-limit scenarios.
- GA creation, with-notice deadline and applicant GA-then-Notice-of-Change scenarios. With-notice fees use the `GAOnNotice` lookup below.
- `LipvLip Applicant GA creation e2e tests - without notice to with notice`, which pays the additional £184 fee.
- The three remaining Lip v LR Notice of Change responses (AdmitAll, PartAdmit, CounterClaim) and the three post-response Notice of Change scenarios. Case online/offline, Camunda `APPLY_NOC_DECISION_DEFENDANT_LIP`, access checks and the notification audit stay real.
- Hearing and non-hearing Query Management, both Notice of Change query scenarios, and the six Apply to Court scenarios. In-process coverage in `qm.integration.test.ts` and the Civil Service query Pact do not replace these browser assertions.

Civil Service asks the fees register for `GET /fees-register/fees/lookup` with `service=general`, `event=general application` and a keyword. `GeneralAppWithoutNotice` still returns £126 (`FEE0442`) for the baseline dismiss-order and create-claim journeys. `GAOnNotice` returns £321 (`FEE0445`). `HACFOOnNotice`, the additional fee for making a without-notice application with notice, returns £184 (`FEE0448`). A with-notice lookup on any other event, and the additional-fee keyword on any other service, stay unmatched. Card payments for £321 and £184 use their own payment references and do not reset the existing £126 payment state.

CUI does not call the fees register. The CUI fee call remains the existing Civil Service Pact for `POST /fees/general-application`, which uses a synthetic amount and does not prove this schedule. The new card amounts extend the existing payment client coverage; they are not a new Pact interaction. A passing stub is not fees-register or GovPay compatibility evidence. CCD, Camunda, Notice of Change / AAC, role assignment and the notification audit are retained real boundaries, so no new consumer contract is added for them.

These tags are the execution boundary. They are not paired standard and optimised run evidence. Those runs must use the same revision and the same explicit scenario list, outside the baseline worker plan, before the journeys are treated as executed on the optimised preview. A green baseline run does not include them. The ten-first-attempt Jenkins bar is not triggered, because no journey was added to the PR selection.

## Maintaining mocks and contracts

Deployed PR preview mappings and synthetic fixtures live in [charts/civil-citizen-ui/wiremock](../charts/civil-citizen-ui/wiremock). Update the production client tests, mappings and fixtures together when a boundary changes. Run:

```sh
yarn wiremock:validate
yarn test:wiremock-contracts
yarn test:pact
```

Mapping validation rejects missing fixtures, conflicting rules and generic catch-alls. Contract checks exercise valid and invalid requests against the complete mapping set. The [Pact interaction inventory](../src/test/contract/interaction-inventory.json) lists covered interactions and provider states; consumer tests live in [src/test/contract/consumers](../src/test/contract/consumers). Provider verification remains necessary: a mocked browser response alone does not prove compatibility.

The preview bootstrap pins WireMock and its state extension. Local runs also require a JDK with `javac`. The small Java extension checks multipart field counts and payment references and assigns document ownership atomically across an attachment batch. Keep one mock instance: payment state is keyed by unique payment reference, so parallel journeys must never reset global state. Payment contract checks interleave twice as many payments as PR workers and verify independent completion. Do not hide unmatched requests with fallback mappings.

## Investigating failures

Start with `test-results/functional/functional-failure-summary.json`, then follow its artefact links to screenshots, traces, Mochawesome and Allure results. Failure classification is advisory; the original test failure remains authoritative even if report publication also fails.

If no reports exist, first inspect the earlier startup error. A plugin import failure can stop execution before any scenario runs; a subsequent `No functional reports found` assertion then describes the missing output, not a second journey failure. Deprecation warnings alone do not establish that cause.

For an opt-in comparison, check `progression-<selection>-<mode>.json` first. The ordinary browser reports cover the prerequisite baseline. A `baseline-journal` failure stops all additional journeys. Check the current run’s `baselineWiremock` counts and the Jenkins error for a missing or incomplete journal. If there is no new comparison summary, check the initial journal read and `baseline-results.json`.

For a failed journey, use its identity, `failureStage`, exit code or signal and mapping counts. Comparison workers discard console output and delete private reports, including browser assertion details. For a `codecept` failure, reproduce that scenario in a private test environment on the same revision and deployment mode. Keep the original failed result when recording a retry.

Optimised runs archive sanitised unmatched requests, near misses and request journals under `test-results/functional/wiremock/`. The archived journal can include previous runs. Use the sanitised artefacts when sharing evidence because raw logs may contain credentials or personal data.
