# Fixture management

An organizer generates, previews, replaces and edits a competition's calendar from the web, for every format: league, knockout, groups and knockout, league and playoffs, and Swiss. Readers and captains see the same calendar with no management controls. Swiss withdrawals and round closing stay in [swiss-format](./swiss-format.md).

## Sub-features

- `fixture-generate` is the form `Genera el calendario` on the calendar of a published competition without a fixture, for actors with `encounters.schedule.manage`. It asks only for what the format reads: `Inicio de la ronda 1` and `Días entre rondas` always, `Ida y vuelta` for league, groups and league-playoffs, `Número de grupos` and `Clasificados por grupo` for groups, `Equipos en playoffs` for league-playoffs, `Número de rondas` for Swiss.
- `fixture-preview` is `Ver vista previa`: a summary `N rondas y M enfrentamientos, del … al …. Aún no se guardó nada.` and a scrollable region `Calendario de la vista previa`, with no links. Changing any field drops the preview. `Generar calendario` saves exactly what was previewed.
- `fixture-unavailable` is the empty state with the reason: `Publica la competición para generar su calendario.` (draft), `La competición no admite generar un calendario en su estado actual.` (paused, finished, archived) or `… al menos N equipos aprobados.` (4 for groups and knockout, 2 otherwise).
- `fixture-regenerate` is `Regenerar calendario` above a generated calendar: the same form with a warning, then `Reemplazar calendario` opens an alert dialog `¿Reemplazar el calendario?`. Replacing voids the open selections (and their disputes) of the replaced Encounters. Approved official results refuse it with `Este calendario ya tiene resultados oficiales aprobados…`.
- `fixture-edit` is `Editar` beside each match row (`aria-label` `Editar {local} contra {visitante}`): `Fecha y hora` in the competition time zone, `Local` / `Visitante` for seeded matches of the same stage and group, `Motivo`, `Guardar cambios`. A place earned in an earlier round, and every Swiss pairing, only moves its date (`El cruce sale de una ronda anterior…`). An Encounter with a selection or official result refuses with `Este enfrentamiento ya tiene una selección o un resultado oficial…`.

## How to get to it (user POV)

- Calendar: competition sidebar `Calendario`, or `/orgs/$orgId/competitions/$competitionId/fixture`.
- BFF under `/api/v1/organizations/$organizationId/competitions/$competitionId`: POST `fixture/preview`, POST `fixture`, PATCH `fixtures/$fixturePlanId/encounters/$encounterId`.

## Driving it with verify-futrob

Preconditions:

- `helpers/verify-futrob doctor` exits 0, on Postgres (`DATABASE_URL`) owned by this worktree.
- Signed-in organizer, and a roster player or reader of the same organization.

Steps:

1. **Unavailable.** Open the calendar of a league draft: read `Publica la competición para generar su calendario.` and no `Ver vista previa`.
2. **Generate a league.** Publish a league with four approved Teams. Open the calendar, read `Todos contra todos entre los 4 equipos aprobados.`. Submit empty: read `Indica una fecha y hora futuras.`. Fill `Inicio de la ronda 1`, check `Ida y vuelta`, choose `Ver vista previa`. Read the summary, then `Generar calendario`. Read `Calendario generado.` and the calendar. Read it back with `npm run cli -- fixture-current <orgId> <compId>`.
3. **Other formats.** Repeat step 2 for groups and knockout (8 Teams, `Número de grupos` 2) and league and playoffs (`Equipos en playoffs` 4). Snapshot the fields each format asks for.
4. **Edit.** Choose `Editar` on a first-round match. Choose `Guardar cambios` with a reason and nothing changed: read `Cambia la fecha, la hora o el cruce antes de guardar.`. Move `Fecha y hora`, save, read `Enfrentamiento actualizado.` and the moved row. Read back `scheduledStartAt` with `fixture-current`.
5. **Regenerate.** Choose `Regenerar calendario`, preview, `Reemplazar calendario`, confirm in the dialog. Read `Calendario reemplazado.` and a `generationVersion` one higher in `fixture-current`.
6. **Permissions.** As the roster player, open the calendar: no `Regenerar calendario`, no `Editar`, no form. Manual POST / PATCH to the BFF paths answer 403.

Proof: ARIA snapshot and screenshot per step, the `fixture-current` transcript for each readback, and the actor used.

## Known limits

- The preview saves nothing. Confirming sends its seed, so a Team approved in between refuses the generation with `Los equipos aprobados cambiaron desde esta vista previa…` and the form asks for a new preview.
- Generating fixes `generationVersion` per attempt, so a double click replays. Different values against an existing plan read `Ya existe un calendario generado con otros datos`.
- A long-lived signup session can paint `No pudimos cargar el calendario.` + `Reintentar` on a draft calendar. A fresh load of the same URL shows the publish-first empty (`Aún no hay calendario` / `Publica la competición para generar su calendario.`). Retry once, or open the URL in a new session, before treating it as a missing empty-state.
