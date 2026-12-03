# Suite template

Copy this folder to `suites/<your-epic>`. The folder name is what you pass to `run.sh`.

```bash
cp -r performance/suites/_template performance/suites/<your-epic>
```

## What to change

1. `suite.conf`
   - `SERVICE`: the preview host prefix, such as `civil-service` or `civil-citizen-ui`. `--pr` uses it to build the URL.
   - `SERVICE_POD_KIND`: `java` or `nodejs`, used to find the pod for server metrics.
   - `DB_NAME`: the Postgres database to watch. Leave it empty if there isn't one.
   - `DB_POD_SUFFIX` and `DB_CONTAINER` only matter if your database pod is named differently.
2. `META` in `suite.js`: title, endpoint names, key endpoints (the headline p95s), and an optional control call, events and highlights. Say where the NFR comes from in `nfrSource`.
3. `NFR_PER_SECOND` and `streams`: one stream per kind of traffic, with its rate at 1x.
4. The stream functions: replace the example `GET /health` call with your own API calls. Use `call()` from `core/http.js` and give every call an `endpoint` name and the statuses you expect. Every endpoint name must also be in the `ENDPOINTS` list.
5. `setup` and `teardown`: create what the traffic needs (citizens come from `core/idam.js`) and delete everything you created, including the IDAM users.

## Optional hooks

Add `hooks.sh` next to `suite.js` if you need to prepare data or check something outside k6. Define `suite_before_run` and `suite_after_run`. A non-zero return from `suite_before_run` stops the run. Inside them you can use:

- `db_sql "<sql>"` to run SQL against the preview database
- `add_result "<label>" "<value>"` to add a line to the report's Suite checks panel
- `$ENV_KIND`, `$PR` and any `--env` settings. Only write test data when `ENV_KIND` is `preview`.

See `suites/draft-claim-store/hooks.sh` for an example.

## Try it

Run the smoke profile on a preview first:

```bash
performance/run.sh <your-epic> --pr <PR number>
```

More on profiles, targets and reports is in `performance/README.md`.
