# cui-case-journeys

The second CUI suite. It covers what `cui-journeys` doesn't: the rest of the claim, and signed-in citizens working on issued cases. It uses the same browser-style sign-in and form posts (`web.js` and the first 9 claim pages come from `cui-journeys`). The numbers cover CUI, Redis, civil-service, CCD and IDAM together.

There is no NFR for CUI. The 1x rates are an assumption (`NFR_PER_SECOND` in `suite.js`).

## What it does

| Stream | Rate at 1x | One iteration |
|---|---|---|
| `claim_submit` | 0.05/s | a claimant takes a claim from the language page to the fee page: the 9 pages from `cui-journeys`, then interest, help with fees, total, reason, timeline, evidence, resolving the dispute, completing the claim, check your answers, submit, confirmation, fee page |
| `claimant_case_dashboard` | 1/s | the claimant of a seeded case opens the case dashboard and the defendant information page |
| `defendant_case_dashboard` | 1/s | the defendant of a seeded case opens the case dashboard and the claimant information page |
| `defendant_response` | 0.2/s | the defendant walks the response pages for a seeded case, as far as the defence text. It never submits, so the case can be reused |
| control | 1/s | `GET /health` |

The claim stops at `/claim/{id}/fee`, which must load. Posting that page would start a GOV.UK Pay payment that is never paid, so it is off by default. `--env PAYMENT_REDIRECT=true` turns it on and checks the redirect goes to `payments.service.gov.uk`. No card details are ever entered.

## Data and clean-up

Before k6 starts, `hooks.sh` seeds the cases with `seed.js`, unless `data/cases.json` already exists. Seeding 10 cases takes about a minute. It creates pairs of IDAM citizens and one issued LiP v LiP small claim for each, then assigns the defendant. The file holds emails and case ids, no passwords, and git ignores it.

- The pool is reused between runs. To target a different preview, delete `data/cases.json` first.
- Without `data/cases.json` the three case streams are left out, and only `claim_submit` and the control call run.
- `teardown()` deletes the claimant citizens it created. The seeded citizens stay. Remove them when you've finished:

```bash
node performance/suites/cui-case-journeys/seed.js cleanup
```

- Some data can't be removed. CCD cases can't be deleted, so every submitted claim stays on the preview in pending payment, along with the claimants' drafts and the seeded cases.

## Run it

Use the civil-citizen-ui PR number. This suite only runs on a preview.

```bash
KUBE_CONTEXT=cft-preview-00-aks performance/run.sh cui-case-journeys --pr <PR number> --profile smoke --env PROBE_JOURNEY=true
```

The hook builds the civil-service URL as `https://civil-citizen-ui-pr-<PR>-civil-service.preview.platform.hmcts.net`. If your preview uses another civil-service, pass `--env CIVIL_SERVICE_URL_OVERRIDE=<url>`.

## Settings

Pass these with `--env`.

| Setting | Default | Effect |
|---|---|---|
| `SEED_CASES` | `10` | cases to seed when there is no `data/cases.json` |
| `SESSION_REFRESH_MS` | `600000` | how long a virtual user keeps a session |
| `NFR_P95_MS` | `1500` | the p95 limit |
| `PAYMENT_REDIRECT` | off | follow the fee page into GOV.UK Pay |
| `PROBE_JOURNEY` | off | print each redirect, useful when a page fails |

## Things to know

- The main `/dashboard` can answer 500 for any citizen who owns a claim when CCD's case search is broken (on one preview Elasticsearch had no indices). The session still starts and the case pages work, so sign-in accepts a 500 on that landing page and counts it in `dashboard_home_500`. On a healthy environment that counter is 0.
- Each virtual user keeps one seeded case, so up to 10 users share a few cases. The defendant's draft response in Redis is overwritten on each walk.
- At 1x, `claim_submit` creates about 15 claims in a 5.5 minute run, and about 130 in a stress run.
- `data/cases-cleaned-*.json` is not read by the suite.
