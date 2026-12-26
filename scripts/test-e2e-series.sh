#!/usr/bin/env bash
# Each scoring mode gets its own stack, Postgres volume, auth sessions and mail log.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
skill=.agents/skills/verify-futrob
verify="$skill/helpers/verify-futrob"
run="$skill/.run"
if [[ -e "$run/dev.pid" || -e "$run/lock" ]]; then
  echo "verify-futrob already has a stack. Refusing to use it." >&2
  exit 1
fi
command -v lsof >/dev/null
for port in 3000 8787 8788 8790; do
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN -t >/dev/null; then
    echo "Port $port is busy. No existing process was stopped." >&2
    exit 1
  fi
done

# Never source env files in the shell or forward an existing database URL.
node --input-type=module <<'JS'
import {readFileSync} from "node:fs";
import {parseEnv} from "node:util";
const web=parseEnv(readFileSync("apps/web/.dev.vars","utf8"));
if (web.FUTROB_AUTH_BASE_URL!=="http://localhost:8788" ||
    web.FUTROB_API_BASE_URL!=="http://localhost:8787/v1" ||
    web.APP_BASE_URL!=="http://localhost:3000")
  throw new Error("The web Worker must point at local auth and API services");
JS
uuid() { node -p 'crypto.randomUUID()'; }
project="futrob-e2e-$(uuid)"
compose=(docker compose -f tests/series/compose.yml -p "$project")
export POSTGRES_PASSWORD="$(uuid)"
export FUTROB_E2E_STAFF_PASSWORD="F1-$(uuid)"
export AUTH_INTERNAL_SECRET="$(uuid)"
export FUTROB_AUTH_BASE_URL=http://localhost:8788
export EA_CLUBS_BASE_URL=http://127.0.0.1:8790/api/fc
export AUTH_EMAIL_DELIVERY=log RESEND_API_KEY="" BILLING_ROUTES=""
# Keep the Worker's effective BFF credential even on a legacy setup. Only
# this isolated API and the local sync client run jobs during the scenario.
export BFF_SERVICE_SECRET="$(node --env-file=apps/api/.env -p 'process.env.BFF_SERVICE_SECRET?.trim() || process.env.INTERNAL_JOB_SECRET || ""')"
: "${BFF_SERVICE_SECRET:?Missing local BFF service credential}"
export INTERNAL_JOB_SECRET="$(uuid)"
launcher=""
owns_stack() {
  [[ -n "$launcher" && -f "$run/run-id" && "$(cat "$run/run-id")" == *-"$launcher" ]]
}
cleanup() {
  if owns_stack; then
    "$verify" cleanup
    # The log adapter writes one-time links. Never retain them as evidence.
    rm -f "$run/dev.log"
  fi
  "${compose[@]}" down --volumes
}
trap cleanup EXIT
"${compose[@]}" up -d --wait
address=$("${compose[@]}" port postgres 5432)
[[ "$address" =~ ^127\.0\.0\.1:[0-9]+$ ]]
export DATABASE_URL="postgresql://postgres:$POSTGRES_PASSWORD@$address/futrob_e2e"
npm run migrate -w @futrob/api >/dev/null
"$verify" launch >/dev/null 2>&1 &
launcher=$!
wait "$launcher" || { echo "Local stack failed to launch." >&2; exit 1; }
owns_stack || { echo "Unexpected stack owner." >&2; exit 1; }
"$verify" doctor
export FUTROB_E2E_TARGET=isolated FUTROB_E2E_ALLOW_WRITES=1
export FUTROB_E2E_RUN_ID="$(cat "$run/run-id")"
export FUTROB_E2E_SERIES=1
suite=series
if [[ "${1:-}" == "--onboarding" ]]; then
  shift
  suite=onboarding
  export FUTROB_E2E_SERIES=0
  unset FUTROB_E2E_LEAGUE
fi
export FUTROB_E2E_EVIDENCE="$skill/evidence/$FUTROB_E2E_RUN_ID/$suite"
echo "Evidence: $FUTROB_E2E_EVIDENCE"
# A single local Worker serves both the public and authenticated journeys.
e2e run --workers 1 "$@"

# Keep HTTP/Postgres proofs distinct from the browser test count.
if [[ "${FUTROB_E2E_INTEGRATIONS:-0}" == "1" ]]; then
  TEST_DATABASE_URL="$DATABASE_URL" npm run test -- --run \
    apps/api/src/http/contract/route-coverage.test.ts \
    apps/api/src/http/routes/{meta,authorization,competition-disputes,void-official-result,billing.contract}.test.ts \
    apps/api/src/di/{competition-encounters-authorization,official-selection.composition,provider-sync-candidate-association}.integration.test.ts \
    apps/api/src/adapters/billing/payments \
    apps/auth/src/adapters/auth/auth-postgres.integration.test.ts
fi
