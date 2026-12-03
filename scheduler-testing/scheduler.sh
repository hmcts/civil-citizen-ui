#!/usr/bin/env bash
# Scheduler test kit for civil-service PR previews. See README.md.
set -euo pipefail

CTX="${KUBE_CONTEXT:-cft-preview-00-aks}"
NS=civil
STUB=civil-bank-holidays-stub
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STUB_DIR="$HERE/bank-holidays-stub"

die() { echo "Error: $*" >&2; exit 1; }

usage() {
  cat <<U
Usage:
  scheduler.sh stub up | stub down
  scheduler.sh calendar use <profile> --pr <N>
  scheduler.sh calendar reset --pr <N>
  scheduler.sh calendar show --pr <N>
  scheduler.sh run <SchedulerName> --pr <N>
  scheduler.sh logs --pr <N> [--since 30m] [--grep <text>]
Env: KUBE_CONTEXT (default cft-preview-00-aks). Only PR previews in namespace civil are touched.
U
  exit 1
}

# kubectl read-only
kget() { kubectl --context "$CTX" -n "$NS" "$@"; }
# kubectl mutation: print first
kmut() { echo "+ kubectl --context $CTX -n $NS $*" >&2; kubectl --context "$CTX" -n "$NS" "$@"; }

case "$CTX" in
  *aat*|*prod*|*stag*|*demo*|*ithc*|*perftest*) die "context '$CTX' does not look like a preview cluster" ;;
esac

PR=""; SINCE="30m"; GREP=""
parse_flags() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --pr) PR="${2:-}"; shift 2 ;;
      --since) SINCE="${2:-}"; shift 2 ;;
      --grep) GREP="${2:-}"; shift 2 ;;
      *) die "unknown option $1" ;;
    esac
  done
}
need_pr() {
  [[ "$PR" =~ ^[0-9]+$ ]] || die "--pr <number> is required"
  DEPLOY="civil-citizen-ui-pr-${PR}-civil-service"
  kget get deploy "$DEPLOY" >/dev/null || die "deployment $DEPLOY not found in $NS. Is the preview up with fullDeployment?"
}

cmd_stub() {
  case "${1:-}" in
    up)
      command -v node >/dev/null || die "node is needed to build the mappings"
      node "$STUB_DIR/build-mappings.js"
      echo "+ kubectl --context $CTX -n $NS create configmap $STUB --dry-run=client -o yaml | kubectl apply -f -" >&2
      kubectl --context "$CTX" -n "$NS" create configmap "$STUB" \
        --from-file=mappings.json="$STUB_DIR/mappings.json" --dry-run=client -o yaml \
        | kubectl --context "$CTX" -n "$NS" apply -f -
      kmut apply -f "$STUB_DIR/stub.yaml"
      # a changed ConfigMap is not picked up by a running pod
      kmut rollout restart deploy/"$STUB"
      kmut rollout status deploy/"$STUB" --timeout=120s
      echo "Stub ready. Use: calendar use <profile> --pr <N>"
      ;;
    down)
      kmut delete deploy "$STUB" --ignore-not-found
      kmut delete service "$STUB" --ignore-not-found
      kmut delete configmap "$STUB" --ignore-not-found
      ;;
    *) usage ;;
  esac
}

cmd_calendar() {
  local action="${1:-}"; shift || true
  local profile=""
  if [ "$action" = use ]; then profile="${1:-}"; shift || true; [ -n "$profile" ] || usage; fi
  parse_flags "$@"; need_pr
  case "$action" in
    use)
      [[ "$profile" =~ ^[a-z0-9-]+$ ]] || die "bad profile name"
      kget get svc "$STUB" >/dev/null || die "stub is not running. Run: scheduler.sh stub up"
      echo "WARNING: this restarts $DEPLOY so it reloads its cached bank holidays."
      echo "WARNING: reset it with 'calendar reset --pr $PR' BEFORE the 02:00 nightly run."
      kmut set env deploy/"$DEPLOY" "BANKHOLIDAYS_API_URL=http://$STUB/$profile"
      kmut rollout status deploy/"$DEPLOY" --timeout=300s
      ;;
    reset)
      echo "This restarts $DEPLOY and puts the real gov.uk calendar back."
      kmut set env deploy/"$DEPLOY" BANKHOLIDAYS_API_URL-
      kmut rollout status deploy/"$DEPLOY" --timeout=300s
      ;;
    show)
      local value
      value="$(kget get deploy "$DEPLOY" -o jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="BANKHOLIDAYS_API_URL")].value}')"
      if [ -n "$value" ]; then echo "FAKE calendar in use: $value (reset before 02:00)"; else echo "Real calendar in use (BANKHOLIDAYS_API_URL not overridden)."; fi
      ;;
    *) usage ;;
  esac
}

cmd_run() {
  local name="${1:-}"; shift || true
  [ -n "$name" ] || usage
  parse_flags "$@"; need_pr
  command -v node >/dev/null || die "node is needed to log in"
  (cd "$HERE/.." && CIVIL_SERVICE_URL="https://civil-citizen-ui-pr-${PR}-civil-service.preview.platform.hmcts.net" \
    node scheduler-testing/run-scheduler.js "$name")
}

cmd_logs() {
  parse_flags "$@"; need_pr
  local pattern="${GREP:-JudgementBufferExpiredQueryProvider|totalCases|failedCases|cutoffDate|Scheduler}"
  kget logs "deploy/$DEPLOY" --since="$SINCE" --tail=-1 | grep -E "$pattern" || echo "No matching lines in the last $SINCE."
}

main() {
  [ $# -ge 1 ] || usage
  local cmd="$1"; shift
  case "$cmd" in
    stub) cmd_stub "$@" ;;
    calendar) cmd_calendar "$@" ;;
    run) cmd_run "$@" ;;
    logs) cmd_logs "$@" ;;
    *) usage ;;
  esac
}
main "$@"
