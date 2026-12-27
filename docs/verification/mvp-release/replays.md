# Repeticiones de la serie de Liga 48ccf13b

Se volvieron a ejecutar los seis jobs por su ID. Los seis devolvieron `succeeded`. La confirmación devolvió HTTP 200 y `approved`. Se repitió el mismo POST con la misma versión y clave de comando. Devolvió HTTP 200, `replayed=true` y el mismo ID de resultado.

Se compararon listas ordenadas de huellas de filas completas (`md5(row_to_json(t)::text)`) antes y después de cada repetición. Coincidieron las 18 listas en ambas comparaciones. El filtro fue la organización aislada, excepto las cuatro tablas de selección por enfrentamiento y los partidos del proveedor por ID externo de los candidatos de ese enfrentamiento. Estos últimos cuentan solo los partidos asociados. La bandeja de salida mide correos encolados.

| Tabla                                 | Sync | Repetición | Confirmación | Repetición |
| ------------------------------------- | ---: | ---------: | -----------: | ---------: |
| `encounter_series`                    |    1 |          1 |            1 |          1 |
| `official_matches`                    |    2 |          2 |            2 |          2 |
| `official_results`                    |    0 |          0 |            1 |          1 |
| `official_match_selections`           |    0 |          0 |            1 |          1 |
| `official_selection_actions`          |    0 |          0 |            3 |          3 |
| `official_selection_proposals`        |    0 |          0 |            1 |          1 |
| `official_selection_reference_claims` |    0 |          0 |            2 |          2 |
| `encounter_candidates`                |    3 |          3 |            3 |          3 |
| `player_match_contributions`          |    0 |          0 |            4 |          4 |
| `team_match_contributions`            |    0 |          0 |            4 |          4 |
| `player_competition_stats`            |    0 |          0 |            2 |          2 |
| `team_competition_stats`              |    0 |          0 |            2 |          2 |
| `competition_standing_snapshots`      |    0 |          0 |            1 |          1 |
| `activity_entries`                    |    7 |          7 |           12 |         12 |
| `email_outbox`                        |    0 |          0 |            3 |          3 |
| `organization_operation_audit`        |    5 |          5 |            5 |          5 |
| `provider_sync_jobs`                  |    6 |          6 |            6 |          6 |
| `provider_matches`                    |    3 |          3 |            3 |          3 |

La sincronización por sí sola deja la selección y los resultados vacíos. Las estadísticas se crean al aprobar. La auditoría de operaciones de organización se complementa con las acciones de selección. El [E2E](../../../tests/series/competition.e2e.ts) verifica además una sola entrada `results.approved`, las mismas identidades de acciones y actividad, las contribuciones y la tabla tras recargar.
