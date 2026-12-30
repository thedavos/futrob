# Arquitectura canónica de Futrob

[Índice de decisiones de arquitectura](/docs/adr/README.md).

Estado: canónica para el MVP  
Fecha de revisión documental: 2026-09-16

Superficies Must: web TanStack Start + Workers y mobile React Native + Expo

Lógica de negocio: packages `@futrob/<bc>` en `apps/api`; clientes web/mobile consumen `/api/v1` mediante `@futrob/sdk`

## Propósito

Futrob opera competiciones EA SPORTS FC (MVP: FC Clubs) con separación estricta entre:

| Capa           | Responsabilidad                                                                    |
| -------------- | ---------------------------------------------------------------------------------- |
| **scheduling** | Qué debía jugarse y cuándo (jornadas, enfrentamientos, slots, reprogramaciones)    |
| **game-data**  | Lo que fuentes externas dicen que ocurrió (EA Clubs hoy; manual/OCR/otros después) |
| **results**    | Qué registros cuentan oficialmente (candidatos, selección, confirmación, disputas) |
| **statistics** | Consecuencias competitivas (tabla, rankings, stats oficiales)                      |
| **analytics**  | Interpretación premium del rendimiento                                             |

No se agrupa programación, datos de proveedor, selección oficial y stats en un único módulo `matches`.

## Drivers

- TanStack Start + React en `apps/web`, desplegado en **Cloudflare Workers**.
- React Native + Expo en `apps/mobile` para el espacio personal de jugador. La gestión de competiciones y organizaciones se realiza en web.
- Hexagonal por bounded context: domain/application en `packages/<bc>`; adapters en la app.
- Composition: adapters y use cases se instancian en `apps/api/src/di/`; la web consume vía product API ([ADR-0013](/docs/adr/0013-ea-egress-api-only.md)).
- Mobile consume el BFF `/api/v1` con `@futrob/sdk` y sesión Bearer; no importa BC, adapters ni secretos internos.
- Better Auth (identidad) + Futrob (autorización/orgs).
- API de producto Hono/Node en Railway, con Postgres. Auth, actores y rate limits BFF en ese mismo Postgres ([ADR-0021](/docs/adr/0021-auth-and-actors-in-product-postgres.md)): auth es un servidor Hono/Node con `DATABASE_URL` ([ADR-0032](/docs/adr/0032-auth-node-runtime.md)) y web lo alcanza por HTTP; web no accede a Postgres: sus rate limits los cuenta el API ([ADR-0034](/docs/adr/0034-bff-rate-limits-in-api.md)); una sola historia de migraciones en `apps/api/migrations` y FK a `actors` en toda columna de actor. R2 / Queues / Cron en web. Tenancy scoped en aplicación, sin depender de RLS.
- shadcn/Base UI, StyleX, Vite+, Sentry en boundaries.
- `apps/cli` para ejercitar dominio/use cases en local (no es deployable de producto).
- `billing` entra al MVP sin pagos automatizados: planes, entitlements y cupos asignados por superusuario ([ADR-0025](/docs/adr/0025-billing-plans-and-entitlements.md)).

## Forma del sistema

```text
apps/cli/                   # playground local
apps/api/                   # API de producto (Node)
apps/auth/                  # Better Auth sobre Hono/Node (escribe auth/actores en Postgres)
apps/mobile/                # React Native + Expo; cliente nativo MVP vía SDK
apps/web/
├── cloudflare.config.ts
├── vite.config.ts
└── src/
    ├── bootstrap/
    ├── config/
    ├── context/
    ├── modules/                # adapters + server + presentation (+ facade index)
    ├── routes/
    ├── shared/                 # infra web; domain reexporta shared-kernel
    └── workers/

packages/
├── <bc>/                       # @futrob/<bc> domain + application + ports
├── shared-kernel/
├── api-contracts/ sdk/ ui/ …
```

Cada BC package:

```text
packages/<context>/src/
├── domain/          # entities, VOs, errors, events, ports
├── application/     # use cases
└── index.ts         # API pública del package
```

En `apps/web`, el módulo de app conserva BFF/presentation y reexporta el package cuando la UI necesita sus contratos públicos. `apps/mobile` mantiene UI y estado de cliente propios; comparte contratos HTTP y tokens, no render trees ni dominio.

## Flujo de dependencias

