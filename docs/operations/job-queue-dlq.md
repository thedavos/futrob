# Worker web: Cron, Queue y DLQ

Runbook de los jobs de fondo de `apps/web` (Cloudflare Workers). El Worker solo despierta los
runners del API de producto; el estado durable vive en Postgres (`apps/api`).

## Triggers de Cron

`apps/web/src/bootstrap/scheduled-jobs.ts` despacha por `controller.cron`. Cada
`triggers.scheduled` de `apps/web/cloudflare.config.ts` (producción y staging) debe tener su lista
de jobs; `scheduled-jobs.test.ts` falla si ambas listas divergen. Un trigger sin jobs se registra
(`scheduled.cron.unknown`) y se reporta a Sentry.

Workers Free admite **5 Cron triggers por cuenta**, y producción y staging comparten la cuenta: 2 por
Worker, 4 en total. Para añadir un job, escalonarlo por minuto en `scheduled-jobs.ts`; no declarar otro
trigger.

`* * * * *` reparte sus jobs según el minuto de `controller.scheduledTime`, así que una entrega
tardía conserva su minuto. En `:00` solo corren los tres jobs de cada minuto y nunca coinciden los ocho.

| Cron                 | Minutos                | Jobs (tag `job` en Sentry)                                                     |
| -------------------- | ---------------------- | ------------------------------------------------------------------------------ |
| `* * * * *`          | todos                  | `email_dispatch`, `upcoming_match_reminders`, `recover_next_provider_sync_job` |
| `* * * * *`          | impares                | `candidate_recalculation`                                                      |
| `* * * * *`          | `minuto % 3 = 1`       | `enqueue_due_provider_syncs`                                                   |
| `* * * * *`          | `minuto % 5 = 2`       | `schedule_change_expiry`                                                       |
| `* * * * *`          | `minuto % 5 = 3`       | `confirmation_expiry`                                                          |
| `* * * * *`          | `minuto % 5 = 4`       | `external_club_crests`                                                         |
| `7,22,37,52 * * * *` | cada 15 min, sin `:00` | `account_deletion` (el periodo de gracia dura días; el retraso no cambia nada) |

Cada POST interno (Cron y consumidor de Queue) se cancela con `AbortSignal.timeout` tras
`INTERNAL_JOB_TIMEOUT_MS` (binding de texto en `cloudflare.config.ts`; 30000 por defecto). Un job fallido o cancelado
registra `scheduled.job.failed` y se reporta a Sentry con los tags `handler`, `job` y `cron`.

## Queue `futrob-job-queue`

El consumidor (`apps/web/src/bootstrap/register-workers.ts`) procesa mensajes
`{ jobId, requestId }` de sincronización de proveedores. `maxConcurrency: 1` limita el consumidor a
un lote a la vez y `MAX_BATCH_CONCURRENCY` a 2 mensajes en curso dentro del lote; cada mensaje
conserva su propio `ack()` o `retry()`:

- **Respuesta del API con reintento programado** (`queued`, `retry_scheduled`, `running`):
  `retry({ delaySeconds })` con el retraso que ordena el API. No es un fallo.
- **Job terminado** (`200` con `succeeded` o `dead`): `ack()`.
- **`409` (`conflict`)**: el `jobId` no existe en el ledger de ese API. `ack()` sin ejecutar nada.
- Cada entrega resuelta registra `queue.message.settled` con `jobId`, `requestId`, `action` y el `status` durable que
  devolvió el API, o `conflict`.
- **Excepción** (otro 4xx, 5xx, red, timeout, cuerpo inválido): log `queue.message.failed` con `jobId`,
  `requestId` y error; Sentry con tags `job=game_data_sync`, `job_id`, `request_id`; después
  `retry()`.
- **Cuerpo inválido**: log `queue.message.invalid` y Sentry (`InvalidQueueMessageError`) solo con
  la ruta y el código de cada issue de validación, nunca el cuerpo; después `ack()`.

Tras `maxRetries: 3` (cuatro entregas), Cloudflare mueve el mensaje a `futrob-job-dlq`. Ningún
consumidor lee la DLQ: los mensajes quedan disponibles para diagnóstico durante la retención de la
cola (hasta 14 días en planes de pago; revisar `message_retention_period` con `npx cf queues get <queue-id>`).

## Alerta de backlog de la DLQ

`.github/workflows/job-dlq-backlog.yml` ejecuta cada 15 minutos
`.github/scripts/check-dlq-backlog.sh`, que consulta
`GET /accounts/{account_id}/queues/{queue_id}/metrics`. GitHub notifica la ejecución programada
fallida; seguirá fallando hasta vaciar la DLQ.

