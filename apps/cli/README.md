# `@futrob/cli`

CLI local para **probar dominio, use cases y la API** mientras construyes Futrob. No es un deployable de producto (eso sigue siendo `apps/web`).

## Para qué sirve

- Ejercitar entidades, value objects y reglas puras sin UI ni Workers.
- Correr use cases con **fakes en memoria** (ports) antes de tener Postgres/R2.
- Smoke rápido de flujos (encuentro → candidatos EA → selección oficial) desde la terminal.
- Ejercitar **toda la superficie HTTP de `apps/api`** vía `@futrob/sdk` con service auth.
- `e2e-golden-path`: flujo completo org → competición → entry → publish → fixture en un solo comando.

## Qué no es

- No sustituye Vitest (los tests siguen en el módulo / `packages/test-support`).
- No es API pública ni herramienta de ops en producción.
- No importa adapters de Cloudflare (Queues, R2, EA HTTP real) salvo comandos explícitos de integración vía `@futrob/sdk`.
- No mueve el dominio: ya vive en `@futrob/<bc>`; el CLI solo lo consume.

## Compatibilidad con scripts históricos

Las altas y sincronizaciones usan FC 27 por defecto. Los scripts que trabajan con datos históricos
pueden seguir indicando `--edition` o `--game-edition` en `club-search`. Las consultas personales
sin filtro incluyen todas las ediciones. La salida `--json` conserva los datos de la API.

## Effect TS

