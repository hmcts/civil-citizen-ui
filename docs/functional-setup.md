# CUI functional setup and coverage

OCCC-872 reviewed [all source declarations](functional-inventory.json) at `4f5da110fc108cbb5787f5c929a4d887bd1f7e3c` against the [PR and master baseline](functional-baseline.json). **Keep the current selections and deployments.** No additional migration was justified. The remaining work was to record which setup effects each journey consumes and cover gaps in claim orchestration, workflow polling and notification lookup.

| Selection | Declared | Active | Existing skips |
| --- | ---: | ---: | ---: |
| Historical PR at `40da630818` | 19 | 14 | 5 |
| Current PR | 23 | 18 | 5 |
| Master at both revisions | 17 | 12 | 5 |
| CUI nightly | 140 | 120 | 20 |
| All 122 files | 213 | 190 | 23 |

The zero residual for DTSCCI-6133 applied only to its selections. Two Breathing Space cases (`569b16f053`), cancellation (`980390c68a`) and judgment buffer (`9fa57e32ea`) account for the PR increase. Master is a subset of PR. Nightly overlaps PR on 17 identities and adds 123. Another 67 are outside these three selectors. Counts describe declarations. Skips, conditional returns and empty bodies give no execution evidence.

## Reading the inventory

- Each `scenarios` entry uses the file and normalised full title together. `tags` includes inherited tags. The PR, master and nightly commands match the corresponding `@civil-citizen-` prefix. Other tags allow group or direct selection. Use file or title for untagged cases. Group grep for `@ui-ga` also finds Welsh GA. The one `@crossbrowser` declaration falls outside [Sauce discovery](../src/test/functionalTests/saucelabs.conf.js).
- `setup` indexes the relevant hooks, prerequisites and helper calls. Follow `services` and `boundary` for retained dependencies, the reason and overlapping tests. `owner` names the delivery or review ticket. `evidence` points to source history. OCCC-872 owns the two Breathing Space reviews because the commit does not identify a delivery ticket. The 52 possible OCCC-869 overlaps are provisional and confer no delivery credit.
- The 23 baseline and three existing local declarations are marked `delivered` for selection only. Each of the other 187 has a `retain-real` decision, including cases that share setup or currently skip. Of the 65 thin tags, 18 are active PR cases, 45 came from OCCC-870 and two more from DTSCCI-5974. Keep Welsh GA with DTSCCI-6261 pending separate evidence.
- The `preview` service profile describes dependencies when a thin-tagged journey runs on optimised preview. The pipeline determines the actual deployment. The 47 thin-tagged declarations outside PR retain their nightly or on-demand selection, including any standard deployment requirements.
- DTSCCI-6134 made optimised preview the default. [Deployment selection](functional-tests.md#optimised-pr-preview) still requires real CUI, Civil Service, CCD, Camunda, identity, access and stores. Only Fees, Payments/GovPay, Docmosis, CDAM and CUI address lookup are mocked in that comparison. Grouped PR runs require `pr-values:noWiremock` or `pr-values:fullDeployment`. Master and nightly retain their deployments.

## Setup decisions

| Calls in [steps.js](../src/test/functionalTests/specClaimHelpers/api/steps.js) and [testingSupport.js](../src/test/functionalTests/specClaimHelpers/api/testingSupport.js) | Retain in functional execution | Deterministic supplementary coverage |
| --- | --- | --- |
| User creation, login, S2S lease, role assignment and removal | Keep the actor and real access changes. Manual PIN linking must begin unassigned. The smoke dashboard also needs draft and case reads. | Synthetic users and tokens in [service authentication tests](../src/test/unit/functionalTests/serviceAuthentication.test.js) and existing access Pacts. |
| `createSpecifiedClaim`, CCD token, page validation, submission and payment callback | Keep the issued ID, state, workflow waits and assignment. The callback does not prove settlement. | [Claim orchestration tests](../src/test/unit/functionalTests/claimOrchestration.test.js) check merged pages, refreshed tokens, validation failure, callback completion before the next wait, failure handling and manual PIN linking prerequisites. |
| `createLiPClaim`, submitted-date update, issuance, defence and claimant intention | Keep the returned ID, role switches, processing and independent CCD read. The update authenticates the applicant solicitor even when ambient tokens are for the system user. | The same tests distinguish user IDs from access tokens and check both company tracks, backdating, citizen restoration, unassigned issuance for linking, intention, wrong state and invalid mediation date rejection. |
| Business process and notification reads | Observe the live case and audit, including the unknown-case absence check. Patterns 2, 3, 11 and 12 can reuse the creation email. Only Pattern 10 excludes its ID. | [Testing support tests](../src/test/unit/functionalTests/testingSupport.test.js) use fake time, incidents, filtered records, stale mail, timeouts and failed absence reads. |
| GA, query, NoC, scheduling, hearing and bundle setup | Keep the resulting party access, case history, dates, triggers and document references. Verify persistence, translation, stitching or Work Allocation with real services when required. | Reuse the [GA](../src/test/unit/functionalTests/generalApplicationWorkflow.test.js) and [query](../src/test/unit/functionalTests/queryWorkflow.test.js) tests and route coverage listed per boundary. Static bytes or dates only exercise inputs and presentation. |

Existing gaps remain visible. A specified claim's first wait can target a null ID. Workflow errors without process data can appear complete. Role cleanup can register duplicate IDs. Six negative GA deadline helpers only log the value, and the positive checks can return without a date. WLU language fixtures do not establish translation. Changing these helpers or assertions needs separate scope.

## Mocked interactions and verification

Follow `mocks` for direct calls, `browserMocks` for card pages and `possibleMocks` for conditional or indirect dependencies. Each key links to `interactions` with the method, path and [mapping](../charts/civil-citizen-ui/wiremock/mappings), then to `contracts` for the coverage and decision. These are source relationships. Actual downstream calls need sanitised request evidence.

Civil Service interactions require the recorded client tests and [Pact](../src/test/contract/interaction-inventory.json) provider verification. Read-only postcode lookup uses focused client and schema checks. Downstream fee, payment and document changes require evidence from their own consumers and providers. The IG6/MK5 address, £455/£115 claim payment and £16/£120 variation discrepancies remain unresolved. Keep the assets and review any change together with its consumers and contract decision.

The three existing local journeys use a configuration intended for loopback CUI, WireMock and in-memory stores. They are outside the migration scope. No journey is certified here as independent of real business services. Such a claim requires a host allowlist enforced during execution and evidence for each journey.

Run `node bin/functional-baseline.js inventory` to compare source identities, file order, selectors and skips and verify PR/master parity. The command rejects extra matches from longer PR or master tags. Run `node bin/validate-wiremock-mappings.js` for the assets. Review the setup and contract decisions manually. In an execution environment use the [complete mapping harness](../bin/test-wiremock-contracts.sh) and [parallel payment checks](../bin/test-parallel-payment-contracts.js) for valid and invalid requests, ordering and replay. Never reset shared state during parallel runs.

No live, provider or Jenkins outcome is claimed. Future migrations require green standard and mocked runs on one revision, identical identities and selected, passed, failed and skipped totals, durations, dependency changes, contract evidence and sanitised unmatched diagnostics. PR gating requires ten consecutive first-attempt Jenkins passes on that revision with original failures and retries visible. Developer review is required. This work preserves functional expectations and requires no QA-person journey.