Requiere en los secretos del repositorio:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_QUEUES_READ_TOKEN`: token de API con permiso _Account › Queues › Read_.

Solo un `backlog_count` numérico igual a cero deja la ejecución en verde:

| Situación                              | `futrob-job-dlq` (`required: true`) | `futrob-job-dlq-staging` (`required: true`) |
| -------------------------------------- | ----------------------------------- | ------------------------------------------- |
| `backlog_count = 0`                    | verde                               | verde                                       |
| `backlog_count > 0`                    | falla                               | falla                                       |
| Faltan secretos o la cola no existe    | falla                               | falla                                       |
| Respuesta sin `backlog_count` numérico | falla                               | falla                                       |
| Error HTTP de la API de Cloudflare     | falla                               | falla                                       |

Tanto producción como staging están provisionadas y configuradas con `required: "true"` en el workflow.

## Inspección y redrive manual

1. **Ver el fallo.** En Sentry, filtrar `job:game_data_sync` y el `job_id` del mensaje; en Workers
   Logs (`observability.enabled`), buscar `queue.message.failed jobId=<id>`. El API registra el
   mismo `requestId` (`X-Request-ID`) en sus logs de Railway.
2. **Inspeccionar sin consumir.** Dashboard de Cloudflare → Queues → `futrob-job-dlq` → Messages →
   **List**. Previsualizar no confirma ni reintenta el mensaje. **No** pulsar _Acknowledge_ antes de
   decidir: borra el mensaje de forma permanente.
3. **Corregir la causa** (API caído, secreto desalineado, contrato roto, proveedor). Un job `dead`
   requiere revisión según `apps/api/README.md` (Operación). Un job ya
   terminado responde `200` con su estado durable y no se vuelve a ejecutar; un `409` significa que
   el job no existe en ese entorno (paso 5).
4. **Redrive en la cola del mismo entorno que la DLQ:** `futrob-job-dlq` → `futrob-job-queue`;
   `futrob-job-dlq-staging` → `futrob-job-queue-staging`. Un mensaje en la cola de otro entorno
   busca el job en otra API, recibe `409` y se confirma sin ejecutar nada. Volver a publicar el
   cuerpo (`{ "jobId": "…", "requestId": "…" }`) desde el dashboard (Queues → cola → Messages →
   **Send**, tipo JSON) o con la CLI, que usa la API REST
   (`POST /accounts/{account_id}/queues/{queue_id}/messages`). El mensaje va dentro de `body`; sin
   `--body`, la CLI publica un mensaje vacío. Revisar antes con `--dry-run`:

   ```bash
   npx cf queues messages push <queue-id> \
     --body '{"content_type":"json","body":{"jobId":"<jobId>","requestId":"<requestId>"}}'
   ```

   Repetir un job es seguro: el claim y la finalización están protegidos por el token de lease.

5. **Comprobar el estado durable.** `queue.batch.completed` no basta: también aparece cuando el
   API pide reintentar. Buscar en Workers Logs `queue.message.settled jobId=<id>` y leer `status`:
   - `succeeded`: el job terminó. Seguir con el paso 6.
   - `retry_scheduled`, `queued` o `running` (`action=retry`): el API lo reintentará; esperar el
     siguiente `queue.message.settled` de ese `jobId`. Si vuelve a agotar los reintentos, regresa a
     la DLQ.
   - `dead`: el consumidor confirma la entrega, pero el job **no** se recuperó; agotó sus intentos
     en el API. Registrar la intervención (causa, `jobId`, decisión) y revisarlo según
     `apps/api/README.md` (Operación) antes de vaciar la DLQ.
   - `conflict` (`409`): el redrive **no** ejecutó nada, porque el `jobId` no existe en el ledger
     del API que respondió. No confirmar la copia de la DLQ. Comprobar que la cola, el Worker
     (`FUTROB_API_BASE_URL`) y el API son del mismo entorno, y buscar el job en su ledger en solo
     lectura: `SELECT status, attempt FROM provider_sync_jobs WHERE id = '<id>';`. Si aparece,
     corregir el entorno y repetir el paso 4. Si no aparece, dejar el mensaje pendiente de
     diagnóstico hasta explicar la ausencia y registrar la intervención.
6. **Vaciar la DLQ** de ese entorno. Solo con `status=succeeded`, o con la intervención de un `dead` o de un
   job ausente (`conflict`) ya diagnosticada y registrada, confirmar (_Acknowledge_) el mensaje en la DLQ. La alerta vuelve a verde en la siguiente
   ejecución.

Mientras la alerta no esté conectada (faltan secretos), la ejecución de producción falla; revisar
el backlog de la DLQ a mano en el dashboard hasta configurarlos.

## Prueba del flujo

`npm run smoke:worker` (tras `npm run build`, también en CI) arranca el Build Output de
`apps/web/.cloudflare/output` en workerd (una copia temporal, con el servidor de preview del plugin
de Vite de Cloudflare) con un API stub local y un DSN de Sentry apuntando al stub. Comprueba que dos jobs cuyo
runner responde 500 de forma persistente se reintentan tres veces, registran
`queue.message.failed` y un evento de Sentry con su `job_id` en cada entrega, y terminan en
`futrob-job-dlq`. También simula tres minutos fijos (`time=` en `/cdn-cgi/local/scheduled`), sin
depender del reloj, y comprueba qué jobs ejecuta cada uno. Antes arranca el mismo artefacto sin DSN: con Sentry activo, su envoltorio de `fetch`
oculta un `Illegal invocation` que sí rompería un Worker sin DSN.

La alerta y el redrive solo se pueden probar contra Cloudflare, en staging. Un `jobId` inexistente
no sirve: el runner responde `409` y el consumidor lo confirma en la primera entrega.

Todo ocurre en staging: el Worker `futrob-web-staging`, su API, `futrob-job-queue-staging` y
`futrob-job-dlq-staging`. Nunca publicar ni confirmar mensajes en las colas de producción
(`futrob-job-queue`, `futrob-job-dlq`): el consumidor de producción no encuentra el job de staging,
recibe `409` y confirma el mensaje sin ejecutar nada.

**Medir la DLQ antes del merge.** GitHub solo ejecuta `schedule` y `workflow_dispatch` de workflows que
ya están en `main`, así que `Job DLQ Backlog` no se puede lanzar desde un PR que lo introduce. En su
lugar, ejecutar en local, desde la raíz del repositorio, el mismo script que usa el workflow. Las
líneas van una a una: cada `read` espera su valor (primero un token con permiso Account › Queues ›
Read, que así no se muestra ni queda en el historial; después el id de la cuenta):

```bash
read -rs CLOUDFLARE_API_TOKEN
read -r CLOUDFLARE_ACCOUNT_ID
export CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID
QUEUE_NAME=futrob-job-dlq-staging QUEUE_REQUIRED=true .github/scripts/check-dlq-backlog.sh; echo "exit=$?"
```

Registrar la línea `backlog_count=…` junto con el código de salida: sin esa línea, un `exit=1` significa
que no se pudo medir (credenciales, cola o métrica), no que haya backlog.

1. **Pausar los Cron de staging** (dashboard → Workers → `futrob-web-staging` → Settings →
   Trigger events, eliminar ambos Cron). Así `run-next` no reclama el job de prueba antes que el
   consumidor y el redrive demuestra la ejecución que causa la Queue. Cloudflare tarda hasta 15
   minutos en propagar el cambio: esperar hasta que los Workers Logs de `futrob-web-staging` pasen
   15 minutos sin invocaciones `scheduled` antes de seguir.
2. **Crear un job desechable persistido** en el API de staging:
   `POST https://api.staging.futrob.com/v1/internal/game-data/sync-jobs` con
   `INTERNAL_JOB_SECRET` y un cuerpo válido (`organizationId` de una organización de prueba,
   `providerKey: "ea-clubs"`, club, plataforma, edición, tipo de partido y `maxResultCount`).
   Anotar `id`, `requestId` y el estado pendiente de la respuesta (`status: queued`).
