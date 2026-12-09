# Web frontend backlog (`apps/web`)

What remains from the November 2026 frontend audit after waves 1–6 (#346–#352) and the
quick-win pass that added this file. Counts were taken on `main` at `f1e516af`; re-measure
before starting an item. Items are ordered by expected return.

## 1. Browser HTTP clients and the BFF

**Clients not on `@futrob/sdk` yet.** Seven of eleven module clients now delegate to
`browserSdkClient()` and throw `FutrobApiError`. Four remain:

| Client                                                          | Why it is still separate                                                                                                      |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `competitions/presentation/competitions-browser-client.ts`      | `CompetitionsClientError` is used in 24 files; public explore list (`/public/competitions/explore`) and cover upload (binary) |
| `competitions/presentation/entry-invitations-browser-client.ts` | Throws `CompetitionsClientError`; public link preview (`/entry-invitations/links/:code`)                                      |
| `game-data/presentation/game-data-browser-client.ts`            | Anonymous search uses `/public/game-data/clubs/search`; returns `Result`/`TaggedError` (landing depends on it)                |
| `game-data/presentation/provider-health-browser-client.ts`      | `/game-data/providers/:key/health`; `Result`/`TaggedError`                                                                    |

The SDK only exposes the `/internal/...` variants of those public routes. **Decision
needed first:** either add BFF-facing public methods to the SDK (for example a
`publicBff` resource or a `baseUrl`-relative variant), or keep these clients as the
documented exception. `competition-standings-client.ts` and `context/permissions.ts`
(raw `fetch`) belong to the same cleanup.

**BFF route boilerplate (`src/routes/api/**`, 128 files).**

- Only 7 routes use `handleAuthenticatedBff`; the rest repeat session, client and error
  plumbing inline.
- 76 `client.*` calls do not forward `{ signal: request.signal }` (9 do), so an aborted
  browser request keeps the API call running.
- None of the 80 `productApiBffErrorResponseForError` calls pass `requestId`; the
  middleware re-parses every `>= 400` body to recover it.
- 10 routes `.parse(await client.*)` again after the SDK already validated the response.

Suggested order: add `signal` and `requestId` with a codemod (mechanical, low risk), then
move routes onto `handleAuthenticatedBff`, then drop the redundant parses.

## 2. i18n outside competitions

About 200 hardcoded Spanish strings in 57 files. Largest groups:

- Auth: `login-form`, `signup-form`, `password-reset-forms`, `auth-form-helpers`,
  `routes/_auth/{login,signup,forgot-password}`.
- Invitations: `accept-roster-invitation-*`, `accept-invitation-*`,
  `invitation-accept-errors`, `invitation-detail-card`, `invitation-list-card`,
  `invitation-inbox-model`, `create-competition-invitation-panel`.
- Shared: `support-error-alert`, `client-bootstrap`, `forms/game-edition-field` (default
  copy), landing (`cup-bracket.model`, `roles-section`), `player-home-model`,
  `player-ea-clubs-page`.

Follow wave 5 (#350): keys in both catalogs, copy helpers take a `Translator`, validators
return message keys, errors kept as data and translated at render.

## 3. UI hygiene and StyleX

- **Retry alerts.** 18 files build their own error alert with a «Reintentar» button instead
  of `shared/presentation/retry-alert.tsx`.
- **Design tokens.** About 2,960 literal `rem` values and 547 raw `"var(--…)"` strings
  across 377 files with `stylex.create`; only 51 files import `space`. Migrate per module
  with the futrob-stylex skill; do not mix with behavior changes.
- **Large components (≥ 380 lines, 22 files).** Largest: `encounter-page` (430),
  `landing-search` (420), `organization-teams-page` (408),
  `competition-rankings-{page,table}` (407), `signup-form` (406),
  `competition-encounters-page` (402), `workspace-selector` (399), `account-sections`
  (393). Split orchestration (queries, mutations) from presentation.
- **Flaky story.** `results/presentation/encounter-page.stories.tsx` › «Con solicitud de
  reprogramación activa» failed twice under the full suite and passes alone. Capture the
  failure output before changing it.

## 4. Dependencies

`apps/web` depends on nine bounded-context packages (`billing`, `competitions`,
`identity`, `organizations`, `public-portal`, `results`, `scheduling`, `statistics`,
`teams`) almost only for `*_PERMISSION` maps and a few constants (`ONBOARDING_PATH`,
`RESERVED_ORGANIZATION_SLUGS`, `DEFAULT_MAX_ROSTER_SIZE`, `TEAM_PERFORMANCE_WEIGHTS`,
`isPubliclyVisibleStatus`, `interpretCompetitionWallTime`). Moving the shared vocabulary
to `@futrob/api-contracts` or `@futrob/shared-kernel` would remove those dependencies.
This changes the BC graph: update `docs/architecture/dependency-graph.md` and
`tools/oxlint/futrob/shared/bc-graph.ts` together, and check the futrob-adr skill.

## 5. Build, Workers and tooling

- `tools/stylex/guard-unplugin-css.cjs` patches `node_modules/@stylexjs/unplugin` on every
  Vite start, and `tools/stylex/vite-plugin.ts` monkey-patches `globalThis.setInterval`.
  Replace with an upstream fix or a pinned patch (`patch-package`-style) once one exists.
- The Worker cron (`wrangler.jsonc`, `* * * * *`) runs seven internal jobs every minute
  with the same cadence. Split by job once their expected frequency is agreed.
- `vite.config.ts` keeps `chunkSizeWarningLimit: 860` and a coverage gate scoped to
  `packages/*/src/{domain,application}`. Both are deliberate (see the comments there);
  revisit only if `apps/web` gets its own coverage target.

## 6. Verification never run

- `verify-futrob` has not been run in a live browser for waves 2–6.
- The English copy added in wave 5 has not been reviewed by a native speaker.

## Reviewed and kept

- `identity/presentation/private-content-gate.tsx`: `useExternalSync` listens to
  `visibilitychange` and identity notices (`storage` + `BroadcastChannel`) and purges the
  query cache before switching the cache owner. That is synchronization with external
  stores and protects against showing another user's data; not a derivation to remove.
- `teams/presentation/player-story-shell.tsx`: Storybook-only wiring.
- `shared/presentation/shell/authenticated-shell.tsx`: `MobileNav` renders its nav body
  inside a `Sheet` that only mounts while open, so the desktop and mobile navs are not
  both mounted in practice.
