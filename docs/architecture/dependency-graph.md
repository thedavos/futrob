# Grafo de dependencias

Estado: canónico  
Relacionado: [overview](/docs/architecture/overview.md) · [module-boundaries](/docs/architecture/module-boundaries.md)

## Módulos (DAG lógico)

```mermaid
flowchart TD
  WebUI["apps/web UI"] --> BFF["apps/web /api/v1 BFF"]
  MobileUI["apps/mobile UI"] --> ClientSDK["@futrob/sdk — Bearer"]
  ClientSDK --> BFF
  BFF --> SDK["@futrob/sdk — service auth + ActorId"]
  SDK --> ApiRoutes["apps/api HTTP routes"]
  ApiRoutes --> DI["apps/api di modules"]
  DI --> AppLayer["application use cases"]
  AppLayer --> Domain["domain + ports"]
  Domain --> Adapters["adapters"]
  Adapters --> Infra["Postgres / provider HTTP / events / Sentry"]

  Results["results"] -->|"ProviderMatchReaderPort"| GameData["game-data"]
  Results -->|"EncounterReaderPort"| Scheduling["scheduling"]
  Results -->|"CompetitionRulesReaderPort"| Competitions["competitions"]
  Statistics["statistics"] -->|"OfficialResultReaderPort"| Results
  Analytics["analytics"] -->|"StatisticsReaderPort"| Statistics
  Analytics --> Scheduling
  Analytics --> Results
  Teams["teams"] --> GameData
  Teams --> Identity["identity"]
  Scheduling --> Competitions
  Scheduling --> Teams
  Scheduling -.->|"EncounterOpenSelectionPort"| Results
  Statistics -.->|"CompetitionStandingContextReaderPort"| Scheduling
  Notifications["notifications"] --> SharedEvents["shared/contracts/events"]
  PublicPortal["public-portal"] --> Statistics
  PublicPortal --> Competitions
  Organizations["organizations"] --> Identity
  PlanLimitBridges["apps/api plan-limit bridges"] --> Billing["billing (hoja)"]
  Competitions -.->|"CompetitionPlanLimitsPort"| PlanLimitBridges
  Organizations -.->|"StaffSeatLimitPort"| PlanLimitBridges
  GameData -.->|"ProviderSyncQuotaPort"| PlanLimitBridges
  Statistics -.->|"PerformanceRankingAccessPort"| PlanLimitBridges
  Analytics -.->|"PremiumAnalyticsAccessPort"| PlanLimitBridges
  PrivateUseCases["private use cases"] -->|"AuthorizationPort"| AuthResolver["apps/api contextual resolver"]
  AuthResolver --> Organizations
  AuthResolver --> Competitions
  AuthResolver --> Teams
```

Los edges entre módulos son **APIs públicas / ports / eventos**, nunca imports de adapters.

Los dos ports del sistema suizo ([ADR-0027](/docs/adr/0027-swiss-format-rounds-paired-by-reconciliation.md)) no añaden dependencias de package: los implementa `apps/api`, igual que los bridges de abajo.

`billing` es una hoja: ningún BC importa `@futrob/billing`. Las flechas punteadas son ports declarados por cada consumidor e implementados por bridges en `apps/api/src/di/` ([ADR-0025](/docs/adr/0025-billing-plans-and-entitlements.md)).

Los siguientes diagramas describen el flujo objetivo de eventos. Actualmente la API usa `NoopEventPublisher` y compone confirmación/anulación con proyección transaccional; ver [overview](/docs/architecture/overview.md#flujo-de-dependencias). La cola de sync de proveedores es un circuito separado.

## Flujo selection → stats

```mermaid
sequenceDiagram
  participant Cap as Captain UI
  participant Res as results
  participant Out as Outbox/Queue
  participant Ntf as notifications
  participant Stat as statistics

  Cap->>Res: selectOfficialMatches
  Res->>Out: OfficialMatchesSelected
  Out->>Ntf: notify opponent
  Cap->>Res: confirmOfficialSelection
  Res->>Out: OfficialResultApproved
  Out->>Stat: projectOfficialResult
  Stat->>Stat: rebuild standings/rankings
```

## Flujo reschedule → candidatos

```mermaid
sequenceDiagram
  participant Sch as scheduling
  participant Out as Outbox/Queue
  participant Res as results
  participant GD as game-data

  Sch->>Out: EncounterRescheduled
  Out->>Res: invalidate candidates window
  Res->>GD: request sync for new window
  GD->>Res: ProviderMatchesSynced / candidates refresh
```

## Verificación

- Import lint: `domain` sin adapters; `di/` único lugar de concreciones (hoy solo `apps/api/src/di`, ver [ADR-0013](/docs/adr/0013-ea-egress-api-only.md)).
- El DAG BC→BC de este documento está enforced por la regla oxlint `futrob/bc-dependency-graph`. El mapa canónico de lint vive en [`tools/oxlint/futrob/shared/bc-graph.ts`](/tools/oxlint/futrob/shared/bc-graph.ts). Cualquier arista nueva, eliminada o excepción debe actualizar **ambos** archivos a la vez; las excepciones van en `GRAPH_ALLOWLIST` con un comentario `TODO`, nunca como baseline silencioso.
- `no-restricted-imports` bloquea infra (pg, postgres, Hono, Node, Cloudflare, Wrangler, SDK, api-contracts, UI, logger) en `packages/*/src/{domain,application}`. `@futrob/shared-kernel` sigue permitido.
- Tests de dominio sin I/O.
- Application tests con ports fake.
- Adapter tests Postgres según ownership + fixtures EA sanitizadas.
- Aislamiento two-org.
- Replay de queue/outbox/confirmación.
