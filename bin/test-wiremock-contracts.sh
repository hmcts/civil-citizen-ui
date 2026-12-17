#!/usr/bin/env bash

set -euo pipefail

readonly root='charts/civil-citizen-ui/wiremock'
readonly port="${WIREMOCK_CONTRACT_PORT:-1121}"
readonly url="http://127.0.0.1:${port}"
readonly log_file="$(mktemp /tmp/cui-wiremock-contract.XXXXXX.log)"
wiremock_pid=''

cleanup() {
  if [ -n "${wiremock_pid}" ]; then kill "${wiremock_pid}" 2>/dev/null || true; fi
  rm -f "${log_file}"
}
trap cleanup EXIT INT TERM

./bin/start-preview-wiremock.sh --root-dir "${root}" --port "${port}" >"${log_file}" 2>&1 &
wiremock_pid=$!
for _ in $(seq 1 60); do
  curl --fail --silent "${url}/__admin/mappings" >/dev/null 2>&1 && break
  kill -0 "${wiremock_pid}" 2>/dev/null || { cat "${log_file}" >&2; exit 1; }
  sleep 1
done
curl --fail --silent "${url}/__admin/mappings" >/dev/null

assert_status() {
  local expected="$1" method="$2" endpoint="$3" body="${4:-}" actual
  actual=$(curl --silent --output /dev/null --write-out '%{http_code}' --request "${method}" \
    --header 'Content-Type: application/json' ${body:+--data "$body"} "${url}${endpoint}")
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
cos_fee_response=$(curl --fail --silent "${url}/fees-register/fees/lookup?service=other&jurisdiction1=civil&jurisdiction2=civil&channel=default&event=miscellaneous&keyword=CoS")
node -e 'const assert = require("node:assert/strict"); const fee = JSON.parse(process.argv[1]); assert.deepEqual(fee, {code: "FEE0459", description: "Issue of a certificate of satisfaction", fee_amount: 19, version: 4});' "${cos_fee_response}"
assert_status 404 GET '/fees-register/fees/lookup?service=other&jurisdiction1=civil&jurisdiction2=civil&channel=default&event=general%20application&keyword=CoS'
ga_fee_query() {
  curl --fail --silent --get "${url}/fees-register/fees/lookup" \
    --data-urlencode 'service=general' \
    --data-urlencode 'jurisdiction1=civil' \
    --data-urlencode 'jurisdiction2=civil' \
    --data-urlencode 'channel=default' \
    --data-urlencode 'event=general application' \
    --data-urlencode "keyword=$1"
}
node -e 'const assert = require("node:assert/strict"); const fee = JSON.parse(process.argv[1]); assert.equal(fee.code, "FEE0445"); assert.equal(fee.fee_amount, 321);' "$(ga_fee_query GAOnNotice)"
node -e 'const assert = require("node:assert/strict"); const fee = JSON.parse(process.argv[1]); assert.equal(fee.code, "FEE0442"); assert.equal(fee.fee_amount, 126);' "$(ga_fee_query GeneralAppWithoutNotice)"
node -e 'const assert = require("node:assert/strict"); const fee = JSON.parse(process.argv[1]); assert.equal(fee.code, "FEE0448"); assert.equal(fee.fee_amount, 184);' "$(ga_fee_query HACFOOnNotice)"
assert_status 404 GET '/fees-register/fees/lookup?service=general&jurisdiction1=civil&jurisdiction2=civil&channel=default&event=miscellaneous&keyword=GAOnNotice'
assert_status 404 GET '/fees-register/fees/lookup?service=other&jurisdiction1=civil&jurisdiction2=civil&channel=default&event=general%20application&keyword=HACFOOnNotice'
assert_status 200 POST '/cases/draft/citizen/test-user/event' '{"event":"CREATE_LIP_CLAIM","caseDataUpdate":{}}'
assert_status 200 GET '/cases/1111222233334444/userCaseRoles'
assert_status 200 GET '/cases/1111222233334444'
assert_status 200 GET '/search/places/v1/postcode?postcode=MK5%207HH'
service_request_body='{"case_reference":"000MC001","fees":[{"code":"FEE0209"}]}'
service_request_response=$(curl --fail --silent --request POST --header 'Content-Type: application/json' --data "${service_request_body}" "${url}/service-request")
second_service_request_response=$(curl --fail --silent --request POST --header 'Content-Type: application/json' --data "${service_request_body}" "${url}/service-request")
service_request_reference=$(node -e 'console.log(JSON.parse(process.argv[1]).service_request_reference)' "${service_request_response}")
second_service_request_reference=$(node -e 'console.log(JSON.parse(process.argv[1]).service_request_reference)' "${second_service_request_response}")
if [ "${service_request_reference}" = "${second_service_request_reference}" ]; then
  echo 'Expected each service request to return a unique reference' >&2
  exit 1
fi
node bin/test-parallel-payment-contracts.js "${url}"
ga_payment=$(curl --fail --silent --request POST --header 'Content-Type: application/json' \
  --data '{"amount":126,"currency":"GBP","return-url":"https://example.test/ga-payment"}' \
  "${url}/service-request/ga-welsh-contract/card-payments")
ga_card_query=$(node -e 'const payment=JSON.parse(process.argv[1]); const next=new URL(payment.next_url.replace("__WIREMOCK_PUBLIC_URL__", process.argv[2])); if (payment.status !== "Initiated" || Number(next.searchParams.get("amount")) !== 126) process.exit(1); console.log(next.search);' "${ga_payment}" "${url}")
ga_card=$(curl --fail --silent "${url}/thin-pay/card${ga_card_query}")
ga_confirm=$(curl --fail --silent "${url}/thin-pay/confirm${ga_card_query}")
node -e '
const assert = require("node:assert/strict");
const cy = require("./src/main/modules/i18n/locales/cy.json");
const en = require("./src/main/modules/i18n/locales/en.json");
const [card, confirm] = process.argv.slice(1);
for (const label of [
  en.PAGES.GENERAL_APPLICATION.GA_PAYMENT.SEND_PAYMENT_CONFIRMATION,
  en.COMMON.BUTTONS.CONTINUE,
  cy.PAGES.GENERAL_APPLICATION.GA_PAYMENT.SEND_PAYMENT_CONFIRMATION,
  cy.COMMON.BUTTONS.CONTINUE,
]) assert.ok(card.includes(`>${label}<`) || card.includes(`>${label}</`), `card page missing ${label}`);
assert.ok(confirm.includes("id=\"confirm\""), "confirm page missing the confirm control");
for (const label of [en.COMMON.BUTTONS.CONFIRM_PAYMENT, cy.COMMON.BUTTONS.CONFIRM_PAYMENT]) {
  assert.ok(confirm.includes(`>${label}</button>`), `confirm page missing ${label}`);
}
' "${ga_card}" "${ga_confirm}"
assert_status 200 GET '/cases/documents/00000000-0000-4000-8000-000000000001'
assert_status 200 GET '/cases/documents/00000000-0000-4000-8000-000000000001/binary'
assert_status 204 DELETE '/cases/documents/00000000-0000-4000-8000-000000000001?permanent=true'
attach_response=$(curl --fail --silent --request PATCH \
  --header 'Content-Type: application/json' \
  --data '{"caseId":"1111222233334444","caseTypeId":"CIVIL","jurisdictionId":"CIVIL","documentHashTokens":[{"id":"00000000-0000-4000-8000-000000000001","hashToken":"thin-client-document-hash"}]}' \
  "${url}/cases/documents/attachToCase")
if [ "${attach_response}" != '{"Result":"SUCCESS"}' ]; then
  echo "Expected attach-to-case to return the CDAM response schema, got ${attach_response}" >&2
  exit 1
fi

upload_document() {
  curl --fail --silent \
  --form 'classification=RESTRICTED' \
  --form 'caseTypeId=CIVIL' \
  --form 'jurisdictionId=CIVIL' \
  --form 'files=@charts/civil-citizen-ui/wiremock/__files/create-claim-claim-fee.json;type=application/pdf' \
  "${url}/cases/documents"
}

upload_response=$(upload_document)
second_upload_response=$(upload_document)
document_id=$(node -e 'const response=JSON.parse(process.argv[1]); console.log(response.documents[0]._links.self.href.split("/").pop())' "${upload_response}")
second_document_id=$(node -e 'const response=JSON.parse(process.argv[1]); console.log(response.documents[0]._links.self.href.split("/").pop())' "${second_upload_response}")
if [ "${document_id}" = "${second_document_id}" ]; then
  echo 'Expected each multipart document upload to return a unique document ID' >&2
  exit 1
fi
if ! grep --quiet "dm-store-aat.service.core-compute-aat.internal/documents/${document_id}" <<<"${upload_response}"; then
  echo 'Expected multipart document upload to return a CCD-compatible DM Store link' >&2
  exit 1
fi
metadata_response=$(curl --fail --silent "${url}/cases/documents/${document_id}")
if ! grep --quiet "\"hashToken\":\"thin-client-${document_id}\"" <<<"${metadata_response}"; then
  echo 'Expected document metadata to preserve the upload hash token' >&2
  exit 1
fi

# Significant match rules must leave incorrect requests unmatched.
assert_status 404 POST '/dashboard/scenarios/Scenario.WRONG/test-user' '{"params":{}}'
assert_status 404 POST '/fees/claim/total-amount' '{"amount":1385}'
assert_status 404 GET '/fees-register/fees/lookup?service=other&jurisdiction1=civil&jurisdiction2=civil&channel=default&event=miscellaneous&keyword=WrongKeyword'
assert_status 404 POST '/cases/draft/citizen/test-user/event' '{"event":"WRONG_EVENT"}'
assert_status 404 GET '/search/places/v1/postcode?postcode=SW1A%201AA'
assert_status 404 POST '/service-request/2026-THIN-CLIENT-SERVICE-REQUEST/card-payments' '{"amount":115,"currency":"USD","return-url":"https://example.test/payment"}'
assert_status 404 GET '/card-payments/RC-UNKNOWN/statuses'
small_claims_fee_query='/fees-register/fees/lookup?service=civil%20money%20claims&jurisdiction1=civil&jurisdiction2=county%20court&channel=default&event=hearing&keyword=HearingSmallClaims&amount_or_volume=1500.00'
small_claims_fee=$(curl --fail --silent "${url}${small_claims_fee_query}")
node -e 'const assert = require("node:assert/strict"); const fee = JSON.parse(process.argv[1]); assert.equal(fee.code, "FEE0223"); assert.equal(fee.fee_amount, 123); assert.equal(fee.version, 8);' "${small_claims_fee}"
assert_status 404 GET "${small_claims_fee_query/1500.00/3000.00}"
assert_status 404 GET "${small_claims_fee_query/event=hearing/event=miscellaneous}"
assert_status 404 GET '/thin-pay/confirm?return_url=https%3A%2F%2Fexample.test%2Fhearing-payment&amount=123'
assert_status 404 POST '/service-request/small-claims-hearing/card-payments' '{"amount":123,"currency":"USD","return-url":"https://example.test/hearing-payment"}'
assert_status 404 POST '/cases/documents' '{}'
assert_status 404 PATCH '/cases/documents/attach-to-case' '{}'

echo 'WireMock complete-set startup and positive/negative contract checks passed.'
