# Player competitions

Mis competiciones lists roster participation. The catalog supplements cards with artwork, format and status. Explore is a separate destination.

## Sub-features

- `player-competitions` opens a tournament's matches or the upcoming fixture.
- `player-competition-stats` shows the signed-in player's official statistics for one tournament.
- `accept-invitation` accepts a competition access code or same-origin invitation URL.
- `player-competitions-filter` searches names, switches status and narrows by team.
- `player-competitions-empty` offers discovery and invitations.

## How to get to it (user POV)

- After onboarding, open `Competiciones` in the personal sidebar or `Mis competiciones` on Inicio when available.
- Visit `/player/competitions` directly. Without a session, expect the login screen.

## Driving it with verify-futrob

- Use four distinct competitions across at least two teams. With two or three competitions the search field only appears for a nonblank `?q=`. Check names, roles, covers and the heading `Mis competiciones`. Open `Ver partido` if the next fixture is present and verify both team names in the encounter. Return to the list.
- In `Buscar torneo o equipo` enter a name without its accents. Reload, check the search value, open the matching card and verify `Partidos`. Go back and check the filter remains. Clear it, filter by team and search for a missing name. Check `Ninguna competición coincide` and choose `Limpiar filtros`. Switch to `Finalizadas` and return to `Todas`.
- With one competition, check the single card opens Partidos and that the filters are absent.
- From the tournament's `Partidos` header open `Estadísticas`. Check the same competition ID in `/player/competitions/$competitionId/stats`. With official appearances, open Pases and Defensa and verify percentages against the displayed counts. Switch units, check the selected category and efficiency persist, open Disciplina and return via Partidos. Reload the statistics URL and check the narrow layout. Without official results, expect `Aún no hay estadísticas oficiales`.
- Without a roster, follow `Invitaciones`, return and choose `Explorar competiciones`. Expect `/invitations` and `/player/competitions/explore` respectively. Check `Cambiar club` only when multiple EA clubs are linked.

### Accept invitation

- A direct `/invitations/accept/$plainToken` link can start redemption immediately after the onboarding gate. Use a disposable invitation. If an unverified recipient sees `Reenviar enlace`, verify the email in another tab and return to `Reintentar invitación`. Resending alone must not retry the claim. A rejected link for a verified account shows the generic invalid-invitation message.
- Open `Aceptar invitación` in Competiciones, `Canjear código` in Invitaciones and `Unirme a otra` in Tus organizaciones (multi-organization account). Check the back link returns to the source. Direct visits to `/invitations/accept` default to Competiciones. Signed-out visits redirect to login.
- Check the horizontal ticket on desktop and the stacked ticket at 320 and 390 px. Open the help, submit an empty field, try a foreign URL and clear it. Paste a synthetic same-origin link with a made-up code. Verify recognition and no redemption before confirmation. Check the discard prompt and keep editing.
- Submit a made-up, unissued code to verify the recoverable rejection. Only use a disposable invitation in an isolated environment for a successful redemption. Verify the competition opens and reload it. Never include real codes or invitation URLs in logs or screenshots.

## Gotchas

- A linked EA club alone does not prove roster participation. Use disposable seeded data to exercise the variants.
- The personal sidebar's `Mis estadísticas` opens the EA profile. Use the competition card and its calendar for official statistics.
- The match strip only shows the next encounter when its competition matches the filters. A filtered empty list is different from a player with no competitions.
- On narrow screens use the team combobox's accessible name `Equipo`. Scroll to the final card and confirm the fixed action bar leaves it reachable.
