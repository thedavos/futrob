---
name: verify-official-result-consistency
description: "Verifica en Postgres la consistencia entre resultados oficiales y partidos jugados. Úsala al cambiar la confirmación, propuesta alternativa, reintento, anulación, transacciones, bloqueos o proyección de estadísticas y clasificación de equipos en Futrob."
---

# Resultado oficial y clasificación

Cada equipo debe contar el partido exactamente una vez mientras el resultado esté aprobado y cero veces mientras esté pendiente o anulado.
Si se rompe esta regla, una anulación puede dejar un partido fantasma en la clasificación.

## Ejecutar

Desde la raíz, con Node 24, las dependencias de `package-lock.json` instaladas y Docker local en marcha, ejecuta

```sh
.agents/skills/verify-official-result-consistency/check
```

El script usa Vite+ 1.6.0 y Vitest 5.1.0 del proyecto. Crea un contenedor desechable
`postgres:17.12-alpine` en un puerto local aleatorio, aplica las migraciones en un esquema
aislado y elimina el contenedor al salir. Ignora `DATABASE_URL` y `TEST_DATABASE_URL`.
No lo redirijas a una base compartida. Un fallo de Docker, arranque, migración o carga de
módulos deja la verificación bloqueada.

## Qué se comprueba

`consistency.test.ts` enumera órdenes de ejecución en TypeScript para comprobar las lecturas,
transacciones y escrituras reales de la API. Tras cada comando terminado, `checkState` lee por
SQL la selección, las revisiones, las contribuciones de ambos equipos, `matches_played` y
`tables[].rows[].played`. Un reintento puede devolver la aprobación original incluso después de
anularla. Debe conservar el ID sin volver a sumar el partido. Un error de proyección debe
revertir la aprobación. Una denegación debe dejar intacto el estado.

El capitán local propone `m-1` (2–1). Se cruzan dos formas de aprobar del capitán visitante
(`confirm` o `proposeAlternative` con la misma evidencia) y dos actores que intentan anular
(operador o jugador visitante sin permiso). Hay dos intentos de aprobación con la misma clave.
El primero confirma o falla por un error inyectado al proyectar. El segundo repite o confirma.

`lookup` y `resume` cuentan cuántos intentos han terminado al leer por primera vez para anular
y al devolver esa lectura al comando. El verificador intercepta solo esa consulta, conserva
su respuesta real y deja que terminen los intentos intermedios fuera de la transacción de
anulación. El resultado esperado queda fijado en `lookup`. Si aún no se confirmó la
aprobación, ambos actores deben recibir `results.official_result_not_found`, incluso si
la aprobación se confirma antes de `resume`. Si ya existe, el operador debe anularla y el
jugador debe recibir `results.official_result_forbidden`.

Se exploran todos los pares `0 ≤ lookup ≤ resume ≤ 2` sujetos a estos límites.

| Destino | Primera aprobación exitosa | Primera aprobación revertida |
| --- | --- | --- |
| `encounterId` conocido desde la propuesta | 6 pares | 6 pares |
| `officialResultId` disponible tras el primer commit exitoso | 3 pares | 1 par |

Hay 2 × 2 × (6 + 6 + 3 + 1) = 64 secuencias y una prueba adicional exige que sean distintas.
Solo un pase de las 65 pruebas verifica este alcance. Se usa un encuentro bajo prueba, una
competición sin cuadro activo, reloj fijo y evidencia sintética sin jugadores. No se exploran
intercalaciones dentro de cada tramo, otras revisiones, un segundo intento de anulación,
caídas de procesos, puntos, estadísticas individuales, avance del cuadro, avisos, HTTP ni EA real.

## Interpretar un fallo

Lee el nombre del caso, la traza hasta el primer fallo y la diferencia SQL. Antes de corregir
la anulación fallaban 8 secuencias por `encounterId`. El caso mínimo era `confirm`,
`actor-operator`, `rollback=false`, `lookup=0 resume=1`.

1. La primera consulta de anulación por encuentro no encuentra resultado.
2. El rival confirma y se guardan el resultado y las estadísticas.
3. Antes, la rama `if (!existing)` llamaba directamente a `VoidOfficialResultUseCase.execute`.
   La segunda lectura encontraba el resultado y lo anulaba fuera de la transacción.
   Persistían dos contribuciones y un partido jugado por equipo en la clasificación.

