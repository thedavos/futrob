# ADR-0016: Proyección transaccional de resultados oficiales

- Estado: Aceptada
- Fecha: 2026-09-22
- Actualización: 2026-10-29
- Relacionado: [ADR-0002](/docs/adr/0002-hexagonal-feature-modules.md) · [ADR-0011](/docs/adr/0011-tagged-errors.md)
- Índice: [Registro de decisiones](/docs/adr/README.md)
- Verificación: [rollback de la proyección](/apps/api/src/di/official-selection.composition.integration.test.ts) ·
  [transacciones](/apps/api/src/adapters/persistence/pg-transaction.test.ts) ·
  [avance del fixture](/apps/api/src/di/fixture-advancement.composition.test.ts)

## Contexto

Aprobar o anular un resultado y actualizar sus estadísticas son operaciones de BC
separados, pero una falla intermedia no debe dejar proyecciones competitivas incoherentes.
Este ADR formaliza la composición ya existente; no introduce un bus de eventos nuevo.

## Decisión

La API compone los casos de uso públicos de results y statistics dentro de
`TransactionPort.runInTransaction`, con exclusión por competición y Encounter
para operaciones que aprueban o anulan resultados. Cada BC conserva
la propiedad de sus escrituras. La proyección se ejecuta después de confirmar el
resultado o registrar su anulación, y recibe el identificador del resultado.

```text
API composition → transacción → lock de competición → lock de Encounter
  → confirmar/resolver/anular resultado
  → proyectar estado del resultado en statistics
  → commit si se completa; rollback ante excepción
```

El adapter Postgres propaga el cliente transaccional mediante AsyncLocalStorage y
los repositories participantes deben usar `getPgExecutor`. El lock Postgres usa
`pg_advisory_xact_lock`: su garantía depende de ejecutarse dentro de esa transacción.
Una transacción anidada reutiliza el contexto; no crea un savepoint independiente.

El wrapper hace commit cuando el callback retorna, incluso si retorna `Result.err`.
La composición actual retorna los fallos esperados de confirmación/anulación antes
de proyectar y lanza el TaggedError de proyección cuando falla después de una mutación.
Así activa rollback sin reclasificar una falla esperada como Panic. Un cambio que
pueda escribir antes de retornar un error debe revisar este comportamiento explícitamente.

Los adapters in-memory y `NoopTransactionPort` no ofrecen rollback durable ni exclusión
entre procesos. Sus tests no demuestran atomicidad de Postgres.

### Ranking de rendimiento de equipos (2026-09-30)

Statistics conserva un snapshot distinto de standings y de rankings de jugador.
La composición de aprobación/anulación adquiere primero el lock transaccional de
la competición (`statistics:team-performance:{competitionId}`) y después el de
Encounter. Proyección directa, rebuild del ranking y rebuild total usan el mismo
lock, antes de leer fuentes; las operaciones anidadas reutilizan la transacción.
Así dos encuentros distintos no pueden reemplazar el snapshot con lecturas parciales
del conjunto comparable. El repository además compara el fingerprint esperado al
reemplazar. No ordena fuentes por `updatedAt` ni por máximo de revisiones.

El rebuild se llama directamente y queda dentro de la transacción compartida:
un fallo del cálculo/persistencia después de escribir causa rollback del resultado,
contribuciones y snapshots. El rebuild total lanza errores de proyección después
de mutar, pues retornar `Result.err` haría commit. Las ausencias legítimas de métricas
persisten como `incomplete`; no impiden oficializar un resultado válido.

La memoria ofrece exclusión reentrante por proceso; sigue sin garantizar rollback.
Los adapters Postgres del ranking requieren contexto transaccional. Las lecturas
validan scope, consultan adapters propios y el reader público de Results, y obtienen
tiempo de los slots oficiales. Versiones y reglas: [contrato de producto](/product/team-performance-v1.md).

### Eventos y evolución

`results.official-result-approved` identifica la transición que habilita estadísticas
oficiales. El publisher actual de dominio es `NoopEventPublisher`; la proyección se
produce por la composición explícita, no por un consumer de ese evento.

