---
name: verify-futrob
description: Drive the live Futrob web app (landing, auth, onboarding, player space, competition setup) and the product API via apps/cli. Use when proving a user-facing change, after a UI/auth/onboarding/org flow, or before claiming a web feature works.
---

# Verify Futrob

Drive the **real** product the way a user does. Primary surface is `apps/web` at `http://localhost:3000`. Complementary harness is `npm run cli --` against `apps/api` on `:8787`. Do not treat Storybook, Vitest, or CLI offline smokes as proof of a user path.

Read `features/README.md` before driving. A proof that uses one convenient entry when the map lists others is incomplete.

Spanish (`es`) is the default product locale. Use the Spanish accessible names in this skill unless the run explicitly switched locale.

## Launch

From the repo root with Node 24, `lsof`, and dependencies installed (`./node_modules/.bin/vp install`).

Env files must already exist (they are gitignored): `apps/web/.dev.vars`, `apps/api/.env`, and `apps/auth/.env` (auth's `DATABASE_URL` and secrets), see the `.env.example` files. `INTERNAL_JOB_SECRET` must match web ↔ API for jobs. For user traffic align `BFF_SERVICE_SECRET` (falls back to `INTERNAL_JOB_SECRET`). Align `AUTH_INTERNAL_SECRET` between API and auth for account deletion and session revocation. `AUTH_PROXY_SECRET` must match web ↔ auth, and `BETTER_AUTH_SECRET` lives only in `apps/auth/.env`. In web, `FUTROB_API_BASE_URL` must be `http://localhost:8787/v1` and `FUTROB_AUTH_BASE_URL` must be `http://localhost:8788`.

```bash
.agents/skills/verify-futrob/helpers/verify-futrob launch
```

Ready when **all four** answer:

| Service | Probe |
| --- | --- |
| Web | `GET http://localhost:3000/` → HTTP 200 and body contains `Futrob` (Vite+ listens on `[::1]`; `127.0.0.1:3000` fails) |
| API | `GET http://localhost:8787/v1/meta/ping` → `{"ok":true,"service":"futrob","apiVersion":"v1"}` |
| Auth | `GET http://localhost:8788/meta/health` → `{"ok":true,"service":"futrob-auth"}` |
| Auth proxy | `GET http://localhost:3000/api/auth/get-session` → 200. Anonymous is 200 with a null session. Direct `:8788` health is not this probe. |

Web reaches auth (Node, `tsx watch`) over HTTP at `FUTROB_AUTH_BASE_URL`. If `node` on PATH is below 24, launch prepends an nvm v24 bin when one exists.

The helper writes a lock under `.agents/skills/verify-futrob/.run/` (pid, pgid, log). Teardown is `cleanup`, never `pkill` by process name.

**Do not launch** if `:3000`, `:8787`, or `:8788` is already listening. Those ports are shared with a normal `npm run dev`. Double-driving a shared instance corrupts the user's session and shares one Postgres. If doctor identifies a foreign process, stop and tell the operator unless they explicitly requested the attach mode below.

Optional attach (read-only doctor + drive, no launch/cleanup of the stack) only when the operator explicitly said to reuse their already-running `npm run dev` **and** `doctor` exits 0. Still do not start a second stack.

Before launch, verify the effective `DATABASE_URL` for both API and auth without printing credentials. Point both at the same isolated worktree database. Never migrate, seed or mutate a shared database. For local accounts and fixtures see [the demo seed](../../../apps/api/scripts/seed-demo/README.md).

Without `DATABASE_URL`, `apps/api` uses in-memory stores and **wipes orgs on every API hot-reload**. Prefer a migrated Postgres `DATABASE_URL` for any mutating org/competition proof. Sign-in itself needs it: auth and actors live in that Postgres (ADR-0021), so apply `npm run migrate -w @futrob/api` first.

## Doctor

Run first whenever anything looks off, before the first drive, after any failed drive, and on each fresh CLI session:

```bash
.agents/skills/verify-futrob/helpers/verify-futrob doctor
```

With a launch lock, doctor requires the launch PID and all three listeners to belong to the recorded process group, plus the four probes. Without a lock, doctor can report healthy foreign listeners. It cannot establish who owns them or authorize reuse. Only attach with the explicit permission described above. Doctor also prints `GET /v1/meta/health` `db` (`ok` or `skipped`) and warns when skipped: sign-in and mutating org proofs need migrated Postgres. A 503 `auth.misconfigured` on the web get-session probe means `FUTROB_AUTH_BASE_URL` or `AUTH_PROXY_SECRET` is missing in `apps/web/.dev.vars`; a 502 `auth.unavailable` means web cannot reach `:8788`. A 200 login with a later unauthenticated BFF usually means `BETTER_AUTH_URL` / cookie origin mismatch in `apps/auth/.env` — doctor does not catch that; the auth feature map does.

## Drive

Two harnesses. Prefer the feature file's recipe over improvising.

### Browser (web UI)

Use the session browser (navigate, snapshot, click, fill, screenshot). Stable handles are **ARIA roles and accessible names**, then route paths. Spanish names from this repo:

| Control | Handle |
| --- | --- |
| Brand home | link `Futrob` on landing only (auth tunnel logo is not a link) |
| Landing login | button `Iniciar sesión` (header `Acceso` only — the final CTA no longer has login) |
| Landing signup | button `Crear competición` in the header `Acceso`, the hero and the final CTA. `Crear cuenta con <club>` in `#demo` opens signup with the selected club |
| Landing pricing | header `Precios` jumps to `/#precios`; final-CTA `Ver precios` and footer `Precios` → `/pricing` |
| Hero primary CTA | `Crear competición` → `/signup` with `redirectTo=/onboarding/organization?intent=organizer` |
| Hero secondary CTA | button `Buscar mi club` → `#demo`. The final score link with `Ver portal` opens `#portal` |
| Landing nav landmark | `Acceso` |
| Login heading | `Inicia sesión` |
| Login email | textbox `Correo electrónico` (placeholder `ejemplo@correo.com`) |
| Login password | label `Contraseña` (placeholder `Ingresa tu contraseña`) |
| Login submit | button `Iniciar sesión` |
| Signup heading | `Crea tu cuenta` |
| Signup name | textbox `Nombre completo` (placeholder `Ingresa tu nombre completo`) |
| Signup email | textbox `Correo electrónico` (placeholder `ejemplo@correo.com`) |
| Signup password | label `Contraseña` (placeholder `Crea una contraseña`; hint requires letters and numbers) |
| Signup confirm password | label `Repetir contraseña` (placeholder `Repite tu contraseña`) |
| Signup submit | button `Crear cuenta` |
| Onboarding intention | heading `¿Cómo quieres empezar?` |
| Player path | button `Empezar como jugador` |
| Organizer path | button `Organizar torneos` |
| Invitation path | button `Usar una invitación` |
| Skip optional onboarding | button `Omitir por ahora` |
| Player finish | button `Entrar a mi espacio` |
| Player home title | `Inicio` |
| Shell identity (no club/org) | `Sin organización` (`shell.identity.empty`) |
| Open matches | sidebar or personal Home link `Mis partidos`. Direct URL is `/player/matches`; default `view=all` may be omitted from the query |
| Match view radios | `Todos`, `Liga`, `Playoff`, `Amistosos` (hidden until matches can load) |
| Open match row | link `Ver {home} {homeGoals} – {awayGoals} {away}` — not the unused string `Ver partido` |
| Landing final CTA | below-fold heading `Tu competición, oficial.`; `Crear competición` keeps the same organizer redirect and `Ver precios` → `/pricing` |
| Open statistics | sidebar link `Mis estadísticas`, then `Rango de fechas` and `Ver estos partidos` |
| Org name | textbox `Nombre de la organización` |
| Create org | button `Crear organización` |
| New competition (empty index) | button `Nueva competición` on `/orgs/$orgId/competitions` when the list is empty |
| New competition (org home) | button `Crear competición` on `/orgs/$orgId` |
| Competition name | textbox `Nombre de la competición` |
| Create competition | form submit `Crear borrador` on the `Crear competición` page |
| Setup header | `Configurar competición` (not `Configurar <name>`) |
| Setup save | button `Guardar borrador` (with `Continuar` on steps 1–4; with registration/publish on review) |
| Review edit | `Editar {title}` on `Información general`, `Formato`, `Reglas`, `Participantes` only — not on `Vista previa` / `Lista para publicar` |

Do not drive by coordinates or tab order. Wait for destination content as well as the URL. A route can change while the previous screen is still visible. After each mutation capture the resulting heading and sanitized URL, then read back the change.

### CLI (product API)

Service auth, not browser cookies:

```bash
export FUTROB_INTERNAL_JOB_SECRET="$(grep '^INTERNAL_JOB_SECRET=' apps/api/.env | cut -d= -f2)"
npm run cli -- <command> --actor <actorId> [--json]
```

`e2e-golden-path` is the API golden path (org → draft → teams → entries → publish → fixture). It does **not** prove the web UI, official selection, or the public portal.

```bash
npm run cli -- e2e-golden-path --actor <actorId-from-signup>
```

Expected domain failures (not harness bugs): `snapshot-set` → 409 `scheduling.fixture_managed_conflict` on fixture-owned encounters; `provider-health` → 403 `authorization.forbidden` without `superusersManage`.

JSON mutating routes require `Content-Type: application/json`. Missing or non-JSON Content-Type is 415 `api.unsupported_media_type`; malformed JSON is 400 `api.validation_error`. The CLI SDK sets that header when a body is present, so `npm run cli --` does not hit 415. Raw curl without it will.

## Evidence

Directory (created by launch, **never deleted by cleanup**):

```text
.agents/skills/verify-futrob/evidence/<run-id>/
```

Print the path:

```bash
.agents/skills/verify-futrob/helpers/verify-futrob evidence-dir
```

Proof standards:

- Exercise the real user path (browser routes or CLI commands the operator would run). Do not call test-only endpoints or set domain state through internal setters.
- Capture the **action and the resulting state**: ARIA snapshot + screenshot for UI (page must show `Futrob` or a product heading); command + stdout + stderr + exit code for CLI.
- After a mutation, read the value back from a second user-facing view (reload the route, reopen the list, or `comp-show` / `org-mine`).
- Record the feature file id and the entry point used in `evidence/<run-id>/NOTES.md`.
- Mocks only at a production boundary that already isolates the system (EA Clubs). Club search against live EA is optional; if skipped, say so. Never mock Better Auth or the BFF for an auth proof.
- A dry-run or Storybook story is not proof.

Suggested filenames: `landing/hero.png`, `landing/hero.aria.yml`, `landing/cta-signup.png`. If the browser tool writes to a temp directory, copy the files into this evidence path before cleanup.

## Cleanup

```bash
.agents/skills/verify-futrob/helpers/verify-futrob cleanup
```

Kills **only** the process group started by `launch` (and listeners that still share that group). Removes `.run/` lock and scratch. Leaves `evidence/` intact. After cleanup, confirm the evidence directory still exists **and** that `:3000` / `:8787` / `:8788` are free. If a listener remains with a different process group, stop and report it — do not `pkill` by name.

If launch failed partway, still run cleanup so ports are not stranded.

## Helpers

All invocations are from the repo root. The script is executable.

| Command | Purpose |
| --- | --- |
| `helpers/verify-futrob launch` | Start `npm run dev` if ports are free; wait until doctor-ready |
| `helpers/verify-futrob doctor` | Read-only: ports, pids, four health probes (including web `get-session` binding), API `db` ok/skipped |
| `helpers/verify-futrob evidence-dir` | Print (and create) this run's evidence directory |
| `helpers/verify-futrob cleanup` | Tear down what launch started; keep evidence |
| `bash helpers/verify-futrob.test.sh` | Offline regression checks for the helper probes (no stack needed) |

## Coverage limits

See [the map and its unmapped paths](./features/README.md#not-mapped-yet-do-not-fake-drive). Use the specific recipes for admin access and provider health, game accounts, invitations, organization teams, member grants and competition rules. A responsive web drive cannot prove a native iOS or Android flow.

## Maintenance

After the app changes, run `/maintain-verification-skill` against this skill so the feature map stays honest.
