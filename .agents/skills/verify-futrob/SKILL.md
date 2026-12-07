---
name: verify-futrob
description: Drive the live Futrob web app (landing, auth, onboarding, player space, competition setup) and the product API via apps/cli. Use when proving a user-facing change, after a UI/auth/onboarding/org flow, or before claiming a web feature works.
---

# Verify Futrob

Drive the **real** product the way a user does. Primary surface is `apps/web` at `http://localhost:3000`. Complementary harness is `npm run cli --` against `apps/api` on `:8787`. Do not treat Storybook, Vitest, or CLI offline smokes as proof of a user path.

Read `features/README.md` before driving. A proof that uses one convenient entry when the map lists others is incomplete.

Spanish (`es`) is the default product locale. Use the Spanish accessible names in this skill unless the run explicitly switched locale.

## Launch

From the repo root. Env files must already exist (they are gitignored): `apps/web/.dev.vars`, `apps/api/.env`, and `apps/auth/.env` (auth's `DATABASE_URL` and secrets), see the `.env.example` files. `INTERNAL_JOB_SECRET` and `BFF_SERVICE_SECRET` must each match web ↔ API (they are distinct secrets), `AUTH_PROXY_SECRET` must match web ↔ auth, and `BETTER_AUTH_SECRET` lives only in `apps/auth/.env`. In web, `FUTROB_API_BASE_URL` must be `http://localhost:8787/api/v1` and `FUTROB_AUTH_BASE_URL` must be `http://localhost:8788`.

```bash
.agents/skills/verify-futrob/helpers/verify-futrob launch
```

Ready when **all four** answer:

| Service | Probe |
| --- | --- |
| Web | `GET http://localhost:3000/` → HTTP 200 and body contains `Futrob` (Vite+ listens on `[::1]`; `127.0.0.1:3000` fails) |
| API | `GET http://localhost:8787/api/v1/meta/ping` → `{"ok":true,"service":"futrob","apiVersion":"v1"}` |
| Auth | `GET http://localhost:8788/meta/health` → `{"ok":true,"service":"futrob-auth"}` |
| Auth proxy | `GET http://localhost:3000/api/auth/get-session` → 200. Anonymous is 200 with a null session. Direct `:8788` health is not this probe. |

Web reaches auth (Node, `tsx watch`) over HTTP at `FUTROB_AUTH_BASE_URL`. If `node` on PATH is below 24, launch prepends an nvm v24 bin when one exists.

The helper writes a lock under `.agents/skills/verify-futrob/.run/` (pid, pgid, log). Teardown is `cleanup`, never `pkill` by process name.

**Do not launch** if `:3000`, `:8787`, or `:8788` is already listening. Those ports are shared with a normal `npm run dev`. Double-driving a shared instance corrupts the user's session and shares one Postgres. If doctor says the ports belong to a foreign process, stop and tell the operator.

Optional attach (read-only doctor + drive, no launch/cleanup of the stack) only when the operator explicitly said to reuse their already-running `npm run dev` **and** `doctor` exits 0. Still do not start a second stack.

Without `DATABASE_URL`, `apps/api` uses in-memory stores and **wipes orgs on every API hot-reload**. Prefer a migrated Postgres `DATABASE_URL` for any mutating org/competition proof. Sign-in itself needs it: auth and actors live in that Postgres (ADR-0021), so apply `npm run migrate -w @futrob/api` first.

## Doctor

Run first whenever anything looks off, before the first drive, after any failed drive, and on each fresh CLI session:

```bash
.agents/skills/verify-futrob/helpers/verify-futrob doctor
```

Exit 0 only when: the four probes above succeed, and either (a) the lock file's pid/pgid still owns the listeners, or (b) attach mode is in effect and the operator owned the stack. Doctor also prints `GET /api/v1/meta/health` `db` (`ok` or `skipped`) and warns when skipped: sign-in and mutating org proofs need migrated Postgres. A 503 `auth.misconfigured` on the web get-session probe means `FUTROB_AUTH_BASE_URL` or `AUTH_PROXY_SECRET` is missing in `apps/web/.dev.vars`; a 502 `auth.unavailable` means web cannot reach `:8788`. A 200 login with a later unauthenticated BFF usually means `BETTER_AUTH_URL` / cookie origin mismatch in `apps/auth/.env` — doctor does not catch that; the auth feature map does.

## Drive

Two harnesses. Prefer the feature file's recipe over improvising.

### Browser (web UI)

Use the session browser (navigate, snapshot, click, fill, screenshot). Stable handles are **ARIA roles and accessible names**, then route paths. Spanish names from this repo:

| Control | Handle |
| --- | --- |
| Brand home | link `Futrob` on landing only (auth tunnel logo is not a link) |
| Landing login | button `Iniciar sesión` (header `Acceso` only — the final CTA no longer has login) |
| Landing signup | button `Crear competición` in the header `Acceso`, the hero and the final CTA. Each `#demo` club row is a link `Crear cuenta con <club>` and opens signup with that club |
| Landing pricing | header `Precios` jumps to `/#precios`; final-CTA `Ver precios` and footer `Precios` → `/pricing` |
| Hero primary CTA | `Crear competición` → `/signup` |
| Hero secondary CTA | button `Ver ejemplo de portal` → `#portal` |
| Landing nav landmark | `Acceso` |
| Login heading | `Inicia sesión` |
| Login email | textbox `Correo electrónico` (placeholder `ejemplo@correo.com`) |
| Login password | labelled `Contraseña` (placeholder `Ingresa tu contraseña`; `type=password`. Chrome a11y snapshots may still show `textbox`; Playwright `getByRole('textbox')` can miss it — use `getByLabel('Contraseña', { exact: true })`) |
| Login submit | button `Iniciar sesión` |
| Signup heading | `Crea tu cuenta` |
| Signup name | textbox `Nombre completo` (placeholder `Ingresa tu nombre completo`) |
| Signup email | textbox `Correo electrónico` (placeholder `ejemplo@correo.com`) |
| Signup password | labelled `Contraseña` (placeholder `Crea una contraseña`; hint requires letters and numbers; same password-field caveat as login) |
| Signup confirm password | labelled `Repetir contraseña` (placeholder `Repite tu contraseña`; same caveat) |
| Signup submit | button `Crear cuenta` |
| Onboarding intention | radiogroup `Intención del onboarding` |
| Player path | radio `Empezar como jugador` |
| Organizer path | radio `Organizar` |
| Intention continue | button `Continuar` |
| Skip optional onboarding | button `Omitir por ahora` |
| Player finish | button `Entrar a mi espacio` |
| Player home title | `Inicio` |
| Shell identity (no club/org) | `Sin organización` (`shell.identity.empty`) |
| Open matches | sidebar link `Mis partidos` (header CTA, when present, is `Ver mis partidos`). Direct URL is `/player/matches`; default `view=all` may be omitted from the query |
| Match view radios | `Todos`, `Liga`, `Playoff`, `Amistosos` (hidden until matches can load) |
| Open match row | link `Ver {home} {homeGoals} – {awayGoals} {away}` — not the unused string `Ver partido` |
| Landing final CTA | below-fold heading `Tu competición, oficial.`; `Crear competición` → `/signup` and `Ver precios` → `/pricing` |
| Open statistics | sidebar link `Mis estadísticas` |
| Org name | textbox `Nombre de la organización` |
| Create org | button `Crear organización` |
| New competition (empty index) | button `Nueva competición` on `/orgs/$orgId/competitions` when the list is empty |
| New competition (org home) | button `Crear competición` on `/orgs/$orgId` |
| Competition name | textbox `Nombre de la competición` |
| Create competition | form submit `Crear competición` (not the empty-index CTA) |
| Setup header | `Configurar competición` (not `Configurar <name>`) |
| Setup save | button `Guardar borrador` (with `Continuar` on steps 1–4; with registration/publish on review) |
| Review edit | `Editar {title}` on `Información general`, `Formato`, `Reglas`, `Participantes` only — not on `Vista previa` / `Lista para publicar` |

Do not drive by coordinates or tab order. After each mutation, snapshot the resulting URL and a visible heading — not only the click.

### CLI (product API)

Service auth, not browser cookies:

```bash
# Actor-scoped /api/v1 (org, competition, golden path) authenticates as the web BFF.
# The CLI still reads FUTROB_INTERNAL_JOB_SECRET; the value must be BFF_SERVICE_SECRET.
# INTERNAL_JOB_SECRET is for cron/internal jobs only — using it here is 401 api.unauthorized.
export FUTROB_INTERNAL_JOB_SECRET="$(grep '^BFF_SERVICE_SECRET=' apps/api/.env | cut -d= -f2)"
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

## Out of scope until the map grows

These are real product destinations. Do not claim them verified through a different path:

- Native iOS/Android (`AC-MOB-*` — Expo web is not that proof)
- Superuser / provider-health admin
- Player club / game-account / invitations (`/player/ea-clubs`, `/player/game-accounts`, invitation accept routes). The player competitions **index** (`/player/competitions`, Mis competiciones) is not this seed; `/player/competitions/explore` is mapped.
- Organizer and invitation onboarding (do not claim them via the player path)
- Official competition reads (standings, rankings, team performance, rules), org Equipos / Miembros y roles, Encounter reschedule, public invitation link `/entry-invitations/link/$code`. See `features/README.md`.
- `/player/competitions/$competitionId/matches` lists the same Encounters as the org Team route once the viewer's organization is known (see `results-match-center`)

## Maintenance

After the app changes, run `/maintain-verification-skill` against this skill so the feature map stays honest.