```text
Routes / UI
  → module/server (app)
  → @futrob/<bc> application/use-case
  → domain/entities + domain/ports
  → adapters (app)
  → Postgres / EA HTTP / eventos / Sentry
```

Clientes:

```text
apps/web UI    → BFF /api/v1 ─┐
                              ├→ @futrob/sdk → apps/api → use cases/adapters
apps/mobile UI → BFF /api/v1 ─┘
apps/mobile    → apps/auth /api/auth (Bearer session)
```

Flujo asíncrono objetivo para eventos entre BCs:

```text
Use case → Domain event → Outbox → Queue worker → Use case de otro módulo
```

Ejemplo:

```text
SelectOfficialMatches
  → OfficialMatchesSelected
  → notifications worker
ConfirmOfficialSelection
  → OfficialResultApproved
  → statistics projection worker
  → RebuildCompetitionStatistics
  → analytics snapshot worker
```

Estado actual: `apps/api/src/di/create-modules.ts` usa `NoopEventPublisher` para eventos de dominio y compone los comandos de selección (propuesta, confirmación rival, rechazo, alternativa, disputa, resolución) y la anulación con proyección de estadísticas dentro de una transacción. El outbox y los consumidores de notificaciones/analytics del diagrama son objetivo; no están conectados por ese publisher. La cola y Cron de sync de proveedores sí tienen handlers en `apps/web/src/workers/`.

El avance suizo usa esta misma vía transaccional. Scheduling cancela selecciones abiertas con `EncounterOpenSelectionPort` y statistics lee el plan con `CompetitionStandingContextReaderPort`; ambos los conecta `apps/api` ([ADR-0027](/docs/adr/0027-swiss-format-rounds-paired-by-reconciliation.md)).

## Composition roots

| Scope           | Archivo                                                                    | Rol                    |
| --------------- | -------------------------------------------------------------------------- | ---------------------- |
| Jobs            | `bootstrap/register-workers.ts` + `workers/*`                              | consumers idempotentes |
| API de producto | `apps/api/src/di/*` (ver [ADR-0013](/docs/adr/0013-ea-egress-api-only.md)) | módulos y adapters     |

Los composition roots de proceso/request en web (`create-app-context`, `create-request-context`,
`di/*`) se retiraron con [ADR-0013](/docs/adr/0013-ea-egress-api-only.md): la web consume los use
cases a través del product API (SDK), no instancia adapters propios.

## Identidad y tenancy

- Better Auth → sesión.
- `identity` → estado de producto del actor; `apps/api` persiste `actor_onboarding.onboarding_completed`, fecha, versión y camino por `ActorId`.
- `organizations` → organizaciones, membresías mínimas de tenant (`organizer | staff | member`),
  ledger de grants/auditoría e invitaciones organizacionales o de competición.
- `competitions` → competiciones y membresías contextuales de acceso. Una membresía de competición no sustituye `CompetitionEntry` ni `Roster`.
- `teams` → la autoridad `captain | vice_captain | player` se deriva siempre de un `Roster`
  verificable para el Team y la competición solicitados.
- `teams` también posee `PlayerExternalClubAssociation`, la referencia opcional de un
  `PlayerProfile` a un club externo. No se interpreta como Team, Roster o propiedad verificada.
- `AuthorizationPort` vive en `shared-kernel`; cada BC publica su catálogo/bundles y `apps/api`
  compone la decisión efectiva. Las rutas solo adaptan HTTP: los casos de uso exigen capacidades.
- En `apps/web`, la UI consume `EffectiveAccess` del servidor (fail-closed ante loading/403).
  Presentation usa `can` / `useCan` / `useCapabilities` en
  `apps/web/src/shared/presentation/permissions/` y constantes de BC
  (`COMPETITION_PERMISSION`, `ORGANIZATION_PERMISSION`, `TEAM_PERMISSION`), no literales ni
  nombres de rol. Nav, shell commands y pantallas de competición ocultan acciones; el backend
  sigue siendo la barrera real.
- En `apps/mobile`, la presentación aplica la misma regla con `EffectiveAccess`: no compara roles ni
  inventa permisos, falla cerrada durante loading/403 y deja la autorización definitiva a la API.
- Un `Actor` puede tener un perfil personal de jugador y consultar su propia proyección sin pertenecer a una organización.
- La ruta HTTP de onboarding orquesta APIs públicas de `organizations`, `competitions` y `teams`;
  `identity` solo persiste el estado del recorrido y se completa al final.
