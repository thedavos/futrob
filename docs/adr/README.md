# Registro de decisiones de arquitectura

Actualizado: 2026-12-23.

Este índice distingue la **vigencia de una decisión** del **estado de su implementación**.
Aceptada no significa desplegada ni verificada de extremo a extremo. Las referencias
al código describen el checkout revisado, no certifican infraestructura de producción.

## Cómo leer y mantener el registro

- **Aceptada:** decisión vigente, aunque pueda tener implementación pendiente.
- **Reemplazada:** registro histórico; la decisión sucesora gobierna los cambios nuevos.
- **Propuesta:** alternativa todavía no aceptada, cuando se añadan decisiones en discusión.
- Las correcciones y consolidaciones conservan ID, fecha original y enlaces; incorporan
  fecha de actualización y explican qué decisión absorben. Los ADR históricos se conservan.
- Una decisión nueva recibe un ID nuevo. Las sustituciones enlazan en ambos sentidos;
  una sustitución parcial debe identificar qué parte sigue vigente.
- Cada ADR distingue contexto, decisión, consecuencias, alternativas y evidencia o brechas.
  Los comandos operativos se mantienen en los README; el contrato visual, en `design.md`.
- La cabecera de cada ADR vigente o propuesto lleva `- Verificación:` con los tests, reglas de
  Oxlint o comandos de CI que fallan si se rompe la decisión, o `ninguna — motivo`. No afirma
  cobertura completa. [Un test](/tools/adr/adr-verification.test.ts) comprueba que cada referencia
  existe, que la regla está activa y nombra su ADR, y que CI ejecuta el comando.

## Decisiones

