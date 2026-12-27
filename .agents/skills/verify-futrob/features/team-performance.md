# Team performance

The competition workspace shows the team index and its five components to viewers with `statistics.read` on an eligible plan. Scores come from approved results.

## Sub-features

- Compare two scored teams, change the A/B target, and switch between component values and contributions.
- Inspect the team matrix and expand evidence for scored and incomplete teams.
- Review eligibility, sources, weights and versions. Return to official standings.

## How to get to it (user POV)

Open a competition such as Clausura 26 as an organizer and follow `Rendimiento de equipos` from the sidebar. The route is `/orgs/$orgId/competitions/$competitionId/team-performance`.

## Driving it with verify-futrob

1. Capture the overview and follow `Rendimiento de equipos`. Verify the first two scored teams appear in `Cara a cara`. Use `Ver aportes` and `Ver valores`. The total index stays the same.
2. Use the plus button in a third row, then the A menu. Check the names, bars, and row markers agree. Switch targets with `Cambiar A` or `Cambiar B`.
3. Open and close a team's evidence. Expand `Cómo se calcula` to check the weights, period and formula versions, then use `Ocultar criterio`.
4. At phone width use `Indicador de la tabla` to change the visible metric. Inspect a team below the minimum if present. Its row explains the missing score and has no comparison action.
5. Follow `Ver clasificación oficial`. In a separate session without permission open the direct performance route. Verify the denial and absence of the table, then sign out of both sessions.

## Gotchas

In a manual competition without shots, check the explanation that efficiency cannot be calculated and no team receives an index. Two scored teams are required for comparison and three for replacement. A missing team list uses fallback labels. Plan exclusion and a missing ranking are separate states. This recipe covers the authenticated web client.