- Toda query tenant-scoped filtra por `organizationId` en adapters de producto (Postgres o in-memory local).
- `public-portal` solo lee proyecciones sanitizadas.

## game-data (proveedores)

`game-data` es el único módulo que conoce adapters de fuentes externas. El egress EA Clubs vive en `apps/api/src/adapters/game-data/ea-clubs/`; sus schemas y mappers puros viven en `@futrob/ea-clubs`. El dominio usa modelos neutrales (`ProviderMatch`, `ExternalClub`, `RawProviderObservation`) e identidad `UNIQUE(provider_key, external_id)`.

Proveedores registrados: `ea-clubs` y `manual`. `manual` no se consulta por club (`game_data.unsupported_operation`): los capitanes y el organizador cargan el resultado de cada Encounter con `CaptureManualMatchesUseCase`. Cada competición declara su `resultSource` (`ea-clubs` o `manual`); las manuales no se sincronizan con EA y sus capturas son candidatos que `results` confirma como cualquier otro ([ADR-0035](/docs/adr/0035-competition-result-sources-beyond-ea.md)). Extensiones futuras (`screenshot-ocr`, comunitarios) no cambian `results` / `statistics` / `scheduling`.

## Propiedad de datos

| Módulo        | Posee                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------- |
| identity      | users/sessions/accounts (Better Auth in `apps/auth` + Actor mapping; web reads sessions)                            |
| organizations | organizations, normalized names, tenant memberships, grants, platform roles, authorization audit, invitation tokens |
| competitions  | competitions, rules, stages, entries, competition memberships, sanctions                                            |
| teams         | teams, player profiles, player game accounts, rosters, external club connections                                    |
| scheduling    | rounds, encounters, official slots, reschedules, Swiss withdrawals and round actions                                |
| game-data     | raw observations, provider matches/clubs, sync jobs, health                                                         |
| results       | candidates, selections, confirmations, disputes, official results                                                   |
| statistics    | standings, official player/team stats, personal player projections, rankings                                        |
| analytics     | premium snapshots                                                                                                   |
| notifications | notification intents/deliveries                                                                                     |
| public-portal | read models publicados (o proyecciones propias)                                                                     |

Un módulo no escribe tablas ajenas; publica eventos / usa ports de lectura.

## Decisiones relacionadas

- [ADR-0001](/docs/adr/0001-monorepo-and-tanstack-start-deployable.md)
- [ADR-0002](/docs/adr/0002-hexagonal-feature-modules.md)
- [ADR-0003](/docs/adr/0003-better-auth-and-d1-ownership.md) — histórico, reemplazado por ADR-0015
- [ADR-0021](/docs/adr/0021-auth-and-actors-in-product-postgres.md) — auth, actores y rate limits en Postgres
- [ADR-0004](/docs/adr/0004-multi-tenant-d1-scoping.md)
- [ADR-0005](/docs/adr/0005-typed-private-api.md)
- [ADR-0006](/docs/adr/0006-game-data-provider-port.md)
- [ADR-0007](/docs/adr/0007-immutable-provider-observations.md)
- [ADR-0008](/docs/adr/0008-notifications-web-and-email.md)
- [ADR-0009](/docs/adr/0009-cloudflare-workers-topology.md) — histórico, reemplazado por ADR-0001
- [ADR-0010](/docs/adr/0010-bounded-context-packages.md) — histórico, reemplazado por ADR-0002
- [ADR-0011](/docs/adr/0011-tagged-errors.md)
- [ADR-0012](/docs/adr/0012-tanstack-query-client-server-state.md)
- [ADR-0013](/docs/adr/0013-ea-egress-api-only.md)
- [ADR-0014](/docs/adr/0014-shared-ui-tokens-and-mobile-ui.md)
- [ADR-0015](/docs/adr/0015-auth-extraction.md)
- [ADR-0016](/docs/adr/0016-official-results-transactional-projection.md)
- [ADR-0017](/docs/adr/0017-contextual-capability-authorization.md)
- [design.md](/design.md)
- [module-boundaries.md](/docs/architecture/module-boundaries.md)
- [dependency-graph.md](/docs/architecture/dependency-graph.md)

Producto: [product/prd.md](/product/prd.md) · [domain-glossary.md](/product/domain-glossary.md)

Monorepo packages/SDK: [packages-and-sdk.md](/docs/architecture/packages-and-sdk.md)
