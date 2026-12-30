# @futrob/api

Product HTTP API for Futrob. Hono on Node, deployed to Railway. It serves the
current `/v1` OpenAPI contract on top of the same `@futrob/<bc>` use cases
that `apps/web` uses, and owns Node egress to EA Clubs plus Postgres.

```text
Browser/UI → apps/web → HTTP → apps/api (Hono/Node on Railway) → Postgres
                                    ↘ EA Clubs via Node fetch (adapters here)
```

Business logic stays in `@futrob/<bc>` packages (`game-data`, `organizations`,
…). This app only holds adapters, DI, and HTTP wiring.

## Endpoints (`/v1`)

The list below highlights selected routes. The complete HTTP contract is maintained in
[`packages/api-contracts/openapi`](/packages/api-contracts/openapi); fixture, roster, official-result,
standings and ranking resources also have implementations under `src/http/routes/`.

Meta / contract:

- `GET /meta/ping` — service ping (`pingResponseSchema`).
- `GET /meta/health` — `SELECT 1` against Postgres when `DATABASE_URL` is set,
  otherwise `db: "skipped"`. Answers 503 with the same body when the query fails.
- `GET /openapi.json` and `GET /openapi.yaml` — the checked-in OAS 3.1 artifacts
  generated from Zod (`npm run generate:openapi`).

Game data (service auth from `apps/web` BFF — not browser cookies):

- `GET /game-data/clubs/search?query=…` — search external clubs.
- `GET /game-data/clubs/:externalClubId` — external club info.
- `GET /game-data/clubs/:externalClubId/matches` — recent provider matches.

Provider operations (service-authenticated):

- `POST /internal/game-data/sync-jobs` — enqueue tenant-scoped work with active-job deduplication.
- `POST /internal/game-data/sync-jobs/:jobId/run` — lease and execute one recoverable attempt.
- `GET /internal/game-data/providers/:providerKey/health` — sanitized snapshot for platform
  administrators. Raw payloads, upstream bodies, queries and external club IDs are never returned.
  Postgres samples the latest 1,000 calls in the last 24 hours and counts cache outcomes
  separately across the full period. Each instrumented lookup records one final outcome
  (hit, miss or stale), even if a miss led to serving a stale response. The web hit rate
  includes stale responses. Counts begin when the adapter starts recording these events.

The web BFF exposes `POST /api/v1/game-data/sync-jobs` on the `apps/web` host; it is intentionally not
part of this Railway API's OpenAPI document. It uses the Better Auth session and requires effective
`organizations.read` access for the submitted tenant before it persists through the internal API and
publishes only `jobId` and `requestId` to `JOB_QUEUE`. Queue deliveries use the
durable `availableAt` value for delayed retries, stop after the configured attempts, and fall through
to `futrob-job-dlq` (alerting and manual redrive: `docs/operations/job-queue-dlq.md`). A one-minute Cron calls `POST /internal/game-data/sync-jobs/enqueue-due`
to persist recent-matches jobs for connected EA clubs that have a scheduled or
awaiting-selection slot inside the candidate window. Active jobs and finished jobs inside a
15-minute cooldown are excluded before the 240-target read limit. Never-synced targets
come first, followed by the oldest completed syncs; each tick creates at most 20 jobs.
This selection uses persisted jobs, so subsequent ticks advance even after an API restart.
`alreadyCovered` counts targets covered between the feed read and the enqueue guard;
`deferred` counts unread targets within the returned batch. The same Cron still calls `run-next` so a job survives an
interrupted publication or Queue delivery. The worker publishes only the jobs that tick created.
Replaying a message is safe because claim and completion are lease-token guarded.

The API caches successful club searches for 30 seconds and club details for five minutes. A
five-minute stale window for club metadata applies only after transient provider failures.
The player's recent-match list, match detail, and Basic and Plus profile reads share successful EA
match responses for 30 seconds per edition, platform, club, match type and result limit, so a match
played in between can take that long to appear, even after an explicit refresh. Each read still
checks the account, club and period, and the server verifies Plus access before returning insights.
Failed responses are not cached and expired matches are never served.
Concurrent readers wait up to 5.25 seconds for a refresh, and one takes it over if it fails. Each API process removes
up to 500 expired profile entries per minute, skipping rows being refreshed or locked.
Ingestion and the other match lookups bypass this cache. Immutable observations and normalized
matches remain the durable source. Retries are
limited to timeout, network, 408, 429 and 5xx responses. The shared circuit opens after three final
transient failures, waits 60 seconds, then grants one ten-second half-open probe.

