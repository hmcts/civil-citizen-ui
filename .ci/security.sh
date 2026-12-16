#!/bin/bash
set -e
# Deliberate passive ZAP baseline
# Overrides the shared-library frontend default (zap-full-scan.py / active).
# Playwright api-security covers targeted risks; ZAP catches unanticipated findings
# with less triage noise than an active first run. zap_hooks.py can tune passive rules.
export LC_ALL=C.UTF-8
export LANG=C.UTF-8

echo ${TEST_URL}

ZAP_URL_EXCLUSIONS="-config globalexcludeurl.url_list.url\(0\).regex='^https?:\/\/.*\/(?:.*login.*)+$' ${ZAP_URL_EXCLUSIONS}"
echo ${ZAP_URL_EXCLUSIONS}

ALERT_FILTERS="${ALERT_FILTERS}"
echo ${ALERT_FILTERS}

DEFAULT_COOKIES="_ga,_gid,_gat,dtCookie,dtLatC,dtPC,dtSa,rxVisitor,rxvt"

if [ -n "${CUSTOM_COOKIES}" ]; then
  COOKIE_IGNORE_LIST="${DEFAULT_COOKIES},${CUSTOM_COOKIES}"
else
  COOKIE_IGNORE_LIST="${DEFAULT_COOKIES}"
fi
echo "${COOKIE_IGNORE_LIST}"

# Passive baseline. Report name is intentional, not the library default activescan.html.
zap_status=0
zap-baseline.py -t ${TEST_URL} -P 1001 -l FAIL -r /zap/wrk/passivescan.html -j /zap/wrk/zap_hooks.py -d \
  -z "-addoninstall alertfilter -config database.newsession=3 -config database.newsessionprompt=false -config api.disablekey=true -config rules.cookie.ignorelist=${COOKIE_IGNORE_LIST} -config connection.dnsTtlSuccessfulQueries=-1 -config api.addrs.addr.name=.* -config api.addrs.addr.regex=true ${ZAP_URL_EXCLUSIONS} ${ALERT_FILTERS}" || zap_status=$?

echo "Changing owner from $(id -u):$(id -g) to $(id -u):$(id -u)"
chown -R $(id -u):$(id -u) /zap/wrk/passivescan.html
curl --fail http://0.0.0.0:1001/OTHER/core/other/jsonreport/?formMethod=GET --output /zap/wrk/report.json
mkdir -p /zap/wrk/functional-output
chmod a+wx /zap/wrk/functional-output
cp /zap/wrk/*.html /zap/wrk/functional-output/
cp /zap/wrk/report.json /zap/wrk/functional-output/

# Preserve the complete ZAP report for security review.
# Glue maps informational findings to Low severity.
# Only actionable ZAP findings are passed to the Glue gate.
case "$zap_status" in
  0|2) ;;
  *) echo "ZAP scan failed with exit code $zap_status"
     exit "$zap_status" ;;
esac

python3 /zap/wrk/.ci/prepare-glue-report.py \
  /zap/wrk/functional-output/report.json \
  /zap/wrk/report.json

# Do not allow an unexplained baseline warning to pass.
if [ "$zap_status" -eq 2 ]; then
  python3 -c 'import json; r=json.load(open("/zap/wrk/report.json")); assert any(s["alerts"] for s in r["site"]), "ZAP warning missing from Glue report"'
fi
