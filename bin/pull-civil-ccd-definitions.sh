#!/usr/bin/env bash
# Copies the Civil CCD definitions (civil/ and generalapplication/) from civil-service into ./ccd-definition.
# civil-service is their source of truth (since 2026-12-10); civil-ccd-definition no longer has any.
#
# It runs civil-service's bin/shared/pull-ccd-definitions.sh. The copy in ./bin/shared, which
# bin/pull-latest-civil-shared.sh pulls from the civilShared: ref, is used when it is there, so a change to it
# can be tried out with that label. Otherwise it is fetched from civil-service master.
#
# Usage: ./bin/pull-civil-ccd-definitions.sh [civil-service ref]
#   A branch, tag, full commit SHA, or pr-N for the head of pull request N. Default master.

set -eu

civilServiceRef="${1:-master}"
localPullScript="./bin/shared/pull-ccd-definitions.sh"
pullScriptUrl="https://raw.githubusercontent.com/hmcts/civil-service/master/bin/shared/pull-ccd-definitions.sh"

# "-" tells the shared script never to fetch the definitions from civil-ccd-definition.
if [ -f "${localPullScript}" ]; then
  echo "Using ${localPullScript}, pulled from civil-service by bin/pull-latest-civil-shared.sh."
  bash "${localPullScript}" "${civilServiceRef}" - ./ccd-definition
  exit 0
fi

echo "No ${localPullScript}; fetching it from civil-service master."
pullScript=$(mktemp)
trap 'rm -f "${pullScript}"' EXIT

curl -fsSL --retry 3 "${pullScriptUrl}" -o "${pullScript}"
bash "${pullScript}" "${civilServiceRef}" - ./ccd-definition
