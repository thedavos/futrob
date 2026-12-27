# Team invitations

Captains invite players, manage the roster and check who can join. Players redeem codes from their own accounts.

## Sub-features

- Target a game ID or create an individual or group link.
- Redeem a roster invitation manually or by direct link.
- Manage roster capacity and roles.

## How to get to it (user POV)

Open **Invitaciones del equipo** in the competition menu or **Mi equipo** → **Invitar jugador**. Check both `/orgs/$orgId/competitions/$competitionId/team/invitations` and `/player/competitions/$competitionId/team/invitations`.

## Driving it with verify-futrob

Use an isolated competition with a captain, a vice-captain, an ordinary member, a registered player outside the team and spare roster capacity.

1. Follow both entry points and check that the competition stays selected.
2. Compare the team name, competition, capacity and open state to **Mi equipo**.
   Check the three choices at desktop and mobile widths. **Enlace individual** is selected.
3. Select **Por ID de juego**. Check **Enviar invitación** is disabled for a blank ID.
   Add a message, switch to **Enlace de grupo**, verify the private message and ID are
   absent, then switch back. Submit an unknown ID and correct it. Send to the test
   player and verify the player sees the team and message in **Invitaciones**.
4. Create both link types. Check the single and multiple use policies and the player
   role for group links. Compare the clipboard to the returned link in memory.
   **Nueva invitación** returns to the form. Reload and check no link remains.
5. A vice-captain without role management can only invite players. A member without
   invitation management sees the denial and can return to **Mi equipo**.
6. Close the roster from **Mi equipo**, return through **Invitaciones** and check that
   creation is unavailable. Follow **Ir a la plantilla**, reopen the roster, then
   check that creation is available again. Repeat with a full roster and an
   inactive entry when fixtures are available. Check the empty and failed load states.

### Join a roster

Feature id `accept-roster-invitation`. Sign in as a player. Open Invitaciones →
Canjear código → ¿Dónde encuentro mi invitación? → Unirme a una plantilla.
Check the session identity and the return link to Invitaciones. Also open
`/roster-invitations/accept` signed out and verify the login return destination.

- Test mobile and desktop. Try an empty value, an unrelated origin and a competition
  invitation link. Follow the suggested form change and check the field is empty.
- Paste a synthetic roster link using both the clipboard button and keyboard. Confirm
  recognition without a POST. Try leaving and keep editing, then clear the field.
- Use an unissued code to test failure. Open a direct roster link with an unissued
  code and check that retry becomes available again after a failed request.
  For a successful claim, use an isolated disposable roster, confirm the manual
  form or open the direct link once, then verify membership after returning to Inicio.

### Roster management

- Open **Plantilla** from the competition menu and directly from both team routes
  with the `/roster` suffix. Check the summary and sanctions. Manual competitions omit the EA club. On an open roster with capacity check **Cerrar plantilla** and **Invitar jugador**. A closed or full roster shows **Invitaciones** instead of **Invitar jugador**.
  Cancel the confirmation, then close, reload and reopen. Follow the invitation
  action in both states and verify the same competition is retained.
- Sort by **Alta**, filter captains (including vice-captains) and search by name.
  Clear a search with no matches and check focus, order and unfiltered totals.
  At mobile widths check the platform under each name and access to role actions.
- Cancel a captain transfer after checking the demotion warning. On an isolated
  fixture, promote a player to vice-captain, reload and restore the original role.
  Check a vice-captain cannot edit roles and a regular member can return to
  **Mi equipo** from the denial.

## Gotchas

Keep invitation URLs and tokens out of screenshots and logs. Use separate disposable accounts for the sender and recipient.
