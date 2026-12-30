# ADR-0030: Eliminación de cuenta por anonimización

- Estado: Aceptada
- Fecha: 2026-11-10
- Actualización: 2026-12-29
- Relacionado: [ADR-0011](/docs/adr/0011-tagged-errors.md) · [ADR-0013](/docs/adr/0013-ea-egress-api-only.md) · [ADR-0015](/docs/adr/0015-auth-worker.md) · [ADR-0021](/docs/adr/0021-auth-and-actors-in-product-postgres.md)
- Índice: [Registro de decisiones](/docs/adr/README.md)
- Verificación: [ciclo completo en Postgres](/apps/api/src/di/account-deletion.postgres.integration.test.ts)

## Contexto

Apple y Google exigen que la app permita eliminar la cuenta desde dentro. En el Postgres de
producto, 43 columnas referencian `actors (id)` con `ON DELETE RESTRICT`: resultados
oficiales, auditoría, selecciones, disputas, invitaciones y actividad. Borrar la fila del
actor rompería esa historia o fallaría. Solo `identity_subjects`, `actor_contact_profiles`
y `actor_preferences` cascadean.

## Decisión

Eliminar una cuenta es **anonimizarla**. La fila de `actors` queda como lápida y desaparece
todo lo que identifica a la persona.

### Ciclo de vida

`actors` gana `deletion_requested_at`, `deletion_scheduled_for` y `deleted_at` (migración
`0067`, tras la `0066` de MAIL-01). El estado es `active`, `scheduled` o `deleted` (`AccountDeletionState` en
`@futrob/identity`).

