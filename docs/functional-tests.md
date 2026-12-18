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
| Local mocked claim and response journeys | `yarn test:mocked-functional` (requires Java and `yarn playwright install chromium`) |

The local mocked runner starts CUI, WireMock and in-memory session/draft stores. Logs go to `${TMPDIR:-/tmp}/civil-citizen-ui-mocked-functional`. These journeys run separately from the PR baseline. The configuration alone cannot establish isolation from real services.

## Optimised PR preview

Both modes run the same baseline journeys and assertions. The optimised plan allocates one worker per baseline file (21 for PRs and 16 for master). Standard runs use 13 workers. PR previews use optimised execution by default. `pr-values:noWiremock` restores the previous standard deployment and complete baseline selection; it does not enable extra Work Allocation or messaging services. Both modes run the complete baseline again on reruns. Master and nightly deployment remain unchanged.

| Real boundaries | Mocked boundaries |
| --- | --- |
| CUI, Redis, Civil Service, CCD, Camunda, identity/authentication, access/role assignment and required data stores | Fees, Payments/GovPay, Docmosis, CDAM and CUI address lookup |

Real services supply persisted case/workflow state, notifications and access changes. Mock payments and documents do not prove provider settlement, PDF content or inbox delivery. Shared reference services and the Civil Service notification audit remain in use. XUI, the CCD browser gateway, EM stitching, EM CCD orchestration and deployed CDAM are disabled in the default preview. `pr-values:fullDeployment` also restores standard dependencies and enables its additional Work Allocation, messaging and hearing integrations. Grouped runs require a standard deployment and fail early without its label; the default never silently filters requested groups.

## Baseline and coverage checks

The [baseline](functional-baseline.json) grew from 19 to 23 PR scenarios (18 active, five skipped). Master remains at 17 (12 active, five skipped). The [scenario inventory](functional-inventory.json) also covers nightly, on-demand and local journeys.

Welsh, general-application Welsh, intermediate-track and multi-track journeys outside that baseline are marked `@thin-full-stack` and keep their existing nightly or unselected greps. They are not part of the PR or master selection. They can run on the optimised preview and still require real Civil Service, CCD, Camunda, identity and data stores. The synthetic card page carries the English and Welsh payment labels the general-application journeys wait for; payment initiation stays covered by the existing consumer contracts, and the card page is not GovPay compatibility evidence. Address lookup, Docmosis and CDAM stay mocked and are unused by these browser steps unless an unmatched request says otherwise. The commented caseworker translation upload is not a scenario. It needs Work Allocation, which this preview does not run. The claimant English-document Welsh scenario already in the baseline is unchanged.

```sh
yarn test:functional-baseline
node bin/functional-baseline.js inventory
```

Both checks load CodeceptJS declarations before worker filtering without running scenarios. The inventory command also compares identities, tags, skips and order within each file. Review changes to setup, service dependencies and contract coverage manually.

Default and standard comparison runs fail for missing, duplicate, failed, newly skipped or unexpectedly executed journeys. Use the following command to compare archived results from the same revision.

```sh
node bin/functional-baseline.js compare standard-baseline-results.json optimised-baseline-results.json
```

Use [test-pyramid.md](test-pyramid.md) for unit and integration ownership. Keep migration plans, approval records and run-by-run evidence in Jira/PRs.

CodeceptJS 4 imports plugins through the native module loader. Keep the `.js` extension on the reporting plugin path in [codecept.conf.js](../codecept.conf.js). The [plugin-loading regression](../src/test/unit/bin/codeceptPluginLoading.test.ts) checks loading and failed, passed/retried and unexecuted reports using Codecept-created scenario identities. It awaits the reporting handlers directly, without starting workers or browsers.

### Setup dependencies

Each journey keeps its existing deployment. The inventory's `preview` profile describes optimised preview where used. The pipeline selects the deployment independently of `@thin-full-stack`. `mocks` lists direct CUI calls, `browserMocks` lists browser interactions and `possibleMocks` covers conditional or indirect calls.

| Setup calls | What the functional journey needs | What fixtures can check |
| --- | --- | --- |
| `createSpecifiedClaim` | CCD validation and issuance, Camunda processing around the payment callback and role assignment where required. | [Claim orchestration tests](../src/test/unit/functionalTests/claimOrchestration.test.js) check page merging, token refresh, callback order and failure handling. |
| `createLiPClaim`, defence and claimant intention | Civil Service and CCD persist the case, party access and final state. PIN linking requires an unassigned defendant. | Synthetic users and responses check actor changes, backdating, event payloads and assignment decisions. |
| Workflow waits and notification searches | Camunda must progress the case and the Civil Service audit must supply the observed records. | [Polling tests](../src/test/unit/functionalTests/testingSupport.test.js) use controlled time and responses to check retries, incidents, filtering and absence. |

The first workflow wait in `createSpecifiedClaim` can receive a null case ID. Missing workflow data can appear complete. Cleanup can register a case twice, and recipient-only searches can return the original claim email.

## General Applications, Notice of Change, linking and Query Management

OCCC-870 marks the journeys below with `@thin-full-stack`. They stay in their existing nightly or on-demand selection. They are not added to the PR or master baseline, and the nightly deployment is unchanged. Grouped `pr_ft_*` runs still require `pr-values:noWiremock` or `fullDeployment`, including the skipped case-offline scenario that is also tagged `@ui-noc`.