La sincronización de proveedores no oficializa resultados. Su Queue no es un outbox
de dominio. [Notificaciones](/docs/adr/0008-notifications-web-and-email.md) sigue pendiente.

Una migración futura a consistencia eventual requerirá decidir la persistencia atómica
de evento/resultado, idempotencia de consumidores, reintentos, orden/versiones,
reconstrucción y tratamiento visible de proyecciones pendientes. No basta sustituir
la llamada a statistics por `publish()`.

### Selección, disputas y resolución

Todos los comandos de selección usan esta composición: transacción, lock de Encounter, comando y, solo si
el comando aprobó un resultado y no es un replay, la proyección de statistics con rollback si falla.
Los comandos de confirmación rival, alternativa y resolución de disputa adquieren primero el lock de
competición del ranking y después el de Encounter, igual que la anulación. Una alternativa equivalente
puede aprobar como confirmación rival; por eso usa el mismo orden incluso si luego resulta incompatible.
Rechazos y revisiones no proyectan. La escritura de la selección, sus propuestas, su auditoría,
la disputa y las reservas de referencias es una sola
operación del repositorio (compare-and-swap de versión, con savepoint dentro de la transacción exterior);
el resultado aprobado se añade después de ese commit y una falla posterior revierte todo. `OfficialResult`
pasa a ser append-only: una revisión nueva se inserta y nunca reemplaza a otra. Detalle y matriz en
[selección oficial](/docs/architecture/results-selection-disputes.md).

### Avance y reversión del bracket (2026-10-29)

