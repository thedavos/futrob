# Competition lifecycle

An organizer with `competitions.publish` pauses, resumes, finishes and archives a competition, and deletes a never-published draft, from `Gestionar` on the competition overview (issue #355). Finishing or deleting a draft frees an active competition slot of the plan; pausing keeps it. Every change writes an `organization_operation_audit` entry in the same transaction.

## Sub-features

- `lifecycle-card` is the `Ciclo de vida` section in the overview’s `Gestionar` popover. Opening a confirmation closes the popover. Verify that only the alert remains, Cancel has focus, and Escape or Cancel returns focus to `Gestionar`. Its caption explains the current status, its plan slot and its portal visibility. Buttons by status: `draft` → `Eliminar borrador`; `published` → `Pausar`, `Finalizar`; `paused` → `Reanudar`, `Finalizar`; `finished` → `Archivar`; `registration` and `archived` → none.
- `lifecycle-pause` is `Pausar` → dialog `¿Pausar la competición?` (keeps the slot, stays on the portal, no new entries or reschedule requests).
- `lifecycle-resume` is `Reanudar`, without a dialog.
- `lifecycle-finish` is `Finalizar` → dialog `¿Finalizar la competición?` with the count of unofficial encounters (`Quedan N enfrentamientos sin resultado oficial…`) and an optional `Motivo (opcional)` that lands in the audit.
- `lifecycle-archive` is `Archivar` → dialog `¿Archivar la competición?`; the portal answers 404 afterwards.
- `lifecycle-delete-draft` is `Eliminar borrador` → dialog `¿Eliminar el borrador?`; on success the app opens the competitions list.
- `lifecycle-audit` is the audit rows `Competición pausada`, `Competición reanudada`, `Competición finalizada`, `Competición archivada`, `Borrador eliminado` (the deleted draft keeps its name and id but has no link).
- `lifecycle-quota` is `Plan y uso` and `POST /competitions` answering 402 `competitions.plan_limit_reached` until a slot is freed.
- `lifecycle-gates` is the server refusing new entries (`competitions.registration_closed`) and new schedule-change requests (`scheduling.rescheduling_disabled`) in `paused`, `finished` and `archived`, while a request opened before the pause can still be accepted, rejected or countered within its deadline.

## How to get to it (user POV)

- Operator: competition sidebar `Resumen`, or `/orgs/$orgId/competitions/$competitionId`. The lifecycle section needs `competitions.publish` (organizer, organization staff, competition staff); without it the lifecycle actions are absent.
- BFF under `/api/v1/organizations/$organizationId/competitions/$competitionId`: `POST pause`, `POST resume`, `POST finish` (`{ confirmUnofficialEncounters?, reason? }`), `POST archive`, `DELETE` (draft only).
- CLI: `comp-pause`, `comp-resume`, `comp-finish [--confirm-unofficial] [--reason]`, `comp-archive`, `comp-delete-draft`.

## Driving it with verify-futrob

Preconditions:

- `helpers/verify-futrob doctor` exits 0, on the worktree's own Postgres (`DATABASE_URL`), never a shared database.
- A signed-in organizer of a Free organization with one published competition (two approved Teams, fixture generated), and a second actor outside the organization.

Steps:

1. `npm run cli -- comp-create <orgId> "Liga Dos" --actor <organizer>` → exit 1 with `competitions.plan_limit_reached` (402).
2. Overview → `Gestionar` → `Pausar` → confirm. Read back: status badge `Pausada`, portal still opens, step 1 still answers 402.
3. `Reanudar`. Then `Finalizar` → the dialog lists the unofficial encounters → type a reason → confirm. Read back: badge `Finalizada`, `Plan y uso` shows the slot freed, the portal shows the competition.
4. Repeat step 1 → exit 0. Open the new draft's overview → `Eliminar borrador` → confirm → lands on the competitions list without it.
5. Back on the finished competition → `Archivar` → confirm. The portal URL answers 404.
6. `Auditoría` (organization settings) → filter by competition actions → the five rows above with actor and date.
7. As the outsider: `npm run cli -- comp-pause <orgId> <compId> --actor <outsider>` → 403 `authorization.forbidden`; no new audit row.

## Gotchas

- `registration` has no lifecycle buttons: close registration first (back to `draft`) to delete it.
- A command replayed on its target status (double click) answers 200 without a second audit row; any other wrong status answers 409 `competitions.transition_not_allowed` with `details.status`.
- `finish` without `confirmUnofficialEncounters` answers 409 `competitions.finish_confirmation_required` with `details.unofficialEncounters`. The dialog confirms only a count it has shown; when the overview could not count (loading or failed), its first submit gets the 409, shows the server's count and confirms on the next submit. A malformed BFF body answers 400 and never reaches the API.
- Deleting a draft removes its entries, invitations and contextual memberships by cascade; grants scoped to it stay as inert rows.
