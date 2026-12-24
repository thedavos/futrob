# Límites de módulos

Estado: canónico  
Relacionado: [overview](/docs/architecture/overview.md) · [dependency-graph](/docs/architecture/dependency-graph.md)

## Bounded contexts (MVP)

| Módulo          | Responsabilidad                                                                                                                                |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `identity`      | Usuarios, sesiones, autenticación, estado de onboarding y preferencias del actor                                                               |
| `organizations` | Organizaciones, membresías de tenant, grants/auditoría y tokens de invitación                                                                  |
| `competitions`  | Ligas/copas, formatos, etapas, reglas, sanciones, edición FC, membresías contextuales y descubrimiento autenticado de competiciones publicadas |
| `teams`         | Equipos, perfiles de jugador, cuentas de juego, plantillas, capitanes y asociaciones a clubes externos                                         |
| `scheduling`    | Jornadas, rondas, enfrentamientos, slots oficiales, reprogramaciones                                                                           |
| `game-data`     | Proveedores externos, sync, payloads crudos, datos normalizados, health                                                                        |
| `results`       | Candidatos, selección oficial, confirmaciones, disputas, resultados oficiales                                                                  |
| `statistics`    | Stats oficiales, proyecciones personales, tablas, rankings, premios                                                                            |
| `analytics`     | Analíticas premium (equipo, jugador, organizador)                                                                                              |
| `notifications` | Web, email (WhatsApp/push como ampliación)                                                                                                     |
| `public-portal` | Lecturas públicas anónimas y sanitizadas de competiciones publicadas ([ADR-0024](/docs/adr/0024-anonymous-public-portal-reads.md))             |
| `billing`       | Catálogo de planes, suscripciones, entitlements y ledger de cupos ([ADR-0025](/docs/adr/0025-billing-plans-and-entitlements.md))               |

`billing` es una hoja: ningún BC lo importa. Cada consumidor declara su port de límites con su vocabulario y `apps/api/src/di/` lo conecta con billing. Los pagos automatizados siguen fuera del MVP (WONT-05).

## Capas dentro de un BC

| Capa               | Dónde                        | Puede                                        | No puede                                |
| ------------------ | ---------------------------- | -------------------------------------------- | --------------------------------------- |
| `domain`           | `packages/<bc>`              | TS, `@futrob/shared-kernel`, tipos propios   | React, Zod, pg, fetch, Wrangler, Sentry |
| `application`      | `packages/<bc>`              | domain + ports                               | adapters concretos, routes, UI          |
| `adapters`         | `apps/api` o app propietaria | application/domain vía package, infra de app | UI de otro módulo; internals ajenos     |
| `server`           | app                          | use cases vía DI; Zod input                  | reglas de dominio                       |
| `presentation`     | app                          | view models / server fns públicas            | repositories concretos                  |
| package `index.ts` | `packages/<bc>`              | use cases, types, ports                      | adapters, schemas DB, mappers           |

## Separación crítica

```text
scheduling   → cuándo / cuántos partidos
game-data    → qué dicen las fuentes externas
results      → qué cuenta oficialmente
statistics   → consecuencias competitivas
analytics    → interpretación premium
```

## Cross-module permitido

```text
results application
  → ProviderMatchReaderPort
  → GameDataMatchReaderAdapter (bridge)
  → game-data public application API

statistics worker
  → OfficialResultReaderPort
  → ResultsOfficialResultReaderAdapter
  → results public API

scheduling
  → CompetitionScheduleRulesReaderPort
  → competitions public API

scheduling (retirar o cerrar una ronda suiza)
  → EncounterOpenSelectionPort
  → DeferredEncounterOpenSelectionPort (apps/api; rompe el ciclo de composición)
  → CancelOpenSelectionUseCase (results public API)

statistics (clasificación suiza al leer)
  → CompetitionSwissStandingReaderPort
  → FixtureSwissStandingReader (apps/api)
  → FixturePlanRepository + resultados aprobados

competition discovery (apps/api)
  → CompetitionDiscoveryReader
  → OrganizationRepository.getByIds (nombres de organizador por lote)
  → no abre public-portal ni lectura anónima

public portal (apps/api)
  → PublishedCompetitionReaderPort (CompetitionDiscoveryReader)
  → PublicStandingsReaderPort (CompetitionStandingSnapshotRepository)
  → PublicCalendarReaderPort (FixturePlanRepository + OfficialResultReaderPort, solo "existe resultado")
  → PublicTeamDirectoryPort (TeamRepository)
  → proyección por allowlist; sin ActorId, organizationId, ids de equipo ni OfficialResult.slots

onboarding HTTP orchestration
  → organizations / competitions / teams public application APIs
  → identity completeOnboarding last

Player Plus analysis (apps/api, PlayerInsightsFlow)
  → PlayerPlus.read (billing; acceso en cada petición)
  → GetPlayerProfileUseCase (teams; cuentas y clubes propios)
  → GetPlayerGameProfileUseCase (game-data; ventana reciente de EA)
  → políticas puras de analytics; el radar de game-data se inyecta como RadarScorer
  → sin estadísticas oficiales ni caché de resultados derivados

private use case
  → AuthorizationPort (shared-kernel)
  → contextual resolver (apps/api composition)
  → role membership + owning BC permission catalog + scoped grant ledger
```

