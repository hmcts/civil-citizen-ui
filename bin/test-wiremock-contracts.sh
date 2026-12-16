#!/usr/bin/env bash

set -euo pipefail

readonly root='charts/civil-citizen-ui/wiremock'
readonly requested_port="${WIREMOCK_CONTRACT_PORT:-0}"
work_dir=$(mktemp -d)
readonly work_dir
readonly log_file="${work_dir}/wiremock.log"
wiremock_pid=''

cleanup() {
  if [ -n "$wiremock_pid" ]; then
    kill "$wiremock_pid" 2>/dev/null || true
    wait "$wiremock_pid" 2>/dev/null || true
  fi
  rm -f "$log_file"
  rmdir "${work_dir}"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

./bin/start-preview-wiremock.sh --root-dir "${root}" --bind-address 127.0.0.1 --port "${requested_port}" >"${log_file}" 2>&1 &
wiremock_pid=$!
for _ in $(seq 1 320); do
  # Only contact a port reported by this process after a successful bind.
  port=$(awk '$1 == "port:" && $2 ~ /^[1-9][0-9]*$/ {print $2; exit}' "${log_file}")
  [ -n "${port}" ] && break
  kill -0 "${wiremock_pid}" 2>/dev/null || { cat "${log_file}" >&2; exit 1; }
  sleep 1
done
if [ -z "${port}" ]; then cat "${log_file}" >&2; exit 1; fi
readonly url="http://127.0.0.1:${port}"
curl --connect-timeout 5 --max-time 15 --fail --silent "${url}/__admin/mappings" >/dev/null

assert_status() {
  local expected="$1" method="$2" endpoint="$3" body="${4:-}" actual probe
  probe=$(node -p "require('node:crypto').randomUUID()")
  actual=$(curl --connect-timeout 5 --max-time 15 --silent --output /dev/null --write-out '%{http_code}' --request "${method}" \
    --header "X-CUI-Probe: $probe" --header 'Content-Type: application/json' ${body:+--data "$body"} "${url}${endpoint}")
  if [[ "$expected" == 404 ]]; then
    curl --fail --silent --max-time 15 "$url/__admin/requests?limit=1" | node -e '
      const {requests: [event]} = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
      const assert = require("node:assert/strict");
      assert.equal(Object.entries(event.request.headers).find(([name]) => name.toLowerCase() === "x-cui-probe")?.[1], process.argv[1]);
      assert.equal(event.wasMatched, false);
    ' "$probe"
  fi
  if [ "${actual}" != "${expected}" ]; then
    echo "Expected ${method} ${endpoint} to return ${expected}, got ${actual}" >&2
    exit 1
  fi
}

assert_status 200 POST '/dashboard/scenarios/Scenario.AAA6.ClaimIssue.ClaimSubmit.Required/test-user' '{"params":{}}'
assert_status 200 POST '/fees/claim/total-amount' '{"totalClaimAmount":1385}'
assert_status 200 GET '/fees/claim/1385'
assert_status 200 GET '/fees/hearing/1385'
assert_status 200 GET '/fees-register/fees/lookup?service=other&jurisdiction1=civil&jurisdiction2=civil&channel=default&event=miscellaneous&keyword=AppnToVaryOrSuspend'
cos_fee_response=$(curl --connect-timeout 5 --max-time 15 --fail --silent "${url}/fees-register/fees/lookup?service=other&jurisdiction1=civil&jurisdiction2=civil&channel=default&event=miscellaneous&keyword=CoS")
node -e 'const assert = require("node:assert/strict"); const fee = JSON.parse(process.argv[1]); assert.deepEqual(fee, {code: "FEE0459", description: "Issue of a certificate of satisfaction", fee_amount: 19, version: 4});' "${cos_fee_response}"
assert_status 404 GET '/fees-register/fees/lookup?service=other&jurisdiction1=civil&jurisdiction2=civil&channel=default&event=general%20application&keyword=CoS'
assert_status 200 POST '/cases/draft/citizen/test-user/event' '{"event":"CREATE_LIP_CLAIM","caseDataUpdate":{}}'
assert_status 200 GET '/cases/1111222233334444/userCaseRoles'
assert_status 200 GET '/cases/1111222233334444'
node bin/test-parallel-payment-contracts.js "$url"
node bin/test-progression-contracts.js "$url"

# Significant match rules must leave incorrect requests unmatched.
assert_status 404 POST '/dashboard/scenarios/Scenario.WRONG/test-user' '{"params":{}}'
assert_status 404 POST '/fees/claim/total-amount' '{"amount":1385}'
assert_status 404 GET '/fees-register/fees/lookup?service=other&jurisdiction1=civil&jurisdiction2=civil&channel=default&event=miscellaneous&keyword=WrongKeyword'
assert_status 404 POST '/cases/draft/citizen/test-user/event' '{"event":"WRONG_EVENT","caseDataUpdate":{}}'

echo 'WireMock complete-set startup and positive/negative contract checks passed.'