Provider health is a rolling 24-hour window capped at 1,000 upstream samples. Cache hits and
half-open probes are not mixed into that cap. The response includes `windowStartedAt` and
`sampleSize`. Circuit state comes from the live breaker. Telemetry writes are best-effort and never
delay a provider response.

Organizations (same service auth):

- `GET /organizations/mine`
- `GET /organizations/post-auth-destination`
- `POST /organizations/name-availability`
- `POST /organizations`
- `POST /organizations/:organizationId/invitations` — creates an organization-level invitation (`member` or `staff`).
- `POST /organizations/invitations/accept` — legacy endpoint backed by `AcceptInvitationUseCase` (grants organization membership without joining a competition); prefer `POST /invitations/accept` for scope-aware redemption.
- `POST /invitations/preview` — read-only scope and metadata inspection for organization or competition invitations.
- `POST /invitations/accept` — unified scope-resolving redemption for organization (`member`/`staff`) and competition (`player`/`captain`/`staff`) invitations, returning the resolved destination (`organization` or `competition`).

Competitions (service auth, organization-scoped):

- `GET /organizations/:organizationId/competitions/:competitionId` — reads the competition and
  current rules for authorized organizer/staff members.
- `POST /organizations/:organizationId/competitions/:competitionId/invitations` — creates a
  competition-scoped invitation. The organization membership remains the tenant boundary; the
  accepted actor also receives a contextual competition membership.
- `POST /competitions/invitations/accept` — accepts a competition-scoped invitation after
  onboarding and returns the competition destination directly.

Identity product state (same service auth):

- `GET /identity/onboarding`
- `PATCH /identity/onboarding` — records only the current path and step.
- `POST /identity/onboarding/{organization|invitation|player}` — orchestrates the selected path.
  Organization onboarding creates an idempotent organization and competition draft; every path
  ensures a personal player profile and may add an optional declared EA account.

Requires `Authorization: Bearer <INTERNAL_JOB_SECRET>` and `X-Futrob-Actor-Id`.
Without `DATABASE_URL`, organizations, competitions, player profiles and actor onboarding use in-memory stores
(process-local).

### Persistence added by onboarding

| Table                            | Owner           | Purpose                                                                                                                 |
| -------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `organizations`                  | `organizations` | Tenant. `normalized_name` enforces the globally unique organization name; `creation_key` repairs onboarding retries.    |
| `organization_invitations`       | `organizations` | Hashed, expiring invitation token. `competition_id` identifies the competition that issued a player/captain invitation. |
| `competition_memberships`        | `competitions`  | Contextual actor access to one competition. It does not create a team entry or roster membership.                       |
| `teams`                          | `teams`         | Organization-scoped competitive unit. `creation_key` repairs create retries.                                            |
| `competition_entries`            | `competitions`  | Team inscription in a competition (`UNIQUE(competition_id, team_id)`).                                                  |
| `competition_roster_memberships` | `teams`         | PlayerProfile on a team in a competition (`UNIQUE(player_profile_id, competition_id)`). Optional `game_account_id`.     |
| `active_team_preferences`        | `teams`         | One active roster membership per actor for personal UI context.                                                         |
| `provider_sync_jobs`             | `game-data`     | Tenant-scoped job ledger, dedupe key, attempts and recoverable leases.                                                  |
| `provider_response_cache`        | `game-data`     | Shared successful response cache and cross-replica refresh lease.                                                       |
| `provider_circuit_state`         | `game-data`     | Shared closed/open/half-open state.                                                                                     |
| `provider_health_events`         | `game-data`     | Sanitized append-only outcomes, latency and correlation identifiers.                                                    |

The onboarding invitation endpoint accepts only invitations with `competition_id`. A successful
acceptance ensures both the organization membership required for tenant isolation and the
competition membership used for contextual access.

