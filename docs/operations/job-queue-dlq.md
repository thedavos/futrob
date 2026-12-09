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
- **Excepción** (5xx, red, timeout, cuerpo inválido): log `queue.message.failed` con `jobId`,
  `requestId` y error; Sentry con tags `job=game_data_sync`, `job_id`, `request_id`; después
  `retry()`.
- **Cuerpo inválido**: log `queue.message.invalid` y Sentry (`InvalidQueueMessageError`) solo con
  la ruta y el código de cada issue de validación, nunca el cuerpo; después `ack()`.

Tras `max_retries: 3` (cuatro entregas), Cloudflare mueve el mensaje a `futrob-job-dlq`. Ningún
consumidor lee la DLQ: los mensajes quedan disponibles para diagnóstico durante la retención de la
cola (hasta 14 días en planes de pago; revisar con `wrangler queues info futrob-job-dlq`).

## Alerta de backlog de la DLQ

`.github/workflows/job-dlq-backlog.yml` consulta cada 15 minutos
`GET /accounts/{account_id}/queues/{queue_id}/metrics` para `futrob-job-dlq` y
`futrob-job-dlq-staging`, y falla si `backlog_count > 0`. GitHub notifica la ejecución programada
fallida; seguirá fallando hasta vaciar la DLQ.

Requiere en los secretos del repositorio:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_QUEUES_READ_TOKEN`: token de API con permiso _Account › Queues › Read_.

Sin ellos, o si la cola aún no existe, el job emite un aviso y no falla.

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
5. **Vaciar la DLQ.** Tras comprobar en logs que el reintento terminó (`queue.batch.completed` sin
   `queue.message.failed` para ese `jobId`), confirmar (_Acknowledge_) el mensaje en la DLQ. La
   alerta vuelve a verde en la siguiente ejecución.

Mientras la alerta no esté conectada (faltan secretos), revisar el backlog de la DLQ a mano en el
dashboard.

## Prueba del flujo

`npm run smoke:worker` (tras `npm run build`, también en CI) arranca `apps/web/dist/server` en
workerd con un API stub local y comprueba que un runner que responde 500 de forma persistente se
reintenta tres veces, registra `queue.message.failed` en cada entrega y termina en
`futrob-job-dlq`. La alerta real solo se puede probar contra Cloudflare: en staging, publicar un
`jobId` inexistente para el que el API devuelva 5xx y esperar la ejecución fallida de
`Job DLQ Backlog` para `futrob-job-dlq-staging`.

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
