#!/usr/bin/env bash
set -euo pipefail

version="${PACT_CONSUMER_VERSION:-$(git rev-parse HEAD)}"
broker="${PACT_BROKER_URL:-https://pact-broker.platform.hmcts.net}"

can_i_deploy() {
  node ./node_modules/@pact-foundation/pact-cli/bin/pact.js broker can-i-deploy \
    --broker-base-url "$broker" --retry-interval 10 \
    --pacticipant civil_citizen_ui --version "$version" "$@"
}

# Civil PR builds also register provider versions. Check Civil's main branch explicitly.
# Allow up to ten minutes for Civil master to publish verification.
can_i_deploy --pacticipant civil_service --main-branch --latest --retry-while-unknown 60
# Keep the default deployment check for every other provider, including newly added ones.
can_i_deploy --ignore civil_service --retry-while-unknown 6
