#!/bin/bash
set -e

compare_ft_groups() {
  local ft_groups_csv pr_ft_groups_csv

  # Extract ftGroups array as a comma-separated string (sorted)
  ft_groups_csv=$(jq -r '
    if (.ftGroups == null or (.ftGroups | length == 0)) 
    then "" 
    else (.ftGroups | sort | join(",")) 
    end
  ' "$TEST_FILES_REPORT")

  # Normalize PR_FT_GROUPS (sort, trim spaces, split by comma, then rejoin sorted)
  pr_ft_groups_csv=""
  if [[ -n "$PR_FT_GROUPS" ]]; then
    pr_ft_groups_csv=$(echo "$PR_FT_GROUPS" | tr ',' '\n' | sed 's/^[[:space:]]*//;s/[[:space:]]*$//' | sort | paste -sd "," -)
  fi

  # Comparison logic
  if [[ "$ft_groups_csv" = "$pr_ft_groups_csv" ]]; then
    return 0  # true — they match
  else
    return 1  # false — they differ
  fi
}

assert_no_functional_report_failures() {
  local report_dir report_prefix report_files

  report_dir="${REPORT_DIR:-test-results/functional}"
  report_prefix="${MOCHAWESOME_REPORTFILENAME:-civil-citizen-pr}"

  if [[ ! -d "$report_dir" ]]; then
    return 0
  fi

  report_files=$(find "$report_dir" -maxdepth 1 -type f -name "${report_prefix}-*.json" 2>/dev/null || true)

  if [[ -z "$report_files" ]]; then
    return 0
  fi

  node -e '
    const fs = require("fs");
    const reports = process.argv.slice(1);
    const failedReports = reports
      .map((report) => {
        const data = JSON.parse(fs.readFileSync(report, "utf8"));
        return {
          report,
          failures: Number(data?.stats?.failures || 0),
          passes: Number(data?.stats?.passes || 0),
          pending: Number(data?.stats?.pending || 0),
        };
      })
      .filter(({ failures }) => failures > 0);

    if (failedReports.length > 0) {
      console.error("Functional test report failures detected:");
      failedReports.forEach(({ report, failures, passes, pending }) => {
        console.error(`- ${report}: ${failures} failed, ${passes} passed, ${pending} skipped`);
      });
      process.exit(1);
    }
  ' $report_files
}

run_functional_command() {
  local exit_code baseline_cursor

  if [[ "${PROGRESSION_COMPARISON:-off}" != off ]]; then
    if [[ "${VERIFY_FUNCTIONAL_BASELINE:-false}" != true ]]; then
      echo "A progression comparison requires a fresh full baseline." >&2
      exit 1
    fi
    # Only reconcile worker reports from this invocation, even in a reused workspace.
    local run_id
    run_id=$(node -p 'require("node:crypto").randomUUID()')
    export PROGRESSION_BASELINE_PREFIX="progression-baseline-$run_id"
    export MOCHAWESOME_REPORTFILENAME="$PROGRESSION_BASELINE_PREFIX"
    if [[ "${OPTIMISED_FUNCTIONAL_TESTS:-false}" = true ]]; then
      baseline_cursor=$(node bin/functional-progression.js baseline-start)
    fi
  fi

  set +e
  "$@"
  exit_code=$?
  set -e

  if [[ "${VERIFY_FUNCTIONAL_BASELINE:-false}" = "true" ]]; then
    local pipeline='pr'
    [[ "$ENVIRONMENT" = "aat" ]] && pipeline='master'
    node bin/functional-baseline.js results "$pipeline" "${REPORT_DIR:-test-results/functional}" \
      "${MOCHAWESOME_REPORTFILENAME:-civil-citizen-${pipeline}}"
  fi
  assert_no_functional_report_failures

  if [[ "$exit_code" -eq 0 && "${PROGRESSION_COMPARISON:-off}" != off ]]; then
    node bin/functional-progression.js run "$PROGRESSION_COMPARISON" "$baseline_cursor"
  fi

  if [[ "$exit_code" -ne 0 ]]; then
    exit "$exit_code"
  fi
}

run_functional_test_groups() {
  local command

  command="yarn test:civil-citizen-pr --grep "
  pr_ft_groups=$(echo "$PR_FT_GROUPS" | awk '{print tolower($0)}')
  
  regex_pattern=""

  IFS=',' read -ra ft_groups_array <<< "$pr_ft_groups"

  for ft_group in "${ft_groups_array[@]}"; do
      if [[ -n "$regex_pattern" ]]; then
          regex_pattern+="|"
      fi
      regex_pattern+="@$ft_group"
  done

  command+="'$regex_pattern'"
  echo "Executing: $command"

  set +e
  eval "$command"
  exit_code=$?
  set -e

  assert_no_functional_report_failures

  if [[ "$exit_code" -ne 0 ]]; then
    exit "$exit_code"
  fi
}

run_functional_tests() {
  echo "Running all functional tests on ${ENVIRONMENT} env"
  if [[ "$ENVIRONMENT" = "aat" ]]; then
    run_functional_command yarn test:civil-citizen-master
  elif [[ -z "$PR_FT_GROUPS" ]]; then
    run_functional_command yarn test:civil-citizen-pr
  else
    run_functional_test_groups
  fi
}

run_failed_not_executed_functional_tests() {
  echo "Running failed and not executed functional test files on ${ENVIRONMENT} env"

  #Move testFilesReport.json to prevTestFilesReport.json
  mv "$TEST_FILES_REPORT" "$PREV_TEST_FILES_REPORT"

  # Collect array elements into a comma-separated string
  PREV_FAILED_TEST_FILES=$(jq -r '.failedTestFiles[]' "$PREV_TEST_FILES_REPORT" | paste -sd "," -)

  # Collect array elements into a comma-separated string
  PREV_NOT_EXECUTED_TEST_FILES=$(jq -r '.notExecutedTestFiles[]' "$PREV_TEST_FILES_REPORT" | paste -sd "," -)

  # Export as environment variable
  export PREV_FAILED_TEST_FILES="$PREV_FAILED_TEST_FILES"
  export PREV_NOT_EXECUTED_TEST_FILES="$PREV_NOT_EXECUTED_TEST_FILES"
  
  run_functional_tests
}

run_optimised_functional_tests() {
  if [[ -n "${PR_FT_GROUPS:-}" ]]; then
    echo 'Selected functional groups require pr-values:noWiremock or pr-values:fullDeployment so every requested test can run.' >&2
    exit 1
  fi
  local pipeline=pr workers
  [[ "$ENVIRONMENT" = "aat" ]] && pipeline=master
  export FUNCTIONAL=true
  export WIREMOCK_URL="${WIREMOCK_URL:-${TEST_URL/https:\/\//https:\/\/wiremock-}}"
  unset PREV_FAILED_TEST_FILES PREV_NOT_EXECUTED_TEST_FILES
  export FUNCTIONAL_WORKER_PLAN="$(node bin/functional-baseline.js worker-plan "$pipeline")"
  workers=$(node -p 'JSON.parse(process.env.FUNCTIONAL_WORKER_PLAN).workers')
  echo "Running the complete ${pipeline} baseline on the optimised deployment"
  MOCHAWESOME_REPORTFILENAME='optimised-thin-client' WORKER_STAGGER_MS=3000 \
    run_functional_command yarn codeceptjs run-workers --suites "$workers" --grep "@civil-citizen-${pipeline}" \
    --reporter mocha-multi --plugins allure --verbose
}

#MAIN SCRIPT
TEST_FILES_REPORT="test-results/functional/testFilesReport.json"
PREV_TEST_FILES_REPORT="test-results/functional/prevTestFilesReport.json"

# Jenkins archives this directory even if the baseline fails before a new summary is written.
if [[ "${PROGRESSION_COMPARISON:-off}" != off ]]; then
  rm -f -- "${REPORT_DIR:-test-results/functional}"/progression-*-{standard,optimised}.json
fi

# Check if SKIP_FUNCTIONAL_TESTS is set to true
if [[ "$SKIP_FUNCTIONAL_TESTS" = "true" ]]; then
  if [[ "${PROGRESSION_COMPARISON:-off}" != off ]]; then
    echo "Cannot skip a requested progression comparison." >&2
    exit 1
  fi
  echo "The label 'pr-values:skip-functional-tests' exists on the PR."
  echo "Skipping functional tests."
  exit 0

elif [[ "${OPTIMISED_FUNCTIONAL_TESTS:-false}" = "true" ]]; then
  if [[ -z "${PR_FT_GROUPS:-}" ]]; then
    node bin/functional-baseline.js check
    VERIFY_FUNCTIONAL_BASELINE=true
  fi
  run_optimised_functional_tests

#Check if RUN_ALL_FUNCTIONAL_TESTS is set to true
elif [[ "$RUN_ALL_FUNCTIONAL_TESTS" = "true" ]]; then
  if [[ -z "${PR_FT_GROUPS:-}" ]]; then
    node bin/functional-baseline.js check
    VERIFY_FUNCTIONAL_BASELINE=true
  fi
  echo "Full functional execution requested."
  echo "Running all functional tests."
  run_functional_tests

#Check if testFilesReport.json exists and is non-empty
elif [[ ! -f "$TEST_FILES_REPORT" ]] || [[ ! -s "$TEST_FILES_REPORT" ]]; then
  echo "testFilesReport.json not found or is empty."
  run_functional_tests

#Check if latest current git commit is the not the same as git commit of test files report 
elif [[ "$(jq -r 'if .gitCommitId == null then "__NULL__" else .gitCommitId end' "$TEST_FILES_REPORT")" != "$GIT_COMMIT" ]]; then 
  echo "The gitCommitId does not match the current GIT_COMMIT.";
  run_functional_tests

#Check if ft_groups of test files report is the same as current ft_groups.
elif ! compare_ft_groups; then
  echo "ftGroups do NOT match PR_FT_GROUPS"
  run_functional_tests

else
  run_failed_not_executed_functional_tests
fi