3. **Provocar un fallo controlado:** fijar en el Worker `futrob-web-staging` (dashboard → Settings →
   Variables and Secrets) un `INTERNAL_JOB_SECRET` distinto del del API de staging. El runner responde `401` a cada entrega.
4. **Publicar** `{ "jobId": "<id>", "requestId": "<requestId>" }` en `futrob-job-queue-staging`.
5. **Registrar el fallo:** las cuatro líneas `queue.message.failed jobId=<id>` en los Workers Logs
   de `futrob-web-staging`, los cuatro eventos de Sentry (`environment:staging`, `job_id=<id>`), el
   mensaje en `futrob-job-dlq-staging` (dashboard → Messages → List) y la medición del script:
   `backlog_count` mayor que 0 y `exit=1`.
6. **Restablecer** `INTERNAL_JOB_SECRET` del Worker de staging al valor de su API. Los logs HTTP no
   prueban el estado (registran ruta y código, no el job), así que, justo antes de republicar, leer
   el ledger de staging en solo lectura:
   `SELECT status, attempt FROM provider_sync_jobs WHERE id = '<id>';` debe devolver
   `queued` con `attempt = 0`. Si no, el job ya lo ejecutó otro proceso: la prueba no vale.
   Antes de repetirla con otro job, resolver la copia del ensayo inválido, que sigue en
   `futrob-job-dlq-staging` y mantiene la alerta en fallo: registrar su `jobId` y su `status` del
   ledger, y confirmarla según los pasos 5 y 6 de
   [Inspección y redrive manual](#inspección-y-redrive-manual) (`succeeded`, o `dead` con la
   intervención registrada). Volver al paso 2 solo cuando esa cola mida `backlog_count=0`.
