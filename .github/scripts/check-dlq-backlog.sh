#!/usr/bin/env bash
# Fails unless it measured a Cloudflare Queue backlog of zero (docs/operations/job-queue-dlq.md).
#
#   QUEUE_NAME             queue to check, such as futrob-job-dlq
#   QUEUE_REQUIRED         "true": anything that is not a measured zero fails (missing
#                          credentials, unknown queue, missing metric). "false": an environment
#                          not provisioned yet is skipped with a warning; a measured backlog
#                          still fails.
#   CLOUDFLARE_API_TOKEN   Account › Queues › Read
#   CLOUDFLARE_ACCOUNT_ID
#   CLOUDFLARE_API_BASE    optional, for local tests of this script
set -euo pipefail

queue="${QUEUE_NAME:?QUEUE_NAME is required}"
required="${QUEUE_REQUIRED:-true}"
api_base="${CLOUDFLARE_API_BASE:-https://api.cloudflare.com/client/v4}"

unmeasured() {
  if [ "$required" = "true" ]; then
    echo "::error::${queue}: backlog not measured: $1"
    exit 1
  fi
  echo "::warning::${queue}: skipped, $1"
  exit 0
}

if [ -z "${CLOUDFLARE_API_TOKEN:-}" ] || [ -z "${CLOUDFLARE_ACCOUNT_ID:-}" ]; then
  unmeasured "CLOUDFLARE_QUEUES_READ_TOKEN or CLOUDFLARE_ACCOUNT_ID is not set"
fi

api="${api_base}/accounts/${CLOUDFLARE_ACCOUNT_ID}/queues"
auth=(-H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}")

# Filtered by exact name: an unfiltered list is paginated and could miss the queue.
queues=$(curl -sS --fail-with-body --max-time 20 "${auth[@]}" --get \
  --data-urlencode "name=${queue}" "$api")
queue_id=$(jq -r --arg name "$queue" \
  'first(.result[]? | select(.queue_name == $name) | .queue_id) // empty' <<<"$queues")
if [ -z "$queue_id" ]; then
  unmeasured "the queue does not exist in this account"
fi

metrics=$(curl -sS --fail-with-body --max-time 20 "${auth[@]}" "${api}/${queue_id}/metrics")
backlog=$(jq -r '.result.backlog_count | if type == "number" then . else empty end' <<<"$metrics")
if [ -z "$backlog" ]; then
  # A response without the metric is never read as an empty queue, in any environment.
  echo "::error::${queue}: the metrics response has no numeric backlog_count"
  exit 1
fi

oldest=$(jq -r '.result.oldest_message_timestamp_ms // empty' <<<"$metrics")
echo "${queue}: backlog_count=${backlog} oldest_message_timestamp_ms=${oldest:-none}"
if [ "$backlog" -gt 0 ]; then
  echo "::error::${queue} holds ${backlog} dead-lettered message(s). Inspect and redrive: docs/operations/job-queue-dlq.md"
  exit 1
fi
