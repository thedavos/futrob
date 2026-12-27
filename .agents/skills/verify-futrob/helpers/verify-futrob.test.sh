#!/usr/bin/env bash
# Regression checks for the verify-futrob helper probes. No stack needed:
#   bash .agents/skills/verify-futrob/helpers/verify-futrob.test.sh
set -uo pipefail

# shellcheck source=verify-futrob
source "$(dirname "${BASH_SOURCE[0]}")/verify-futrob"
set +e

failures=0
check() {
  local name="$1" expected="$2" actual="$3"
  if [[ "${actual}" == "${expected}" ]]; then
    echo "ok   ${name}"
  else
    echo "FAIL ${name}: expected ${expected}, got ${actual}"
    failures=$((failures + 1))
  fi
}
binding() {
  if auth_binding_ok; then echo pass; else echo fail; fi
}

# A refused connection reports a single 000, and the binding probe rejects it.
AUTH_SESSION_URL="http://127.0.0.1:1/api/auth/get-session"
check "http_code on refused connection" "000" "$(http_code "${AUTH_SESSION_URL}")"
check "binding rejects refused connection" "fail" "$(binding)"

# Stubbed responses from web's /api/auth/get-session.
respond() {
  STUB_CODE="$1"
  STUB_BODY="$2"
}
http_code() { echo "${STUB_CODE}"; }
http_body() { echo "${STUB_BODY}"; }

respond 500 "Internal Server Error"
check "binding rejects HTTP 500" "fail" "$(binding)"
respond 503 '{"code":"auth.misconfigured"}'
check "binding rejects HTTP 503 misconfigured proxy" "fail" "$(binding)"
respond 401 '{"code":"UNAUTHORIZED"}'
check "binding rejects HTTP 401" "fail" "$(binding)"
respond 200 "null"
check "binding accepts anonymous 200 null" "pass" "$(binding)"

# A live launch PID alone cannot vouch for listeners from a different stack.
ownership() (
  local mode="$1"
  PID_FILE="$test_dir/pid"
  PGID_FILE="$test_dir/pgid"
  RUN_ID_FILE="$test_dir/run-id"
  echo "$$" > "$PID_FILE"
  echo "123" > "$PGID_FILE"
  port_pids() {
    if [[ "$1" == "$AUTH_PORT" ]]; then
      case "$mode" in
        missing) return ;;
        mixed) printf '11\n12\n'; return ;;
      esac
    fi
    echo 11
  }
  process_group() {
    if [[ "$1" == 12 || ( "$mode" == stale && "$1" == "$$" ) ]]; then
      echo 456
    else
      echo 123
    fi
  }
  require_env_files() { return 0; }
  doctor_probes() { return 0; }
  if cmd_doctor >/dev/null 2>&1; then echo pass; else echo fail; fi
)
test_dir="$(mktemp -d)" || exit 1
trap 'rm -rf "$test_dir"' EXIT
check "doctor accepts owned listeners" "pass" "$(ownership owned)"
check "doctor rejects a stale launch group" "fail" "$(ownership stale)"
check "doctor rejects missing listener" "fail" "$(ownership missing)"
check "doctor rejects even one foreign listener" "fail" "$(ownership mixed)"

exit "$((failures > 0))"
