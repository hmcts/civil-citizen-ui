# draft-claim-store

Tests the civil-service draft claims API (`/dashboard/draft-claims`) and its CMC database, for epic DTSCCI-5547. Citizen UI calls this API on every claim page when the `cui-draft-claim-database` toggle is on. The suite calls it directly, so you don't need a Citizen UI preview.

## What it does

The 1x rates come from the release impact assessment: 20 reads/s and 4 writes/s, plus 30%.

| Stream | Rate at 1x | One iteration |
|---|---|---|
| `page_reads` | 24/s | `GET /active` |
| `page_saves` | 3.8/s | `PUT /{id}` with a full claim payload |
| `journeys` | 0.1/s | create a draft, then 10 times (read, save, read back and compare), link to a case, read by case, payment retention, delete |
| control | 1/s | `GET /testing-support/feature-toggle/cui-draft-claim-database`, which skips the database |
| clean-up job | once, at about 45% of the run | `GET /testing-support/run-scheduler/ExpiredDraftStore` |

On top of the usual thresholds:

- the page cycle (read, save, read back) must be under the NFR at p95
- data integrity failures must be zero. That means a value that saved without error but read back different.

## Data and clean-up

`setup()` creates citizens in IDAM, each with a draft. `teardown()` deletes those drafts and then the IDAM users.

With `--env SEED_EXPIRED=<n>`, `hooks.sh` first inserts `n` expired rows into `dbs.draft_store` for users named `perf-expired-<run id>-<n>`. The clean-up job should remove them. After the run the hook counts how many are left and shows it in the report's Suite checks panel. This only works on a preview, because it needs `kubectl exec` into the Postgres pod.

## Run it

Use the civil-service PR number.

```bash
performance/run.sh draft-claim-store --pr <civil-service PR> --profile smoke
performance/run.sh draft-claim-store --pr <civil-service PR> --profile nfr --label before-change --env SEED_EXPIRED=2000
performance/run.sh draft-claim-store --pr <civil-service PR> --profile nfr --label after-change --env SEED_EXPIRED=2000
node performance/tools/compare.js test-results/performance/<before folder> test-results/performance/<after folder>
```

Server metrics come from `civil-service-pr-<PR>-postgresql-0` (database `cmc`) and the civil-service pod.

## Settings

Pass these with `--env`.

| Setting | Default | Effect |
|---|---|---|
| `SEED_EXPIRED` | `0` | expired drafts to insert before the run (preview only) |
| `PAYLOAD` | `standard` | `large` makes the timeline, evidence and amount rows bigger |
| `PAGES_PER_JOURNEY` | `10` | pages saved in each journey |
| `READ_POOL` | `25` | citizens with a draft, shared by the read and save streams |
| `CLEANUP_JOB` | `true` | set to `false` to skip the clean-up job |

## Things to know

- The control call and the clean-up job use the solicitor user (`SOLICITOR_USER`, signed in with `DEFAULT_PASSWORD`).
- The clean-up job call accepts 404, so on an environment without the scheduler endpoint the run still passes. The report shows the job as "not available".
- The test payload is in `data/draft-claim-payload.json`.
