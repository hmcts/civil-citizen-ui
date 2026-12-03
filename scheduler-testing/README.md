# Scheduler testing on a PR preview

This folder lets you test a civil-service scheduler or a date rule on a PR preview. You set exact dates on a case, optionally swap the bank holiday calendar for a fake one, trigger the scheduler by hand, and read what it decided. We built it for DTSCCI-7209, where the JudgementBuffer scheduler entered default judgments a day early because it counted hours, not working days.

## Before you start

- On the VPN, with `kubectl` using the preview cluster. The script uses context `cft-preview-00-aks` and namespace `civil`. Change the context with `KUBE_CONTEXT`.
- A civil-citizen-ui PR preview with the `fullDeployment` label, so civil-service runs as `civil-citizen-ui-pr-<N>-civil-service`.
- The functional test env vars (IDAM and test user passwords) in your shell. `run` and the specs need them. They are never printed.
- Node, the version the repo uses (`.nvmrc`).

The script only works on PR previews. It refuses AAT and prod contexts, and it prints every `kubectl` change before it runs.

## The recipe

1. Seed cases with exact dates. Get a case into the state the scheduler reads (for JudgementBuffer, `JUDGMENT_REQUESTED`), then set the date field with `setCaseFields` from `src/test/functionalTests/specClaimHelpers/api/schedulerTestKit.js`. For example `joDJCreatedDate: londonDateTime(daysAgo(10))`.
2. Optional: use a fake calendar.
   ```
   scheduler-testing/scheduler.sh stub up
   scheduler-testing/scheduler.sh calendar use example-wed-holiday --pr 1234
   scheduler-testing/scheduler.sh calendar show --pr 1234
   ```
3. Run the scheduler.
   ```
   scheduler-testing/scheduler.sh run JudgementBuffer --pr 1234
   ```
4. Check the cut-off and the case. The log line to look for is `Call to JudgementBufferExpiredQueryProvider query with runDate X, cutoffDate Y, joDJCreatedDate before Z`. The summary lines show `totalCases` and `failedCases`.
   ```
   scheduler-testing/scheduler.sh logs --pr 1234 --since 15m
   scheduler-testing/scheduler.sh logs --pr 1234 --grep "cutoffDate"
   ```
   Then read the case state with `getCase` or `waitForCase` in the helper, or look in ExUI.
5. Reset the calendar.
   ```
   scheduler-testing/scheduler.sh calendar reset --pr 1234
   ```

## Rules we learned the hard way

- Dates are Europe/London wall-clock time, written as ISO local with no offset, for example `2026-12-01T14:30:00`. `londonDateTime()` does this for you.
- No fractional seconds. CCD truncates them, so you read back something different from what you set.
- You cannot clear a field to null through testing support. Set a value, or use a fresh case.
- Setting the calendar restarts civil-service. That is how it reloads the cached holidays. Wait for the rollout before you run the scheduler.
- Always run `calendar reset` before the 02:00 nightly run. Nightly tests on a fake calendar will give wrong results.
- Delete the stub when you finish (`stub down`).
- Set the date straight after the case reaches the state. At that point `joDJCreatedDate` is "now", so the real value is only what you set.
- If `run` returns before the work is done, the scheduler is still running. Check the log for the summary lines, or use `waitForCase` with `retriggerScheduler`.

## Add a calendar profile

Edit `bank-holidays-stub/profiles.json`. Each key is a profile name (lower case, numbers, dashes). The value is a list of extra England and Wales holiday dates, `YYYY-MM-DD`.

```
"my-profile": ["2026-12-02", "2026-12-03"]
```

Then run `scheduler.sh stub up` again. It rebuilds `mappings.json` from the live gov.uk calendar, replaces the ConfigMap and restarts the stub. If you are offline, save https://www.gov.uk/bank-holidays.json and run `node bank-holidays-stub/build-mappings.js --from <file>` first. `mappings.json` is generated, so do not commit it.

The profile `real` has no extra dates. It is the real calendar served from the stub, useful as a control.

## Run the example spec

`src/test/functionalTests/tests/api_tests/scheduler-kit/judgment_buffer_cutoff_example.js` is tagged `@scheduler-kit-example`. No CI script uses that tag, so it only runs when you ask for it. It needs a LiP v LiP case already in `JUDGMENT_REQUESTED` (see `tests/ui_tests/judgment-buffer/LipvLip_UI_DJ_buffer_tests.js` for how to seed one). Use a different case for each scenario, because the first one issues its case.

```
CIVIL_SERVICE_URL=https://civil-citizen-ui-pr-1234-civil-service.preview.platform.hmcts.net \
CASE_ID=<16 digit case id> \
FUNCTIONAL=true npx codeceptjs run --grep @scheduler-kit-example --verbose
```

Copy the file and change the field, the scheduler name and the assertion for your own rule.

## Clean up

```
scheduler-testing/scheduler.sh calendar reset --pr 1234
scheduler-testing/scheduler.sh stub down
```

Check with `calendar show --pr 1234`. It should say the real calendar is in use.