La primera lectura vacía debe devolver `results.official_result_not_found`. La aprobación
concurrente y sus estadísticas se conservan. Al reintentar, el operador puede anular el
resultado bajo ambos bloqueos y retirar el partido en la misma transacción. La prueba
`empty void lookup` en `apps/api/src/di/official-selection.composition.test.ts` cubre ese
reintento con un resultado administrativo.

Las 16 secuencias por `officialResultId` pasan. Es el destino usado por
`apps/api/src/http/routes/official-selection.ts` en `voidOfficialResultRoute`.
Comprueba los llamadores antes de atribuir el fallo a un cliente.

Si la traza respeta el orden de las consultas y la regla sigue vigente, conserva el fallo y
comunica el caso mínimo. Si cambió la primera lectura, su transacción o la disponibilidad
del ID, revisa `pause` y `schedules` antes de interpretar el resultado. No omitas casos
fallidos ni cambies la expectativa para hacer pasar la suite.

## Cobertura y mantenimiento

Última revisión del código cubierto en `9d5a468f4d6c6a1274ddd0a04ce1876be383f53d`.
La referencia identifica el código contrastado, incluso si hay contraejemplos.

- Preparación y composición en `apps/api/src/di/` — `official-selection.composition.fixture.ts`
  (`seedComposition`, `slot`), `match-operations.composition.ts` (`createMatchOperations`),
  `results.module.ts` (`createResultsModule`) y `official-selection.commands.ts`
  (`createOfficialSelectionCommands`, `composed`, `createVoidOfficialResultAndUnproject`).
- Decisiones en `packages/results/src/application/` — los métodos `execute` de
  `confirm-official-selection/confirm-official-selection.use-case.ts`,
  `propose-alternative-official-selection/propose-alternative-official-selection.use-case.ts`
  y `void-official-result/void-official-result.use-case.ts`, junto con `confirm-proposal.ts`
  (`confirmProposal`) y `selection-replay.ts` (`lookupReplay`, `replayOutput`).
- Persistencia en `apps/api/src/adapters/` — `persistence/pg-transaction.ts`
  (`PostgresTransactionPort.runInTransaction`, `getPgExecutor`), `runExclusive` en
  `statistics/team-performance-lock.ts` y `scheduling/encounter-mutation-lock.ts`,
  `results/official-result.repository.ts` (`findLatestByEncounter`, `findById`, `markVoided`)
  y `results/official-selection.postgres.ts` (`commitTransition`).
- Proyección según `docs/adr/0016-official-results-transactional-projection.md` en
  `packages/statistics/src/application/project-official-result/project-official-result.use-case.ts`
  (`ProjectOfficialResultUseCase.executeLocked`) y `save-competition-projections.ts` del
  directorio de aplicación (`saveTeamAggregate`, `saveCompetitionStandings`). Las tablas se
  escriben en `apps/api/src/adapters/statistics/team-postgres.repositories.ts`.

Compara con la revisión registrada, incluidos los cambios locales y archivos nuevos.

```sh
git diff --name-status 9d5a468f4d6c6a1274ddd0a04ce1876be383f53d -- apps/api packages/results packages/statistics docs/adr/0016*
git status --short --untracked-files=all
```

Si cambia el contrato, revisa primero el ADR y la implementación. Ajusta los puntos de
interrupción, las observaciones SQL y el recuento de órdenes según corresponda. Ejecuta
`./node_modules/.bin/tsc -p .agents/skills/verify-official-result-consistency` y el comando
de verificación. En una copia temporal de la API, elimina de la rama con bloqueos de
`createVoidOfficialResultAndUnproject` la llamada a `projectOfficialResult.execute` y el
control de su error. Deben aparecer fallos nuevos por `officialResultId` con el operador.
En otra copia limpia, repite la lectura por encuentro cuando la primera resulte vacía
y deja que la segunda continúe por la transacción normal. El caso mínimo debe fallar
aunque las estadísticas concuerden con la anulación indebida.
Descarta las mutaciones y vuelve a ejecutar para confirmar que recuperas el resultado inicial.
Actualiza ambas referencias al commit solo tras contrastar la cobertura con ese commit
y reproducir la comprobación. Si queda bloqueada o hay cambios pendientes de revisar,
conserva la referencia anterior y usa `/maintain-formal-verification-skill`.
