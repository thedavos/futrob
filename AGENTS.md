# AGENTS.md

## Mission

Build Futrob MVP (FC Clubs) per `product/`. Architecture: hexagonal bounded-context packages; web/auth on Cloudflare Workers, product API on Node/Railway, native client on Expo.

## Ways to hurt yourself

This VM runs T3 Code, Claude Code, Codex and several worktree dev servers at the same time.

- **Processes:** never kill by name or pattern (`pkill -f`, `killall`, `pgrep … | xargs kill`).
  Kill only PIDs you spawned, or a port's owner (`ss -ltnp 'sport = :3000'`) after
  `readlink /proc/<pid>/cwd` shows it is inside your worktree.
- **Databases:** never migrate, seed, reset or delete against shared or real Postgres (Neon dev,
  Railway) or another worktree's database. Check where `DATABASE_URL` points first; see
  [Test data](#test-data).
- **Secrets:** never commit or print `.env`, `.env.local`, `.dev.vars` or tokens. Refer to
  variables by name.

## Read first

1. `product/prd.md`, requirements, glossary, open-decisions
2. `docs/architecture/overview.md`, module-boundaries, dependency-graph, ADRs
3. `.agents/skills/futrob-hexagonal-module/SKILL.md`

## Preferred skills (by phase)

See `.cursor/rules/agent-skills.mdc` for the full table and Cloud Agent availability.

| Skill                             | Use for                                          |
| --------------------------------- | ------------------------------------------------ |
| `futrob-hexagonal-module`         | Any module / use case                            |
| `futrob-cli`                      | Smoke-testing domain/API via `apps/cli` commands |
| layers-domain / user-needs        | Vocabulary and operator vs spectator jobs        |
| layers-interaction-flow           | Captain / sync / officialize flows               |
| layers-surface                    | Screen audit against the model                   |
| shadcn (+ Base UI)                | Primitive behavior only; restyle with StyleX     |
| better-ui / layout / a11y         | Visual pass, structure, 44 px targets            |
| futrob-stylex                     | StyleX authoring in `packages/ui` and web UI     |
| better-typography / writing       | `typography.*` roles, ES/EN copy                 |
| better-colors                     | Contrast on existing semantic tokens             |
| design-empty-states               | Empty, filtered-empty, permission, error         |
| StyleX elevation                  | Elevated surfaces (`elevation.sm`, `md`, `lg`)   |
| gsap                              | Landing / bracket motion (presentation only)     |
| tanstack-start / query            | Routes, SSR, client `/api/v1` state (ADR-0012)   |
| web-perf / seo                    | Portal budgets; crawlable published content only |
| wrangler / workers-best-practices | R2, Queues, Cron, Workers runtime                |
| sentry-instrument                 | Execution boundaries                             |
| typescript-best-practices         | Contracts and typed boundaries                   |

## UI system contract

Read [design.md](/design.md) before designing, changing or reviewing UI, tokens, typography,
components, navigation, states, brand assets or web/mobile appearance. It is the sole design
contract, including Grafito + Lima for both theme selectors and the canonical stats pattern.

## Code shape

- Deployable Must: `apps/web` (TanStack Start → Cloudflare Workers)
- Deployable de API de producto: `apps/api` (Hono/Node en Railway; consume `@futrob/<bc>`, dueño de Postgres `DATABASE_URL` y egress Node a EA)
- Deployable de auth: `apps/auth` (Hono/Node; Better Auth standalone; dueño de las tablas de auth y actores en el Postgres de producto vía `DATABASE_URL` — ver ADR-0015, ADR-0021 y ADR-0032)
- CLI local: `apps/cli` — playground (no deployable de producto); ver `/apps/cli/README.md`
- Móvil: `apps/mobile` — React Native + Expo (Expo Router); consume `/api/v1` vía `@futrob/sdk`; primitivas RN en `apps/mobile/src/ui/`; tokens compartidos en `packages/ui-tokens`
- Business logic: `packages/<bc>/` (`@futrob/game-data`, `@futrob/results`, …) — domain + application + ports
- App modules (adapters/server/UI): `apps/web/src/modules/<context>/`
- Product composition: `apps/api/src/di/`; web BFF/Workers infrastructure: `apps/web/src/{bootstrap,config,context}/`
- Shared web infra: `apps/web/src/shared/` (reexporta kernel; infra de Workers)
- Workers: `apps/web/src/workers/`
- Packages también: `api-contracts`, `sdk`, `ui`, `ui-tokens`, `ea-clubs`, `logger`, `shared-kernel`, `test-support` — ver `/packages/README.md`

MVP BCs: identity, organizations, competitions, teams, scheduling, **game-data**, results, statistics, analytics, notifications, public-portal, billing (plans and entitlements; automated payments out of MVP, see ADR-0025).

## Rules

- Domain/application en `@futrob/<bc>`; adapters (Postgres/R2/Queues/EA) solo en apps.
- `packages/<bc>/src/index.ts` public API only; never export adapters.
- Antes de crear un port genérico, buscar contratos equivalentes. Ports transversales y
  agnósticos de dominio con la misma semántica se definen una sola vez en
  `@futrob/shared-kernel` (por ejemplo `ClockPort`, `IdGeneratorPort`,
  `TransactionPort`, `EventPublisherPort`) y se reutilizan desde los BCs y apps.
  No centralizar ports que expresen vocabulario o reglas propias de un bounded context.
- Tiempo compartido: reutilizar `addDays`, `daysFromNow`, `daysFromNowIso`,
  `calendarDaysBetween`, `compareTime` y `compareByTime` de `@futrob/shared-kernel`
  (ver `packages/shared-kernel/src/time.ts`). No redefinir offsets de días ni
  `(a, b) => b.createdAt.getTime() - a.createdAt.getTime()`. El copy de UI
  (p. ej. «Recibida hoy») se queda en presentación. Inyectar `ClockPort` cuando
  el «ahora» deba ser determinista.
- Cross-module via package public API, ports/bridges, or outbox events — never foreign adapters/tables.
- EA egress lives only in `apps/api/src/adapters/game-data/ea-clubs/` (see
  [ADR-0013](/docs/adr/0013-ea-egress-api-only.md)); web reaches EA data through the product API.
- Official stats only after `results.official-result-approved`.
- Organization-scoped product queries in Postgres adapters. Auth, actors and BFF rate limits live in the same Postgres ([ADR-0021](/docs/adr/0021-auth-and-actors-in-product-postgres.md)); `apps/api/migrations` is the only schema history and every stored `ActorId` has a foreign key to `actors`. Tenancy is enforced in application code, without relying on Postgres RLS. No Supabase / Vercel as Must.
- **Expected failures:** domain/application/adapter errors use `TaggedError` from
  `@futrob/shared-kernel` (stable `code` for wire/i18n; see
  [ADR-0011](/docs/adr/0011-tagged-errors.md)). Zod/`api.*`/auth wire and `Panic`
  (defects) stay outside TaggedError.

## React effects

Raw `useEffect` / `useLayoutEffect` are banned in `apps/web`, `apps/mobile`, and
`packages/ui`. Derive during render, handle events, reset with `key`, use
`useSyncExternalStore`, or TanStack Query for server data. The only allowed
effect wrapper is `useExternalSync` from `@futrob/ui`
(`packages/ui/src/hooks/use-external-sync.ts`). Use it only to synchronize with
an external system (DOM APIs, focus, timers, AppState, SecureStore/SplashScreen,
i18n libraries, subscriptions, imperative widgets). Data loading and fetching
are forbidden in `useExternalSync` — use TanStack Query on web and mobile.
Pass the full dependency list — do not drop `deps`. Oxlint enforces this via
`react/set-state-in-effect`, `react-you-might-not-need-an-effect/*`, and
`futrob/no-raw-use-effect`. Do not disable those rules.

## Separation

```text
scheduling ≠ game-data ≠ results ≠ statistics ≠ analytics
```

## Commands

```bash
vp install          # preferred (or npm ci)
npm run check       # vp check — fmt + lint + type-aware
npm run test        # vp test
npm run typecheck   # tsc across workspaces
npm run migrate -w @futrob/api   # apply pending apps/api/migrations to DATABASE_URL
npm run dev         # web + api + auth (parallel)
npm run web         # web only
npm run api         # api only
npm run build       # vp build apps/web
npm run smoke:worker  # boot the built Worker in workerd: SSR, BFF, scheduled, queue (after build)
npm run storybook
npm run storybook:build
npm run cli -- help
```

`apps/cli` has no local Vite+ app config — only root fmt/lint. Do not claim Workers/EA integrations work without direct evidence.

## Test data

- A worktree runs against its own database or schema, seeded with the demo seed:
  `npm run seed:demo -w @futrob/api -- --reset` (about 55 accounts, password `Test123`,
  `@demo.futrob.test`; see `apps/api/scripts/seed-demo/README.md`). The seed lands with PR #247
  (`t3/testing-cuentas-demo-data`); until it merges, the command is not on `main`.
- Copy in, never write back: data flows from the seed or a snapshot into your worktree database,
  never from a worktree into a shared database or back into the seed.
- TODO: provision the worktree database automatically. `scripts/setup-worktree.sh` (run by
  `t3.json`) copies the main checkout's `apps/api/.env`, so a new worktree starts on the shared
  `DATABASE_URL`. Until then, point `DATABASE_URL` in `apps/api/.env` and `apps/auth/.env` at
  your own database before `migrate` or `seed:demo`. Setup does not seed yet: it cannot create the
  target database, and the seed takes about 22 minutes.

## Hit every surface

Before finishing, walk this list and cite each item in the final summary as applied (what changed)
or not applicable (why):

- **Clients:** web and mobile. Shared client logic lives in `@futrob/sdk`, not in one app.
- **Contract:** `/api/v1` in `@futrob/api-contracts`, OpenAPI artifacts and route coverage.
- **Access:** every role and permission in `EffectiveAccess`
  (`packages/shared-kernel/src/authorization.port.ts`), including the denied path.
- **Entry points:** every route, link, notification, deep link and CLI command that reaches it.
- **Reverse states:** every way in has a way out and a way to see the current state
  (invite → cancel, approve → revoke).
- **States:** empty, loading and error, plus filtered-empty and permission states.
- **Docs:** `docs/`, `.agents/skills/`, ADRs and this file, wherever guidance became inaccurate.

## Test rules

- Logic bug: write the failing test first, at the lowest layer that fails on `main`.
- Extend an existing test or fixture before adding a new file.
- No sleeps, per-test or per-hook timeouts, retries, or `Date.now()` deltas. Await the specific
  event, inject `ClockPort`, and put a slow suite's `testTimeout` in its Vitest project config.
- `it.skip` / `describe.skip` / `.todo` need a tracking issue in a comment on the line directly
  above (`// TODO(#123): …`). Use `skipIf`/`runIf` only for missing env prerequisites.
- Visual bugs: attach before/after captures; do not add UI tests that pin pixels or markup.
- `npm run lint:tests` (part of `npm run check`) enforces the timeout, retry, skip and `.only`
  rules ([config](tools/oxlint/tests.oxlintrc.json)). Its legacy timeout allowlist only shrinks.

## Verification by change type

- **Code:** run `npm run check`, affected typechecks and relevant tests. `check`
  includes the [hexagonal import and BC graph rules](vite.config.ts); when changing
  BC dependencies, update the [documented graph](docs/architecture/dependency-graph.md)
  and [lint map](tools/oxlint/futrob/shared/bc-graph.ts) together.
- **HTTP/API contracts:** run the affected contract tests and
  [route coverage verifier](apps/api/src/http/contract/route-coverage.test.ts).
  Regenerate OpenAPI with `npm run generate:openapi`, review the artifact diff,
  then run `npm run openapi:check` once the intended artifacts are staged.
- **Domain/API behavior:** use [futrob-cli](.agents/skills/futrob-cli/SKILL.md)
  for relevant offline smokes; run the live API golden path after cross-module changes.
  Keep the command, output and exit code as evidence.
- **Persistence/migrations:** run affected adapter/integration tests against Postgres;
  follow [database-change](.cursor/commands/database-change.md) for schema changes.
  Report the database-backed results and any skipped prerequisites.
- **Web flows (UI, auth, onboarding, organizations):** use
  [verify-futrob](.agents/skills/verify-futrob/SKILL.md) before claiming the flow works.
  Read its [feature map](.agents/skills/verify-futrob/features/README.md), exercise
  affected entry points and retain action/result snapshots, screenshots and mutation
  readbacks in its evidence directory. Report unmapped or blocked paths explicitly.
- **UI tokens / release:** for token changes run
  `npm run generate:css:check -w @futrob/ui-tokens`; for web bundle changes run
  `npm run build` then `npm run bundle:budget`. For Worker entry, Cron, Queue or
  `cloudflare.config.ts` changes also run `npm run smoke:worker`
  ([runbook](docs/operations/job-queue-dlq.md)). Use
  [release-check](.cursor/commands/release-check.md) for release-wide validation.

Finish with the [surface checklist](#hit-every-surface), checks run, pass/fail/blocked results and evidence paths. Distinguish
unit/contract results from live integration proof; skipped checks remain unverified.

## Cursor Cloud specific instructions

Standard commands live in the `## Commands` section above and in `README.md` / `apps/api/README.md`; only the non-obvious startup caveats are captured here.

- **Node 24 is required** (`engines.node >=24`). `.cursor/cloud-install.sh` bootstraps nvm if it is missing, installs/selects Node 24, and **exits** if `node --version` is still below 24 (the Cloud image may also expose Node 22 at `/exec-daemon/node`). New shells source `~/.bashrc` for nvm's Node 24; if `node --version` ever shows 22, run `source ~/.bashrc`.
- **`vp` is not installed globally.** Run tooling through the root `npm run` scripts (`dev`, `check`, `test`, `build`, `web`, `api`); npm puts `node_modules/.bin/vp` on `PATH` for them. For a direct call use `./node_modules/.bin/vp`, never `npx vp`.
- **Local env files are gitignored and must exist to run the app**: `apps/web/.dev.vars`, `apps/api/.env` and `apps/auth/.env` (auth's `DATABASE_URL` and secrets). Web and API `BFF_SERVICE_SECRET` values **must match** for user/BFF traffic (falling back to `INTERNAL_JOB_SECRET` if unset), and `INTERNAL_JOB_SECRET` **must match** for scheduled cron/queue jobs. Web and auth `AUTH_PROXY_SECRET` values **must match**, or auth ignores the client IP web forwards. API and auth `AUTH_INTERNAL_SECRET` values **must match** (with `FUTROB_AUTH_BASE_URL` on API) so account deletion and session revocation run through `apps/auth` without `apps/api` touching `auth_*` tables (and enabling direct mobile Bearer auth on `apps/api`). `BETTER_AUTH_SECRET` lives only in `apps/auth/.env` (web proxies `/api/auth/*` and `get-session` over HTTP and does not read or sign cookies). Set `FUTROB_API_BASE_URL=http://localhost:8787/api/v1` and `FUTROB_AUTH_BASE_URL=http://localhost:8788` in `apps/web/.dev.vars`. Leave `SENTRY_DSN` / `EXPO_PUBLIC_SENTRY_DSN` empty locally (`NODE_ENV=development`); Sentry only sends when a DSN is set and `NODE_ENV=production` (mobile: not `__DEV__`). The Cloud install script copies the examples and aligns the secrets.
- **Worktrees**: `.worktreeinclude` lists those env files so Claude Code and Codex copy them from the main checkout into each new worktree. Keep it in sync when you add a gitignored env file. T3 Code does not read it; `t3.json` runs `scripts/setup-worktree.sh` on worktree creation to copy the same files from `$T3CODE_PROJECT_ROOT`.
- **Auth data lives in the product Postgres** (ADR-0021). `apps/auth` reads `DATABASE_URL` from `apps/auth/.env` (same value as `apps/api`). The web Worker never connects to Postgres: BFF rate limits are counted by `apps/api` through `POST /internal/rate-limits/check` ([ADR-0034](/docs/adr/0034-bff-rate-limits-in-api.md)), whose `RATE_LIMIT_FINGERPRINT_SECRET` lives in `apps/api/.env`. Web skips the check with `ENVIRONMENT=development`. Apply the single migration history to your own database (see [Test data](#test-data)) with `npm run migrate -w @futrob/api` (it records applied files in `schema_migrations`; a database that already has the schema but no ledger needs `-- --baseline <N>` once). Web has no auth schema: `get-session` from `apps/auth` already returns `actorId`.
- **Auth serving**: `/api/auth/*` is served by `apps/auth`, a Hono/Node server (ADR-0032). Web reaches it over HTTP at `FUTROB_AUTH_BASE_URL`, sending `AUTH_PROXY_SECRET` and the client IP (browser proxy and BFF/SSR `get-session`); mobile may call it directly. `npm run dev` starts auth on `:8788` under `tsx watch`.
- **Postgres is required to sign in.** Auth, actors and BFF rate limits need `DATABASE_URL` (Neon in development, Railway in production) with every migration applied. `apps/api` alone still runs without it on process-local in-memory stores (`/api/v1/meta/health` reports `db: "skipped"`), which are lost whenever the API restarts — `apps/api` runs under `tsx watch`, so editing API files hot-restarts it. Because every `ActorId` column references `actors`, a durable API only accepts actors that `apps/auth` has provisioned (sign up first; `INITIAL_SUPERUSER_ACTOR_ID` must be an existing actor or the bootstrap is skipped with a warning).
- **Native install scripts**: only `esbuild`, `sharp`, and `workerd` are allowlisted (by name) in `package.json` `allowScripts` so they can fetch platform binaries. Cloud `npm ci` uses `--strict-allow-scripts` so any other lifecycle script fails the install instead of being skipped. Do not use `dangerously-allow-all-scripts`.
- **Ports**: web `http://localhost:3000`, api `http://localhost:8787` (`/api/v1`), auth `http://localhost:8788` (`/api/auth/*`). `npm run dev` runs all three.
- **Skills**: canonical skills live in `.agents/skills/` (read natively by Codex and Cursor); `.claude/skills` is a symlink to it for Claude Code. If Cloud Agents do not pick them up, add a `.cursor/skills` symlink too. Preferred user/plugin skills are listed in `.cursor/rules/agent-skills.mdc`; follow the matching rules when those skill files are not in the checkout.

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->
