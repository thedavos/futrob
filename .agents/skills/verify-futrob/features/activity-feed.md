# Activity feed

Operators read organization activity, and players read their directed invitations and the activity of teams they represent. Organization home shows four events grouped by local date, expandable to ten. Player home shows up to ten rows. Both link to the full feed. The full feed pages 25 rows at a time. Pending includes only open, actionable, unexpired rows for the selected space.

## Sub-features

- `feed-organization` covers organization home, `/orgs/$orgId/activity`, pagination, and operator permission denial.
- `feed-competition` covers the competition menu, scoped history and pending requests, priority selection, and the expandable timeline.
- `feed-player` covers `/player`, its activity CTA, `/player/activity`, the four personal filters, local date groups, and the empty personal feed. Captain and vice-captain rows are scoped to the competition where they represent a team.
- `feed-pending` covers the account's **Con pendientes** sidebar layout in organization, competition, and personal spaces. Closed and expired rows stay out of Pending.
- `feed-actions` covers publication, selection confirmation, disputes, directed roster invitations, reschedule negotiation and expiry, registration decisions, audience isolation, and command replay.

## How to get to it (user POV)

- Competition → **Actividad** → `/orgs/$orgId/competitions/$competitionId/activity`. Confirm the competition stays selected. Inspect both requests and **Cargar más** for the same competition ID on every cursor. Switch competitions and verify the previous rows disappear. Select another pending dispute and check its **Ver disputa** destination. Return, expand a closed dispute and check the encounter link. Verify **Partidos**, **Inscripciones**, **Pendientes**, sort order, reload, browser Back, empty results, and denied access.
- Organization home → **Competiciones**. Check the five most recently updated competitions. Use the **Activas** and **Borradores** tiles and tabs, reload to confirm the filter, open a draft and return without saving. **Ver todas** expands the list in place and **Ver recientes** restores it. The **Equipos** tile goes to the organization team directory.
- Organization home → **Actividad reciente** → expand and collapse when more than four events are available → **Ver toda la actividad** → full activity → expand row → destination. Repeat from the organization sidebar **Actividad**. In **Todas**, switch priorities, check the competition and team, and verify the history excludes pending rows. Open **Ver pendientes**, switch to **Por competición**, open a different group, and reload. Filter by competition and check both requests and each cursor use the selected competition while the workspace remains the organization. Verify **Partidos**, **Inscripciones**, **Cronología**, empty results, **Cargar más**, Back and denied access. Use the workspace selector to return to the organization or personal home.
- Personal **Inicio** → open team confirmation or reschedule with the nearest deadline → Match Center with `from=player-matches` → personal competition matches. **Ver pendientes** opens `/player/activity?filter=pending`. An invitation alone must not displace the next match. After responding, return to Home and check that the pending action has cleared.
- Personal **Inicio** → **Forma reciente · EA** → **Ver estadísticas**. At 360 px and desktop, compare matches played, wins, average rating and goals plus assists with the active club’s EA profile summary. Compare the separate form badges with the last five available outcomes. **Ver mi partido** or the compact EA result opens provider detail. **Mis partidos** opens the personal list. Keep official results separate.
- On desktop with a linked club and recent activity, tab from **Ver estadísticas** through **Ver toda la actividad** and the activity rows to the first quick link. When the form card contains **Mis partidos**, it comes before **Ver estadísticas** and the quick links start with **Mis competiciones**. At 360 px, check that the four summary indicators form two rows of two.
- Without a selected club, check the pending roster invitation beside the verification notice. A match action takes precedence. When both places are taken the invitation count remains in **Invitaciones**. An empty personal feed hides the recent section on Home and keeps its guidance under **Actividad**.
- Personal **Inicio** → header **Actividad** or **Actividad reciente** → **Ver toda la actividad** → `/player/activity` → expand an event → follow its action link. Check that expanding another event closes the first, that deadlines use local time and that expired items disappear from **Pendientes** while the page stays open. Check keyboard focus and a minimum 44 × 44 px target on each personal filter, including `All` in English on desktop.
- Account menu → **Configuración** (dialog title **Cuenta**, **Preferencias**) → **Barra lateral** → **Con pendientes**. The layout saves on select (`Guardado.`), then **Cerrar**. Pending follows the current workspace. Select **Navegación** to restore navigation links.
- Direct URLs reach the same authenticated pages. The organization endpoint checks `encounters.results.approve` and respects competition grants and denials. The competition page checks the active competition permission before requesting either feed. Verify that an operator authorized only elsewhere sees no rows.

## Driving it with verify-futrob

Preconditions:

- Run doctor and require all three services plus `db: ok`. Use a database owned by this run. Never migrate, seed, or reset the configured shared database.
- Use the demo seed for accounts, rosters, rules, fixtures, and persisted EA observations. Its generated data is setup, not evidence of actions performed in this verification.
- Doctor fails unless web `GET /api/auth/get-session` answers 200. Prove login through web, not only `:8788` health.
- The retained FEED-01 driver requires the isolated database `127.0.0.1:55432/futrob_feed01` and an owned API at localhost:8787 using that same database. It reads `apps/api/.env` directly, ignores exported overrides and rejects other database targets. Check that the running API uses that same isolated target before invoking it. Use a fresh seed for its mutating modes.

