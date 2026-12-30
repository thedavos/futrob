# Futrob verification map

This directory is the maintained source for verifying user-facing Futrob behavior. Read this index before driving, then use the matching feature file as the recipe.

## Baseline preconditions

- Repo root is the Futrob monorepo. Node 24. `vp` is available via `node_modules/.bin`.
- Env files exist: `apps/web/.dev.vars`, `apps/api/.env`, `apps/auth/.env`. Secrets aligned as in the skill Launch section.
- Run `.agents/skills/verify-futrob/helpers/verify-futrob doctor` and require web `:3000`, API ping, auth health, and web `GET /api/auth/get-session` 200 (anonymous is `null`). A 503 `auth.misconfigured` or 502 `auth.unavailable` is not ready; `:8788` health is not this probe.
- Never start a second stack on `:3000` / `:8787` / `:8788`. Never drive an instance this run did not health-check.
- Default locale is Spanish. Assert Spanish copy unless the run switched language.
- Evidence lives in `.agents/skills/verify-futrob/evidence/<run-id>/` and survives cleanup.

## Driving conventions

- Start every recipe from the baseline unless its preconditions say otherwise.
- Prefer ARIA roles and accessible names over CSS selectors or coordinates.
- Treat every command as literal. Keep quoted names unchanged.
- Drive the browser through the session browser tools. Drive the API through `npm run cli --`.
- After a mutation, read the value back from a second user-facing view.
- Restore disposable accounts and orgs when the recipe created them. Do not delete proof artifacts.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final screen.
- UI proof includes an ARIA snapshot and a screenshot with Futrob identity visible.
- CLI proof includes the command, stdout, stderr, and exit code.
- Record the feature id and entry point used with every artifact.
- An unreachable path is `verified-unreachable` only with the concrete prerequisite and the route attempted.
- Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 and one paragraph. Then exactly four H2s: `Sub-features`, `How to get to it (user POV)`, `Driving it with verify-futrob`, `Gotchas`.

## Features

- [Organization settings](./organization-settings.md) covers the profile preview, change review, saved portal address, administration links and access states.
- [Organization teams](./organization-teams.md) covers the organization directory, team entries, filters and roster links.
- [Plan y uso](./billing-plan.md) covers the organization plan page, 402 upsell states, `/pricing`, Player Plus access and the admin screens for billing, disputes and provider health.
- [Landing](./landing.md) covers the public marketing page, CTAs, features, mechanism, roles, the signed-out EA club search, pricing, FAQ, and footer legal pages. **Seed proof target.**
- [Email unsubscribe](./email-unsubscribe.md) covers the anonymous email link, disclosure, opt-out, retry and return to preferences.
- [Missing routes](./not-found.md) covers unmatched URLs (HTTP 404) and the global unexpected-error page.
- [Auth](./auth.md) covers login, signup, signup consent links, email verification, password reset, session gate, secret-mismatch failure and the organization picker at `/orgs` for multiple memberships.
- [Organizer and invitation onboarding](./onboarding-organization-invitation.md) covers the choice, landing redirect, recipient verification, acceptance and membership readbacks.
- [Onboarding (player)](./onboarding-player.md) covers intention → optional account/club → `/player`, and the landing club handoff.
- [Player game accounts](./player-game-accounts.md) covers the top bar, sidebar navigation in both layouts, Eliminar cuenta (including the public request page), Sesiones, Seguridad and Preferencias in Cuenta, Perfil in Cuenta and at `/player/profile`, Datos de juego, EA identifier setup and editing, adding and switching clubs, and personal destinations.
- [Player competitions](./player-competitions.md) covers roster cards, search, filters, the next match, official player statistics, the invitation form and empty states.
- [Player matches](./player-matches.md) covers personal EA statistics, Player Plus analysis and PNG cards, date filters, list and detail return paths, empty club state, and separation from official stats.
- [Competition setup](./competition-setup.md) covers organization creation, the competition index, drafts, result sources, setup and the competition rules view in the UI, with the CLI golden path as the API twin.
- [Team statistics](./team-statistics.md) covers official stats by category, per-match and per-90 rates, team details and head-to-head comparison.
- [Team performance](./team-performance.md) covers the team comparison, component matrix, score breakdowns, mobile metric selection and return to standings.
- [Competition rankings](./competition-rankings.md) covers the organizer comparison, category links, filters, paging, player detail and denied access.
- [Fixture management](./fixture-management.md) covers generating every format with a preview, replacing a calendar, editing an Encounter's date or pairing, and the denied paths.
- [Swiss format](./swiss-format.md) covers the Swiss setup, plan upsell, Swiss fixture generation, rows, withdrawal, round closing and the standings.
- [Explore competitions](./explore-competitions.md) covers the authenticated catalog, filters, scoped detail actions, application states, portal rules and link sharing.
- [Results / Match Center](./results-match-center.md) covers player home and competition match entry points, return paths, the encounters lists, EA candidates, manual scores, preview, Team negotiation, organizer review, conflicts, recovery and permissions.
- [Competition lifecycle](./competition-lifecycle.md) covers pause, resume, finish, archive and delete-draft from the overview, the freed plan slot, the portal visibility, the server gates and the audit rows.
- [Team invitations](./team-invitations.md) covers the captain's three invitation modes, permissions, roster management, and redemption by code or direct link.
- [Sanctions](./sanctions.md) covers the competition `Sanciones` page, impose and revoke, the Team's read-only section on `Mi equipo`, standings deductions and permissions.
- [Audit](./audit.md) covers organization settings and competition audit navigation, filters, pagination, linked objects and denied reads.
- [Public competition portal](./public-portal.md) covers the signed-out portal, its sections and empty states, the 404, crawling (robots.txt, sitemap.xml, per-page metadata) and the organizer's `Ver portal público` link.
- [Member permissions](./member-grants.md) covers delegating and revoking staff permissions by scope from the member detail on `Miembros y roles`, its errors and the denied path.
- [Activity feed](./activity-feed.md) covers organization and personal home/full feeds, competition activity, Pending, audiences, replay, and the FEED-01 action lifecycle.

