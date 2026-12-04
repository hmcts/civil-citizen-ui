# cui-journeys

Tests civil-citizen-ui the way a browser uses it: server-rendered pages, a cookie jar, IDAM sign-in and CSRF-protected form posts. It doesn't call the civil-service API directly (that is `draft-claim-store`). CUI calls it for you, so the numbers cover CUI, Redis and civil-service together.

There is no NFR for CUI. The 1x rates below are an assumption. Change `NFR_PER_SECOND` in `suite.js` when a real figure exists.

## What it does

| Stream | Rate at 1x | One iteration |
|---|---|---|
| `public_pages` | 5/s | one public page with no session: eligibility start, eligible, terms and conditions, contact us or privacy policy |
| `dashboard` | 3/s | `GET /dashboard` as a signed-in citizen with no claims |
| `journeys` | 0.45/s | eligibility, language preference, task list, then 9 "Prepare your claim" pages. Each is a GET and a valid POST that must redirect to the next page (claimant details through to claim amount) |
| `sign_ins` | 0.5/s | a full fresh sign-in with an empty cookie jar |
| control | 1/s | `GET /health`, which touches no downstream service |

The key endpoints are `dashboard`, `claimant_details_post` (saves to the draft store) and `sign_in_callback` (CUI's token exchange). Compare each page with `control_health` to see how much of the time is CUI and how much is downstream.

## Data and clean-up

`setup()` checks `/health` and creates IDAM citizens, one per possible virtual user in each stream. `teardown()` deletes them.

CUI has no route to delete a draft claim, so each journey citizen's draft stays in civil-service until it expires. There is at most one per journey citizen, and later journeys by the same citizen reuse it.

## Run it

Use the civil-citizen-ui PR number.

```bash
KUBE_CONTEXT=cft-preview-00-aks performance/run.sh cui-journeys --pr <PR number> --profile smoke
```

You only need `KUBE_CONTEXT` if your current kubectl context is not the preview cluster. Without access, the run still works but has no pod metrics. This suite has no database to watch, so metrics are CUI pod CPU and memory only.

## Settings

Pass these with `--env`.

| Setting | Default | Effect |
|---|---|---|
| `SESSION_REFRESH_MS` | `600000` | how long a virtual user keeps a session before signing in again |
| `NFR_P95_MS` | `1500` | the p95 limit |

## Things to know

- Journey and dashboard users sign in once and keep their cookies between iterations. They sign in again after `SESSION_REFRESH_MS` or when CUI sends them back to login. Those sign-ins use the same `sign_in_*` endpoint names as the sign-in stream, so the sign-in rows include them. The `sessions_started` and `session_lost` counters show how many.
- IDAM's `/o/authorize` returns 406 unless the `Accept` header looks like a browser's. `web.js` sends one.
- The sign-in steps are `sign_in_start`, `sign_in_email_page`, `sign_in_email`, `sign_in_password_page`, `sign_in_password`, then `sign_in_callback`, which must end on a 200 at `/dashboard`. `sign_in_duration` times the whole sequence.
- Smoke runs at 0.05x for about a minute. It checks the flow works, not capacity.