Query params for game-data (`providerKey`, `platform`, `gameEdition`, `matchType`,
`maxResultCount`) are validated at the edge with `@futrob/api-contracts` and
default to EA Clubs.

## Run

```bash
npm run api            # api only (tsx watch), from repo root
npm run api:start      # run once (node --import tsx; needs a POSIX shell)
npm run dev            # web + api + auth together
npm run api:typecheck
npm run api:test       # vitest smoke via Vite+ (mocks EA fetch)
```

Demo accounts and data for manual testing (local Postgres only, password `Test123`):
`npm run seed:demo -w @futrob/api -- --reset`. See
[scripts/seed-demo/README.md](scripts/seed-demo/README.md).

Default port is `8787`. The app boots without a database. Without
`DATABASE_URL`, `/meta/health` reports `db: "skipped"` rather than crashing.

## Environment

| Variable                              | Required           | Default                                       | Purpose                                                                                                           |
| ------------------------------------- | ------------------ | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `PORT`                                | no                 | `8787`                                        | HTTP listen port                                                                                                  |
| `NODE_ENV`                            | no                 | `development`                                 | Runtime mode                                                                                                      |
| `DATABASE_URL`                        | no (prod: yes)     | unset                                         | Postgres (Neon in dev, Railway in prod); also required to sign in                                                 |
| `BFF_SERVICE_SECRET`                  | prod: yes          | falls back to `INTERNAL_JOB_SECRET`           | Shared with `apps/web` BFF for actor/anonymous calls and rate-limit checks                                        |
| `INTERNAL_JOB_SECRET`                 | yes                | unset                                         | Shared with `apps/web` crons/queues for scheduled internal jobs only                                              |
| `FUTROB_AUTH_BASE_URL`                | prod: yes          | unset                                         | `apps/auth` origin (Railway private network) for actor ops and direct Bearer auth                                 |
| `AUTH_INTERNAL_SECRET`                | prod: yes          | unset                                         | Shared with `apps/auth` for `/internal/actors/*` and `/internal/sessions/*`                                       |
| `API_TRUSTED_IP_HEADER`               | prod: recommended  | unset                                         | Load balancer client IP header (e.g. `x-real-ip`) for direct mobile Bearer limits                                 |
| `RATE_LIMIT_FINGERPRINT_SECRET`       | prod: yes          | unset                                         | HMAC secret for BFF/direct rate-limit windows (ADR-0034); 503 if unset                                            |
| `RESEND_API_KEY`                      | for email          | unset                                         | Resend API key (ADR-0031); without it production leaves outbox pending                                            |
| `RESEND_WEBHOOK_SECRET`               | for webhooks       | unset                                         | Resend/Svix signing secret (`whsec_…`) for `POST /v1/notifications/webhooks/resend`                               |
| `EMAIL_FROM`                          | for email          | unset                                         | Verified sender on the Resend sending domain, e.g. `Futrob <avisos@futrob.com>`                                   |
| `WEB_BASE_URL`                        | prod: yes          | `http://localhost:3000`                       | Public web origin (`https://futrob.com` in prod) for email, deletion and QR links                                 |
| `RESULTS_SYSTEM_ACTOR_ID`             | for Results expiry | unset                                         | Existing actor provisioned through apps/auth; automatic audit uses capacity=system                                |
| `SCHEDULING_SYSTEM_ACTOR_ID`          | for reminders      | unset                                         | Existing actor provisioned through apps/auth for upcoming match reminders                                         |
| `INITIAL_SUPERUSER_ACTOR_ID`          | no                 | unset                                         | Seeds and audits the first superuser; must be an existing actor                                                   |
| `REVENUECAT_APP_REVIEW_ACTOR_ID`      | no                 | unset                                         | One dedicated actor for App Review, production only; see `apps/mobile/release/revenuecat.md`                      |
| `EA_CLUBS_BASE_URL`                   | no                 | `https://proclubs.ea.com/api/fc`              | EA Clubs egress base                                                                                              |
| `DB_POOL_MAX`                         | no                 | `15`                                          | Product Postgres pool size (1..100)                                                                               |
| `DB_STATEMENT_TIMEOUT_MS`             | no                 | `10000`                                       | Longest one product statement may run, lock waits included (1000..60000)                                          |
| `HTTP_KEEP_ALIVE_TIMEOUT_MS`          | no                 | Node's own                                    | Opt-in idle keep-alive (1..299000); `65000` is the value to measure in Railway staging first                      |
| `HTTP_HEADERS_TIMEOUT_MS`             | no                 | keep-alive + 1000 if set, else Node's own     | Opt-in header timeout (1..300000), such as `66000`; at least 1000 above keep-alive                                |
| `RAW_ARCHIVE_R2_ENDPOINT`             | for the archive    | unset                                         | R2 S3 origin, `https://<account-id>.r2.cloudflarestorage.com`                                                     |
| `RAW_ARCHIVE_R2_BUCKET`               | for the archive    | unset                                         | Private bucket for raw EA payloads older than 30 days (ADR-0007)                                                  |
| `RAW_ARCHIVE_R2_ACCESS_KEY_ID`        | for the archive    | unset                                         | R2 API token with object read and write on that bucket only                                                       |
| `RAW_ARCHIVE_R2_SECRET_ACCESS_KEY`    | for the archive    | unset                                         | Secret of that token; without all four nothing is archived or purged                                              |
| `SERVER_TIMING_ENABLED`               | no                 | off (on in development)                       | `true` adds `Server-Timing` to responses; staging only                                                            |
| `SENTRY_TRACES_SAMPLE_RATE`           | no                 | `0.1`                                         | Share of requests traced (0..1); an invalid value keeps the default                                               |
| `CORS_ORIGINS`                        | no                 | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated browser origins allowed to call the API                                                           |
| `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` | prod: recommended  | Railway default `0`                           | Seconds Railway waits after `SIGTERM` so `apps/api` drains HTTP, background deletion emails and Sentry (set `25`) |

