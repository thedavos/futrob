# Análisis personal de Player Plus

Estado: canónico  
Relacionado: [planes](/product/pricing-plans.md) · [module-boundaries](/docs/architecture/module-boundaries.md) · [ADR-0025](/docs/adr/0025-billing-plans-and-entitlements.md)

Fase 1 de #473. Interpreta la ventana reciente de EA (hasta 50 partidos del club). No lee ni
modifica estadísticas oficiales y no gasta cupo de sincronización de ninguna organización.

## Endpoints

Todos son `GET`, exigen `externalClubId` y aceptan `from` y `to` juntos.

| Ruta                                            | SDK (`client.statistics`)   | Contenido                                         |
| ----------------------------------------------- | --------------------------- | ------------------------------------------------- |
| `/players/me/insights`                          | `getMyPlayerInsights()`     | Informe, hallazgos, química, rachas, consistencia |
| `/players/me/insights/teammates/{teammateId}`   | `getMyTeammateComparison()` | Comparación en los partidos compartidos           |
| `/players/me/insights/card`                     | `getMyPlayerCard()`         | Datos de la tarjeta compartible                   |
| `/players/me/game-profile?includeInsights=true` | `getMyGameProfile()`        | Cinco contra cinco y rating por rol (ya existía)  |

`teammateId` sale de `chemistry.teammates` del mismo club.

## Acceso y caché

1. Sin Player Plus activo: 402 `analytics.player_insights_not_in_plan`, antes de leer el perfil.
2. Club no asociado al jugador: 403 `analytics.player_club_forbidden`, antes de consultar a EA.
3. Nada derivado se guarda en servidor. El acceso, las cuentas y los clubes se leen en cada
   petición, así que una revocación o un cambio de club no deja respuestas anteriores. Solo se
   comparte durante 30 segundos la ventana de partidos del club, sin actor ni plan.
4. Las respuestas llevan `no-store`. Un cliente que guarde el resultado en memoria debe separar
   su clave por actor, cuenta, club, periodo y acceso, y vaciarla al perder el acceso.
5. El límite de peticiones es `player-insights`, aparte del que usa el perfil gratuito.

### Cliente web

`player-insights-queries.ts` aplica el punto 4 en Mis estadísticas:

- Perder el acceso borra los análisis y el perfil con `includeInsights=true`. Cambiar de actor o de
  cuentas vinculadas borra los análisis anteriores.
- Un 402 o un 403 también los borra. Las consultas de análisis en pantalla adoptan ese rechazo sin
  repetir la petición. Un 402 vuelve a leer el plan. El perfil gratuito no se toca.
- Otro error conserva la última respuesta y ofrece reintentar.

## Muestras y datos ausentes

- `null` es un dato que EA no envió. Un cero real es `0`. Un 0/0 es `zero_denominator`.
- Un partido sin marcador de EA en alguno de los lados tiene resultado `unknown`: no suma empates
  y corta la racha de victorias. Un 0-0 informado sí es un empate.
- En la comparación con un compañero, cada métrica y atributo usa solo los partidos en que ambos
  tienen el dato. Su `sampleCount` puede ser menor que `sharedMatches`.
- `teammate_not_found` incluye `scope`: con cobertura parcial no confirma que no jugaran juntos.
- Los porcentajes se ponderan por intentos y viajan como fracción de 0 a 1.
- `scope.coverage` indica si falló una modalidad (`provider_error`), si faltan plantillas
  (`missing_lineups`) o si la ventana empieza después del periodo (`starts_after_period`).

| Mínimo                                    | Valor | Constante                      |
| ----------------------------------------- | ----- | ------------------------------ |
| Partidos compartidos para la mejor pareja | 5     | `MIN_CHEMISTRY_SHARED_MATCHES` |
| Ratings o partidos para clasificar        | 5     | `MIN_CONSISTENCY_RATINGS`      |
| Intentos para clasificar un porcentaje    | 10    | `MIN_RATE_ATTEMPTS`            |

## Fórmulas

- **Mejor pareja:** porcentaje de victorias, rating propio medio, partidos compartidos (de mayor a
  menor) e ID de jugador del proveedor (ascendente).
- **Hallazgos:** umbrales y pesos por rol en `FINDING_RULES`
  (`packages/analytics/src/domain/policies/player-findings.ts`). La prioridad es la distancia al
  umbral, de 0 a 1, por el peso del rol. Son criterios editoriales de Futrob, no percentiles.
- **Consistencia:** desviación estándar poblacional del rating, `sqrt(Σ(rating − media)² / n)`.
- Las **rachas** cuentan apariciones consecutivas con victoria, con gol o con asistencia.
  Una ausencia confirmada no corta la racha. Si falta la alineación o se desconoce el dato, la serie
  se interrumpe y `atLeast` indica un mínimo observado.
- **Valoración Futrob:** `round(99 × Σ(peso × atributo) ÷ 100)` con los atributos del radar. Si
  falta un atributo con peso, no hay valoración.

| Rol         | Ataque | Pase | Defensa | Impacto | Disciplina |
| ----------- | ------ | ---- | ------- | ------- | ---------- |
| Ataque      | 0,40   | 0,15 | 0,05    | 0,30    | 0,10       |
| Medio       | 0,20   | 0,30 | 0,15    | 0,25    | 0,10       |
| Defensa     | 0,05   | 0,20 | 0,40    | 0,25    | 0,10       |
| Portero     | 0      | 0,20 | 0,40    | 0,30    | 0,10       |
| Desconocido | 0,20   | 0,20 | 0,20    | 0,20    | 0,20       |