| Caso de uso              | Efecto                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RequestAccountDeletion` | Verifica la contraseña, comprueba bloqueos, programa la eliminación a 30 días (`ACCOUNT_DELETION_GRACE_DAYS`, configurable al componer), cierra todas las sesiones y registra `deletion_sessions_revoked_at`. Repetirlo conserva la fecha original.                                                                                                                                                                                                                  |
| `CancelAccountDeletion`  | Durante el plazo y mientras no empiece el borrado de credenciales, limpia las fechas. La cuenta queda como estaba.                                                                                                                                                                                                                                                                                                                                                   |
| `ExecuteAccountDeletion` | Job: reintenta las revocaciones de sesión sin confirmar; luego, por cada cuenta vencida, (1) bloquea su fila, comprueba bloqueos y persiste `deletion_erasure_started_at`, (2) borra la identidad en `apps/auth` (idempotente, fuera de locks de BD) y (3) en una transacción de producto marca `deleted_at`, limpia `actor_contact_profiles`/`actor_preferences` y publica `identity.actor-deleted`. Si (2) o (3) fallan, la siguiente ejecución reanuda desde (2). |

`deletion_erasure_started_at` (migración `0071`) es el punto de no retorno: una cancelación
confirmada antes gana y el job no toca las credenciales; una posterior no cambia nada y el
job termina el borrado, sin volver a mirar bloqueos, porque la persona ya no tiene
credenciales para resolverlos. Esa cancelación tardía responde 409
(`identity.account_deletion_in_progress`, `AccountDeletionInProgress`). Si `apps/auth` no
confirma la revocación de sesiones al solicitar, `deletion_sessions_revoked_at` queda nulo:
el job la reintenta en cada ejecución (cada 15 minutos) y no inicia el borrado de esa cuenta hasta
confirmarla. Un fallo de revocación o de borrado solo detiene esa cuenta; el job sigue con las demás y lo
cuenta en `revocationsFailed` o `erasuresFailed`; el Cron del Worker reporta ese fallo parcial a su límite de
errores (Sentry) aunque el resto del lote haya terminado.

El vencimiento se calcula con `ClockPort`. El job lo dispara el Cron del Worker web, cada 15 minutos
(`7,22,37,52 * * * *`, ver `docs/operations/job-queue-dlq.md`) contra
`POST /internal/identity/account-deletion/run` en `apps/api`.

### Reautenticación y límite con `apps/auth`

La contraseña viaja en `POST /identity/account/deletion`, y el API de producto delega en
`apps/auth` (vía endpoints internos `/internal/actors/:actorId/*` autenticados con
`AUTH_INTERNAL_SECRET`):

- verificación de credenciales (`CredentialVerifierPort` → `POST /internal/actors/:actorId/verify-password`),
- revocación de todas las sesiones (`ActorSessionsPort` → `POST /internal/actors/:actorId/sessions/revoke`),
- borrado de `auth_users` (cascada de sesiones y cuentas) e `identity_subjects`
  (`ActorIdentityEraserPort` → `POST /internal/actors/:actorId/erase-identity`).

Así `apps/api` mantiene intacto el ownership de [ADR-0021](/docs/adr/0021-auth-and-actors-in-product-postgres.md)
(no lee ni escribe tablas `auth_*` ni importa `better-auth/crypto` en runtime) y una sesión
robada no basta para eliminar la cuenta.

### Limpieza por contexto

Cada contexto limpia lo suyo al recibir `identity.actor-deleted`; identity no toca tablas
ajenas. El outbox aún no está conectado (ver [overview](/docs/architecture/overview.md)), así
que `apps/api/src/di/` entrega el evento en proceso a los manejadores de cada contexto,
**dentro de la misma transacción** que la anonimización. Si un manejador falla, la cuenta
sigue programada y la siguiente ejecución lo reintenta. Cada manejador es idempotente.

| Contexto      | Borra o retira                                                                                                                                                   | Conserva                                                               |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| identity      | credenciales, sesiones, sujeto, perfil de contacto, preferencias                                                                                                 | fila `actors`                                                          |
| teams         | cuentas de juego, club EA del jugador, plantillas en competiciones no finalizadas, invitaciones pendientes, equipo activo; marca `player_profiles.anonymized_at` | perfil de jugador como lápida, plantillas de competiciones finalizadas |
| organizations | membresías y permisos concedidos al actor                                                                                                                        | permisos que el actor concedió a otros                                 |
| statistics    | `player_personal_stats`                                                                                                                                          | estadísticas oficiales de competición, sin nombre                      |
| billing       | preferencia de Player Plus y suscripción personal                                                                                                                | auditoría de cambios de plan y suscripciones de organización           |
| notifications | cierra la actividad dirigida al actor; omite el correo pendiente, retira dirección, nombre y cuerpo de los correos guardados y las preferencias de correo        | actividad del resto; filas del outbox sin datos del destinatario       |

`player_match_contributions.game_account_id` pasa a `ON DELETE SET NULL` para que borrar las
cuentas de juego no choque con estadísticas ya proyectadas.

### Lecturas

Donde aparece un actor eliminado (plantillas históricas, auditoría), el nombre es «Cuenta
eliminada» y no se devuelve ni correo ni identificador de juego.

### Bloqueos

Antes de programar, y de nuevo al ejecutar, se comprueban tres bloqueos y se devuelven como
`AccountDeletionBlocked` (`identity.account_deletion_blocked`, HTTP 409) con la lista en
`details.blockers`:

- Único organizador de una organización con competiciones activas, o con un pago pendiente o
  una suscripción renovable (`sole-organizer`): transferir el rol, o archivar y cancelar la
  renovación. Sin organizador nadie podría cancelar el cobro.
- Capitán de un equipo en una competición activa: ceder la capitanía.
- Pedido web personal pendiente o suscripción web renovable de Player Plus (`player-subscription`).
  El titular resuelve el pago o cancela la renovación en Mis estadísticas. Una baja ya programada
  permite el borrado. Billing conserva el historial financiero según la
  [política de conservación](../payments.md#consentimiento-correo-y-conservación).

Si un bloqueo aparece durante el plazo, el job **pospone** esa cuenta: sigue programada y se
reintenta en cada ejecución. No ocupa sitio en el lote de 25, que solo cuenta borrados intentados. No se resuelve de forma automática, porque transferir o archivar
afecta a otras personas.

### Suscripciones de App Store y Google Play

El titular mantiene el control de la renovación en la tienda incluso después de perder el acceso
a Futrob. Condicionar la eliminación a que la tienda confirme la baja impediría iniciar el trámite
con una renovación activa y haría depender el arranque de RevenueCat. Los bloqueos de la solicitud,
la confirmación pública y el job solo consultan datos locales.

Antes de confirmar, móvil y web (incluido el enlace por correo) advierten que la tienda seguirá
cobrando si no se cancela la renovación. Móvil ofrece ambas tiendas porque el dispositivo actual
puede diferir del usado para comprar. El titular puede iniciar el trámite de inmediato aunque
siga renovando. El plazo normal de 30 días es independiente del vencimiento del plan.
Véase la [guía de Apple sobre eliminación de cuentas](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/).

Durante ese plazo se conserva el vínculo con la tienda para que cancelar la eliminación mantenga
la misma cuenta. Al anonimizar, billing borra `store_customer_id` junto con la preferencia personal.
Futrob no cancela la compra ni reasigna el identificador al nuevo actor si el correo se registra
de nuevo. La tienda conserva el control del cobro.

### Periodo de gracia

Al iniciar sesión con una eliminación programada, web y móvil muestran solo la fecha y
«Cancelar eliminación». Para los demás la cuenta sigue visible sin cambios hasta el
vencimiento. La restricción general vive en los clientes. La API también rechaza nuevos
pedidos de Player Plus mientras el borrado siga programado.

## Consecuencias

- Tras el vencimiento no se puede iniciar sesión: no hay usuario de Better Auth. Las sesiones
  dejan de valer de inmediato en cookie y Bearer, y el correo queda libre para registrarse
  de nuevo, con un actor nuevo.
- Resultados oficiales y auditoría siguen íntegros: conservan el `ActorId` de la lápida.
- Los datos de proveedor (`provider_matches`, `player_match_contributions.display_name`) se
  conservan: son datos del partido publicados por EA, no de la cuenta, y no se devuelven
  asociados al actor eliminado.

## Pendiente

- Correo al solicitar y recordatorio antes de ejecutar dependen de MAIL-01. El cambio de
  correo usa un puerto de envío con un adaptador de desarrollo que registra el enlace; sin
  proveedor configurado, el cambio de correo queda desactivado.
- Página pública para solicitar la eliminación sin instalar la app (Google Play) y texto de
  la política de privacidad (LEGAL-01).