Local file:

```bash
cp apps/api/.env.example apps/api/.env
# edit DATABASE_URL / PORT as needed
npm run api
```

`src/main.ts` loads `apps/api/.env` via `src/utils/load-dotenv.ts` (does not override vars already set in the shell). `.env` is gitignored; commit only `.env.example`.

## Public result graphics

PNG rendering is off by default. To enable a review environment, run `npm run fetch:fonts`
at the repository root during the build. Keep the generated `apps/api/assets/result-graphics/`
directory in the runtime image. This stages the verified Satoshi Bold font, license and the
shared Futrob logo, trophy and match background. Set `RESULT_GRAPHICS_ENABLED=true` on the
API and configure `WEB_BASE_URL` to the public web origin used in QR codes.

Deploy support for `calendar?include=origin,graphics` before the web calendar. This read
uses `no-store` and returns the usual calendar without result references when the switch
is off or a competition is unlisted. The switch controls both the calendar action and PNG
delivery. Existing `include=share` requests still require a listed competition and may
return result links independently of PNG support.

For the title image, deploy API support for `cover?include=graphics` before the web client.
Read the optional `championGraphic` and request
`champions/{ref}/graphic?format=feed&locale=es&v={version}`. The same switch controls both.
Only listed, finished competitions with a verified public winner and a complete official
table or decided final qualify. The Swiss table must be final. The link opens the cover.
Refresh on a 404. The opt-in read and the PNG use `no-store`.

Deploy the API before enabling standings in the web client. Request
`standings?include=tables,deductions,team_refs,graphics` for per-table metadata. Use
`tableRef` for navigation even when there is no graphic. Add `crests` to the include list
to get one verified URL or null per row in an eligible table’s `graphic.crestUrls`. The same
switch and limits apply. Listed public competitions need a saved official snapshot, all
team names and at least one played match in that table. Each entry in `graphic.versions`
covers up to five rows. Request `standings/{tableRef}/graphic?format=feed&locale=es&v={version}`.
Every page links to the complete table. The renderer reads only that page’s verified crests
and uses initials for missing or invalid images. Changing one stored crest invalidates all
page versions of the group, including pages already prepared for a ZIP. Refresh the standings
on a stale version. Both
responses use `no-store` and the renderer needs no persistent storage or background jobs.

