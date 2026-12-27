# Fixture management

An organizer generates, previews, replaces and edits a competition's calendar from the web, for every format: league, knockout, groups and knockout, league and playoffs, and Swiss. Readers with `encounters.read` but without `encounters.schedule.manage` see the calendar without management controls. Captain status alone does not grant access to the organizer calendar. Swiss withdrawals and round closing stay in [swiss-format](./swiss-format.md).

## Sub-features

- `fixture-generate` is the form `Genera el calendario` on the calendar of a published competition without a fixture, for actors with `encounters.schedule.manage`. It asks only for what the format reads: `Inicio de la ronda 1` and `Días entre rondas` always, `Ida y vuelta` for league, groups and league-playoffs, `Número de grupos` and `Clasificados por grupo` for groups, `Equipos en playoffs` for league-playoffs, `Número de rondas` for Swiss.
- `fixture-preview` is `Ver vista previa`: a summary `N rondas y M enfrentamientos, del … al …. Aún no se guardó nada.` and a scrollable region `Calendario de la vista previa`, with no links. Changing any field drops the preview. `Generar calendario` saves exactly what was previewed.
- `fixture-unavailable` is the empty state with the reason: `Publica la competición para generar su calendario.` (draft), `La competición no admite generar un calendario en su estado actual.` (registration, paused, finished, archived) or `… al menos N equipos aprobados.` (4 for groups and knockout, 2 otherwise).
- `fixture-regenerate` is `Regenerar calendario` above a generated calendar: the same form with a warning, then `Reemplazar calendario` opens an alert dialog `¿Reemplazar el calendario?`. Replacing voids the open selections (and their disputes) of the replaced Encounters. Approved official results refuse it with `Este calendario ya tiene resultados oficiales aprobados…`.
- `fixture-bracket` opens from the competition sidebar `Bracket` or `/orgs/$orgId/competitions/$competitionId/bracket`. Follow a team, switch to `Lista`, reload, open an encounter and go back. Check the view and team remain selected. Clear the filter and return to `Cuadro`. On a phone switch rounds and check that following a team opens its latest assigned round. In a cup with a pending tie, check the highlighted slot and open and cancel `Resolver empate` as an organizer. Readers without schedule management see the pending place without the action. Verify that a non-member cannot read the draw through the direct URL.
- `fixture-calendar` opens on `Jornadas` for non-Swiss fixtures. Switch to `Agenda` or `Mes` on desktop and mobile. Pick a date, open the encounter, and return via `Calendario`. Verify the team, round, view and selected date. The mobile filters are under `Filtrar enfrentamientos`.
- `fixture-edit` opens from `Acciones de {local} contra {visitante}` → `Editar enfrentamiento`. The same menu offers `Ver enfrentamiento`. The form includes `Fecha` and `Hora` in the competition time zone, `Local` / `Visitante` for seeded matches of the same stage and group, `Motivo`, `Revisar cambios`, `Guardar cambios`. A place earned in an earlier round, and every Swiss pairing, only moves its date (`El cruce sale de una ronda anterior…`). An Encounter with a selection or official result refuses with `Este enfrentamiento ya tiene una selección o un resultado oficial…`.

- In a date or time field, use the calendar or clock button. Move between dates with the arrow keys and across months with Page Up and Page Down. Select a suggested time and change a minute. Confirm that Cancel or Escape preserves the field. Apply and verify the wall time and competition zone before using the preview. On a phone, check that the actions stay visible when the sheet scrolls.

## How to get to it (user POV)

- Calendar: competition sidebar `Calendario`, or `/orgs/$orgId/competitions/$competitionId/fixture`.
- BFF under `/api/v1/organizations/$organizationId/competitions/$competitionId`: POST `fixture/preview`, POST `fixture`, PATCH `fixtures/$fixturePlanId/encounters/$encounterId`.

## Driving it with verify-futrob

Preconditions:

- `helpers/verify-futrob doctor` exits 0, on Postgres (`DATABASE_URL`) owned by this worktree.
- Signed-in organizer, and a roster player or reader of the same organization.

Steps:

1. **Unavailable.** Open the calendar of a league draft: read `Publica la competición para generar su calendario.` and no `Ver vista previa`.
2. **Generate a league.** Publish a league with four approved Teams. Open the calendar, read `Todos contra todos entre los 4 equipos aprobados.`. Submit empty: read `Indica una fecha y hora futuras.`. Fill `Inicio de la ronda 1`, check `Ida y vuelta`, choose `Ver vista previa`. Read the summary, then `Generar calendario`. Read `Calendario generado.` and the calendar. Read it back with `npm run cli -- fixture-current <orgId> <compId> --actor <organizer>`.
3. **Other formats.** Repeat step 2 for groups and knockout (8 Teams, `Número de grupos` 2) and league and playoffs (`Equipos en playoffs` 4). Snapshot the fields each format asks for.
4. **Edit.** Choose `Acciones de {local} contra {visitante}` → `Editar enfrentamiento` on a first-round match. Choose `Revisar cambios` with a reason and nothing changed: read `Cambia la fecha, la hora o el cruce antes de guardar.`. Change `Hora`, choose `Revisar cambios`, compare the two kickoffs, choose `Editar` and verify the draft, then review again and choose `Guardar cambios`. Read `Enfrentamiento actualizado.` and the moved row. Read back `scheduledStartAt` with `fixture-current`.
5. **Regenerate.** Choose `Regenerar calendario`, preview, `Reemplazar calendario`, confirm in the dialog. Read `Calendario reemplazado.` and a `generationVersion` one higher in `fixture-current`.
6. **Permissions.** With read access only, open the calendar: no `Regenerar calendario`, no encounter actions menu, no form. Without `encounters.read`, expect `Competición no disponible` on the direct route. Manual POST / PATCH to the BFF paths answer 403.

Proof: ARIA snapshot and screenshot per step, the `fixture-current` transcript for each readback, and the actor used.

## Gotchas

- The preview saves nothing. Confirming sends its seed, so a Team approved in between refuses the generation with `Los equipos aprobados cambiaron desde esta vista previa…` and the form asks for a new preview.
- Generating fixes `generationVersion` per attempt, so a double click replays. Different values against an existing plan read `Ya existe un calendario generado con otros datos`.
