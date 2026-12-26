# ADR-0031: Email transaccional con Resend detrás de un outbox en notifications

- Estado: Aceptada
- Fecha: 2026-11-10
- Actualizada: 2026-12-22 (dominio migrado de `futrob.app` a `futrob.com`); 2026-12-23 (aceptada con verificación en vivo en Resend, webhook HMAC y supresión local, #381)
- Relacionado: [ADR-0008](/docs/adr/0008-mvp-notification-channels.md) · [ADR-0011](/docs/adr/0011-tagged-errors.md) · [ADR-0015](/docs/adr/0015-better-auth-standalone-worker.md) · [ADR-0021](/docs/adr/0021-auth-and-actors-in-product-postgres.md) · [ADR-0025](/docs/adr/0025-billing-plans-and-entitlements.md)
- Índice: [Registro de decisiones](/docs/adr/README.md)
- Verificación: [outbox](/apps/api/src/adapters/notifications/email-outbox.repository.contract.test.ts) ·
  [envío, reintentos y baja](/packages/notifications/src/application/email.use-cases.test.ts)

## Contexto

[ADR-0008](/docs/adr/0008-mvp-notification-channels.md) fija web y email como canales MVP,
con entrega al menos una vez, reintentos e idempotencia por `(event_id, channel, recipient)`,
y prohíbe que results y scheduling envíen email. Hasta ahora solo existía el feed web
(`activity_entries`). La tarea MAIL-01 pide elegir proveedor e implementar el canal para los
hechos de FTR-NTF-001: inscripción, próximo partido, reprogramación, candidatos EA, selección
propuesta, resultado o disputa, decisión del organizador y sanciones.

Restricciones verificables:

- Dos runtimes envían: `apps/api` (Node en Railway, avisos de producto) y `apps/auth`
  (Worker, verificación y restablecimiento). Un binding exclusivo de Workers no sirve a la API.
- Dominio `futrob.com` con SPF, DKIM y DMARC.
- Rebotes y quejas por webhook, y supresión de destinatarios.
- Plan Free solo web; Pro y Liga web + email
  ([ADR-0025](/docs/adr/0025-billing-plans-and-entitlements.md), `notificationChannels`).
- Plantillas ES/EN y prueba local sin enviar correo real.

## Evaluación

Datos de la documentación pública de cada proveedor en noviembre de 2026. Los precios son
orientativos y deben confirmarse al contratar; no se hicieron pruebas de entregabilidad.

| Criterio                   | Resend                                    | Cloudflare Email Service                          | Postmark                              | Amazon SES                                 |
| -------------------------- | ----------------------------------------- | ------------------------------------------------- | ------------------------------------- | ------------------------------------------ |
| Node (API) y Worker (auth) | API HTTP con `fetch`; sirve a ambos       | Binding `send_email` en Workers; desde Node, REST | API HTTP; sirve a ambos               | API firmada SigV4; en Workers exige firmar |
| SPF / DKIM / DMARC         | Registros DNS por dominio verificado      | Nativo si el DNS ya está en Cloudflare            | Registros DNS; DMARC asistido         | Easy DKIM; MAIL FROM propio para SPF       |
| Rebotes, quejas, supresión | Webhooks firmados; lista de supresión     | Menos maduro; eventos limitados                   | Webhooks y supresión por stream       | SNS/EventBridge; supresión de cuenta       |
| Precio a volumen MVP       | Gratis ~3.000/mes (100/día); plan de pago | Incluido en Workers de pago; en evolución         | Sin plan gratis de producción         | ~0,10 USD/1.000; sandbox hasta aprobación  |
| Idempotencia del envío     | Cabecera `Idempotency-Key` (24 h)         | No documentada                                    | No nativa                             | No nativa                                  |
| Prueba local               | Direcciones `@resend.dev` de prueba       | `wrangler dev` simula el binding                  | Token de prueba (`POSTMARK_API_TEST`) | Simulador de buzón (`success@simulator…`)  |

## Decisión

1. **Proveedor: Resend**, por HTTP con `fetch` desde ambos runtimes. Es el único candidato
   con clave de idempotencia nativa, lo que cubre el caso de un envío aceptado cuyo resultado
   no llegó a guardarse. Cloudflare Email Service se reevalúa cuando ofrezca idempotencia y
   eventos de rebote; Postmark queda como alternativa si la entregabilidad lo exige.
2. **Puerto neutral.** `EmailSenderPort` vive en `@futrob/notifications`; el adapter
   `ResendEmailSender` y un `InMemoryEmailSender` viven en `apps/api/src/adapters/notifications/`.
   El dominio nunca importa un SDK de proveedor.
3. **Outbox `email_outbox`** ([migración 0066](/apps/api/migrations/0066_email_outbox_and_preferences.sql)),
   único por `(event_id, channel, recipient_actor_id)`. La composición de actividad lo escribe
   en la misma transacción que la fila del feed o el resultado oficial: el comando nunca envía.
   Reprocesar el mismo hecho conserva la fila existente, así que no hay segundo email. Todos los
   destinatarios de un hecho entran en una sola sentencia y la audiencia de organización se
   decide en bloque, con las mismas denegaciones que el feed (#403).
4. **Despacho separado.** `DispatchEmailsUseCase` reclama filas vencidas con
   `FOR UPDATE SKIP LOCKED` y un lease, envía con `Idempotency-Key = email-delivery/<id>` y
   cierra cada intento como `sent`, `skipped`, `failed` o reintento con backoff
   (1, 5, 15, 60, 240 y 720 minutos; luego `failed`). El Cron por minuto del Worker web llama a
   `POST /v1/internal/notifications/email-dispatch/run`. Una caída del proveedor solo
   retrasa el email; la oficialización y la reprogramación ya se confirmaron.
   Antes del primer envío el outbox fija la petición renderizada (columna `message`,
   [migración 0067](/apps/api/migrations/0067_email_outbox_pinned_message.sql)) y cada
   reintento la reenvía tal cual: si cambian el idioma, el nombre o la dirección, Resend sigue
   viendo el mismo cuerpo bajo la misma clave y devuelve el id del primer envío. Un `409
   concurrent_idempotent_requests` se reintenta; un `409 invalid_idempotent_request` cierra
   la entrega como `failed`.
5. **Plan.** El despacho omite (`plan_without_email`) las organizaciones cuyo plan no incluye
   `email` en `notificationChannels`. Cada lote consulta el plan una vez por organización y lee
   las preferencias de todos sus destinatarios en una consulta (#403); las de un destinatario
   sin fila se crean una sola vez y solo si un email las necesita. Un email no crítico vuelve a
   leer las preferencias de su destinatario antes de fijar y enviar el mensaje, así que lo
   detiene cualquier baja ya guardada en ese momento, aunque llegue después de la lectura del
   lote. Una baja guardada entre esa relectura y la llamada al proveedor no detiene ese email,
   solo los siguientes. Los críticos, que no admiten baja, usan la lectura del lote.
6. **Preferencias mínimas.** `notification_email_preferences` guarda idioma (`es`/`en`), el
   interruptor de email no crítico y un token de baja opaco. El email no crítico
   (inscripción, próximo partido, candidatos EA) lleva enlace de baja y `List-Unsubscribe`
   de un clic (RFC 8058). El crítico (piden actuar o comunican una decisión) no se puede
   desactivar y no lleva enlace de baja.
7. **Sin proveedor configurado** la API de desarrollo guarda los emails en memoria y la de
   producción los deja `pending` y responde 503 al runner, que el Cron trata como «nada que
   enviar».

## Consecuencias

- Resultados y scheduling no conocen el canal: solo la composición de notificaciones encola.
- El outbox es tabla de producto en el Postgres de la API; tenencia por `organization_id`.
- El contenido del email usa nombres guardados al ocurrir el hecho, nunca texto libre de
  usuarios; los errores guardados no contienen destinatario ni cuerpo. La petición fijada sí
  guarda dirección y cuerpo del email ya enviado, en la misma tabla de producto.
- `apps/auth` reutiliza Resend por HTTP (`ResendAuthMail`, AUTH-01) para los enlaces de
  cuenta. Esos enlaces son secretos de vida corta: se envían al momento, después de responder
  (`waitUntil`), y no pasan por `email_outbox`, que guarda el cuerpo enviado.

## Alternativas consideradas

- **Cloudflare Email Service:** natural en Workers, pero la API necesita otro camino y no hay
  idempotencia documentada.
- **Postmark:** buena entregabilidad y streams separados; sin idempotencia ni plan gratuito.
- **Amazon SES:** el más barato a escala; firma SigV4 en Workers, salida del sandbox y
  rebotes vía SNS añaden operación que el MVP no necesita.
- **Enviar dentro del comando:** descartado por ADR-0008; acopla la disponibilidad del
  proveedor a la operación competitiva.

## Cuestiones pendientes

Las cuatro configuraciones pendientes previas a producción quedaron resueltas el 2026-12-23 (#381):

1. ~~Crear la cuenta de Resend, verificar `futrob.com` y publicar SPF, DKIM y DMARC~~ — Resuelto:
   dominio `futrob.com` verificado en Resend con registros DKIM, SPF, MX y DMARC.
2. ~~Definir en Railway `RESEND_API_KEY`, `EMAIL_FROM` y `WEB_BASE_URL`~~ — Resuelto: servicios
   `api` y `auth` en Railway (staging y producción) desplegados con `RESEND_API_KEY`, `EMAIL_FROM`
   y `WEB_BASE_URL` fuera del repositorio.
3. ~~Webhook de rebotes y quejas de Resend hacia la API, y supresión local~~ — Resuelto: webhook
   HMAC sobre cuerpo crudo activo en `https://api.futrob.com/v1/notifications/webhooks/resend`
   (rechaza firmas inválidas con `401 notifications.invalid_webhook_signature`) y tabla local
   `email_suppressions` migrada en
   [0084_email_suppressions.sql](/apps/api/migrations/0084_email_suppressions.sql).
4. ~~Configurar `AUTH_EMAIL_DELIVERY=resend`, `EMAIL_FROM` y `RESEND_API_KEY` en `apps/auth`~~ —
   Resuelto en staging y producción.

Nota operativa vigente: el plan Free de Resend permite un único endpoint de webhook, apuntado a
producción (`https://api.futrob.com/v1/notifications/webhooks/resend`).

## Estado de implementación y evidencia

- Dominio y casos de uso: [`@futrob/notifications`](/packages/notifications/src/index.ts)
  (`EnqueueEmailsUseCase`, `DispatchEmailsUseCase`, preferencias, plantillas ES/EN) con
  pruebas en `email.use-cases.test.ts`.
- Adapters y composición: `apps/api/src/adapters/notifications/` y
  `apps/api/src/di/notifications.module.ts`. Contrato memoria/Postgres del outbox y las
  preferencias en `email-outbox.repository.contract.test.ts`.
- HTTP: `GET`/`PUT /v1/notifications/email-preferences`,
  `POST /v1/public/email/unsubscribe`, `POST /v1/notifications/webhooks/resend` y el runner
  interno, probados en `apps/api/src/http/routes/email.test.ts` (deduplicación, reintento tras
  caída, plan Free, baja, reactivación, verificación HMAC y supresión).
- Supresión local: tabla `email_suppressions`
  ([migración 0084](/apps/api/migrations/0084_email_suppressions.sql)).
- Web: página `/email/unsubscribe` y ajuste «Avisos por email» en Configuración.
- Disparadores (#367): la sanción llega al jugador sancionado y a su equipo con la plantilla
  `sanction`; los candidatos EA, una vez por partido: solo avisa el sync que añade uno aún no anunciado (el
  de otro slot, también reprogramado), registrado en `ea_candidate_announcements`;
  «próximo partido», una vez por encuentro, slot e inicio vigente en las 2 h previas, desde
  `POST /v1/internal/notifications/upcoming-matches/run`, que el Cron por minuto llama
  con `SCHEDULING_SYSTEM_ACTOR_ID`. Expirar la confirmación o escalar por integridad avisa al
  organizador y a quien tenga `encounters.results.approve` en la competición (el staff de
  competición, solo si se lo delegaron; ADR-0017), salvo `deny` explícito. Pruebas en
  `upcoming-match-reminders.composition.test.ts`, `fixture-edit-candidates.composition.test.ts`
  y `official-selection.activity.composition.test.ts`.
- **Verificación en vivo (2026-12-23, #381):**
  - Correo real de verificación emitido por `Futrob <cuenta@futrob.com>` entregado directamente en
    la bandeja principal de Gmail (sin caer en spam) con `futrob.com` verificado (DKIM/SPF/MX/DMARC).
  - Webhook HMAC de Resend verificado en vivo en
    `https://api.futrob.com/v1/notifications/webhooks/resend`: rechaza peticiones con firma
    inválida devolviendo `401` (`notifications.invalid_webhook_signature`).
  - Plan Free de Resend: 1 endpoint de webhook disponible, apuntado a producción
    (`https://api.futrob.com/v1/notifications/webhooks/resend`).