The sharing calendar exposes an opaque `roundRef` and a `stageKind`. Round numbers repeat
across stages. Use the reference for grouping and for the shared calendar link.
For ZIP validation, add `roundRef` to `/calendar?include=origin,graphics,fixtures`.
Only that round and its `graphicVersions` map are returned. This uncached read requires
listing and enabled graphics. A missing match or version invalidates the archive.
For upcoming matchups the web calendar also requests `fixtures` in the include list.
Deploy the updated API before the web client. The same switch and limits apply. Only a listed
competition in `published` state with a future, paired encounter and no result history can
return `fixtureRef`. Read `/fixtures/{fixtureRef}` and request
`/fixtures/{fixtureRef}/graphic?format=story&locale=en&v={version}` under the public competition.
A time change invalidates the previous image version. Kickoff or an early approval withdraws
the fixture image. Its QR opens the competition calendar, which can then show the score.

Read the current version from the public result before requesting its `/graphic` resource.
All graphics support `feed` and `story` in `es` and `en`. Official results also support
`format=social` for 1200 × 630 link cards. Deploy the API first. Only a result request with
`?include=social` and graphics enabled returns `socialPreview: true`. Otherwise the web
keeps the default site image. The public `social.png` route requires `locale` and `v` and
fixes the format. An external service may keep an old preview after access is withdrawn.

The web proxy
uses the `public-result-graphic` policy with 20 requests per IP per minute. The API caps
requests at 30 per second per process and allows two distinct renders at once. Saturation
returns 429 with `Retry-After`. The local cache holds up to 64 images or 32 MiB for five
minutes, reduced to 15 seconds after a failed crest read. Cache hits still require a fresh
eligibility check. Bump `RESULT_GRAPHIC_TEMPLATE` when changing the artwork, font or copy.
Monitor `public_portal.graphic` and `public_portal.graphic_failed` for render timings,
cache use, crest fallback and errors. No additional persistent store or job is required.

### Verify activation and rollback

Use a listed test competition with an approved result. Keep publication, listing and the
score unchanged while toggling the switch. Run the route regression from the repository
root with `npm run test -- run apps/api/src/http/routes/public-portal.test.ts`.

1. With graphics enabled, save the canonical result URL, the current versioned Feed and
   Story URLs and the social image URL from the HTML. Fetch each anonymously. Expect
   `200 image/png` and `Cache-Control: no-store`. Check the score and QR destination.
2. For rollback, unset `RESULT_GRAPHICS_ENABLED` or set it to `false` and restart every
   API replica. The API reads this value at startup. Wait for the rollout to finish.
3. Request the saved image URLs again. Each should return `404` and `no-store`, including
   the social image through the web proxy. Reload the result signed out. Expect the same
   score and canonical link, the default site image in the HTML and no `socialPreview`
   in the result read. The calendar with `include=origin,graphics,fixtures` should retain
   the entries without image references. The separate `include=origin,share` read should
   still return the result link.
4. To restore the feature, enable the switch on all replicas, restart and read the
   current versions again. Check both the web preview and a fresh download. If the
   score changes, the previous image URL must stay unavailable.

This stops new image requests. Already downloaded files, open previews and social
network caches can retain earlier copies.

## Performance diagnostics

`GET /v1/internal/diagnostics/performance` (`Authorization: Bearer $INTERNAL_JOB_SECRET`, never
the BFF secret or an actor) returns p50/p95/max per route template (duration, queries and pool wait
per request), the counters of the product and rate-limit pools, and the slow statements by
operation name (`select official_results`). It never holds SQL, parameters, requested paths or
actors. Each process keeps its own newest 256 requests per route, so ask every replica; a restart
empties it. See [ADR-0037](/docs/adr/0037-api-observability-single-flight-and-client-freshness.md).

- Statements over 100 ms log `db.query.slow` with the operation name, duration, route and request id.
- `http.request.completed` logs `route`, `queries`, `dbMs` and `poolWaitMs`. Seven frequent cron
  calls (`QUIET_CRON_PATHS` in `request-correlation.ts`) log it only when they fail or take 1 s or more.