These journeys need the real services listed under [Optimised PR preview](#optimised-pr-preview). The preview boundary check rejects real Fees, Payments, Docmosis and deployed CDAM. Work Allocation, service bus, XUI and hearing integrations stay off that preview. None of these scenarios call the Work Allocation helper.

The five-working-day scenarios read the GA deadline from CCD. Seven positive cases use the GOV.UK bank-holiday calendar if CCD returns a deadline. Six negative cases only log the deadline.

Already delivered on the baseline, and left unchanged:

- `LipvLip Applicant GA creation e2e tests - Dismiss an Order: LipvLip Applicant GA creation e2e tests - Dismiss an Order`
- `Lip v LR e2e Tests: LipVLR - NoC and DefendantLR respond as DefenceAll`
- `QM - LIP - Follow up tests: Claimant and Defendant send message to court and follow up and admin closes query`

Already marked, and still outside the baseline: `Defendant linking through CUI: Defendant links a LiP claim using claim number and security code through CUI`. Its selection remains on-demand `@ui-defendant-linking`.

Retained without a new tag:

- `Defendant linking through CUI: CTSC admin links a defendant to a LiP claim through Manage Case` stays skipped. It needs Manage Case / XUI, which `pr-values:fullDeployment` enables. The skip is not execution evidence.
- The three `@ui-ga-welsh` scenarios stay with DTSCCI-6261.
- The four `Query management - WLU Scenarios` retain `@ui-qm` for on-demand selection. Preview has Welsh translation disabled.

OCCC-870 added the thin tag without changing selection.

- GA orders and the applicant's consent application followed by Notice of Change use the £126 fee. The four upload rate-limit scenarios use a draft GA.
- GA creation, with-notice deadlines and the defendant's with-notice application followed by Notice of Change. With-notice fees use the £321 `GAOnNotice` lookup.
- `LipvLip Applicant GA creation e2e tests - without notice to with notice`, which pays the additional £184 fee.
- The three remaining Lip v LR Notice of Change responses (AdmitAll, PartAdmit, CounterClaim) and the three post-response Notice of Change scenarios. Case online/offline, Camunda `APPLY_NOC_DECISION_DEFENDANT_LIP`, access checks and the notification audit stay real.
- Hearing and non-hearing Query Management, both Notice of Change query scenarios, and the six Apply to Court scenarios. In-process coverage in `qm.integration.test.ts` and the Civil Service query Pact do not replace these browser assertions.

Civil Service asks the fees register for `GET /fees-register/fees/lookup` with `service=general`, `event=general application` and a keyword. `GeneralAppWithoutNotice` still returns £126 (`FEE0442`) for the baseline dismiss-order and create-claim journeys. `GAOnNotice` returns £321 (`FEE0445`). `HACFOOnNotice`, the additional fee for making a without-notice application with notice, returns £184 (`FEE0448`). The issue-fee rule can also match `event=issue&keyword=GAOnNotice`. Card payments for £321 and £184 use their own payment references and do not reset the existing £126 payment state.

CUI does not call the fees register. The CUI fee call remains the existing Civil Service Pact for `POST /fees/general-application`, which uses a synthetic amount and does not prove this schedule. The new card amounts extend the existing payment client coverage; they are not a new Pact interaction. A passing stub is not fees-register or GovPay compatibility evidence. CCD, Camunda, Notice of Change / AAC, role assignment and the notification audit are retained real boundaries, so no new consumer contract is added for them.

A green baseline run gives no execution evidence for these additional journeys. Compare standard and optimised runs on the same revision with the same explicit scenario list outside the baseline worker plan.

## Maintaining mocks and contracts

Deployed PR preview mappings and synthetic fixtures live in [charts/civil-citizen-ui/wiremock](../charts/civil-citizen-ui/wiremock). Update the production client tests, mappings and fixtures together when a boundary changes. Run:

```sh
yarn wiremock:validate
yarn test:wiremock-contracts
yarn test:pact
```

Mapping validation rejects missing fixtures, conflicting rules and generic catch-alls. Contract checks exercise valid and invalid requests against the complete mapping set. The [Pact interaction inventory](../src/test/contract/interaction-inventory.json) lists covered interactions and provider states; consumer tests live in [src/test/contract/consumers](../src/test/contract/consumers). Provider verification remains necessary: a mocked browser response alone does not prove compatibility.

WireMock and its state extension are pinned by the preview bootstrap. Keep one mock instance: payment state is keyed by unique payment reference, so parallel journeys must never reset global state. Payment contract checks interleave twice as many payments as PR workers and verify independent completion. Do not hide unmatched requests with fallback mappings.

## Investigating failures

Start with `test-results/functional/functional-failure-summary.json`, then follow its artefact links to screenshots, traces, Mochawesome and Allure results. Failure classification is advisory; the original test failure remains authoritative even if report publication also fails.

If no reports exist, first inspect the earlier startup error. A plugin import failure can stop execution before any scenario runs; a subsequent `No functional reports found` assertion then describes the missing output, not a second journey failure. Deprecation warnings alone do not establish that cause.

Optimised runs archive sanitised WireMock diagnostics under `test-results/functional/wiremock/`. Check unmatched requests for the current run. A shared preview journal can include earlier attempts, and CodeceptJS can log a helper error without failing the run. Keep raw logs private.