Run the existing CLI golden path and keep its command, output, and exit code. Read the resulting competition back with `comp-show`. CLI supports `comp-publish`, `comp-apply`, `entry-approve`, and `entry-reject`. It has no activity, selection, reschedule, or roster-invitation commands.

The SDK driver fills those command gaps. From the repository root:

```bash
FEED_EVIDENCE_DIR=.agents/skills/verify-futrob/evidence/<run-id> \
  apps/api/node_modules/.bin/tsx --tsconfig apps/api/tsconfig.json \
  .agents/skills/verify-futrob/helpers/feed-01-live.mjs <mode>
```

Modes are `inspect`, `selections`, `invitations`, `reschedules`, `expiry`, `registrations`, `applications`, `access`, `readback`, and `preferences`. `applications` issues real CLI applications, then reads decisions through the SDK. `preferences` selects the Pending sidebar through the public SDK for browser setup. `access` verifies EffectiveAccess and organization denial for the seeded roles. `readback` verifies publication and rejected-application state, including repeated decisions. The mutating modes expect their named demo encounters to be available. A fresh seed restores those prerequisites.

- Propose a selection. Verify one actionable rival row, no actionable proposer row, and an organization watch row. Replay the key. Confirm and replay confirmation. Read the closed row and absence from Pending.
- Open a dispute, replay, review, and resolve it. Verify one operator Pending row while open, then its closed history row.
- Create a directed roster invitation using a registered game identifier. Verify the invitee's row, another actor's exclusion, and the organization's watch row. Decline and read the closed row.
- Create and replay a reschedule. Counter and replay the counter. Verify the first proposal closes and the other team gets the new action. Accept, replay, and read the applied schedule and closed rows.
- Expiry requires at least one hour. The `expiry` mode serves the real API factory and production HTTP routes over local HTTP and Postgres with an injected `ClockPort`. It advances that clock past the response deadline, invokes `/internal/scheduling/reschedule-expiry/run`, then resolves the escalation. Record this as controlled-clock HTTP integration evidence. It does not prove elapsed wall-clock execution or the deployed scheduler.
- Apply through CLI as two players. Verify operator Pending rows. Approve one and reject the other. Read each applicant's current application and closed team decision. Replay the decision and verify no extra rows.
- In the browser, assert ten recent rows, the CTA, 25 rows on the first full page, and **Cargar más** when a cursor exists. Capture personal and organization views. Switch sidebar layout and capture Pending in both spaces. Exercise an empty account and an ordinary member's denied organization deep link.
- Save screenshots, ARIA snapshots, CLI output, and SDK readbacks under the run's evidence directory. Record the feature IDs and entry points in `NOTES.md`. Keep unit and Storybook results distinct from live proof.

### Connectivity in the signed-in web app

- In the player, organization or competition activity feed, wait for the first read and go
  offline. Confirm a single **Sin conexión** notice, the last read time and unchanged filters.
  On a screen without a local notice, check the fallback above the page content.
- From the competition sidebar open **Clasificación**. At 320 px and desktop, go offline with
  the table visible. Keep the rows and distinguish the last read time from the table calculation.
  **Reintentar** tests reachability. Restore networking and confirm **Reconectando…**, then
  **Conexión restablecida** only after a successful check. Verify that the notice clears.
- Separately intercept the web ping and the competition standings read with a 503. Check the
  distinct messages and verify recovery from each. A standings retry must issue the real read.
  Keep 401/403/404 refusal tests separate. Record simulated failures as browser fixtures.

## Gotchas

- A token-only invitation has no activity audience in this delivery. Directed invitation lookup uses a game identifier, not an email or actor ID. Check email separately from activity. A visible event does not prove delivery.
- Native player and organization feeds have separate routes in `apps/mobile/app/player/activity.tsx` and `apps/mobile/app/orgs/[orgId]/activity.tsx`. Responsive web screenshots do not prove native clients.
- **Todas** is the default. **Pendientes** sends `status=open` and `requiresAction=true` on every cursor. **Partidos** and **Invitaciones** filter loaded pages locally. Check a first page without a match, load more, then verify the exhausted empty state resets to **Todas**. Verify the filter survives reload and browser Back.
- Check keyboard selection and focus after reset, local time groups, ES/EN at 360/390 px and desktop, 44 px targets, loading, retry on the failed cursor, and hidden previous rows on 401/403. An approved registration opens the personal matches list. A rejected registration opens the readable competition detail.
- The account defaults to the navigation sidebar. An absent Pending section can mean its layout has not been selected.
- A rejected registration decision must lead somewhere the applicant can still read. Check the row destination as well as its title and status.
- The expiry runner needs a provisioned `SCHEDULING_SYSTEM_ACTOR_ID`. A clock advanced in one API instance does not advance the default-clock API or browser.
- Browser and SDK evidence can contain tokens if entire invitation responses or auth payloads are logged. Retain invitation metadata and row state only. Do not commit env files, cookies, bearer tokens, seed invitation links, or auth storage state.
