# Sanctions

An organizer or competition staff records sanctions on a Team or a player (warning, point deduction, suspension, administrative defeat) and revokes them with a reason; sanctions are never deleted (ADR-0028). The affected Team reads its own on `Mi equipo`. A point deduction moves the standings; revoking it restores them.

## Sub-features

- `sanctions-list` is the `Sanciones de la competición` region. The latest team is expanded. Each team button shows counts and toggles its compact rows. Toggle `Resumen de sanción` with the arrow to check the reason and effect or revocation in place. Close it with the same control and check that focus stays on the arrow. Open a row for `Detalle de la sanción` with the reason, effect, `Datos de auditoría` and any revocation date and reason. Empty: `Sin sanciones`. A 403 shows `Sanciones no disponibles` with `Volver a la competición`. A 404 always shows `Competición no encontrada` with `Volver al espacio personal`. It also offers `Volver a la organización` when both the organization profile and competition list are readable.
- `sanctions-defeat` opens Match Center from an active administrative defeat tied to an Encounter. The operator needs both `competitions.sanctions.read` and `encounters.results.approve` for the shortcut.
- `sanctions-impose` is the header button `Sancionar` (only with `competitions.sanctions.manage`): dialog `Nueva sanción` with `A quién`, `Tipo`, `Equipo`, `Jugador`, `Puntos a descontar` / `Partidos de suspensión` / `Partido`, `Motivo`, `Registrar sanción`.
- `sanctions-revoke` is `Revocar` in the detail of an active sanction: dialog `Revocar sanción` with `Motivo`. The row stays as `Revocada`; a revoked row has no `Revocar`.
- `sanctions-team` is the `Sanciones` section under the roster on `Mi equipo` and `Plantilla` (org and player routes): read-only table `Sanciones del equipo`, or `Tu equipo no tiene sanciones en esta competición.`
- `sanctions-standings` is a point deduction lowering `Pts` on `Clasificación`, and revoking it restoring them.
- `sanctions-activity` is the activity feed lines `El organizador impuso una sanción` / `El organizador revocó una sanción` for the organization and the affected Team. They open `Sanciones` for the organization and `Mi equipo` for the Team.

## How to get to it (user POV)

- Operator: competition sidebar `Sanciones`, or `/orgs/$orgId/competitions/$competitionId/sanctions`. The item needs `competitions.sanctions.read` (organizer, organization staff, competition staff).
- Native operators open **Más → Sanciones** at the same competition path. Mobile lists sanctions and links to the result review. Imposing and revoking remain web actions.
- Team: competition sidebar `Mi equipo`, `/orgs/$orgId/competitions/$competitionId/team` or `/player/competitions/$competitionId/team`, and their `/roster` destinations for captains.
- BFF under `/api/v1/organizations/$organizationId/competitions/$competitionId`: `GET`/`POST sanctions`, `POST sanctions/$sanctionId/revoke`, `GET teams/$teamId/sanctions`.
- CLI: `sanction-list`, `sanctions-smoke`.

### Web administrative defeat

Expand the team, open an active administrative defeat and use **Oficializar derrota** in its detail. Check that the draft waits for a fresh sanctions read and preselects the opposing team. On an already approved encounter, the same link must open **Resumen** with the official score. Opening **Expediente** must leave the form closed and preserve authorized annulment.

Save the original link, revoke the sanction in another tab while the encounter has no approved result, then revisit the link. Verify a focused warning, no dialog and no result mutation. Follow **Ver sanciones** with the keyboard and check the refreshed row shows **Revocada** without a shortcut. A rejected read must disclose no reasons. A transient error offers retry. Revocation while a valid draft is already open is still checked by the API on submission.

### Native administrative defeat

On iOS and Android, capture the list, then tap **Oficializar derrota**. Verify the penalized team, locked rival winner, each proposed 3–0 in fixture order and the aggregate. Cancel and return to the list. A revoked or mismatched sanction must not open a linked draft. Check that readers without approval see no shortcut and denied actors see no reasons.