La tarea [Avance ganador / clasificado / bracket](https://app.notion.com/p/3dc7b204009a815ab937c60cd28edf19)
resuelve los slots `winner`, `group-rank` y `stage-rank` después de oficializar resultados.
Scheduling conserva la escritura del fixture con `AdvanceFixtureFromOfficialResultUseCase`.
Lee los marcadores aprobados mediante su propio port (`OfficialEncounterScoreReaderPort`),
que la API conecta con el repositorio de results. Results no escribe tablas de scheduling.

| Decisión                      | Resolución aceptada                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Consistencia del avance       | Transaccional. Los comandos que aprueban y la anulación ejecutan el avance después de proyectar statistics, en la misma transacción. Un fallo del avance lanza y revierte resultado, proyección y slots. No hay outbox ni estado eventual.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Idempotencia y procedencia    | El avance es una reconciliación. Calcula el estado deseado de cada slot derivado a partir de los resultados aprobados actuales y escribe solo la diferencia. Repetirlo no escribe nada. Un evento antiguo no puede sobrescribir una corrección porque no se usa el payload del evento. El slot `team` avanzado guarda su placeholder en `advancedFrom`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Clasificación por grupo/stage | Es definitiva cuando todos los encuentros Team contra Team del grupo o stage tienen un resultado aprobado. Ordena por puntos de la etapa regular, diferencia de goles y goles a favor. Un empate que toca el puesto pedido va a revisión, porque los criterios restantes de DEC-014 no están modelados. Los demás puestos de la misma clasificación avanzan igual (#357).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Concurrencia                  | Aprobaciones y anulaciones de una competición ya se serializan con el lock transaccional de competición (`statistics:team-performance:{competitionId}`) antes del lock de Encounter. Por eso dos encuentros que alimentan el mismo destino no escriben a la vez. La revisión del plan actúa además como compare-and-swap. Un conflicto revierte la operación.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Anulación y corrección        | Un destino vuelve a su placeholder solo si sigue siendo reversible, es decir, sin selección activa ni resultado oficial. Si no lo es, la anulación falla con `scheduling.advancement_not_reversible` y se revierte. Hay que anular primero los encuentros posteriores. Nunca se borran resultados posteriores.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Empate pendiente de revisión  | La oficialización no se bloquea y los slots inequívocos avanzan (#357). El slot empatado conserva su placeholder con `pendingTie.candidateTeamIds`, y el caso de uso lo devuelve en `pendingTies`. El organizador elige, cambia o anula el Team con `POST …/encounters/{encounterId}/tie-resolution` (`ResolveFixtureTieUseCase`, auditado como `scheduling.fixture_tie_resolved` o `scheduling.fixture_tie_cleared`). La decisión queda en el slot como `tieBreak` y la reconciliación la conserva mientras la fuente siga empatada entre los mismos Teams. Si deja de estarlo, se descarta y vuelve el placeholder. Cambiarla o anularla exige que el destino siga siendo reversible. Si una reconciliación solo retira el `tieBreak` porque el mismo Team ya clasifica sin empate, en el mismo lado y con la misma serie, se reescribe el slot sin comprobar reversibilidad, sin reproyectar y sin avisar a los dueños de datos del Encounter. Los empates aprobados antes de #357 quedaron como placeholder sin candidatos. `npm run fixture-ties:backfill -w @futrob/api -- --apply` reconcilia cada competición con cuadro activo para que aparezcan. |

Un bye nunca recibe marcador. El ganador de un encuentro Team contra bye es el Team, sin
resultado oficial. Una liga sin slots derivados no lee resultados ni escribe el fixture.
Cuando ambos lados de un destino quedan resueltos, el avance crea su serie con el modo de
la etapa de eliminación y proyecta el Encounter y sus OfficialMatch. Al revertirlo, borra
el snapshot del Encounter y Postgres elimina sus OfficialMatch en cascada.

La generación del fixture aplica la misma reconciliación con cero resultados antes de guardar
y proyectar el plan, en la misma transacción. Así, en eliminación directa, el Team que recibe
un bye en la primera ronda ya ocupa su destino, y un destino que dos byes completan nace con
serie, snapshot y OfficialMatch. En playoffs, el puesto con bye avanza cuando la clasificación
de la liga queda resuelta. El cuadro sigue el orden estándar de seeds (1-8, 4-5, 2-7, 3-6) y
cada ronda empareja a los ganadores de encuentros adyacentes, por lo que los byes recaen en los
mejores seeds y el camino de cada ganador queda fijo desde la generación.

El avance toma el lock de cada destino programado que va a cambiar, en orden de id, desde
la comprobación de reversibilidad hasta su última escritura. Lo adquiere bajo el lock de
competición y sin repetir el del Encounter origen. Una selección sobre ese destino solo toma
su propio lock: o termina antes y bloquea la reversión, o empieza después y ya no encuentra
el snapshot. Cuando un destino gana, cambia o pierde sus Teams, scheduling avisa por
`EncounterParticipantsChangePort` dentro de ese lock. La API invalida los candidatos de
results, que conservan la evidencia como no elegible, y vuelve a asociar los del enfrentamiento
vigente. Así un partido del rival anterior no se puede seleccionar tras reconstruir el destino.

Los demás escritores de candidatos, como el sync de proveedores, no toman ese lock. Results
cierra la carrera en su compare-and-swap. La asociación relee el Encounter después de cargar
la generación y reintenta si cambiaron Teams, clubes o ventanas. La invalidación siempre
avanza la generación, aunque no haya candidatos elegibles. Una asociación calculada para el
rival anterior vuelve a leer el Encounter o pierde el compare-and-swap.

En la ruta de aprobación, `scheduling.advancement_not_reversible` solo aparece si un resultado
cambia de ganador sin anularse antes. Results no ofrece ese flujo, así que se trata como defecto:
lanza y revierte. La memoria sigue sin rollback; la reversión se prueba en Postgres.

### Tablas por etapa y sanciones en el cuadro (#359, 2026-12-02)

La clasificación ya no suma toda la competición en una tabla. `FixtureStandingStructureReader`
lee el plan activo y entrega una tabla por etapa `league` o `swiss` y una por grupo de una etapa
`groups`, con sus Teams, sus Encounters y los puestos que una etapa posterior toma de ella
(`stage-rank` o `group-rank`). Los resultados de eliminación y playoffs no entran en ninguna tabla:
solo alimentan el cuadro y las estadísticas de Team y jugador. Las posiciones vuelven a empezar
en 1 en cada tabla y una deducción solo resta en la tabla del Team sancionado. Los snapshots se
guardan con `points-gd-gf-v2` en la columna `tables` (migración `0072`); uno `points-gd-gf-v1`
se lee como una sola tabla sin etapa hasta `npm run standings:rebuild -w @futrob/api -- --apply`.
`points-gd-gf-v2` es solo el formato guardado: `/api/v1` sigue publicando `formulaVersion:
"points-gd-gf-v1"`, porque la fórmula (puntos → DG → GF) no cambió y los clientes instalados
validan ese enum. `tables` llega como campo nuevo y `rows`/`playoffSpots` siguen siendo la primera
tabla. El portal público valida `standings` en modo estricto, así que solo envía `tables` con
`?include=tables`, que pide el SDK actual.

El backfill corre por competición una reconstrucción total y la reconciliación del fixture en una
transacción bajo el lock de competición. Recorre las tablas `points-gd-gf-v1` y
toda competición con una deducción activa, aunque su tabla ya sea v2, así que un cuadro generado
antes de que las deducciones contaran se corrige si aún es editable. La reconstrucción manual de
superusuario (`POST /internal/…/statistics/rebuild`) usa el mismo paso y responde 409 en conflicto,
de modo que ninguna reconstrucción deja el cuadro detrás de su tabla. Si movería un clasificado que ya tiene selección
o resultado, esa competición no cambia y el script la informa como conflicto (código de salida 2).

`reconcileFixtureAdvancement` resta las deducciones activas al ordenar una tabla. Imponer o
revocar una deducción toma el lock de competición antes de escribir la sanción, recalcula solo las
tablas (`RefreshCompetitionStandingsUseCase`, #403) y reconcilia el fixture
(`ReconcileCompetitionFixtureUseCase`) en la misma transacción. Una deducción no cambia ningún
resultado, así que no re-proyecta contribuciones, agregados ni rankings: la tabla sale de las
contribuciones de Team que la aprobación ya dejó proyectadas. Un fallo del recálculo o de la
reconciliación revierte también la sanción. Si el nuevo orden movería un Team de un destino que ya tiene selección o resultado,
la reconciliación devuelve `scheduling.advancement_not_reversible`, el comando revierte y la API
responde 409 sin guardar la sanción. A diferencia de la aprobación, aquí no es un defecto: el
organizador puede decidir otra cosa. Un empate que la deducción deja sin resolver deja el
destino como placeholder y la sanción se guarda.

Pendiente: un comando para que el organizador resuelva un empate, la visualización del
estado «pendiente de revisión» y el resto de criterios de DEC-014 (enfrentamiento directo,
sanciones, sorteo auditado).

### Coste de una aprobación bajo el lock (#403, 2026-12-09)

Todo lo que la aprobación hace bajo el lock de competición se lee y se escribe en bloque, sin
cambiar qué se proyecta ni la transacción que lo protege:

- `loadPointsRulesByEncounter` lee las etapas de todos los Encounters en una consulta
  (`EncounterStageReaderPort`) y las reglas una vez por etapa.
- `TeamsPlayerIdentityResolver.resolveMany` resuelve la alineación entera en tres lecturas
  (rosters de la competición, sus cuentas y una búsqueda global de las que faltan), con la misma
  precedencia: roster → id del proveedor → identificador normalizado → cuenta fijada; una cuenta
  fijada en otro perfil sigue siendo ambigua.
- Los agregados de jugador se recalculan con una lectura de contribuciones y un `upsertMany`; las
  contribuciones de Team de la competición se leen una vez para agregados y tablas. Las filas
  guardadas antes de congelar el modo de resolución en su id lo recuperan con una lectura de
  etapas para todos sus Encounters y las reglas una vez por etapa; un Encounter o unas reglas
  que falten siguen siendo un error.
- Rankings, plan de fixture, actividad y outbox insertan con una sentencia `UNNEST` por tabla; el
  outbox conserva su clave única y la actividad devuelve la fila existente en el orden pedido.
- La audiencia de organización se decide con `OrganizationAudienceAccessAdapter` (seis lecturas
  para todos los miembros, mismas capas y grants que `decide`, denegaciones incluidas) en lugar
  de una decisión por miembro.
- El lock de rendimiento, la proyección y la actividad leen solo la identidad del Encounter
  (`EncounterIdentityReaderPort`), sin slots, clubes vinculados ni fuente de resultados: 12
  sentencias menos por aprobación.

En una liga de 20 Teams con 11 jugadores y 40 miembros de staff, confirmar o resolver una
disputa pasa de unas 1.370 sentencias a 97. En la medición de #403, con 105 sentencias, el lock
se mantuvo unos 95 ms en lugar de 300; ese tiempo no se volvió a fijar al bajar a 97 (#529),
porque varía entre ejecuciones más que la diferencia entre ambas versiones.
`official-result-query-budget.postgres.integration.test.ts` fija el presupuesto en menos de 109
sentencias por comando, mide dos aprobaciones concurrentes de la misma competición y repite la
aprobación sobre filas históricas sin modo congelado, con las mismas tablas y rankings.

### Resultados administrativos (#356, 2026-12-03)

`RecordAdministrativeOfficialResultUseCase` crea un `OfficialResult` con base
`administrative` por el mismo camino transaccional: lock de competición, lock de
Encounter, comando, `projectOfficialResult`, `advanceFixtureFromOfficialResult` y actividad.
La migración `0075_administrative_official_results.sql` guarda tipo y ganador. Cada slot guarda su origen (`provider` con la referencia EA, o `administrative` con el marcador).
Los marcadores administrativos cuentan en tablas, desempates, avance del cuadro y partidos
jugados del agregado de equipo, pero no generan contribuciones de jugador, métricas de equipo
ni rendimiento de equipo, porque no hay partido observado. El ganador de una serie se valida con
el modo de resolución que usa el cuadro. El avance orienta cada slot por Team (`encounterOrientedScore`), para que un partido
EA con local y visitante invertidos no cambie el ganador. El detalle de reglas, origen y
huella del comando está en
[results-selection-disputes](/docs/architecture/results-selection-disputes.md#resultado-administrativo-356).

## Consecuencias

- La API coordina atomicidad sin que results escriba tablas de statistics.
- Cambiar repositories participantes exige comprobar que usan el mismo executor.
- Reintentar requiere idempotencia de negocio; el lock no equivale a exactly-once.
- Un publisher no-op no ofrece notificaciones ni replay de eventos de dominio.

## Alternativas descartadas

Escrituras directas a tablas ajenas; proyección fuera de transacción sin recuperación;
asumir rollback por retornar un Result; delegar a un consumer todavía inexistente.

## Estado de implementación y evidencia

La composición existe en el código. Su garantía operativa requiere Postgres y tests
que ejerciten los adapters participantes; este ADR no declara una ejecución E2E nueva.

- [Confirmación y anulación compuestas](/apps/api/src/di/create-modules.ts).
- [Transaction adapter](/apps/api/src/adapters/persistence/pg-transaction.ts) y
  [tests](/apps/api/src/adapters/persistence/pg-transaction.test.ts).
- [Lock de Encounter](/apps/api/src/adapters/scheduling/encounter-mutation-lock.ts).
- [Slots del fixture](/packages/scheduling/src/domain/entities/fixture-plan.ts) y
  [decisiones de producto, incluyendo DEC-017](/product/open-decisions.md).
- [Reconciliación del avance](/packages/scheduling/src/domain/policies/reconcile-fixture-advancement.ts),
  [caso de uso y tests](/packages/scheduling/src/application/advance-fixture-from-official-result/),
  [composición](/apps/api/src/di/official-selection.commands.ts) y
  [tests en memoria y Postgres](/apps/api/src/di/fixture-advancement.composition.test.ts).

Verificar aprobación, anulación, fallo de proyección con rollback, repetición y
concurrencia sobre un Encounter al modificar este límite.