7. **Redrive en staging:** volver a publicar el mismo cuerpo en `futrob-job-queue-staging`.
   Registrar en los logs de `futrob-web-staging` `queue.message.settled jobId=<id> status=…` y, en
   los logs del API de staging, el `POST /internal/game-data/sync-jobs/<id>/run` con
   `X-Request-ID=<requestId>` que lo ejecutó: la transición de `queued` a `succeeded` debe venir de
   esa petición del consumidor, no de una lectura de un estado ya terminal. Leer de nuevo el ledger
   (`status = 'succeeded'`, `attempt = 1`) y comprobar en los logs del API de staging que no hubo
   ninguna llamada a `run-next` entre la lectura del paso 6 y este paso. Con `status=succeeded`, confirmar (_Acknowledge_)
   solo la copia en `futrob-job-dlq-staging`, repetir la medición con el script y registrar
   `backlog_count=0` y `exit=0`.
8. **Reactivar y verificar los Cron** (paso aparte): restaurar `* * * * *` y `7,22,37,52 * * * *`
   (`npm run deploy:staging -w @futrob/web` los vuelve a declarar) y comprobar que,
   en 5 minutos, `* * * * *` ejecuta sus ocho jobs sin `scheduled.job.failed` contra el API de staging, y
   que `7,22,37,52 * * * *` ejecuta `account_deletion`.
9. **Verificar el aviso programado, después del merge.** Con los secretos de GitHub configurados y
   `required: "true"` para staging, lanzar `gh workflow run job-dlq-backlog.yml` y comprobar que mide
   ambas colas. Confirmar luego que aparece una ejecución con evento `schedule`
   (`gh run list --workflow job-dlq-backlog.yml --event schedule`). El script ya probó la medición;
   este paso prueba los secretos, la programación y que el aviso llega a una persona:
   - GitHub avisa de las ejecuciones programadas solo a un usuario: quien creó el workflow o quien
     cambió por última vez su `cron`. Identificarlo como operador responsable y comprobar que tiene
     activadas las notificaciones de Actions en su cuenta.
   - Dejar un mensaje de prueba en `futrob-job-dlq-staging` hasta que falle una ejecución `schedule`.
     Registrar su URL y, en el log del job de staging, `backlog_count` mayor que 0. Un fallo sin esa
     línea es una medición fallida y no vale como prueba.
   - Antes de retirar el mensaje, el operador confirma que recibió el aviso de esa misma ejecución.
     Si no llegó, la alerta no está verificada, aunque el workflow haya fallado.
   - Resolver el mensaje según los pasos anteriores y registrar una ejecución con `backlog_count=0`.

## Entorno staging

`npm run deploy:staging -w @futrob/web` compila con `--mode staging`, que elige el bloque `staging`
de `apps/web/cloudflare.config.ts`, y despliega `futrob-web-staging`: un Worker propio con sus vars,
Cron, R2 (`futrob-media-staging`), Queue (`futrob-job-queue-staging`) y DLQ
(`futrob-job-dlq-staging`), contra el API y auth de staging. `cf deploy --prebuilt --mode staging`
falla si el build se hizo con otro modo. Antes del primer despliegue:

```bash
npx cf r2 buckets create --name futrob-media-staging
npx cf queues create --queue-name futrob-job-queue-staging
npx cf queues create --queue-name futrob-job-dlq-staging
# Primer despliegue: el Worker aún no existe, así que sus secretos van en un archivo .env fuera del
# repositorio: AUTH_PROXY_SECRET, BFF_SERVICE_SECRET, INTERNAL_JOB_SECRET y SENTRY_DSN.
npm run deploy:staging -w @futrob/web -- --secrets-file /ruta/absoluta/staging.env
```

Los secretos no se heredan de producción. `cf deploy` falla si falta uno de los tres declarados en
`cloudflare.config.ts`; `SENTRY_DSN` es opcional y sin él Sentry queda apagado. Los despliegues
siguientes conservan los valores y no necesitan `--secrets-file`. Para revisar un despliegue sin
subir nada: `npm run deploy:staging -w @futrob/web -- --dry-run`.

Los hosts `staging.futrob.com`, `api.staging.futrob.com` y `auth.staging.futrob.com` deben
apuntar a los servicios de staging (Railway para API y auth), con sus propios secretos alineados
(`INTERNAL_JOB_SECRET`, `BFF_SERVICE_SECRET`, `AUTH_PROXY_SECRET`). Validar Cron y Queue allí:
los logs de Workers deben mostrar `queue.batch.completed` y ningún `scheduled.job.failed`, y el
API de staging debe registrar las llamadas internas.
