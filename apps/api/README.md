# @futrob/api

Product HTTP API for Futrob. Hono on Node, deployed to Railway. It serves the
current `/api/v1` OpenAPI contract on top of the same `@futrob/<bc>` use cases
that `apps/web` uses, and owns Node egress to EA Clubs plus Postgres.

```text
Browser/UI → apps/web → HTTP → apps/api (Hono/Node on Railway) → Postgres
                                    ↘ EA Clubs via Node fetch (adapters here)
```

Business logic stays in `@futrob/<bc>` packages (`game-data`, `organizations`,
…). This app only holds adapters, DI, and HTTP wiring.

## Endpoints (`/api/v1`)

The list below highlights selected routes. The complete HTTP contract is maintained in
[`packages/api-contracts/openapi`](/packages/api-contracts/openapi); fixture, roster, official-result,
standings and ranking resources also have implementations under `src/http/routes/`.

Meta / contract:

- `GET /meta/ping` — service ping (`pingResponseSchema`).
- `GET /meta/health` — `SELECT 1` against Postgres when `DATABASE_URL` is set,
  otherwise `db: "skipped"`.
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

The web BFF exposes `POST /api/v1/game-data/sync-jobs` on the `apps/web` host; it is intentionally not
part of this Railway API's OpenAPI document. It uses the Better Auth session and requires effective
`organizations.read` access for the submitted tenant before it persists through the internal API and
publishes only `jobId` and `requestId` to `JOB_QUEUE`. Queue deliveries use the
durable `availableAt` value for delayed retries, stop after the configured attempts, and fall through
to `futrob-job-dlq`. A one-minute Cron calls `POST /internal/game-data/sync-jobs/enqueue-due`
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
five-minute stale window is used only after transient provider failures. Recent matches are not
served stale; immutable observations and normalized matches remain the durable source. Retries are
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
- `POST /organizations/:organizationId/invitations` — organization-level staff invitations only.
- `POST /organizations/invitations/accept`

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
npm run api:start      # run once (tsx)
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

| Variable                     | Required           | Default                                       | Purpose                                                                            |
| ---------------------------- | ------------------ | --------------------------------------------- | ---------------------------------------------------------------------------------- |
| `PORT`                       | no                 | `8787`                                        | HTTP listen port                                                                   |
| `NODE_ENV`                   | no                 | `development`                                 | Runtime mode                                                                       |
| `DATABASE_URL`               | no (prod: yes)     | unset                                         | Postgres (Neon in dev, Railway in prod); also required to sign in                  |
| `INTERNAL_JOB_SECRET`        | yes                | unset                                         | Shared with `apps/web` for trusted BFF calls (game-data, orgs, …)                  |
| `RESULTS_SYSTEM_ACTOR_ID`    | for Results expiry | unset                                         | Existing actor provisioned through apps/auth; automatic audit uses capacity=system |
| `INITIAL_SUPERUSER_ACTOR_ID` | no                 | unset                                         | Seeds and audits the first superuser; must be an existing actor                    |
| `EA_CLUBS_BASE_URL`          | no                 | `https://proclubs.ea.com/api/fc`              | EA Clubs egress base                                                               |
| `CORS_ORIGINS`               | no                 | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated browser origins allowed to call the API                            |

Local file:

```bash
cp apps/api/.env.example apps/api/.env
# edit DATABASE_URL / PORT as needed
npm run api
```

`src/main.ts` loads `apps/api/.env` via `src/utils/load-dotenv.ts` (does not override vars already set in the shell). `.env` is gitignored; commit only `.env.example`.

## Railway notes

- Apply every SQL migration in `apps/api/migrations/` in filename order before relying on persistence: `npm run migrate -w @futrob/api` runs the pending files (one transaction each, recorded in `schema_migrations`) against `DATABASE_URL`. This is the single history for product, auth (`auth_*`), `actors`/`identity_subjects` and `app_rate_limit_windows` ([ADR-0021](/docs/adr/0021-auth-and-actors-in-product-postgres.md)); do not stop at an older documented migration number. A database whose schema predates the ledger (it has tables but no `schema_migrations`) is never replayed from `0001`: the runner refuses until you record where it stands with `npm run migrate -w @futrob/api -- --baseline <N>` (`N` = number of the last migration already applied); those files are recorded, not executed.
- Set `TEST_DATABASE_URL` to run the clean/legacy migration integration suite; it creates and
  removes a uniquely named schema without touching existing schemas.
- Set `DATABASE_URL`, `INTERNAL_JOB_SECRET`, and `EA_CLUBS_BASE_URL` as service variables.
- Sentry: set `SENTRY_DSN` (and optional `SENTRY_ENVIRONMENT`) only on the production
  service. Events send when `NODE_ENV=production` and the DSN is present. Leave both
  unset locally.
- Start command: `npm run start -w @futrob/api`. Railway injects `PORT`; the app reads it.
- Health check path: `/api/v1/meta/health`.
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
   `POST /api/v1/internal/organizations/{organizationId}/competitions/{competitionId}/statistics/rebuild`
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

The web Cron calls `POST /api/v1/internal/results/confirmation-expiry/run` each minute with the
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

The web Cron also calls `POST /api/v1/internal/notifications/upcoming-matches/run` each minute.
It reminds both Teams of each OfficialMatch slot whose current start falls in the next 2 hours and
returns `{ "reminded": 1 }`. A reminder is keyed by Encounter, slot and start, so every later run
in the window finds it recorded; a slot moved to a new start is reminded again. It records as
`SCHEDULING_SYSTEM_ACTOR_ID`; without that existing actor it returns 503
`notifications.upcoming_match_actor_unavailable`.