Reopen, enter a separate reason, confirm explicitly and verify one approval with the sanction ID as its origin. Compare the standings before and after, then void the result and verify the original totals and a closed form. Retain snapshots, screenshots and sanitized audit readbacks. Revocation alone does not void the result.

## Driving it with verify-futrob

Preconditions:

- `helpers/verify-futrob doctor` exits 0, on Postgres (`DATABASE_URL`).
- A signed-in organizer whose actor id is known, a published competition with at least two approved Teams, and a second actor outside the organization.
- `FUTROB_INTERNAL_JOB_SECRET` equal to `apps/api/.env`.

Steps:

1. **API twin.** `npm run cli -- sanctions-smoke <orgId> <compId> <teamId> --outsider <actorId> --actor <organizer>`. Exit 0 with every check `✓`: outsider 403 on impose and revoke, `PTS` drops by 3 and returns.
2. **Empty.** Open `Sanciones` on a competition without sanctions: `Sin sanciones`.
   - **With sanctions.** Check that opening another team collapses the first. Use `Todas`, `Vigentes`, `Revocadas`, search by team, player or reason and use `Filtros` for `Tipo` and `Sancionado`. Reload to check the filters persist. Try an unmatched search, then `Limpiar filtros`. Open a row on desktop and mobile, expand `Datos de auditoría`, then press Escape and check focus returns to the row.
3. **Impose.** Choose `Sancionar`. Submit empty: read `Elige el equipo.` and `Escribe un motivo de al menos 3 caracteres.`. Choose `Descuento de puntos`, a Team, `Puntos a descontar` 1.9 and a reason: submitting shows `Escribe un número entero entre 1 y 100.` without recording it. Replace with 2 and choose `Registrar sanción`. The row reads `−2 puntos` and `Vigente`. Read it back with `npm run cli -- sanction-list <orgId> <compId> --actor <organizer>`.
4. **Standings.** Open `Clasificación`: the Team's `Pts` is 2 lower than before (with no matches it is `-2`).
5. **Player sanction.** `A quién` = `Jugador`: `Tipo` only offers `Advertencia` and `Suspensión`.
6. **Revoke.** Open the row, choose `Revocar`, write a reason and confirm with `Revocar sanción`. The detail reads `Revocada` with date and reason and has no `Revocar`. `Clasificación` is back.
7. **Team view.** As a roster player of that Team, open `Mi equipo`: section `Sanciones` lists both, without buttons. Apply a role and a search with no matches. Both sanctions must remain visible. Clear the filters and check that the full roster returns. A player of another Team does not see them.
8. **Permissions.** As a roster player, the sidebar has no `Sanciones`; opening the URL shows `Sanciones no disponibles`. Manual POSTs to the BFF answer 403.
9. **Missing competition.** As an organizer with organization-wide sanctions read access, open the sanctions URL with a nonexistent competition id. Check that the sanctions request returns 404 and that `Volver a la organización` opens `/orgs/$orgId`. With the organization permission request delayed, Tab to the personal exit. Once the organization exit appears, press Enter and confirm that `/player` loads. Repeat with organization-wide sanctions read access but without `organizations.read` or `competitions.read`. Follow `Volver al espacio personal` and confirm that `/player` loads. Actors without organization-wide sanctions read access still receive 403 for the missing competition.
10. **Activity.** Follow each sanction feed entry as the organizer to `Sanciones` and as the affected Team to `Mi equipo`.

Proof: ARIA snapshot and screenshot per step, the CLI transcripts with exit codes, and the actor used.

## Gotchas

- `draft` and `archived` competitions refuse impose and revoke with `En el estado actual de la competición no se pueden registrar ni revocar sanciones.`
- Suspensions and administrative defeats change no result and no table row by themselves (ADR-0028). An actor with `encounters.results.approve` sees `Oficializar derrota` on an active administrative defeat with an Encounter; it opens the Match Center administrative result prefilled with the sanction as origin (#356; see results-match-center `res-administrative`).
- The table stores `pointsDeducted`; a snapshot written before migration 0066 reads 0 until the next rebuild.
- An imposed sanction can produce a team or player email according to recipient preferences. Verify delivery separately with an isolated inbox. A feed row alone cannot prove delivery.