| ADR                                                                                                                                                 | Estado      | Implementación / alcance                                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------- |
| [ADR-0001: Topología de despliegue y responsabilidades por runtime](/docs/adr/0001-monorepo-and-tanstack-start-deployable.md)                       | Aceptada    | Topología y protocolo de jobs cableados; despliegues requieren verificación                               |
| [ADR-0002: Bounded contexts, packages y dependencias](/docs/adr/0002-hexagonal-feature-modules.md)                                                  | Aceptada    | Packages/DI existentes; algunos BC siguen como scaffolds                                                  |
| [ADR-0003: Ownership de Better Auth y D1](/docs/adr/0003-better-auth-and-d1-ownership.md)                                                           | Reemplazada | Histórico → ADR-0015                                                                                      |
| [ADR-0004: Aislamiento de producto por alcance de aplicación](/docs/adr/0004-multi-tenant-d1-scoping.md)                                            | Aceptada    | Scoping y resolución existentes; cobertura por flujo                                                      |
| [ADR-0005: Contrato HTTP privado, BFF y SDK](/docs/adr/0005-typed-private-api.md)                                                                   | Aceptada    | Zod genera OAS 3.1; CI `openapi:check` impide drift                                                       |
| [ADR-0006: Puerto genérico de game-data (EA como adapter)](/docs/adr/0006-game-data-provider-port.md)                                               | Aceptada    | Modelo neutral y adapters existentes; soporte por proveedor                                               |
| [ADR-0007: Observaciones de proveedor inmutables en Postgres](/docs/adr/0007-immutable-provider-observations.md)                                    | Aceptada    | Postgres/JSONB, deduplicación, trigger de inmutabilidad y archivo verificado en R2; sin probar en R2 real |
| [ADR-0008: Notificaciones web y email en el MVP](/docs/adr/0008-notifications-web-and-email.md)                                                     | Aceptada    | Web transaccional; email y outbox en ADR-0031                                                             |
| [ADR-0009: Topología Cloudflare Workers](/docs/adr/0009-cloudflare-workers-topology.md)                                                             | Reemplazada | Histórico → ADR-0001                                                                                      |
| [ADR-0010: Packages por bounded context y apps/api futura](/docs/adr/0010-bounded-context-packages.md)                                              | Reemplazada | Histórico → ADR-0002                                                                                      |
| [ADR-0011: TaggedError para fallos esperados tipados](/docs/adr/0011-tagged-errors.md)                                                              | Aceptada    | TaggedError y mapping por code existentes                                                                 |
| [ADR-0012: TanStack Query para server state de UI sobre `/api/v1`](/docs/adr/0012-tanstack-query-client-server-state.md)                            | Aceptada    | Query en web; persistencia IndexedDB por allowlist (#411)                                                 |
| [ADR-0013: Egress a EA solo desde la API de producto](/docs/adr/0013-ea-egress-api-only.md)                                                         | Aceptada    | Egress EA concentrado en API                                                                              |
| [ADR-0014: Tokens de diseño compartidos y UI nativa en móvil](/docs/adr/0014-shared-ui-tokens-and-mobile-ui.md)                                     | Aceptada    | Tokens compartidos y CSS generado; UI por plataforma                                                      |
| [ADR-0015: Autenticación, identidad y ownership de D1](/docs/adr/0015-auth-extraction.md)                                                           | Aceptada    | Auth extraída; almacenamiento → ADR-0021; runtime y proxy → ADR-0032                                      |
| [ADR-0016: Proyección transaccional de resultados oficiales](/docs/adr/0016-official-results-transactional-projection.md)                           | Aceptada    | Resultado, estadísticas y avance de bracket transaccionales; outbox pendiente                             |
| [ADR-0017: Autorización contextual por capacidades](/docs/adr/0017-contextual-capability-authorization.md)                                          | Aceptada    | Resolver contextual y matriz de pruebas existentes                                                        |
| [ADR-0018: Descubrimiento autenticado de competiciones publicadas](/docs/adr/0018-authenticated-competition-discovery.md)                           | Aceptada    | Explore autenticado; lectura anónima en ADR-0024; landing y no listadas en ADR-0033                       |
| [ADR-0019: Inscripciones abiertas y postulación de equipos](/docs/adr/0019-competition-registration-and-applications.md)                            | Aceptada    | Estado `registration`, postulación y actividad web; email pendiente                                       |
| [ADR-0020: Perfil de competición y portadas en R2](/docs/adr/0020-competition-profile-and-media.md)                                                 | Aceptada    | Cupo, fechas y portada; limpieza de huérfanos en R2 pendiente                                             |
| [ADR-0021: Auth, actores y rate limits en el Postgres de producto](/docs/adr/0021-auth-and-actors-in-product-postgres.md)                           | Aceptada    | Acceso de auth → ADR-0032; rate limits de web por el API → ADR-0034                                       |
| [ADR-0022: Perfil de organización: slug, zona horaria y escudo](/docs/adr/0022-organization-profile-and-logo.md)                                    | Aceptada    | Implementado; slug y escudo usados por el portal público (ADR-0024)                                       |
| [ADR-0023: Invitaciones de inscripción de equipos](/docs/adr/0023-competition-entry-invitations.md)                                                 | Aceptada    | Invitación dirigida y enlace; deep link nativo y email pendientes                                         |
| [ADR-0024: Lecturas públicas anónimas del portal](/docs/adr/0024-anonymous-public-portal-reads.md)                                                  | Aceptada    | Portal, fichas de equipo y organización, portada subida; caché → ADR-0036; clave corta pendiente          |
| [ADR-0025: Planes, entitlements y cupos en el BC billing](/docs/adr/0025-billing-plans-and-entitlements.md)                                         | Aceptada    | Fase 0 manual, pagos web opcionales para organizaciones y Player Plus                                     |
| [ADR-0026: Historial del embudo de onboarding en identity](/docs/adr/0026-onboarding-funnel-history.md)                                             | Propuesta   | Historial append-only implementado; resultado de cuenta EA y club pendiente                               |
| [ADR-0027: Sistema suizo con rondas emparejadas por reconciliación](/docs/adr/0027-swiss-format-rounds-paired-by-reconciliation.md)                 | Aceptada    | API, web y móvil; pendientes aviso al emparejar y paso automático a `finished`                            |
| [ADR-0028: Sanciones de competición](/docs/adr/0028-competition-sanctions.md)                                                                       | Aceptada    | Registro y revocación auditados, deducción en tabla, API y web; correo y vista móvil pendientes           |
| [ADR-0029: Lectura unificada de auditoría de organización](/docs/adr/0029-unified-organization-audit.md)                                            | Aceptada    | Lectura por fuentes existentes y hechos operativos nuevos; API y visor de organización/competición        |
| [ADR-0030: Eliminación de cuenta por anonimización](/docs/adr/0030-account-deletion-by-anonymization.md)                                            | Aceptada    | Plazo de 30 días, limpieza por contexto en la transacción del job; correos pendientes de MAIL-01          |
| [ADR-0031: Email transaccional con Resend detrás de un outbox](/docs/adr/0031-transactional-email-provider-and-outbox.md)                           | Aceptada    | Outbox, plantillas ES/EN, preferencias, webhook HMAC y supresión; envío real en Resend (#381)             |
| [ADR-0032: Auth como servidor Node (Hono) fuera de Cloudflare](/docs/adr/0032-auth-node-runtime.md)                                                 | Aceptada    | Desplegado en Railway (staging/prod, `us-east4`); latencia, email y Sentry verificados (#381)             |
| [ADR-0033: Inscripciones abiertas en la landing y competiciones no listadas](/docs/adr/0033-public-open-registrations-and-unlisted-competitions.md) | Aceptada    | Lista anónima de `registration` en la landing y `exploreListing`; móvil sin ajuste                        |
| [ADR-0034: Los rate limits del BFF se cuentan en el API de producto](/docs/adr/0034-bff-rate-limits-in-api.md)                                      | Aceptada    | Web sin Hyperdrive ni `pg`; latencia y aislamiento por IP medidos en Railway (#381)                       |
| [ADR-0035: Competiciones de fútbol con fuentes de resultados más allá de EA](/docs/adr/0035-competition-result-sources-beyond-ea.md)                | Aceptada    | Fuente `manual` implementada end-to-end (API, web y móvil, #483); otros proveedores API pendientes        |
| [ADR-0036: Lecturas condicionales, caché de borde y caché de sesión](/docs/adr/0036-conditional-reads-edge-cache-and-session-cache.md)              | Aceptada    | `ETag`/`304`, HTML del portal en `caches.default` y sesión con feed; sin probar en Cloudflare             |
| [ADR-0037: Observabilidad, singleflight por proceso y frescura en clientes](/docs/adr/0037-api-observability-single-flight-and-client-freshness.md) | Aceptada    | Métricas por réplica; sin medir en Railway ni Neon                                                        |

## Consolidación de septiembre de 2026

- ADR-0001 absorbe ADR-0009: topología, responsabilidades y circuito de sync.
- ADR-0002 absorbe ADR-0010: hexágonos, packages y dependencias públicas.
- ADR-0015 absorbe ADR-0003: auth, actores y ownership de D1.
- ADR-0016 y ADR-0017 formalizan consistencia transaccional y autorización contextual.
- ADR-0021 reemplaza el almacenamiento D1 de ADR-0015: auth, actores y rate limits pasan al Postgres de producto.
- ADR-0032 (noviembre) reemplaza el runtime Worker de auth: Hono sobre Node, web por HTTP con secreto de proxy.
- ADR-0034 (noviembre) mueve los rate limits del BFF al API: web deja Hyperdrive y `pg`.

Quedan **33 decisiones aceptadas, 1 propuesta y 3 registros reemplazados**. Los IDs y nombres de
archivo antiguos se conservan para no romper referencias. Para implementación nueva,
seguir el sucesor indicado, aunque un enlace histórico aún apunte al documento anterior.

## Documentos complementarios

[Arquitectura actual](/docs/architecture/overview.md) ·
[Límites de módulos](/docs/architecture/module-boundaries.md) ·
[Grafo de dependencias](/docs/architecture/dependency-graph.md) ·
[Packages y SDK](/docs/architecture/packages-and-sdk.md) ·
[Contrato de diseño](/design.md) · [Requisitos](/product/mvp-requirements.md).