- Interactive statements stop at `DB_STATEMENT_TIMEOUT_MS`. Full rebuilds (standings tables after a
  sanction, the fixture tie backfill) use `createRebuildTransactionPort`: `SET LOCAL
  statement_timeout` of 60 s, only inside their transaction.
- `TEST_DATABASE_URL=… npm run measure:reads -w @futrob/api` seeds one league in a temporary schema
  of a disposable Postgres, measures the heaviest reads and drops the schema. Never point it at a
  shared database. Last results: [perf-409](/docs/evidence/perf-409/README.md).

## Railway notes

- Apply every SQL migration in `apps/api/migrations/` in filename order before relying on persistence: `npm run migrate -w @futrob/api` runs the pending files (one transaction each, recorded in `schema_migrations`) against `DATABASE_URL`. This is the single history for product, auth (`auth_*`), `actors`/`identity_subjects` and `app_rate_limit_windows` ([ADR-0021](/docs/adr/0021-auth-and-actors-in-product-postgres.md)); do not stop at an older documented migration number. A database whose schema predates the ledger (it has tables but no `schema_migrations`) is never replayed from `0001`: the runner refuses until you record where it stands with `npm run migrate -w @futrob/api -- --baseline <N>` (`N` = number of the last migration already applied); those files are recorded, not executed.
- Set `TEST_DATABASE_URL` to run the clean/legacy migration integration suite; it creates and
  removes a uniquely named schema without touching existing schemas.
- Set `DATABASE_URL`, `BFF_SERVICE_SECRET`, `INTERNAL_JOB_SECRET`, `FUTROB_AUTH_BASE_URL`, `AUTH_INTERNAL_SECRET`, `RATE_LIMIT_FINGERPRINT_SECRET`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `EMAIL_FROM`, `WEB_BASE_URL`, `API_TRUSTED_IP_HEADER`, `RESULTS_SYSTEM_ACTOR_ID`, `SCHEDULING_SYSTEM_ACTOR_ID`, and `EA_CLUBS_BASE_URL` as service variables (`BFF_SERVICE_SECRET` ≠ `INTERNAL_JOB_SECRET`).
- Configure Resend webhook target `POST https://<api-host>/v1/notifications/webhooks/resend` for `email.bounced` and `email.complained` using `RESEND_WEBHOOK_SECRET` (`whsec_…`).
- Signed-out account deletion (`LEGAL-01` / `ADR-0030`) uses `POST /v1/public/account-deletion` and `POST /v1/public/account-deletion/confirm` (called by the rate-limited web BFF at `https://futrob.com/account/delete`).
- Sentry: set `SENTRY_DSN` (and optional `SENTRY_ENVIRONMENT`) only on the production
  service. Events send when `NODE_ENV=production` and the DSN is present. Leave both
  unset locally.
- Install command: `npm ci` from the repository root (`tsx` is in `dependencies` so `NODE_ENV=production` builds keep it available).
- Start command: `npm run start -w @futrob/api`. Railway injects `PORT`; the app reads it. The script uses `exec` so the `SIGTERM` that npm receives reaches Node; without it npm's shell dies and the drain below never runs.
- Graceful shutdown draining: set `RAILWAY_DEPLOYMENT_DRAINING_SECONDS=25` on the Railway `api` service (Railway defaults to `0`). On `SIGTERM`, `src/main.ts` stops timers, closes the HTTP server (up to 10s), drains tracked background tasks such as signed-out deletion emails (up to 10s), waits up to 2s for the provider-cache purge and raw archive, stops the rate-limit purge, closes Postgres pools (`pool.end()`, bounded in practice by `DB_STATEMENT_TIMEOUT_MS`), and flushes Sentry (up to 2s).
- Health check path: `/v1/meta/health`.
- EA egress relies on browser-like headers (`EA_CLUBS_REQUEST_HEADERS`) so Node
  requests are not blocked by EA's edge.
- A growing `retry_scheduled` queue indicates transient degradation. `dead` jobs require operator
  review after the upstream or schema issue is understood; replaying the same successful job is safe.

### Match Center rollout for existing EA team attribution

