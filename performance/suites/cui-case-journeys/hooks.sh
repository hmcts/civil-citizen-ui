# Seeds the pool of issued LiP v LiP cases (data/cases.json) before k6 starts, unless it exists already.
# The pool is kept between runs; delete its IDAM users with: node performance/suites/cui-case-journeys/seed.js cleanup
suite_before_run() {
  local seed_file="$SUITE_DIR/data/cases.json" civil_service count="${SEED_CASES:-10}"
  if [ "$ENV_KIND" != preview ]; then
    echo "This suite creates claims and citizens, so it only runs on a preview."
    return 1
  fi
  if [ -s "$seed_file" ]; then
    echo "Using the cases already seeded in $seed_file"
  else
    [ -z "$NODE" ] && { echo "node is needed to seed cases"; return 1; }
    civil_service="${CIVIL_SERVICE_URL_OVERRIDE:-https://${SERVICE}-pr-${PR}-civil-service.preview.platform.hmcts.net}"
    echo "Seeding $count issued cases on $civil_service ..."
    "$NODE" "$SUITE_DIR/seed.js" seed "$civil_service" "$count" || return 1
  fi
  add_result "Seeded cases used" "$(python3 -c "import json,sys;print(len(json.load(open(sys.argv[1]))['cases']))" "$seed_file")"
}
