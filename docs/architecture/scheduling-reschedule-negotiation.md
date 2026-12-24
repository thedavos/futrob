# Reprogramación: negociación, aprobaciones y aplicación del horario

`@futrob/scheduling` es dueño de la `ScheduleChangeRequest`, sus propuestas, sus decisiones, los
recibos de comando y la aplicación del horario aceptado. La negociación (aceptar, rechazar y
contraproponer sobre la propuesta vigente) llegó con #121. Aplicar el horario, el historial de
aplicación, el cupo consumido y el handoff de recálculo llegaron con #122. La lectura y las
respuestas por HTTP, SDK y BFF llegaron con #123 (ver [Superficie HTTP](#superficie-http-123)); el
consumo del recálculo, con #112. Las pantallas (#124) no existen todavía.

## Modelo

| Concepto                       | Qué guarda                                                                                                     |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `ScheduleChangeRequest`        | Estado, alcance (`entire_encounter` u `official_match`), `version` para compare-and-set.                       |
| `ScheduleChangeProposal`       | Fecha, motivo, Team y actor proponentes. Inmutable; la última por `proposal_order` es la vigente.              |
| `ScheduleChangeDecision`       | Consentimiento o rechazo de una propuesta concreta, con la versión de la solicitud que el actor respondió.     |
| `ScheduleChangeCommandReceipt` | Resultado de un comando por `(organización, actor, commandKey)` con huella del input, para replay idempotente. |

Propuestas, decisiones y recibos son append-only en Postgres (trigger
`schedule_change_append_only`, migración `0048`). `save` solo crea la solicitud; ya no borra ni
reinserta propuestas. Las transiciones se escriben con `commit(transition, receipt)`: un `UPDATE`
condicionado por `version` y, en la misma transacción, la propuesta o decisión añadida y el recibo.

## Autoridades y matriz de aprobación

Las aprobaciones vienen del contrato propietario: `CompetitionRescheduleRulesPort.getRules` expone
`requiresOpponentApproval`, `requiresOrganizerApproval` y `minimumNoticeHours` de la etapa del
Encounter (`rescheduleRequires*`, `minimumRescheduleNoticeHours` en Competitions). Sin reglas de
etapa, el adapter cierra todo (`allowRescheduling: false`, ambas aprobaciones requeridas).

| Capacidad    | Permiso                                            | Puede                             |
| ------------ | -------------------------------------------------- | --------------------------------- |
| `rival_team` | `encounters.reschedule.request` con `teamId` rival | aceptar, rechazar, contraproponer |
| `organizer`  | `encounters.reschedule.resolve` en el Encounter    | aceptar, rechazar                 |

"Rival" es el Team que no hizo la propuesta vigente: tras una contrapropuesta de B, el rival pasa a
ser A. El Team proponente consiente al proponer.

| Oponente | Organizador | Consentimientos para `accepted` sobre la propuesta vigente        |
| -------- | ----------- | ----------------------------------------------------------------- |
| sí       | no          | rival                                                             |
| no       | sí          | organizador                                                       |
| sí       | sí          | rival y organizador, en cualquier orden                           |
| no       | no          | sin definir: `scheduling.schedule_change_approval_not_configured` |

Un actor aporta como máximo un consentimiento por propuesta, aunque tenga ambas capacidades. Una
autoridad no requerida no puede aceptar ni rechazar (`schedule_change_authority_not_required`). El
rival puede contraproponer aunque su aprobación no sea requerida.

## Comandos

Los tres reciben `requestId`, `proposalId`, `expectedVersion` y `commandKey`, y corren bajo
`TransactionPort` y el lock de mutación del Encounter. El orden es:

1. Encounter del tenant y permiso de lectura; si no, `schedule_change_encounter_not_found`.
2. Solicitud del mismo tenant y Encounter; si no, `schedule_change_request_not_found`.
3. Autorización de la capacidad. Se repite en cada replay, así que revocar el permiso lo bloquea.
4. Recibo por `(organización, actor, commandKey)`: misma huella devuelve, con `replayed: true` y sin
   escribir, la solicitud tal como la dejó ese comando (`resultingVersion`/`resultingStatus`, propuestas
   hasta la vigente y decisiones anteriores a esa versión), no el estado posterior; otra huella da
   `schedule_change_idempotency_conflict`.
5. Objetivo: solicitud `open` (`schedule_change_request_closed`), `version` igual
   (`schedule_change_version_conflict`) y propuesta vigente (`schedule_change_proposal_stale`).
