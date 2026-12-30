# ADR-0025: Planes, entitlements y cupos en el BC billing

- Estado: Aceptada
- Fecha: 2026-10-29
- Actualización: 2026-12-15
- Relacionado: [ADR-0002](/docs/adr/0002-hexagonal-feature-modules.md) · [ADR-0011](/docs/adr/0011-tagged-errors.md) · [ADR-0013](/docs/adr/0013-ea-egress-api-only.md) · [ADR-0017](/docs/adr/0017-contextual-capability-authorization.md) · [ADR-0021](/docs/adr/0021-auth-and-actors-in-product-postgres.md)
- Reemplaza: DEC-050 de [open-decisions](/product/open-decisions.md)
- Índice: [Registro de decisiones](/docs/adr/README.md)
- Verificación: [límites del plan](/apps/api/src/di/billing-plan-limits.composition.test.ts) ·
  [entitlements](/packages/billing/src/application/resolve-entitlements/resolve-entitlements.use-case.test.ts)

## Contexto

Toda organización usaba todo sin límites. No había forma de diferenciar planes, de acotar
el coste del egress a EA ni de cumplir FR-17 / AC-ANA-001 (analíticas premium protegidas).
DEC-050 proponía un único plan free con un flag de analytics; el producto define ahora
Gratis, Pro y Liga por organización y un add-on Jugador Premium por actor
([pricing-plans](/product/pricing-plans.md)). La aceptación se basa en la instrucción
explícita del producto para la Fase 0; no implica despliegue ni proveedor de pagos.

## Decisión

### Ownership

`packages/billing` es un BC hoja (solo `@futrob/shared-kernel`). Posee el catálogo de
planes, las suscripciones, la resolución de entitlements, el ledger de cupos y la auditoría
de cambios de plan. Ningún BC importa `@futrob/billing`: cada consumidor declara un port con
su propio vocabulario y `apps/api/src/di/` lo conecta con billing.

| Consumidor    | Port propio                       | Qué limita                                               |
| ------------- | --------------------------------- | -------------------------------------------------------- |
| competitions  | `CompetitionPlanLimitsPort`       | Competiciones activas, equipos aprobados, formatos       |
| organizations | `StaffSeatLimitPort`              | Personas staff (ver abajo)                               |
| game-data     | `ProviderSyncQuotaPort`           | Cupo mensual de jobs de sync                             |
| game-data     | `AutomaticProviderSyncAccessPort` | Cron de sync automático solo con `automaticProviderSync` |
| statistics    | `PerformanceRankingAccessPort`    | Lectura del ranking de rendimiento 0–100                 |
| analytics     | `PremiumAnalyticsAccessPort`      | Gate preparado; el BC aún no tiene features              |

Estos ports no van a shared-kernel porque expresan reglas de cada contexto.

### Sujeto de la suscripción

El sujeto es una unión tipada: `organization` (planes `free`, `pro`, `league`) o `actor`
(add-on `player_premium`). Un add-on de actor nunca amplía entitlements de una organización.
Sin suscripción, o con una suscripción `canceled` o un `trialing` vencido, la organización
resuelve `free`. `past_due` conserva el plan en la Fase 0; el periodo de gracia y el corte
automático quedan para la Fase 1, junto al proveedor.

### Entitlement ≠ capacidad

Una capacidad (ADR-0017) responde si el actor puede hacer algo en un scope. Un entitlement
responde si el plan de la organización lo incluye. Los casos de uso comprueban primero la
capacidad y después el entitlement; los entitlements no se modelan como grants ni bundles.
Billing aporta sus propias capacidades: `billing.read` (organizer y staff) y
`billing.plans.assign`, solo de plataforma (superusuario), excluida del bundle de organizer.
La lectura de entitlements sin uso (para ocultar UI) exige `organizations.read`.

### Catálogo como datos

Límites, cupos y features viven en `billing_plans` (JSONB versionado), sembrado por migración.
`null` significa ilimitado. Cambiar un número es una actualización de datos, sin código.
El API reutiliza el catálogo leído durante 30 s, así que un cambio se aplica en ese plazo y
sin reiniciar; dentro de una transacción se lee en vivo y las suscripciones
(`billing_subscriptions`) nunca se cachean. El uso del plan cuenta las competiciones activas
en SQL con `ACTIVE_COMPETITION_STATUSES`, el mismo conjunto que aplica el límite.
El adapter en memoria usa `DEFAULT_PLAN_CATALOG`, y un test de integración comprueba que la
semilla de Postgres coincide con él.

### Cupos idempotentes

El cupo de sync se consume por job en `billing_quota_consumptions`, con clave única
`(organization_id, quota_key, usage_key)`; `usage_key` es el id del job. El periodo es el
mes calendario UTC del `ClockPort`. El enqueue busca primero un job activo con el mismo
`dedupeKey`: si existe, lo devuelve sin consumir. Si no, reserva cupo y encola; si una
carrera deduplica el job en el insert, la reserva se libera. En Postgres, la comprobación
de disponibilidad y la inserción se serializan por organización y periodo con un advisory lock.
Los límites de conteo de competiciones y equipos se comprueban en el consumidor con su
propio repositorio; dos altas concurrentes pueden exceder el límite en uno. Se acepta en la
Fase 0.

