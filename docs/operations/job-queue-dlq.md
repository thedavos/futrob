# Worker web: Cron, Queue y DLQ

Runbook de los jobs de fondo de `apps/web` (Cloudflare Workers). El Worker solo despierta los
runners del API de producto; el estado durable vive en Postgres (`apps/api`).

## Triggers de Cron

`apps/web/src/bootstrap/scheduled-jobs.ts` despacha por `controller.cron`. Cada expresión de
`triggers.crons` en `apps/web/wrangler.jsonc` (nivel superior y `env.staging`) debe tener su lista
de jobs; `scheduled-jobs.test.ts` falla si ambas listas divergen. Un trigger sin jobs se registra
(`scheduled.cron.unknown`) y se reporta a Sentry.

| Cron        | Jobs (tag `job` en Sentry)                                                                                                                                                               |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `* * * * *` | `schedule_change_expiry`, `confirmation_expiry`, `candidate_recalculation`, `upcoming_match_reminders`, `email_dispatch`, `enqueue_due_provider_syncs`, `recover_next_provider_sync_job` |
| `7 * * * *` | `account_deletion` (el periodo de gracia dura días; una hora de retraso no cambia nada)                                                                                                  |

Cada POST interno (Cron y consumidor de Queue) se cancela con `AbortSignal.timeout` tras
`INTERNAL_JOB_TIMEOUT_MS` (var de Wrangler; 30000 por defecto). Un job fallido o cancelado
registra `scheduled.job.failed` y se reporta a Sentry con los tags `handler`, `job` y `cron`.

## Queue `futrob-job-queue`

El consumidor (`apps/web/src/bootstrap/register-workers.ts`) procesa mensajes
`{ jobId, requestId }` de sincronización de proveedores:

- **Respuesta del API con reintento programado** (`queued`, `retry_scheduled`, `running`):
  `retry({ delaySeconds })` con el retraso que ordena el API. No es un fallo.
- **Job terminado** (`succeeded`, `dead`) o `409` (`conflict`): `ack()`. Cada entrega resuelta
  registra `queue.message.settled` con `jobId`, `requestId`, `action` y el `status` durable que
  devolvió el API.
- **Excepción** (5xx, red, timeout, cuerpo inválido): log `queue.message.failed` con `jobId`,
  `requestId` y error; Sentry con tags `job=game_data_sync`, `job_id`, `request_id`; después
  `retry()`.
- **Cuerpo inválido**: log `queue.message.invalid` y Sentry (`InvalidQueueMessageError`) solo con
  la ruta y el código de cada issue de validación, nunca el cuerpo; después `ack()`.

Tras `max_retries: 3` (cuatro entregas), Cloudflare mueve el mensaje a `futrob-job-dlq`. Ningún
consumidor lee la DLQ: los mensajes quedan disponibles para diagnóstico durante la retención de la
cola (hasta 14 días en planes de pago; revisar con `wrangler queues info futrob-job-dlq`).

## Alerta de backlog de la DLQ

`.github/workflows/job-dlq-backlog.yml` ejecuta cada 15 minutos
`.github/scripts/check-dlq-backlog.sh`, que consulta
`GET /accounts/{account_id}/queues/{queue_id}/metrics`. GitHub notifica la ejecución programada
fallida; seguirá fallando hasta vaciar la DLQ.

