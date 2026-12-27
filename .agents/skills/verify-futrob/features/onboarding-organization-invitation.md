# Organizer and invitation onboarding

Use separate new accounts. The intention selects a route. The saved path and membership after reload establish which flow completed.

## Sub-features

- ONB-02 creates an organization with its first organizer.
- Invitation onboarding verifies the recipient, previews a competition invitation and grants the invited role on acceptance.

## How to get to it (user POV)

- Sign up at `/signup`. On `/onboarding/intention` choose `Organizar torneos` or `Usar una invitación`.
- Independently try `Crear competición` in the landing header. Signup should preserve `redirectTo=/onboarding/organization?intent=organizer` and skip the choice.

## Driving it with verify-futrob

1. On `/onboarding/organization`, wait for `Dale nombre a tu organización`. Fill `Nombre de la organización`, choose `Continuar`, verify the name under `Confirma tu configuración` and choose `Crear organización`. Reload `/orgs/$orgId`. Check `Crear competición`, an empty competition list and one organizer membership in `GET /api/v1/organizations/mine`.
2. Create a draft and a competition staff invitation addressed to the second account. Use the organizer's SDK session as in `tests/series/league.ts`. In a separate browser context open `/onboarding/invitation` via the intention. Check `¿Tienes una invitación?`. Enter `Código de invitación`. With an unverified address choose `Reenviar enlace` and follow the latest link privately. Check that a different verified recipient cannot preview or accept it.
3. Choose `Revisar invitación`, then `Omitir por ahora` for the optional account. Verify the competition and role before `Aceptar invitación`. Reload `/orgs/$orgId/competitions/$competitionId` and check the scope in [member permissions](./member-grants.md). Confirm the other organization is inaccessible.
4. For each session read `GET /api/v1/identity/onboarding` after reload. Expect `completed: true` and path `organization` or `invitation`. Reopening the app must not create another membership. Use `npm run test:e2e:onboarding` and `npm run test:e2e:series` separately on free ports for the automated subset.

## Gotchas

Never save codes, link URLs, passwords, cookies or mail logs. Capture the invitation form before filling it and the destination after acceptance. A roster invite, a public registration link and a staff invitation have different recipients and destinations. The organizer intention is `organizer` but its persisted path is `organization`.
