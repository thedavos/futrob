# Member permissions

An organizer delegates single permissions to a staff member on one competition or on the whole organization, and revokes them, from the member detail on `Miembros y roles` (#366, ADR-0017). Every grant and revocation lands in `authorization_audit_log`, which the organization audit viewer reads.

## Sub-features

- `grants-list` is the `Permisos específicos` section of `Detalle del miembro`: one `h4` group per scope, `Organización` first, then each competition by name (`Competición sin nombre` when the competition is gone), then `Otro ámbito` for team and encounter scopes. Each row shows a localized name and description and a `Permitido` / `Denegado` badge. Never a dotted key: an unknown permission reads `Permiso avanzado`. Empty: `Sin permisos delegados`. Error: `No pudimos cargar los permisos específicos.` with `Reintentar`.
- `grants-grant` is the `Otorgar permiso` form: `Ámbito` lists the organization's competitions first and `Toda la organización` last, preselecting the first competition. `Permiso` is grouped as `Calendario`, `Resultados y disputas`, `Inscripciones`, `Sanciones` and `Competición`, with the description under the field. Success: `Permiso otorgado` and the row appears under its scope.
- `grants-revoke` is `Revocar` on a row (accessible name `Revocar «<permiso>» en <ámbito>`): `AlertDialog` `Revocar permiso`, then `Permiso revocado` and the row leaves the list.
- `grants-errors` are the inline answers: 403 `No tienes autoridad para delegar este permiso en este ámbito.`, 402 the staff seat upsell with `Ver plan y uso`, 409 `La organización necesita al menos un organizador con acceso completo.`, others `No pudimos guardar el cambio.` with `Reintentar`.

## How to get to it (user POV)

- Org shell `Miembros y roles`, or `/orgs/$orgId/settings/members`; open the role group and expand a member with click, Enter or Space. The detail opens below that person. Collapse the row or group to close it. The section only renders with `authorization.grants.manage` (organizers); without it the detail shows no grants, no controls and makes no grants request.
- BFF: `GET /api/v1/organizations/$organizationId/members/$actorId/grants`, `PUT /api/v1/authorization/grants`, `DELETE /api/v1/authorization/grants/$grantId?organizationId=…&competitionId=…`.
- CLI readback: `npm run cli -- org-member-grants <orgId> <memberActorId> --actor <organizer> --json`. For an isolated API exercise use `org-member-grant <orgId> <memberActorId> <permission>` and `org-member-grant-revoke <orgId> <grantId>`, both with `--actor <organizer>` and the same `--competition <competitionId>` for competition scope. Omit the competition flag only for organization-wide grants.

## Driving it with verify-futrob

Preconditions:

- `helpers/verify-futrob doctor` exits 0, on Postgres (`DATABASE_URL`).
- A signed-in organizer, two competitions A and B in the organization, and a person who is competition staff of both, without grants.

Steps:

1. **Empty.** Expand the staff member and check for `Sin permisos delegados`. Choose `Otorgar permiso` and check that `Ámbito` shows competition A.
2. **Grant on A.** `Permiso` = `Aprobar resultados y resolver disputas`, `Otorgar permiso`. Read the `Permiso otorgado` toast in `Notificaciones`; the row appears under A's heading.
3. **Scope check.** As the staff member, resolve a dispute in A (allowed) and in B (403).
4. **Revoke.** As the organizer, `Revocar «Aprobar resultados y resolver disputas» en <A>`, confirm `Revocar permiso`. Read the `Permiso revocado` toast in `Notificaciones`. As the staff member, A answers 403 again.
5. **Audit.** Open `Ver auditoría`: `Permiso concedido` and `Permiso revocado` rows for that staff member.
6. **Locale.** Switch to English: headings read `Organization` / competition names, rows read `Approve results and resolve disputes`, no dotted key anywhere in the section.
7. **Denied.** As a captain, `PUT`/`DELETE` on the BFF answer 403; the members page shows no grants section.

Proof: ARIA snapshot and screenshot per step, the audit rows, and the actor used.

## Gotchas

- `PUT` upserts: granting the same permission on the same scope again updates the row instead of adding one.
- A grant on a team or encounter scope lists under `Otro ámbito`. The member grants API returns an encounter grant's competition, which its revocation needs.
- Competition staff do not approve results by default (ADR-0017); organization `staff` do in every competition, so delegating it to them changes nothing. Use competition staff for the scope check.
- A 404 `authorization.grant_not_found` on revoke means someone revoked it first; the list refreshes and reads `Este permiso ya no existía. Actualizamos la lista.`
- Staff seats count each person once per organization, including competition-only staff (#366); exceeding the plan answers 402.

### Organization invitation (#565)

From `Miembros y roles`, generate a staff link and open it in a second verified session without an organization role. Check the acceptance route, HTTP status and destination. An organization invitation must reach the organization acceptance endpoint. Keep the code, address bar and member emails out of the evidence. On success, reload both sessions, check the staff role, delegate and revoke a permission scoped to one competition, then return the test account to member. Verify the denied members read and any existing captain role separately. This flow does not test competition invitation onboarding.
