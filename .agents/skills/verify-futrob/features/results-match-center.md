# Results / Match Center

Two Team representatives agree on the EA matches that count for an Encounter, and an organizer reviews disputes and integrity flags. The surface is the competition encounters list and the Encounter route, driven against live web, auth, API and Postgres with EA observations synced by real provider jobs. Preview never officializes; only confirmation or an organizer approval creates an official result.

## Sub-features

- `res-list` lists the active fixture's Encounters at `/orgs/$orgId/competitions/$competitionId/encounters` (staff, `Enfrentamientos`) and `/orgs/$orgId/competitions/$competitionId/matches` (Team members, `Partidos`, only their Encounters). Rows are links named `Abrir {home} vs {away}` with round, status (`Programado`, `Pendiente de resultado`, `Resultado oficial`), kickoff in the competition time zone and slot count. States: loading (`status` `Cargando enfrentamientos`), empty (`Aún no hay enfrentamientos`), unavailable (`Competición no disponible`), error (`No pudimos cargar los enfrentamientos.` + `Reintentar`).
- `res-disputes` is the organizer queue at `/orgs/$orgId/competitions/$competitionId/disputes` (`Disputas`). Rows are links `Revisar la disputa de {home} vs {away}`. The shared `FilterBar` (form `Filtrar disputas`) filters by `Estado` and `Equipo` in the URL (`?status=disputed|organizer_review&team=<teamId>`) with chips `Quitar filtro …` and `Limpiar filtros`; filtered-empty is `Sin disputas con estos filtros`. A Team that left the queue is ignored. Back from the Encounter reopens the same filters.
- `res-preview` assigns candidates with `Usar en partido N`; `Vista previa` shows each slot and, in aggregate series, the group `Global`. No request is sent.
- `res-team` covers `Proponer selección`, `Confirmar propuesta`, `Rechazar`, `Proponer alternativa` and `Abrir disputa` in region `Selección oficial`. The proposer never gets a confirm action.
- `res-review` covers region `Revisión de la organización`: `Tomar el caso`, `Aprobar una propuesta` (radio per proposal, `Motivo`, and the checkbox `Revisé los avisos de integridad y apruebo igualmente` when flags exist) and `Devolver a selección`. Tabs `Caso actual` / `Historial`.
- `res-administrative` (#356) covers `Registrar resultado administrativo` in `Revisión de la organización`: dialog `Oficializar sin acuerdo de los equipos` with `Tipo de decisión` (`Resultado manual`, `Walkover`, `Derrota administrativa`), `Equipo ganador`, per-match `Marcador administrativo` / `Partido EA`, `Motivo` and the confirmation checkbox; then `Anular resultado` on the approved result. Entry points: `Oficializar walkover` in a reschedule's history resolved as walkover, and `Oficializar derrota` on the sanctions page. Readback: `official_results.approval_basis = 'administrative'` and `administrative_kind`, `official_selection_actions` row `administrative_result_approved`, standings via `npm run cli -- standings`, and the public calendar badge (`Walkover`, never the reason). CLI: `npm run cli -- result-administrative`.
- `res-recovery` covers version conflicts (`La selección cambió: leíste la versión N y ahora está en la M…`), unknown outcomes (`No sabemos si se guardó…` + `Reintentar` with the same command key) and redaction (`[REDACTED]`).
- `res-sync` (#365) covers `Sincronizar con EA` beside `Actualizar candidatos` in `Partidos EA candidatos`, for captains, vice-captains, staff and organizers. While it runs the button reads `Sincronizando con EA`; when the sync finishes the candidate list refreshes without a reload. States: `Última sincronización con EA a las …` with `Podrás volver a sincronizar a las …` (5-minute cooldown), EA failure (`EA no respondió…`, stored candidates stay), exhausted quota (warning + link `Ver plan y uso`), missing EA club (no button; the notice names the Team). Readback: `provider_sync_jobs` rows per club and mode (`dedupe_key`, `status`) and `GET /api/v1/encounters/<id>/provider-sync`. A reader gets 403 `game_data.encounter_sync_forbidden` and no job.
- `res-permissions` covers a roster player without result authority: no Team or review actions, and 403 on manual BFF calls.

## How to get to it (user POV)

- Organizer: org home → competition link → sidebar `Enfrentamientos` (`/orgs/$orgId/competitions/$competitionId/encounters`) → row `Abrir … vs …` → Encounter.
- Team representative: sidebar `Competiciones` (`/player/competitions`, `Mis competiciones`) → competition row, which links to `/orgs/$orgId/competitions/$competitionId/matches` (heading `Partidos`, only Encounters the actor can read) → row → Encounter. The personal shell and team activity open the same list at `/player/competitions/$competitionId/matches`. That route resolves the organization from the competitions the viewer can access, then renders the Encounter list. A competition outside that list shows `Competición no disponible` and does not request Encounters.
- Pending sidebar items and activity rows also link to these routes. A deep link to the Encounter does not prove the navigation entries above.

## Driving it with verify-futrob

Preconditions:

- `helpers/verify-futrob doctor` exits 0 with `db: ok`.
- Four disposable accounts from real signup: organizer, captain A, captain B and a reader. Concurrent roles need isolated browser sessions (separate profiles or Playwright contexts); one cookie jar per role.
- Data through the product API (`npm run cli --` or `@futrob/sdk` as the organizer): organization, published competition with rules (`officialMatchesPerEncounter`, `resolutionMode`), two approved Teams with captains, EA club connections, fixture generated at a time that matches real EA matches. Then run real sync jobs (`sync-job-enqueue <org> <club> --platform common-gen5 --edition fc27 --match-type friendlyMatch|leagueMatch|playoffMatch`, `sync-job-run`) so candidates come from persisted observations.
- Find a usable EA sample first: `GET /api/v1/game-data/clubs/<club>/matches?matchType=…` through the API (live egress) and look for a pair of clubs with several matches inside the ±6 h candidate window. X/Y vs X/Z needs three matches of one pair; flags need a match with `wasDisconnected` or partial data.

- **List.** As organizer, click the competition and `Enfrentamientos`; assert one link per paired Encounter and the status text (`Programado` after `e2e-golden-path` with no official result). Open it by clicking the row. Heading is `Enfrentamientos`. The team twin `/matches` uses heading `Partidos` and the same rows the actor may read. Without EA observations, stop here and mark `res-team` / `res-review` / `res-recovery` `verified-unreachable` (need four isolated sessions plus synced candidates).
- **Team flow.** As A, assign candidates, read `Vista previa`, `Proponer selección` → `Enviar propuesta`. As B, answer. Read back from the other captain's view and Postgres (`official_match_selections`, `official_selection_proposals`, `official_selection_actions`, `official_results`, contributions). The organizer sees region `Selección oficial` with `Actúas por` and copy `No puedes ver ni operar la selección oficial de este enfrentamiento.` — that panel is not the Team path.
- **Review.** As organizer, `Tomar el caso` with a reason, then `Aprobar una propuesta` (choose the proposal, reason, acknowledgement if flags) or `Devolver a selección`. Verify exact references in `official_results.slots`, approval basis, audit actions and contributions, plus `npm run cli -- standings`.
- **Conflict.** Open the same command dialog in two organizer sessions; submit in one, then the other. Expect 409 `results.selection_version_conflict`, the explanation, kept text and no resend.
- **Recovery.** Fail the command transport only (for example CDP `Fetch.failRequest` at request stage, then at response stage after the real server answered). Retry from the dialog and confirm the same `commandKey` and payload and identical row counts.
- **Proof.** Screenshot + ARIA per step, request bodies, and SQL readbacks before and after each mutation.

## Gotchas

- Development Postgres can be slow: commands may take tens of seconds and the BFF gives up on auth `get-session` after 10 s, answering 503 before reaching the API. The UI then shows the unknown-outcome notice; check Postgres before retrying.
- Playwright `route.fetch` resolves `localhost` to IPv4 while Vite listens on `[::1]`; use CDP `Fetch` instead to drop a real response.
- `Hubo desconexión` / `Datos parciales` candidates route a confirmed selection to `organizer_review`; approving needs the acknowledgement, and an approval without it is 409 `results.integrity_flags_not_acknowledged`.
- A reference held by a live selection cannot be proposed elsewhere (`reference_already_claimed`); returning to selection releases it.
- The organizer sees region `Selección oficial` with `Actúas por` but the server denies the Team read (`No puedes ver ni operar la selección oficial de este enfrentamiento.`); that panel is not an organizer path.
- Encounter chrome also exposes `Solicitar reprogramación` / `Actualizar reprogramaciones` and empty `Sin solicitudes de reprogramación`. Driving reschedule is not this seed (see the map README).
- `/player/competitions/$competitionId/matches` is the personal-context twin of the Team list. It uses the same rows, states and Encounter links as `/orgs/$orgId/competitions/$competitionId/matches` after it learns the organization from `GET /api/v1/competitions/mine`. The competitions index still links to the organization URL.
- Do not inject selection or result rows by SQL; read Postgres only.