El path personal usa el paso `club` para crear una `PlayerExternalClubAssociation` en `teams`.
Esta operación no crea un `Team` ni un `Roster`. `ExternalClubConnection` conserva la asociación
operativa de un Team. El adapter de persistencia de `identity` normaliza el valor legacy `team` al
leer progreso de onboarding; el dominio y las respuestas nuevas solo usan `club`.

Una invitación usada por onboarding siempre referencia una competición. `organizations` valida y
consume el token y asegura una membresía `member` mínima del tenant; `competitions` persiste después
`staff | captain | player` exclusivamente en la competición. Ninguna operación eleva ese rol a la
organización ni crea una `CompetitionEntry` o un `Roster`.

Los catálogos de permisos y bundles permanecen en `organizations`, `competitions`, `teams`,
`scheduling` y `results`. El resolver valida la cadena organización → competición → Team → Encounter;
un `deny` vence dentro del mismo scope y una decisión más específica vence a la heredada.

En presentation (`apps/web`), gatear UI solo con el set `allowed` de EffectiveAccess vía
`can` / `useCan` / `useCapabilities` y las constantes exportadas por cada BC. No comparar roles
en React ni inventar strings de permiso fuera del catálogo del BC.

El historial unificado de organización usa `organizations.audit.read`. `organizations`
posee el contrato de lectura; cada propietario aporta su fuente en `apps/api` y la
composición combina páginas filtradas sin que un adapter consulte tablas ajenas.
Los registros existentes se conservan y solo los hechos ausentes reciben nuevas
escrituras append-only, según [ADR-0029](/docs/adr/0029-unified-organization-audit.md).

En `apps/mobile`, aplicar la misma regla sobre `EffectiveAccess` desde hooks/estado nativos. La app
no importa bounded contexts ni adapters: consume contratos mediante `@futrob/sdk` y deja la
autorización definitiva a `apps/api`.

## Cross-module prohibido

```text
results → game-data/adapters/providers/ea-clubs/*
statistics → results/adapters/persistence/schemas
teams → identity DB tables
routes → getDb() / conexiones Postgres crudas
routes → role string comparisons
presentation → repository concrete
presentation → role string comparisons / permission string literals
```

## Eventos versionados (contratos)

Publicados vía outbox; consumers idempotentes.

```text
organizations.member-role-changed
competitions.competition-created
competitions.competition-started
teams.external-club-connected
teams.roster-locked
scheduling.encounter-created
scheduling.reschedule-requested
scheduling.encounter-rescheduled
scheduling.encounter-ready-for-sync
game-data.provider-matches-synced
game-data.provider-match-discovered
results.official-matches-selected
results.official-selection-confirmed
results.match-dispute-opened
results.official-result-approved
statistics.competition-stats-rebuilt
statistics.rankings-updated
analytics.snapshot-generated
```

## Nomenclatura

| Dominio                                                                                      | Ports                  | Use cases                      | Adapters                                     |
| -------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------ | -------------------------------------------- |
| `Encounter`, `ProviderMatch`, `OfficialMatchSelection`                                       | `*Repository`, `*Port` | `SelectOfficialMatchesUseCase` | `Postgres*Adapter`, `EaClubsGameDataAdapter` |
| EA: egress en `apps/api/src/adapters/game-data/ea-clubs/`; tipos puros en `@futrob/ea-clubs` |                        |                                |                                              |

## Persistencia

Los adapters de persistencia de producto viven en `apps/api` y usan Postgres o stores in-memory de desarrollo. `apps/auth` es el único escritor de las tablas de identidad (`auth_*`, `actors`, `identity_subjects`, `actor_contact_profiles`), que viven en el mismo Postgres y su historia de migraciones en `apps/api/migrations` ([ADR-0021](/docs/adr/0021-auth-and-actors-in-product-postgres.md)); `apps/web` conserva infraestructura BFF/Workers y no accede a Postgres (`app_rate_limit_windows` lo escribe `apps/api`, [ADR-0034](/docs/adr/0034-bff-rate-limits-in-api.md)) y `apps/mobile` no accede directamente a ninguna persistencia. Cambiar de plataforma no mueve el dominio fuera de packages.

### Directorio de miembros de organización

`organizations` autoriza el directorio con `organizations.memberships.read` y usa
`ActorContactReader`, API pública de `identity`, para enriquecer solo los actores
miembros. `apps/auth` mantiene la proyección `actor_contact_profiles` al crear una
sesión y al actualizar nombre o correo. La migración realiza el backfill de las
identidades existentes; la API de producto solo lee esta proyección.

El directorio devuelve el conjunto completo hasta 500 miembros, ordenados por fecha
de incorporación y actor. Lee 501 filas para rechazar el exceso antes del
enriquecimiento. La búsqueda y el filtro de rol se ejecutan sobre ese conjunto
en el navegador. El catálogo de competiciones se limita a 100, con lectura de una
fila adicional y error tipado si se supera. Así el resumen evalúa como máximo
50 100 pares actor/competición incluyendo al solicitante. Las lecturas de grants,
asignaciones, plantillas y roles de plataforma se agrupan por los actores acotados.
El adapter de autorización compone los repositorios públicos de cada propietario
y reutiliza `resolvePermission`; no revela nombres ni IDs de competiciones que el
solicitante no pueda leer.