El CLI usa [`effect`](https://effect.website) como runtime de errores tipados:

- `src/lib/errors.ts` — `Data.TaggedError`: `ApiError` (HTTP 4xx/5xx del API), `NetworkError` (fetch falló), `UsageError` (argumentos inválidos). Canal de error unificado `CliError`.
- `src/lib/call-api.ts` — `callApi()` eleva promesas del SDK a `Effect<A, ApiError | NetworkError>`.
- `src/lib/run-program.ts` — `runProgram()` corre el programa (`Effect.runPromiseExit`), imprime la falla según su tag y mapea a exit code.
- Los comandos devuelven `Effect.Effect<number, CliError>`; los smokes de dominio envuelven lógica async en `Effect.promise`.

## Auth (service auth)

Todos los endpoints de `apps/api` (salvo meta/openapi) exigen service auth:
`Authorization: Bearer <INTERNAL_JOB_SECRET>` + `X-Futrob-Actor-Id`.

| Variable / flag                          | Uso                                               |
| ---------------------------------------- | ------------------------------------------------- |
| `FUTROB_INTERNAL_JOB_SECRET`             | Bearer token (debe coincidir con `apps/api/.env`) |
| `--actor <id>` o `FUTROB_ACTOR_ID`       | Identidad del actor para permisos/RBAC            |
| `FUTROB_ACCESS_TOKEN`                    | Override opcional del bearer                      |
| `--base-url URL` o `FUTROB_API_BASE_URL` | Default `http://localhost:8787/v1`                |

Sin `--actor` los endpoints protegidos responderán 401.

Con la API sobre Postgres, el actor **debe existir** en `actors` (ADR-0021): cada `ActorId`
guardado tiene una FK. Regístrate en la web y usa su id (lo devuelve
`GET localhost:8788/api/auth/get-session` como `actorId`); un id inventado como
`actor_demo` falla en cualquier escritura por la FK. Los smokes offline
usan fakes en memoria y no lo necesitan.

## Uso

Desde la raíz del monorepo:

```bash
npm install
npm run cli -- help
npm run cli -- ping

# Smokes offline (sin API):
npm run cli -- domain-smoke
npm run cli -- domain-smoke-game-data
npm run cli -- statistics-smoke
npm run cli -- results-smoke

# Integración (apps/api en marcha):
npm run dev
npm run cli -- api-health --actor <actorId>
npm run cli -- club-search Fera --actor <actorId> --json
npm run cli -- e2e-golden-path --actor <actorId>
```

## Comandos

### Base y dominio (offline)

| Comando                                                                                                                 | Descripción                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `help`                                                                                                                  | Lista comandos                                                                                                                                                      |
| `ping`                                                                                                                  | Comprueba que el CLI arranca                                                                                                                                        |
| `domain-smoke`                                                                                                          | Smoke de shared-kernel + tipos de scheduling/results                                                                                                                |
| `domain-smoke-game-data`                                                                                                | Helpers puros + `SearchExternalClubsUseCase` con provider fake                                                                                                      |
| `statistics-smoke`                                                                                                      | `GetMyPersonalStatisticsUseCase` con fakes en memoria                                                                                                               |
| `result-administrative <orgId> <encounterId> --kind … --slot1 <3-0\|ea:id> --reason … --expected-version <n> --confirm` | Oficializa un resultado manual, walkover o derrota administrativa (#356); `--winner`, `--slot2`, `--origin-type`/`--origin-id` y `--ack-integrity-flags` opcionales |
| `result-void <officialResultId> [--reason <text>] [--actor <id>]`                                                       | Anula un resultado con permiso contextual de aprobación y retira sus estadísticas oficiales                                                                         |
| `results-smoke`                                                                                                         | Propuesta → confirmación rival, y rechazo → revisión → resolución, con fakes + eventos                                                                              |
| `swiss-smoke`                                                                                                           | 8 y 7 equipos en 3 rondas con políticas puras: sin revanchas y un bye por ronda con impares                                                                         |
| `email-smoke`                                                                                                           | Hecho repetido → una fila en el outbox; caída del proveedor → reintento; un solo email                                                                              |

### Integración (requieren `npm run dev`)

`audit-list <orgId>` consulta el historial unificado. Admite `--competition`, `--by-actor`,
`--action`, `--from`, `--to`, `--cursor` y `--limit`. `audit-smoke <orgId> --outsider <actorId>`
comprueba páginas, filtros, aislamiento y denegación 403 sin modificar datos.

| Comando                                                                                 | Descripción                                                                                                                       |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `audit-list <orgId>`                                                                    | Historial unificado con filtros y cursor                                                                                          |
| `audit-smoke <orgId> --outsider <actorId>`                                              | Lectura, paginación, filtros, aislamiento y outsider 403                                                                          |
| `api-health`                                                                            | `GET /meta/health` (estado API + DB: `ok` / `skipped` / `error`)                                                                  |
| `org-name-check <name>`                                                                 | Disponibilidad de nombre de organización                                                                                          |
| `org-create <name> [--slug s] [--time-zone tz]`                                         | Crea organización (zona por defecto `UTC`)                                                                                        |
| `org-slug-check <slug> [--org id]`                                                      | Disponibilidad de slug, con sugerencia                                                                                            |
| `org-profile <orgId>`                                                                   | Perfil: nombre, slug, zona horaria y escudo                                                                                       |
| `org-mine`                                                                              | Membresías del actor                                                                                                              |
| `org-invite <orgId> <email> [--role role]`                                              | Invitación staff de organización                                                                                                  |
| `org-invitations <orgId> [--status pending\|accepted\|expired\|revoked] [--cursor <c>]` | Invitaciones emitidas por estado (por defecto `pending`), 100 por página; `--cursor` con el `nextCursor` impreso lee la siguiente |
| `org-invitation-revoke <orgId> <invitationId>`                                          | Revoca una invitación pendiente; repetirla no falla                                                                               |
| `org-member-grants <orgId> <actorId>`                                                   | Permisos específicos de un miembro en todos los ámbitos (requiere `authorization.grants.manage`)                                  |
| `org-member-grant <orgId> <actorId> <permission> [--competition <id>]`                  | Otorga un permiso en una competición, o en toda la organización sin `--competition`                                               |
| `org-member-grant-revoke <orgId> <grantId> [--competition <id>]`                        | Revoca un permiso específico; `--competition` si se otorgó en una competición                                                     |
| `onboarding-status`                                                                     | Estado de onboarding del actor                                                                                                    |
| `account-deletion-status`                                                               | Estado de eliminación de la cuenta: fecha y bloqueos                                                                              |
| `account-deletion-request`                                                              | Programa la eliminación; contraseña en `FUTROB_ACCOUNT_PASSWORD`                                                                  |
| `account-deletion-cancel`                                                               | Cancela la eliminación durante el plazo                                                                                           |
| `comp-create <orgId> <name>`                                                            | Draft de competición (`--platform --region --tz --format`)                                                                        |
| `comp-list <orgId>` / `comp-show <orgId> <compId>`                                      | Listar / ver draft                                                                                                                |
| `comp-publish <orgId> <compId>`                                                         | Publica la competición                                                                                                            |
| `comp-registration-open <orgId> <compId>`                                               | Abre inscripciones (`draft → registration`; formato y reglas se congelan)                                                         |
| `comp-registration-close <orgId> <compId>`                                              | Cierra inscripciones y vuelve a borrador; conserva las inscripciones                                                              |
| `comp-pause <orgId> <compId>`                                                           | Pausa una competición publicada; conserva su cupo y sigue en el portal                                                            |
| `comp-resume <orgId> <compId>`                                                          | Reanuda una competición pausada                                                                                                   |
| `comp-finish <orgId> <compId> [--confirm-unofficial] [--reason text]`                   | Finaliza (publicada o pausada) y libera su cupo; con encuentros sin oficializar exige `--confirm-unofficial`                      |
| `comp-archive <orgId> <compId>`                                                         | Archiva una competición finalizada; sale del portal público                                                                       |
| `comp-delete-draft <orgId> <compId>`                                                    | Elimina un borrador nunca publicado y libera su cupo; la auditoría lo conserva                                                    |
| `comp-apply <competitionId> <teamName> [--key k]`                                       | Postula un equipo nuevo (queda `pending`; el actor es capitán)                                                                    |
| `comp-application <competitionId>`                                                      | Muestra la solicitud del actor en esa competición                                                                                 |
| `comp-invite-team <orgId> <compId> <actorId> <label>`                                   | Invita a un jugador a ser capitán de un equipo nuevo                                                                              |
| `comp-invite-link <orgId> <compId> [--regenerate]`                                      | Obtiene o regenera el enlace compartible de inscripción                                                                           |
| `entry-invite-accept <teamName> (--id id \| --code code)`                               | Acepta una invitación y crea el equipo aprobado                                                                                   |
| `comp-explore` / `comp-explore-show <id>`                                               | Catálogo autenticado de competiciones publicadas                                                                                  |
| `participant-add/list`                                                                  | Participantes de competición                                                                                                      |
| `entry-register/approve/reject`                                                         | Ciclo de entries de equipos                                                                                                       |
| `standings <orgId> <compId>`                                                            | Tabla de posiciones, una por etapa o grupo con su corte                                                                           |
| `team-create/team-list`                                                                 | Equipos de la organización                                                                                                        |
| `roster-list/add/close/open`                                                            | Roster por competición                                                                                                            |
| `club-link <orgId> <compId> <teamId> <clubId> <clubName>`                               | Vincula club EA al equipo                                                                                                         |
| `fixture-generate/current/show`                                                         | Genera y consulta el fixture actual o uno por id (`--rounds N` para suizo)                                                        |
| `swiss-withdraw <orgId> <compId> <planId> <teamId>`                                     | Retira un equipo de un fixture suizo (`--reason`, `--request-id`)                                                                 |
| `swiss-close-round <orgId> <compId> <planId> <ronda>`                                   | Cierra sin resultado lo no jugado de la ronda actual (`--reason`)                                                                 |
| `fixture-resolve-tie <orgId> <compId> <planId> <encId> <home\|away> <teamId\|--clear>`  | Elige, cambia o anula el equipo de un puesto empatado (`--reason`, `--request-id`)                                                |
| `snapshot-set <encounterId ...>`                                                        | Upsert de schedule snapshot                                                                                                       |
| `club-search/get/matches`                                                               | Clubes EA vía game-data                                                                                                           |
| `sync-job-enqueue/run/run-next`                                                         | Jobs de sincronización EA (endpoints internos)                                                                                    |
| `provider-health [providerKey]`                                                         | Salud del proveedor (circuit breaker)                                                                                             |
| `team-crests-run`                                                                       | Guarda el escudo EA (`/clubs/info`) de clubes conectados sin escudo (endpoint interno, #399)                                      |
| `plans`, `org-plan`, `org-entitlements <orgId>`                                         | Catálogo, plan efectivo con uso y entitlements (ADR-0025)                                                                         |
| `org-plan-assign <orgId> <plan> --reason "..."`                                         | Asignación manual de plan por superusuario, auditada                                                                              |
| `billing-smoke --actor <org> --superuser <su>`                                          | Gratis: cupo de sync, dedupe sin consumo, 2.ª competición; luego Pro                                                              |
| `player-me`, `my-stats`, `my-matches`, `my-next-encounter`                              | Perfil, estadísticas personales y próximo enfrentamiento                                                                          |
| `sanction-list <orgId> <compId> [--team <teamId>]`                                      | Sanciones de la competición o de un equipo (ADR-0028)                                                                             |
| `sanctions-smoke <orgId> <compId> <teamId> --outsider <id>`                             | Outsider recibe 403; el descuento baja la tabla y revocarlo la restaura                                                           |
| `e2e-golden-path`                                                                       | Flujo completo: ping → org → draft → team ×2 → entry ×2 → publish → fixture                                                       |
| `e2e-golden-path --format swiss --superuser <id>`                                       | Igual con 4 equipos y suizo; el superusuario asigna Pro a la organización                                                         |

Flags comunes en integración: `--json`, `--base-url URL`, `--actor ID`.

## Añadir un comando de dominio

1. Crea `src/commands/<nombre>.ts` que exporte `run(...): Effect.Effect<number, CliError>`.
2. Regístralo en `src/main.ts`.
3. Importa `@futrob/<bc>` (+ fakes). Evita adapters de web.
4. Usa `@futrob/test-support` para builders compartidos cuando existan.
5. Documenta el comando en esta tabla y en `help.ts`.

## Añadir un comando de integración (API)

1. Usa `@futrob/sdk` vía `apiCall(config, (client) => ...)`.
2. Parsea flags comunes con `parseCommon(raw)` y valida argumentos con `requirePositionals`.
3. Documenta que requiere `npm run dev` + service auth.

Ejemplo:

```ts
export function run(raw: string[]): Effect.Effect<number, CliError> {
  return Effect.gen(function* () {
    const common = parseCommon(raw);
    const config = { baseUrl: common.baseUrl, actorId: common.actorId };
    const result = yield* apiCall(config, (client) => client.meta.ping());
    printJson(result);
    return 0;
  });
}
```

## Layout

```text
apps/cli/
├── README.md
├── package.json
├── tsconfig.json
└── src/
    ├── main.ts                # dispatcher → runProgram
    ├── commands/
    │   ├── help.ts            # texto de ayuda centralizado
    │   ├── ping.ts / domain-smoke.ts
    │   ├── domain-smoke-game-data.ts
    │   ├── statistics-smoke.ts
    │   ├── results-smoke.ts
    │   ├── sanctions.ts
    │   ├── swiss-smoke.ts
    │   ├── email-smoke.ts
    │   ├── api-health.ts / onboarding.ts
    │   ├── organizations.ts / competitions.ts / teams.ts
    │   ├── scheduling.ts / game-data.ts / players.ts
    │   ├── search-clubs.ts
    │   └── e2e-golden-path.ts
    └── lib/
        ├── errors.ts          # ApiError | NetworkError | UsageError (Effect Data.TaggedError)
        ├── call-api.ts        # promise → Effect
        ├── run-program.ts     # runner con impresión tipada de fallas
        ├── args.ts / parse-flags.ts / print.ts
        └── futrob-client.ts   # cliente SDK + service auth + apiCall()
```

## Vite+ / quality tooling

`apps/cli` **does not** install `vite-plus` or run as a Vite app. It stays on `tsx` + TypeScript.

Fmt / lint / `vp check` for CLI sources come from the **repo-root** `vite.config.ts` (Node override with `no-console` off). Use:

```bash
vp fmt
vp lint
vp check
```

## Typecheck

```bash
npm run typecheck -w @futrob/cli
# or from root:
npm run typecheck
```

Reconstrucción oficial (requiere superusuario): `npm run cli -- statistics-rebuild <orgId> <compId> --actor <actorId>`. Reconstruye estadísticas, tabla y rankings desde resultados oficiales; devuelve los contadores de proyección.
