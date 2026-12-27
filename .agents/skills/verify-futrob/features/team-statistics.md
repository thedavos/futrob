# Team statistics

Operators with `statistics.read` compare team figures from approved competition results.

## Sub-features

- Sort and expand team rows, change units and compare teams head to head.
- Distinguish partial and unavailable metrics from zero.

## How to get to it (user POV)

Select `Estadísticas de equipos` between `Rankings` and `Rendimiento de equipos`. Check the active link, mobile drawer and search result all point to `/orgs/$orgId/competitions/$competitionId/stats`. The personal competition context links to this page when it has an organization. The player-only route and the team performance index are separate screens.

## Driving it with verify-futrob

1. Capture the initial leaders and the attack table. Sort a metric twice and expand a team to inspect all 14 figures. Collapse it again.
2. Switch to `Defensa`, sort by team and reload. Verify the same category and order. Switch between totals, per match and per 90. Rating stays an average.
3. With at least two teams, open `Cara a cara`. Swap the pair and replace one side from its menu. Expand all metrics, change units and verify the same teams remain. Return to the table and check the selected category, order and unit.
4. At phone width verify the team row includes matches and minutes. Check long names and the partial (*) and missing (—) markers if available.
5. With an unauthorized account, verify the refusal and absence of team figures. Missing team-name access alone keeps authorized stats available by ID. An empty competition links to encounters.
6. For approved manual scores, check the manual source notice and `Sin registro de` for unavailable metrics such as shots. Missing values use a dash.

## Gotchas

Use separate sessions for permissions. This screen is read-only.