Requiere en los secretos del repositorio:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_QUEUES_READ_TOKEN`: token de API con permiso _Account › Queues › Read_.

Solo un `backlog_count` numérico igual a cero deja la ejecución en verde:

| Situación                              | `futrob-job-dlq` (`required: true`) | `futrob-job-dlq-staging` (`required: false`) |
| -------------------------------------- | ----------------------------------- | -------------------------------------------- |
| `backlog_count = 0`                    | verde                               | verde                                        |
| `backlog_count > 0`                    | falla                               | falla                                        |
| Faltan secretos o la cola no existe    | falla                               | aviso, omitida (aún sin provisionar)         |
| Respuesta sin `backlog_count` numérico | falla                               | falla                                        |
| Error HTTP de la API de Cloudflare     | falla                               | falla                                        |

Tras provisionar staging, cambiar su `required` a `"true"` en el workflow.

## Inspección y redrive manual

1. **Ver el fallo.** En Sentry, filtrar `job:game_data_sync` y el `job_id` del mensaje; en Workers
   Logs (`observability.enabled`), buscar `queue.message.failed jobId=<id>`. El API registra el
   mismo `requestId` (`X-Request-ID`) en sus logs de Railway.
2. **Inspeccionar sin consumir.** Dashboard de Cloudflare → Queues → `futrob-job-dlq` → Messages →
   **List**. Previsualizar no confirma ni reintenta el mensaje. **No** pulsar _Acknowledge_ antes de
   decidir: borra el mensaje de forma permanente.
3. **Corregir la causa** (API caído, secreto desalineado, contrato roto, proveedor). Un job `dead`
   requiere revisión según `apps/api/README.md` (Operación). Si el runner responde `409` (job ya
   terminado), el consumidor confirma el mensaje sin efectos.
4. **Redrive.** Volver a publicar el cuerpo (`{ "jobId": "…", "requestId": "…" }`) en
   `futrob-job-queue`, desde el dashboard (Queues → `futrob-job-queue` → Messages → **Send**) o con
   la API REST (`POST /accounts/{account_id}/queues/{queue_id}/messages`). Repetir un job es seguro:
   el claim y la finalización están protegidos por el token de lease.
5. **Comprobar el estado durable.** `queue.batch.completed` no basta: también aparece cuando el
   API pide reintentar. Buscar en Workers Logs `queue.message.settled jobId=<id>` y leer `status`:
   - `succeeded`: el job terminó. Seguir con el paso 6.
   - `retry_scheduled`, `queued` o `running` (`action=retry`): el API lo reintentará; esperar el
     siguiente `queue.message.settled` de ese `jobId`. Si vuelve a agotar los reintentos, regresa a
     la DLQ.
   - `dead`: el consumidor confirma la entrega, pero el job **no** se recuperó; agotó sus intentos
     en el API. Registrar la intervención (causa, `jobId`, decisión) y revisarlo según
     `apps/api/README.md` (Operación) antes de vaciar la DLQ.
   - `conflict` (`409`): otro proceso ya lo resolvió; comprobar su `status` en el
     `queue.message.settled` anterior o en los logs del API.
6. **Vaciar la DLQ.** Solo con `status=succeeded`, o con la intervención de un `dead` registrada,
   confirmar (_Acknowledge_) el mensaje en la DLQ. La alerta vuelve a verde en la siguiente
   ejecución.

Mientras la alerta no esté conectada (faltan secretos), la ejecución de producción falla; revisar
el backlog de la DLQ a mano en el dashboard hasta configurarlos.

## Prueba del flujo

`npm run smoke:worker` (tras `npm run build`, también en CI) arranca `apps/web/dist/server` en
workerd con un API stub local y un DSN de Sentry apuntando al stub. Comprueba que dos jobs cuyo
runner responde 500 de forma persistente se reintentan tres veces, registran
`queue.message.failed` y un evento de Sentry con su `job_id` en cada entrega, y terminan en
`futrob-job-dlq`.

La alerta y el redrive solo se pueden probar contra Cloudflare, en staging. Un `jobId` inexistente
no sirve: el runner responde `409` y el consumidor lo confirma en la primera entrega.

1. Crear un job desechable persistido en el API de staging:
   `POST https://api.staging.futrob.app/api/v1/internal/game-data/sync-jobs` con
   `INTERNAL_JOB_SECRET` y un cuerpo válido (`organizationId` de una organización de prueba,
   `providerKey: "ea-clubs"`, club, plataforma, edición, tipo de partido y `maxResultCount`).
   Anotar `id` y `requestId` de la respuesta (`status: queued`).
2. Provocar un fallo controlado: fijar con `wrangler secret put INTERNAL_JOB_SECRET --env staging`
   un valor distinto del del API. El runner responde `401` a cada
   entrega. Los Cron de staging también fallarán mientras dure la prueba.
3. Publicar `{ "jobId": "<id>", "requestId": "<requestId>" }` en `futrob-job-queue-staging`.
4. Registrar: las cuatro líneas `queue.message.failed jobId=<id>` en Workers Logs, los cuatro
   eventos de Sentry con `job_id=<id>`, el mensaje en `futrob-job-dlq-staging` (dashboard →
   Messages → List) y la ejecución fallida de `Job DLQ Backlog` para esa cola (con
   `required: "true"` en staging).
5. Restablecer `INTERNAL_JOB_SECRET` al valor del API de staging y comprobar que el siguiente
   `* * * * *` registra los siete jobs sin `scheduled.job.failed`, y que `7 * * * *` ejecuta
   `account_deletion`.
6. Hacer el redrive (pasos 4 a 6 de arriba): `queue.message.settled jobId=<id> status=…`,
   confirmar el mensaje de la DLQ y verificar que la siguiente ejecución de `Job DLQ Backlog`
   mide `backlog_count=0`.

## Entorno staging

`env.staging` en `apps/web/wrangler.jsonc` despliega `futrob-web-staging`, un Worker propio con
sus propios vars, Cron, R2 (`futrob-media-staging`), Queue (`futrob-job-queue-staging`) y DLQ
(`futrob-job-dlq-staging`), contra el API y auth de staging. Antes del primer despliegue:

```bash
npx wrangler r2 bucket create futrob-media-staging
npx wrangler queues create futrob-job-queue-staging
npx wrangler queues create futrob-job-dlq-staging
# Secretos del Worker de staging (no se heredan de producción):
npx wrangler secret put AUTH_PROXY_SECRET   --env staging -c apps/web/wrangler.jsonc
npx wrangler secret put BFF_SERVICE_SECRET  --env staging -c apps/web/wrangler.jsonc
npx wrangler secret put INTERNAL_JOB_SECRET --env staging -c apps/web/wrangler.jsonc
npx wrangler secret put SENTRY_DSN          --env staging -c apps/web/wrangler.jsonc
npm run deploy:staging -w @futrob/web
```

Los hosts `staging.futrob.app`, `api.staging.futrob.app` y `auth.staging.futrob.app` deben
apuntar a los servicios de staging (Railway para API y auth), con sus propios secretos alineados
(`INTERNAL_JOB_SECRET`, `BFF_SERVICE_SECRET`, `AUTH_PROXY_SECRET`). Validar Cron y Queue allí:
los logs de Workers deben mostrar `queue.batch.completed` y ningún `scheduled.job.failed`, y el
API de staging debe registrar las llamadas internas.
