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

- [Plan y uso](./billing-plan.md) covers the organization plan page, 402 upsell states and `/pricing`.
- [Landing](./landing.md) covers the public marketing page, CTAs, features, mechanism, roles, the signed-out EA club search, pricing, FAQ, and footer legal pages. **Seed proof target.**
- [Missing routes](./not-found.md) covers unmatched URLs (HTTP 404) and the global unexpected-error page.
- [Auth](./auth.md) covers login, signup, signup consent links, email verification, password reset, session gate, and secret-mismatch failure.
- [Onboarding (player)](./onboarding-player.md) covers intention → optional account/club → `/player`, and the landing club handoff.
- [Player matches](./player-matches.md) covers personal matches, empty club state, and official stats separation.
- [Competition setup](./competition-setup.md) covers org + draft + setup in the UI, with the CLI golden path as the API twin.
- [Fixture management](./fixture-management.md) covers generating every format with a preview, replacing a calendar, editing an Encounter's date or pairing, and the denied paths.
- [Swiss format](./swiss-format.md) covers the Swiss setup, plan upsell, Swiss fixture generation, rows, withdrawal, round closing and the standings.
- [Explore competitions](./explore-competitions.md) covers the authenticated catalog, URL filters, detail and share.
- [Results / Match Center](./results-match-center.md) covers the encounters lists, preview, Team negotiation, organizer review, conflicts, recovery and permissions.
- [Competition lifecycle](./competition-lifecycle.md) covers pause, resume, finish, archive and delete-draft from the overview, the freed plan slot, the portal visibility, the server gates and the audit rows.
- [Sanctions](./sanctions.md) covers the competition `Sanciones` page, impose and revoke, the Team's read-only section on `Mi equipo`, standings deductions and permissions.
- [Audit](./audit.md) covers organization settings and competition audit navigation, filters, pagination, linked objects and denied reads.
- [Public competition portal](./public-portal.md) covers the signed-out portal, its sections and empty states, the 404, crawling (robots.txt, sitemap.xml, per-page metadata) and the organizer's `Ver portal público` link.
- [Member permissions](./member-grants.md) covers delegating and revoking staff permissions by scope from the member detail on `Miembros y roles`, its errors and the denied path.
- [Activity feed](./activity-feed.md) covers organization and personal home/full feeds, Pending, audiences, replay, and the FEED-01 action lifecycle.

## Not mapped yet (do not fake-drive)

- Native mobile — auth foundation only; `AC-MOB-*` requires iOS/Android builds.
- Onboarding invitation and organizer paths — real, but not in this seed; do not claim them via the player path.
- Player club / game-account / invitations — live routes (`/player/ea-clubs`, `/player/game-accounts`, `/invitations/accept/*`, `/roster-invitations/accept/*`). Visible from `/player` (`Añadir club`, `Vincular cuenta`, sidebar). Not in this seed. `/player/competitions/explore` is mapped.
- Org picker `/orgs` (`Tus organizaciones`) and teams console `/orgs/$orgId/competitions/$competitionId/teams` — shipped operator screens. `competition-setup` covers create + wizard, including the competitions-index empty CTA `Nueva competición`; do not treat the full index, org home, or teams console as proven through setup. The index filters by status in the URL (`?status=`, shared `FilterBar` form `Filtrar competiciones`, filtered-empty `Sin competiciones en este estado`); unit tests and stories cover it, live proof does not yet.
- Organization team directory `/orgs/$orgId/teams` (`Equipos`) and members `/orgs/$orgId/settings/members` (`Miembros y roles`) — shipped; visible in the org shell. Members and roles also holds the `Invitaciones` section (`#invitations`: status filter, `Revocar`) and, with `organizations.audit.read`, the `Ver auditoría` link. Its `Permisos específicos` section is mapped in [member-grants](./member-grants.md). The old URLs are not in the sidebar: `/orgs/$orgId/players` redirects to `Equipos`, and `/orgs/$orgId/invitations` redirects a manager to `/orgs/$orgId/settings/members#invitations` and shows access denied to anyone else.
- Official competition reads after publish: standings `/orgs/$orgId/competitions/$competitionId/standings` (`Clasificación`), rankings `.../rankings`, team performance `.../team-performance` (`Rendimiento de equipos`), rules `.../rules` (`Reglamento`). Sidebar entries on a competition; not this seed.
- Encounter reschedule (`Solicitar reprogramación` on the Encounter). Visible from `results-match-center`; driving it is not that feature's seed.
- Public entry-invitation link `/entry-invitations/link/$code` (`apps/web/src/routes/entry-invitations/link.$code.tsx`). Signed-out preview; not the authenticated accept routes already listed above.
- Player competition matches `/player/competitions/$competitionId/matches` — same Encounter list as the Team route in `results-match-center`, after resolving the organization from the viewer's accessible competitions. The competitions index still opens `/orgs/$orgId/competitions/$competitionId/matches`.
- Team invitations from setup participants (`Invitar equipo`) — visible on the mapped wizard; driving invitations is not this seed.