After deploying the per-leg statistics projection, identify competitions with an approved
provider slot whose recorded teams differ from the fixture. An explicit null records an
unmatched club. A legacy slot with neither attribution field uses the fixture order.
Use a read-only session on the intended environment and retain this list with the rollout
record. The general
`standings:rebuild` scan only selects legacy tables and active deductions, so it can miss
current tables with incorrect player and team contributions.

```sql
SELECT DISTINCT r.organization_id, r.competition_id
FROM official_results AS r
JOIN encounter_schedule_snapshots AS e
  USING (organization_id, competition_id, encounter_id)
CROSS JOIN LATERAL jsonb_array_elements(r.slots) AS slot
WHERE r.status = 'approved'
  AND COALESCE(slot->>'source', 'provider') = 'provider'
  AND (slot ? 'homeTeamId' OR slot ? 'awayTeamId')
  AND (slot->>'homeTeamId' IS DISTINCT FROM e.home_team_id
       OR slot->>'awayTeamId' IS DISTINCT FROM e.away_team_id)
ORDER BY 1, 2;
```

1. For each listed competition, capture the approved result IDs, revisions and slot teams,
   the standings and the affected team and player contributions before rebuilding.
2. With authorized service access and a superuser actor, call
   `POST /v1/internal/organizations/{organizationId}/competitions/{competitionId}/statistics/rebuild`
   once per pair. Record the projection counts. A 409 leaves the competition unchanged.
   Refer the bracket conflict to the organizer before retrying.
3. Check points against the recorded scores, competition rules and deductions. Verify the
   scorer and both teams against the approved slot IDs, including mixed-orientation series and
   unmatched clubs. Compare result IDs, revisions and slots with the originals. Keep failures on the rollout
   list until verified. Never reapprove a result to refresh its projection.

## Layout

Imports use the `@/` alias → `src/*` (no `../` parent paths). Configure in
`tsconfig.json` + `vite.config.ts`.

- `src/config/env.ts` — env parsing with safe defaults.
- `src/utils/` — generic helpers (dotenv load, HTTP response builders).
- `src/adapters/game-data/` — EA Clubs, manual, and registry adapters (Node egress).
- `src/adapters/identity/` — Postgres and in-memory actor-onboarding adapters.
- `src/adapters/competitions/` — organization-scoped Postgres and in-memory competition drafts.
- `src/adapters/teams/` — personal player profiles and declared game accounts.
- `src/adapters/persistence/` — Postgres health probe and an in-memory provider-match stub.
- `src/di/` — composition root (`createModules`, `createGameDataModule`).
- `src/http/` — error mapping, DTO mappers, and route registration.
- `src/app.ts` / `src/main.ts` — Hono app factory and the Node server entry.

### Results confirmation expiry

The web Cron calls `POST /v1/internal/results/confirmation-expiry/run` each minute with the
internal bearer secret. The endpoint processes up to 50 due proposals and returns
`{ "expired": 1, "skipped": 0, "conflicts": 0 }`. A proposal that changed while the batch ran
counts as a conflict and does not stop the rest; the next run sees its new state. Retry polls the
same durable pending rows; silence never approves. It accepts no caller-supplied actor or timestamp.
Each expiry asks the competition's operators to review the selection (activity and email).

Provision a dedicated actor through apps/auth and set its existing ActorId as
`RESULTS_SYSTEM_ACTOR_ID`. No Team/operator grants are needed. Without a configured, existing actor,
the runner returns 503 `results.confirmation_expiry_actor_unavailable` and changes no selection.
Apply `0051_official_selection_confirmation_deadlines.sql` while old API writers are stopped, then
start this version. Legacy deadlines use the original proposal creation plus 24 hours, as validated
for #130; proposals and prior audit remain intact.

### Upcoming match reminders

The web Cron also calls `POST /v1/internal/notifications/upcoming-matches/run` each minute.
It reminds both Teams of each OfficialMatch slot whose current start falls in the next 2 hours and
returns `{ "reminded": 1 }`. A reminder is keyed by Encounter, slot and start, so every later run
in the window finds it recorded; a slot moved to a new start is reminded again. It records as
`SCHEDULING_SYSTEM_ACTOR_ID`; without that existing actor it returns 503
`notifications.upcoming_match_actor_unavailable`.