Cada persona ocupa una plaza de staff por organización (#366): `organizer` o `staff` de la
organización, o `staff` de cualquiera de sus competiciones, contada una vez aunque reúna
varios roles. Toda admisión (aceptar una invitación de staff, cambiar el rol de organización
o de competición a staff) toma un advisory lock por organización antes de los locks de actor
y cuenta dentro de su transacción, así que dos altas concurrentes no superan el límite. Una
invitación de staff de organización se rechaza ya al emitirla si no queda plaza; la de
competición no, porque puede usarla quien ya ocupa una plaza, y solo su aceptación lo sabe.
`JoinCompetitionUseCase` comprueba la plaza solo al crear una membresía de staff nueva, así
que la aceptación por competición y el onboarding la exigen aunque el enlace se canjeara
antes, y un reintento devuelve la membresía existente sin pedir plaza.
`StaffSeatHoldersPort` lo resuelve en `apps/api` uniendo las membresías de organizations y
competitions.

### Sync automático

El cron (`EnqueueDueProviderSyncsUseCase`) solo encola para organizaciones cuyo plan
efectivo incluye `automaticProviderSync` (Pro y Liga). Consulta el plan una vez por
organización y ejecución, salta los targets excluidos antes de reservar cupo y los
cuenta en `skippedByPlan`; si llenan la página, la siguiente lectura los excluye. Un
upgrade o downgrade aplica en la ejecución siguiente. El sync manual no consulta esta
feature: solo el cupo mensual, hasta el `402 game_data.sync_quota_exhausted`. En Free es el
único sync: «Sincronizar con EA» del Match Center (`POST /encounters/{encounterId}/provider-sync`,
#365) cobra un job por club y modo EA nuevo, y nada por los que siguen activos o en cooldown.

### Política de downgrade y cupo agotado

Solo se bloquean acciones nuevas: crear competiciones, aprobar o registrar equipos, sumar
staff, usar formatos fuera del plan y encolar syncs nuevos. Nada se borra ni se pausa. La
selección oficial, la confirmación, las disputas, la reprogramación y la oficialización no
consultan billing. Un job ya encolado se ejecuta y reintenta sin consumir de nuevo.

### Errores y wire

Billing usa `TaggedError` con códigos `billing.*` (`billing.quota_exhausted`,
`billing.feature_not_in_plan`, `billing.plan_not_found`, `billing.forbidden`,
`billing.invalid_subscription`). Cada consumidor traduce al suyo:
`competitions.plan_limit_reached`, `competitions.format_not_in_plan`,
`organizations.staff_limit_reached`, `game_data.sync_quota_exhausted` y
`statistics.performance_ranking_not_in_plan`. HTTP responde **402** para que el cliente
muestre un upsell distinto de un 403 de permisos.

### Fase 0: solicitud manual de plan

Sin pagos, el upsell debe llevar a algo accionable. Un organizador pide un plan de pago desde
«Plan y uso» (`PUT /organizations/:id/billing/plan-request`, solo web): se guarda una única
solicitud abierta por organización (pedir otro plan la reemplaza, `DELETE` la retira). La
solicitud nunca cambia entitlements. El cobro ocurre fuera del producto y un superusuario
asigna el plan desde `/admin/billing` (cola en `GET /billing/plan-requests`, asignación con
`PUT /organizations/:id/billing/plan`). Asignar el plan pedido cierra la solicitud, y toda
asignación queda auditada. Los demás roles reciben 403.

### Fase 1: `PaymentProviderPort`

Billing declara `PaymentProviderPort` (checkout y portal de cliente) y define que los
webhooks del proveedor llegarán como cambios de `Subscription` con la misma auditoría.
No hay adapter: la asignación manual por superusuario es el único escritor en la Fase 0.

### Venta por canal

Los planes de organización se contratan en web. Mobile admite únicamente suscripciones
personales de [Player Plus](../../apps/mobile/release/revenuecat.md). El servidor vincula
un UUID aleatorio al actor y consulta RevenueCat para decidir el acceso. Los pagos de tienda
se gestionan allí y se mantienen separados de los pedidos de las pasarelas web. En
producción solo cuentan las compras reales. La excepción es una única
[cuenta de App Review](../../apps/mobile/release/revenuecat.md#cuenta-de-app-review), que el
servidor autoriza por `ActorId` y que también acepta el sandbox de App Store. Una suscripción
real vigente tiene prioridad e impide otra compra.

### Espacio personal del jugador

[Player Plus](/product/pricing-plans.md) usa la suscripción del actor. Los registros de prueba
personales se conservan solo para auditoría. El beneficio opcional del creador
Pro o Liga se resuelve por separado. Un pedido corresponde a un actor o a una organización,
según el plan. La [migración 0083](/apps/api/migrations/0083_player_plus_orders.sql)
impide mezclar los dos sujetos y permite un solo pedido personal abierto por cuenta.
El BFF deriva el titular de la sesión en `POST /api/v1/players/me/plan`.
La conciliación del pago aplica el permiso al mismo titular. El checkout y la baja de estos pedidos se gestionan en web. Ver [bloqueos al eliminar la cuenta](0030-account-deletion-by-anonymization.md#bloqueos).

«Mis partidos» lee `ListPlayerRecentProviderMatchesUseCase`, que consulta el proveedor por
el registry con alcance de actor, sin `organizationId` ni jobs de sync. No consume cupo de
ninguna organización. Si su coste lo requiere, se limitará con el entitlement del actor
(`player_premium`), nunca con el cupo de una organización.

## Consecuencias

- FR-17 tiene un mecanismo verificable en backend; AC-ANA-001 queda cubierto para el ranking
  y preparado para analytics.
- Las rutas que crean recursos pueden responder 402; web y SDK deben tratarlo como upsell.
- La auditoría de plan (NFR-05) es append-only en `billing_plan_changes`.
- Sin outbox durable, un cambio de plan no notifica a nadie; la UI lo lee al cargar.

## Alternativas consideradas

- **Entitlements como grants de ADR-0017:** mezcla quién puede con qué incluye el plan y
  haría que un deny de plan dependiera de la precedencia de capas. Descartada.
- **Constantes en código por plan:** obliga a desplegar para ajustar hipótesis de coste. Descartada.
- **Contar jobs en `provider_sync_jobs`:** acopla billing a tablas de game-data y no
  distingue reintentos de jobs nuevos con claridad. Descartada a favor del ledger.
- **Bloquear la selección oficial al agotar cupo:** cobraría por la integridad competitiva. Descartada.

## Cuestiones pendientes

- **Revisión manual de FR-09:** resuelta en results por #356. Un Encounter sin datos de
  proveedor se oficializa con un resultado administrativo (marcador manual, walkover o derrota
  administrativa), en todos los planes y sin consumir cupo de sync.
  `ManualGameDataAdapter.getRecentMatches` sigue sin implementar: no hay carga manual de
  partidos observados ni estadísticas de jugadores para esos marcadores.
- **Sync prioritario:** feature del catálogo (Liga) sin prioridad en la cola. Cambia el
  orden de atención entre organizaciones elegibles; queda para un cambio posterior.
- **Notificaciones por email, anuncios y branding del portal:** entitlements modelados, sin consumidor.
- **Periodo de gracia en `past_due`** y zona horaria de la organización para el periodo de cupo.
- **Límites de conteo estrictos bajo concurrencia** si el exceso en uno deja de ser aceptable.

## Estado de implementación y evidencia

La Fase 0 se mantiene como opción predeterminada. La [integración de pagos de la Fase 1](../payments.md) se activa por configuración y aplica siete días de gracia a partir del vencimiento del periodo pagado.

- Dominio y casos de uso: [`packages/billing`](/packages/billing/src/index.ts); gates en
  [competitions](/packages/competitions/src/domain/ports/competition-plan-limits.port.ts),
  [organizations](/packages/organizations/src/domain/ports/staff-seat-limit.port.ts),
  [game-data](/packages/game-data/src/domain/ports/provider-sync-quota.port.ts),
  [statistics](/packages/statistics/src/domain/ports/performance-ranking-access.port.ts) y
  [analytics](/packages/analytics/src/domain/ports/premium-analytics-access.port.ts).
- Persistencia: [migración 0060](/apps/api/migrations/0060_billing_plans_and_entitlements.sql) y
  [adapters](/apps/api/src/adapters/billing/), con un contrato compartido memoria/Postgres que
  incluye consumo concurrente; la semilla del catálogo se compara con `DEFAULT_ORGANIZATION_PLANS`.
- Composición: [billing.module](/apps/api/src/di/billing.module.ts) y
  [bridges](/apps/api/src/adapters/billing/plan-limit.bridges.ts); prueba de composición en
  [billing-plan-limits.composition.test.ts](/apps/api/src/di/billing-plan-limits.composition.test.ts)
  y oficialización con cupo agotado en
  [official-selection.quota-exhausted.composition.test.ts](/apps/api/src/di/official-selection.quota-exhausted.composition.test.ts).
- HTTP: [rutas de billing](/apps/api/src/http/routes/billing.ts), 402 en
  [errors.ts](/apps/api/src/http/errors.ts) y
  [contrato](/apps/api/src/http/routes/billing.contract.test.ts). Smoke en vivo:
  `npm run cli -- billing-smoke --actor <organizer> --superuser <superuser>`.
- Web: página «Plan y uso» (`/orgs/:orgId/settings/plan`, con «Solicitar plan»), panel de
  superusuario `/admin/billing` (cola de solicitudes y asignación), estados de upsell y `/pricing`.
  Mobile no vende planes de organización. [Player Plus](/apps/mobile/src/modules/player-insights/player-plus-data.ts)
  consulta el plan personal del jugador.
- Pendiente de prueba en navegador con `verify-futrob` sobre un stack propio.
