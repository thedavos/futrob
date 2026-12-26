# Encounter candidate association

Results owns eligibility of a `ProviderMatch` for an `Encounter`. Game-data keeps the observation. Persistence is `apps/api/migrations/0046_encounter_candidates.sql` with `PostgresEncounterCandidateAssociationRepository` (in-memory twin for DB-less runs).

## Product defaults

- Window is DEC-023. `CANDIDATE_WINDOW_HALF_HOURS = 6`. Inclusive `[from, to]` around the start of each OfficialMatch slot (`candidateWindowsFor`); an Encounter whose slots start far apart is searched in several windows, never in the gap between them (#360).
- Per-competition 1–24h configuration is not in this wave.
- DEC-024. Recalc after `scheduling.encounter-rescheduled` keeps prior rows and sets `eligible = false` when they leave the new window. It inserts newly in-window refs. It does not mutate `OfficialMatchSelection` slots.

## Postgres schema

```sql
CREATE TABLE IF NOT EXISTS encounter_candidates (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  encounter_id TEXT NOT NULL,
  provider_key TEXT NOT NULL,
  external_match_id TEXT NOT NULL,
  eligible BOOLEAN NOT NULL,
  associated_at TIMESTAMPTZ NOT NULL,
  last_evaluated_at TIMESTAMPTZ NOT NULL,
  UNIQUE (organization_id, encounter_id, provider_key, external_match_id)
);

CREATE TABLE IF NOT EXISTS encounter_candidate_sets (
  organization_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  encounter_id TEXT NOT NULL,
  generation INTEGER NOT NULL,
  PRIMARY KEY (organization_id, encounter_id)
);

CREATE INDEX IF NOT EXISTS encounter_candidates_encounter_eligible_index
  ON encounter_candidates (organization_id, encounter_id, eligible);
```

Do not copy score, clubs, players, or raw payload into this table. Join `provider_matches` by `(provider_key, external_match_id)` when a projection needs observation fields. Adapters must filter every query by `organization_id`.

`id` is deterministic: `{organizationId}:{encounterId}:{providerKey}:{externalId}`. Upsert keeps that primary key. `replaceForEncounter` upserts the new set and deletes only the rows that left it, so a concurrent `writeIfEligible` never sees a row vanish and reappear.

`encounter_candidate_sets.generation` is the compare-and-swap token for a full-set reconcile. `replaceForEncounter` must no-op and return `conflict` when `expectedGeneration` does not match. Associate and recalc re-read the Encounter and retry, so a stale window cannot overwrite a newer recalc. `loadForEncounter` reads the generation before the rows: under `READ COMMITTED` each statement has its own snapshot, so a set committed between the two reads makes the caller's swap conflict and retry instead of deleting the new rows.

`writeIfEligible` is the select conditional write. Adapters must re-read eligibility and persist the selection in one Encounter-scoped critical section (in-memory mutex; Postgres runs one transaction that takes `SELECT ... FOR SHARE` on the required rows, so a concurrent replace waits until it ends). Recalc that marks a row ineligible before that write makes select fail with `results.candidate_not_associated`.

## Application API

An Encounter takes candidates from one source, its competition's `resultSource` (ADR-0035).
`SchedulingEncounterReader` sets `acceptsProviderMatches` on the Encounter snapshot from
`CompetitionResultSourceReader` (`@futrob/competitions`). When it is false only references with
`providerKey: "manual"` may be candidates, even when both clubs also play an EA competition in the
same window; when it is true a manual reference never may. Associate, recalc and the list filter by
that rule, and every command that officializes a reference goes through `writeIfEligibleFor`, which
fails with `results.candidate_not_associated` whatever the stored rows say. Administrative scores
carry no reference and still work.

### Manual captures

Captures live in game-data's `manual_match_captures` (migration 0092), never in the shared
`provider_matches`: they belong to one organization and Encounter. `ResultSourceMatchReader`
(`apps/api/src/adapters/results/bridges.ts`) reads them as `ProviderMatch` values whose clubs are
the Encounter's Teams and whose players are profiles, and only through their own organization and
Encounter. What nobody records by hand (minutes, rating, passes…) is `null`.

`POST /organizations/{organizationId}/encounters/{encounterId}/manual-candidates` runs
`CaptureManualCandidatesFlow`: one transaction under the Encounter lock stores the capture and
associates it. It needs the authority of the selection command that follows: the captain or
vice-captain of `actingTeamId`, or `encounters.results.approve` without a Team. The same content
returns the stored capture, so a retry adds nothing and a rival who types an identical result
confirms the pending proposal when they send it as an alternative. A capture is refused until every slot has
reached its scheduled start (`game_data.manual_capture_slot_not_started`), and it can only fill the
slot it was typed in for: every selection command rejects another one with
`results.captured_slot_mismatch`. It is dated at its slot's
start, so a reschedule beyond the window withdraws it like any candidate. Capturing records no
activity; the proposal does.

- `AssociateEncounterCandidatesUseCase` upserts the current window. Idempotent.
- `RecalculateEncounterCandidatesUseCase` is the same reconcile keyed by `encounterId`. The schedule change handoff (negotiated changes and direct fixture edits) and `EncounterParticipantsChangePort` (advancement, Swiss rounds and fixture pairing edits) call it.
- `InvalidateEncounterCandidatesUseCase` withdraws every candidate's eligibility and keeps the rows. `EncounterParticipantsChangePort` calls it before recalculating. `EncounterStartChangePort` calls it alone when a direct fixture edit moves the start (#360) and when an accepted or organizer-resolved reschedule moves any slot, slot 2 alone included (#378). It runs in the same transaction and Encounter lock as the new schedule, so a match of the previous start cannot be officialized before the handoff recalculates the new window, and a failure rolls the schedule change back.
- `SelectOfficialMatchesUseCase` requires an associated row with `eligible = true`. Code `results.candidate_not_associated` otherwise. Failed select does not overwrite the previous selection.

`ListEncounterCandidatesUseCase` stays a live window read. It searches `candidateSearchWindowsFor`, the slot windows with overlapping ones merged, lists a match found by two windows once (by provider reference) and returns `windows`. `window` is the span from the first to the last window, kept for older clients. The SDK and the web BFF parse with `listEncounterCandidatesReadSchema`, which reads a response from an API that predates `windows` as its one `window`, because the web Worker can deploy first. Persist is for history and select integrity.

## DI and consumers

Wired in `apps/api/src/di/results.module.ts`:

- `EncounterCandidateAssociationRepository`: the Postgres adapter exists; the module picks it when a pool is available (see `results.module.ts`).
- `associateEncounterCandidates` and `recalculateEncounterCandidates` on the results module.

The productive provider-sync job completes through
`AssociateSyncedProviderMatches` in `apps/api`. The internal enqueue route
`POST /internal/game-data/sync-jobs` persists the job; its `/:jobId/run` and
`/run-next` consumers call the composed `executeProviderSyncJob`. A one-minute
Cron also calls `POST /internal/game-data/sync-jobs/enqueue-due`. That call
lists connected EA clubs on `scheduled` or `awaiting_selection` slots whose
start falls inside the candidate window and persists one recent-matches job per
club and EA match type. Slots of competitions whose `resultSource` is `manual` (ADR-0035)
are left out before the limit, through `CompetitionResultSourceReader`, so they create no job, spend no quota and take no room from EA ones. An active job, or a finished job newer than the
15-minute cooldown, is excluded before limiting the read to 240 targets. Never-synced
targets precede the oldest completed syncs, so the 20-job tick cap advances through
all eligible clubs without a process-local cursor or a raw-slot prefix limit.
Only organizations whose effective plan grants `automaticProviderSync` (Pro and League,
ADR-0025) get automatic jobs: `EnqueueDueProviderSyncsUseCase` reads each organization's
plan once per run through `AutomaticProviderSyncAccessPort` (wired to billing's
`CheckOrganizationFeatureUseCase`), skips the rest before reserving quota and reports them
as `skippedByPlan` (one per club and match type). When skipped organizations fill a page,
the next read excludes them, so they never starve eligible ones. A plan change applies on
the next run. Manual syncs are not gated by the feature, only by the monthly quota
(`402 game_data.sync_quota_exhausted`).

A person syncs one Encounter from the Match Center («Sincronizar con EA», #365) through
`POST /encounters/{encounterId}/provider-sync`, and follows it with `GET` on the same path.
`EncounterProviderSyncFlow` (`apps/api/src/application/game-data/`) requires
`encounters.official-selection.propose` on the Encounter (captains, vice-captains, staff,
organizers). An actor who only reads the Encounter or its organization gets
`403 game_data.encounter_sync_forbidden`; anyone else gets 404. It resolves both Teams' EA
clubs on the server (`409 game_data.encounter_clubs_not_connected` with `details.sides`), after
refusing a `manual` competition with `409 game_data.encounter_result_source_manual`,
and asks `RequestProviderSyncUseCase` for both clubs in every mode the cron syncs
(`PROVIDER_SYNC_MATCH_TYPES`), so manual and automatic syncs share dedupe keys. A target
with an active job, or one finished within `PROVIDER_SYNC_MANUAL_COOLDOWN_MS` (5 minutes),
is left as is and charged nothing. A `402` means the quota stopped every new job; jobs it
created before running out still run. The response summarizes the latest job of each target
(`idle`, `syncing` with the next retry, `succeeded` or `failed` with `cooldownUntil`) and lists
the jobs created, which the web Worker publishes to `JOB_QUEUE`. A failed sync never deletes
stored candidates. The web polls the `GET` while `syncing` and refetches the candidates when
it finishes. «Actualizar candidatos» only rereads stored candidates. The internal
`POST /internal/game-data/sync-jobs` stays for operators (`npm run cli -- sync-job-enqueue`).
The worker publishes only the ids created
in that tick. After game-data commits the raw
observations, normalized matches and the job's `ingested_matches_json` checkpoint
in one transaction, the completion resolves connected Teams in the
job's organization, finds Scheduling encounters for both clubs inside the candidate
window and calls `associateEncounterCandidates`. The job is not marked `succeeded`
until that work finishes. A process crash leaves its running lease reclaimable; a
typed Results failure schedules the same durable job with its original `results.*`
code. Retry resumes the persisted discovery descriptors, even if EA no longer returns
those recent matches. `NULL` means ingestion pending; `[]` means a completed empty
ingestion. Migration `0049_provider_sync_ingestion_checkpoint.sql` leaves legacy jobs
pending ingestion. Replays converge through the existing provider and candidate identities.
`maxAttempts` still bounds provider ingestion failures. Once ingested, typed completion
failures remain `retry_scheduled` with capped backoff rather than dead-lettering unfinished
association work; thrown failures leave a reclaimable lease. Permanent completion
failures require operator attention and do not masquerade as successful syncs.

The public `EncounterWindowReaderPort` is read-only and separate from Scheduling's
request/negotiation repository (#121). It finds an Encounter when its start or the start of
any of its `official_matches` slots falls inside the range (#360), so a match played near a
slot 2 moved on its own is associated by the sync.
No selection/confirmation contract changes are needed by #127.

Not covered here:

- `apps/api/src/di/scheduling.module.ts` (`OfficialResultFixtureEditGuard` still blocks reschedule after a proposal).
- OpenAPI, SDK, HTTP associate/recalc routes.

Applied reschedules are consumed from Scheduling's durable application handoff by
`RecalculateRescheduledCandidates`, which calls
`recalculateEncounterCandidates.execute({ organizationId, encounterId })` after the new slot starts
are committed. By then the application already withdrew every candidate (#378); the recalculation
makes the in-window ones eligible again and leaves the rest as ineligible evidence. See [scheduling-reschedule-negotiation.md](./scheduling-reschedule-negotiation.md).
