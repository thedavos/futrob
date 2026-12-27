# Competition rankings

The competition workspace shows player rankings from approved results to viewers with `statistics.read`.

## Sub-features

- Category tabs, eligibility and calculation details.
- Compare players across categories, filter by name or team, and page through the ranking.
- Open and close one player's standings in the side panel, dialog or mobile sheet.

## How to get to it (user POV)

Sign in as an organizer with a competition that has approved results. Open the competition and select `Rankings` in the sidebar. The direct route is `/orgs/$orgId/competitions/$competitionId/rankings`. Append `?kind=rating` to open the average rating tab.

## Driving it with verify-futrob

1. Capture the competition overview and follow `Rankings`. Record the first two names, positions, values and update time.
2. Use the plus button in a third row. Check that B changes and the detail stays closed. Change A from its menu. Switch categories and check both names persist. Verify a missing value appears as a dash.
3. With more than ten players, choose `Siguiente`. Jump to the last page and back to the first. Verify the range, current page and disabled arrows at each end. Filter by name, try an unmatched query, use `Limpiar filtros`, then select a team and restore `Todos los equipos`. Check that positions are preserved.
4. Open a player row and use `Cerrar`. Repeat on a phone viewport. Expand `Cómo se calcula` and verify the criterion. Open a category without qualifying players if available. In a manual competition select `Porteros` and check `Esta competición no lo mide` with no table. A score-only competition can show this before any snapshot exists.
5. In a separate signed-in session without access, open the same direct link. Check for denied access and absence of ranking data. Sign out of both sessions.

## Gotchas

An empty category cannot demonstrate comparison. Two distinct players are needed to compare, three to replace one from a row. A user without roster access may see unnamed players. Native and public portal rankings have separate entry points.