## Release journey from a clean database

1. [Organizer and invited staff](./onboarding-organization-invitation.md) → [competition setup](./competition-setup.md) → [fixture](./fixture-management.md). Keep two organizations and independent browser sessions.
2. [Staff grants](./member-grants.md) → [manual EA sync and confirmation](./results-match-center.md) → [audit](./audit.md). Check denial before and after delegation, including a request from the other organization.
3. [Public organization, competition, team and result](./public-portal.md) in a new anonymous session. Check the same official scores after reload.
4. [Free plan](./billing-plan.md) → [competition lifecycle](./competition-lifecycle.md). Check the occupied slot, finish, and create another draft. Repeat on a narrow viewport and record the locale.

## Not mapped yet (do not fake-drive)

- Full native coverage. Some recipes include native checks. `AC-MOB-*` requires iOS/Android builds, including for the activity feeds.
- The authenticated entry-invitation page `/entry-invitations/$invitationId`. For competition codes see [Player competitions](./player-competitions.md). For roster codes see [Team invitations](./team-invitations.md). Successful claims require disposable invitations.
- Teams console `/orgs/$orgId/competitions/$competitionId/teams` and the complete organization home. [Competition setup](./competition-setup.md) covers the index and wizard. [Organization teams](./organization-teams.md) covers the directory and links into the console.
- Organization members `/orgs/$orgId/settings/members` (`Miembros y roles`) — shipped; visible in the org shell. Expand a role group and a member to inspect access. Managers can open the `Invitaciones` tab (`#invitations`: status filter, `Revocar`) and, with `organizations.audit.read`, the `Ver auditoría` link. Its `Permisos específicos` section is mapped in [member-grants](./member-grants.md). The old URLs are not in the sidebar: `/orgs/$orgId/players` redirects to `Equipos`, and `/orgs/$orgId/invitations` redirects a manager to `/orgs/$orgId/settings/members#invitations` and shows access denied to anyone else.
- Official competition reads after publish: standings `/orgs/$orgId/competitions/$competitionId/standings` (`Clasificación`). The Swiss, performance and sanctions recipes check specific standings behavior. They do not cover the full operator table.
- Encounter reschedule (`Solicitar reprogramación` on the Encounter). Visible from `results-match-center`; driving it is not that feature's seed.
- Public entry-invitation link `/entry-invitations/link/$code` (`apps/web/src/routes/entry-invitations/link.$code.tsx`). Signed-out preview; not the authenticated accept routes already listed above.
- Team invitations from setup participants (`Invitar equipo`) — visible on the mapped wizard; driving invitations is not this seed.