6. Aceptar y contraproponer exigen `allowRescheduling` y el guard de slots protegidos.
7. Transición y `commit`; si el `UPDATE` no encuentra la versión esperada, conflicto de versión.

| Comando        | Efecto                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------- |
| aceptar        | Añade consentimiento; con el último requerido, `accepted` y aplica el horario.            |
| rechazar       | Añade rechazo (motivo opcional); `rejected`. El horario no cambia.                        |
| contraproponer | Añade propuesta del rival, que pasa a ser vigente. Consentimientos previos ya no cuentan. |

Todas incrementan `version`. Los consentimientos de propuestas anteriores siguen en el historial.

## Aplicar el horario (#122)

`accepted` significa "todas las aprobaciones requeridas sobre la propuesta vigente, y el horario
aplicado". El consentimiento que completa las aprobaciones aplica el horario dentro de la misma
transacción y bajo el mismo lock del Encounter (`AcceptScheduleChangeProposalUseCase`). No existe un
estado intermedio aprobado-sin-aplicar: aceptación y aplicación no divergen.

Antes de la primera escritura, el aceptar que completa las aprobaciones comprueba:

- Cupo: `maxReschedulesPerTeam` contra las aplicaciones del Team solicitante en ese Encounter
  (`countAppliedReschedules`, que cuenta filas de `schedule_change_applications`). Si el cupo se
  agotó, falla con `scheduling.reschedule_limit_reached` y la solicitud sigue `open`. Así, dos
  solicitudes abiertas a la vez (slot 1 y slot 2) no superan el cupo.
- La fecha aceptada sigue en el futuro; si no, `scheduling.invalid_schedule_change_date`.
- `allowRescheduling` y el guard de slots protegidos o resultado aprobado, como en #121.

Después del `commit` de la transición escribe, en este orden y en la misma transacción:

1. `official_matches.scheduled_start_at` de cada slot del Encounter (crea el slot si no existía).
2. `encounter_schedule_snapshots.scheduled_start_at`, si cambia el inicio del Encounter.
3. El `scheduled_start_at` del Encounter en el fixture activo, con compare-and-set de `revision`.
4. Si la aplicación mueve algún slot (`application.slots`), aunque sea solo el slot 2 y el inicio
   del Encounter no cambie, `EncounterStartChangePort.startChanged` retira la elegibilidad de
   todos los candidatos del Encounter (#378). Results conserva las filas como evidencia (DEC-024).
5. Evento `scheduling.encounter-rescheduled` (notificación; no es la entrega durable).

La transición de la solicitud, el recibo y la fila de aplicación se escriben en el `commit`.

### Rollback explícito

`PostgresTransactionPort` confirma lo que devuelve el callback, incluido `Result.err`. Por eso
`runScheduleChangeCommand` convierte un error posterior a la primera escritura en una excepción
interna (`ScheduleChangeRollback`) que revierte la transacción y vuelve a ser `Result.err` fuera de
ella. La prueba de Postgres provoca un conflicto real de revisión del fixture tras escribir slots,
inicio, solicitud y aplicación; todas las tablas quedan como antes y el reintento aplica una vez.
Una excepción (p. ej. del publicador de eventos o de la retirada de candidatos de Results) revierte
igual: no cambia el horario, no queda fila de aplicación ni trabajo pendiente y no se consume cupo.
El replay por recibo no vuelve a aplicar, así que no retira candidatos ni encola trabajo.

### Horario por slot

- Representación: `official_matches.scheduled_start_at TIMESTAMPTZ NOT NULL` (migración `0052`);
  `OfficialMatch.scheduledStartAt` en el dominio. `officialMatchSchedules(encounter, matches)` da el
  inicio de cada slot que juega el Encounter; un slot sin fila empieza con el Encounter.
- Backfill: cada slot existente recibe el `scheduled_start_at` de su Encounter. No se inventa un
  desfase entre slot 1 y slot 2. Desde entonces el inicio del Encounter es el slot más temprano.
- `official_match` slot N: solo cambia el slot N. El otro slot conserva fecha y estado. "Distinta de
  la actual" al proponer o contraproponer se compara con la fecha del slot N.
- `entire_encounter` (decisión de producto del 2026-10-05): la fecha propuesta es el nuevo inicio del
  Encounter; todos los slots se desplazan el mismo delta (`propuesta - inicio actual`) y conservan
  su separación. Requiere que ningún slot esté protegido (guard existente).
- Los escritores directos del inicio del Encounter (edición auditada del fixture y upsert manual del
  snapshot) desplazan los slots guardados con la misma regla. La edición del fixture además deja el
  recálculo pendiente en el handoff (ver abajo) y, si cambia los Teams, llama a
  `EncounterParticipantsChangePort` dentro de su transacción (#360).

### Historial y handoff de recálculo

`schedule_change_applications` (una fila por solicitud, `UNIQUE (request_id)`) y
`schedule_change_application_slots` (antes/después de cada slot movido) son append-only con el
trigger `schedule_change_append_only`. La solicitud rehidratada expone `application`; el replay de
un comando devuelve la aplicación solo si ese comando la produjo o ya existía.

La fila de aplicación es el handoff durable para #112: se confirma con el horario y nunca se
actualiza. Scheduling la expone con el puerto público `ScheduleChangeApplicationFeedPort`:
`listUnacknowledged` devuelve, por consumidor, las aplicaciones sin confirmar (orden
`(applied_at, id)`, todas las organizaciones) y `acknowledge` registra la confirmación en
`schedule_change_application_acknowledgements` (migración `0053`, `(consumer, application_id)`).
No hay cursor ni ventana temporal: `applied_at` se lee antes del commit, así que una aplicación
puede hacerse visible después de otra posterior; mientras no tenga confirmación sigue pendiente.
Nadie se suscribe al `NoopEventPublisher`.

Una edición directa del fixture (#360) no tiene solicitud ni propuesta, así que no cabe en
`schedule_change_applications`. `EditFixtureEncounterUseCase` escribe, en la misma transacción que
los nuevos horarios, una fila append-only en `fixture_encounter_reschedules` (migración `0074`,
`UNIQUE (organization_id, competition_id, request_id)`, en cascada con su `fixture_encounters`)
por el puerto `FixtureEncounterRescheduleLogPort`. El feed lista ambas fuentes con
`AppliedScheduleChange.source` (`negotiated` o `fixture_edit`), ordenadas por
`(applied_at, source, id)`, y `acknowledge` escribe en la tabla de confirmaciones de cada fuente
(`fixture_encounter_reschedule_acknowledgements` para las ediciones). Las ediciones directas
anteriores a `0074` no se reprocesan y no consumen cupo de reprogramación.

En la misma transacción, la edición retira la elegibilidad de los candidatos del horario anterior
(`EncounterStartChangePort.startChanged`, que invalida sin recalcular). La aplicación negociada
(aceptar o resolver con `schedule_set`) hace lo mismo desde #378. Así nadie puede proponer ni
confirmar un partido del horario anterior mientras el consumidor espera; los candidatos de la
ventana nueva vuelven a ser elegibles cuando el consumidor recalcula. Una propuesta de selección
pendiente no puede confirmarse contra el horario nuevo: bloquea la aceptación (guard de selección)
y la confirmación toma el mismo lock del Encounter. Cambiar los Teams usa
`EncounterParticipantsChangePort`: retira la elegibilidad del cruce anterior y recalcula en la
transacción de la edición, como el avance de llaves.

`RecalculateRescheduledCandidates` (`apps/api/src/application/results/`) es el consumidor
`results.candidate-recalculation`. Llama a `recalculateEncounterCandidates` con la organización y
el Encounter de cada aplicación y confirma solo después de que converja o si el Encounter ya no
existe. Un fallo transitorio o una caída dejan la aplicación pendiente para la siguiente ejecución;
repetir el recálculo converge a las mismas asociaciones. El Cron de web despierta
`POST /api/v1/internal/results/candidate-recalculation/run` cada 2 minutos con `INTERNAL_JOB_SECRET`.
El recálculo no aplica horarios, no selecciona ni oficializa.

### Lectores

Dentro de la API, los horarios por slot se leen con `OfficialMatchRepository.listByEncounter` y
`officialMatchSchedules`. `EncounterScheduleSnapshot.scheduledStartAt` sigue siendo el inicio del
Encounter. Desde #123 el DTO HTTP del snapshot (`GET /encounters/{id}/schedule-snapshot`, SDK
`encounters.getScheduleSnapshot`) publica `officialMatches: [{ officialSlot, scheduledStartAt }]`
con la misma regla. Su `scheduledStartAt` se deriva de esa misma lectura de slots (el más
temprano): aceptar escribe todos los slots en una transacción, así que una aceptación confirmada entre
lecturas no mezcla estados.

Con #112 el `EncounterReaderPort` de Results lleva `officialMatchStarts`: lo llenan el puente
`SchedulingEncounterReader` (API) y `ProductApiEncounterReader` (web, desde `officialMatches`), y
`candidateWindowsFor` busca candidatos alrededor de cada slot. Si el campo falta, todos los slots
empiezan con el Encounter.

Desde #360 `ListEncounterCandidatesUseCase` busca en esas ventanas (fusionando las que se solapan) y
su respuesta HTTP publica `windows`; `window` queda como el rango total para clientes anteriores.
El `EncounterWindowReaderPort` del sync de proveedor encuentra el Encounter si su inicio o el de
cualquiera de sus slots cae en el rango, así que un partido jugado cerca de un slot 2 movido aparte
se asocia al sincronizar.

### Migración `0052`

`0052_schedule_change_application.sql` hace el backfill y crea las tablas de aplicación. Se niega a
correr (y no se registra en `schema_migrations`) si existe alguna solicitud `accepted`: antes de
`0052` nada aplicaba la fecha, así que una solicitud así no tiene horario que registrar. Ningún
camino de producción podía aceptar antes de #122 (no hay ruta HTTP), así que solo afecta a datos
manuales.

## Superficie HTTP (#123)

Bajo `/api/v1/encounters/{encounterId}/schedule-change-requests`:

| Operación | Ruta                                               | Caso de uso                            |
| --------- | -------------------------------------------------- | -------------------------------------- |
| listar    | `GET /`                                            | `ListScheduleChangeRequestsUseCase`    |
| crear     | `POST /`                                           | `CreateScheduleChangeRequestUseCase`   |
| leer      | `GET /{requestId}`                                 | `GetScheduleChangeRequestUseCase`      |
| aceptar   | `POST /{requestId}/proposals/{proposalId}/accept`  | `AcceptScheduleChangeProposalUseCase`  |
| rechazar  | `POST /{requestId}/proposals/{proposalId}/reject`  | `RejectScheduleChangeProposalUseCase`  |
| contra    | `POST /{requestId}/proposals/{proposalId}/counter` | `CounterScheduleChangeProposalUseCase` |

- El DTO de la solicitud expone `version`, `currentProposalId`, propuestas, decisiones y
  `application` (con antes/después de cada slot movido). Nunca expone `idempotencyKey` ni recibos.
- Los comandos llevan `expectedVersion` y `commandKey` y devuelven `{ request, replayed }`.
  `responder` (aceptar/rechazar) o `teamId` (contraproponer) es solo la capacidad que el actor
  reclama; el actor sale de la autenticación de servicio y la capacidad se autoriza en el servidor.
- La organización y la competición salen del Encounter guardado, no del body.
- El BFF web reenvía el body validado con el cliente de la sesión
  (`apps/web/src/modules/scheduling/server/schedule-change-requests.handler.ts`).
- Estados HTTP: 400 validación y fecha/zona/motivo inválidos; 403 capacidad no autorizada, propia o
  no requerida; 404 Encounter no legible o solicitud desconocida; 409 versión, propuesta vigente,
  solicitud cerrada, consentimiento repetido, clave reutilizada, aprobación sin configurar,
  reprogramación deshabilitada, slot protegido, cupo agotado o conflicto del fixture.

## Decisiones de producto

Validadas el 2026-10-05:

1. `entire_encounter` desplaza todos los slots el mismo delta (arriba).
2. Etapa sin aprobación de oponente ni de organizador: falla cerrado con
   `scheduling.schedule_change_approval_not_configured`; no hay autoservicio.
3. Las reglas se leen al ejecutar cada comando. Al aplicar se revalidan `allowRescheduling` y el
   cupo con las reglas vigentes; no se congela la versión de reglas en la solicitud.

Validada el 2026-10-12, registrada en DEC-035:

- `minimumRescheduleNoticeHours` se aplica en crear, contraproponer y aceptar,
  antes de persistir incluso un consentimiento parcial. La política compara el horario
  actual futuro y los horarios propuestos de los slots afectados (opción C); omite el
  aviso del actual pasado o igual al reloj (C2). Exactamente N horas cumple y cero
  desactiva solo aviso. Se releen N y reloj dentro del lock/transacción existentes,
  después de resolver replay. El organizador no tiene bypass en negociación.
- Una denegación devuelve HTTP 409 `scheduling.reschedule_notice_not_met`, con
  `anchor: current | proposed`, sin efectos. La fecha no futura conserva su error 400.
  Rechazar no aplica aviso. La edición auditada de fixture conserva su camino separado.
- Contrato completo y vectores en
  [reschedule-minimum-notice.md](/product/proposals/reschedule-minimum-notice.md);
  registro canónico en [DEC-035](/product/open-decisions.md#dec-035--antelación-mínima-de-reprogramación).

## Vencimiento y resolución (DEC-032 / DEC-033)

Cada propuesta guarda `responseDeadline` en UTC desde su `createdAt`, con las horas de etapa
`rescheduleProposalExpiryHours` (1–72, default 12). La regla sigue congelada al publicar.
`minimumRescheduleNoticeHours` es una política independiente.

La migración `0055_schedule_change_expiry_resolution.sql` añade el campo y calcula todos los
plazos legacy desde su creación original. Los casos ya vencidos no reciben una ventana nueva.
Las guardas de aceptar/rechazar/contraproponer exigen `t < D` después de comprobar un replay
válido, dentro de la transacción y del lock. El runner retrasado no permite respuestas tardías.

`ExpireScheduleChangeProposalUseCase` comparte lock y CAS con la negociación. Pasa a
`escalated`, incrementa versión y añade una sola acción `schedule_change_expired` y recibo.
Las solicitudes `open` y `escalated` conservan la exclusión por alcance en los índices de
Postgres. El reloj del kickoff no dispara la transición.

`POST /api/v1/internal/scheduling/reschedule-expiry/run`, autenticado con
`INTERNAL_JOB_SECRET`, recupera hasta 50 casos por barrido, ordenados por deadline y solicitud.
Cron web lo despierta cada 5 minutos mediante su worker independiente. Una caída o fallo antes
del commit deja el caso pendiente; una repetición después del commit lo omite.
`SCHEDULING_SYSTEM_ACTOR_ID` debe referenciar un actor existente provisionado por identidad.
Si no está configurado o no existe, el endpoint devuelve 503 y no procesa casos.
El actor puede ser el mismo actor provisionado usado por otros jobs, pero este job y su
configuración pertenecen a Scheduling. No crea actores ni usa la configuración de DEC-021.

El organizador usa `POST /encounters/{encounterId}/schedule-change-requests/{requestId}/resolve`
con `proposalId`, `expectedVersion`, `commandKey` y una resolución:

- `schedule_set`: motivo e inicio UTC futuro/distinto. Usa el aplicador compartido con aceptar,
  registra aplicación y handoff, retira la elegibilidad de los candidatos del horario anterior,
  consume cupo del Team solicitante y mantiene las guardas de
  slots, selección y resultados. No requiere consentimientos antiguos ni aviso mínimo.
- `schedule_kept`: motivo, sin aplicación ni cupo.
- `walkover_intended`: motivo y `winningTeamId` participante; intención sobre el alcance de
  la solicitud, sin horario nuevo, aplicación, cupo, OfficialResult o proyección oficial. Quien
  aprueba resultados la convierte en resultado con `Oficializar walkover` (#356).

Los tres cierran como `resolved_by_organizer` y añaden acción de auditoría append-only con
resolución, actor, deadline y versiones. Replay requiere autorización vigente y conserva
el resultado histórico. El DTO expone `actions` y `allowedActions`; `resolve` solo aparece
para el actor autorizado sobre una solicitud `escalated`. La sección operativa se compone
sobre el Encounter canónico de #116 / PR #154.

Capacidades del actor (#124): la lectura (lista y detalle) calcula en `@futrob/scheduling`,
con la hora de la API, qué comandos pasarían por permiso, estado, plazo y protección de
resultado. Cada solicitud trae `allowedActions`, `respondAs` (el `responder` de accept y
reject) y `blockedActions`; accept, reject y counter aparecen exactamente una vez entre
ambas listas. La lista añade `creation`: Teams por los que el actor puede pedir y cada
alcance con su inicio actual y su `blockedReason`. El aviso mínimo y las carreras de
versión no se predicen y siguen llegando como errores. Las respuestas de crear y de los
comandos llevan capacidades vacías; el cliente vuelve a leer la lista.

Límites operativos: backlog de más de 50 casos requiere varios barridos. La indisponibilidad
del actor o del runner retrasa la escalada visible, pero no abre la ventana de respuesta.
El handoff existente recupera el recálculo de candidatos; no se afirma entrega de correo.
El walkover oficial es un resultado administrativo de Results (#356) con la solicitud como
`origin`; Results comprueba que siga cerrada como `walkover_intended` con el mismo ganador.
