# Public competition portal

Signed-out visitors open a published competition at `/{organizationSlug}/{competitionKey}` and read its cover, fixtures and results, official table, bracket, teams, rankings and rules. Pages are server-rendered without a session. A draft, archived or registration-only competition, an unknown key and a competition shown under another organization's slug all render the same not-found page with HTTP 404 (ADR-0024).

## Sub-features

- `portal-cover` opens `/{slug}/{key}` with the competition name as the only `h1`, a status badge (`En juego`, `En pausa` or `Finalizada`), the sections `Últimos resultados` and `Próximos enfrentamientos`, and the link `Ver calendario completo`.
- `portal-tabs` is the navigation `Secciones de la competición`: `Portada`, `Calendario y resultados`, `Tabla`, `Bracket` (only for knockout, groups + knockout and league + playoffs), `Equipos`, `Rankings`, `Reglamento`. The current tab has `aria-current="page"`.
- `portal-calendar` opens `/calendar` with one `Jornada N` section per round. An officialized Encounter shows its score (accessible name `Resultado oficial 3–1`) and the badge `Oficial`.
- `portal-no-fixture` shows `El calendario aún no está publicado` on the cover and calendar when the competition has no fixture.
- `portal-standings` opens `/standings`: the official table, or `Aún no hay tabla` before the first projected result. A team that lost points to a sanction shows `−3 pts` under its net total (screen readers hear `3 puntos descontados por sanción`). Each team name links to its team page.
- `portal-bracket` opens `/bracket`: rounds as lists, bye sides without a score. Before the fixture it shows `Aún no hay cuadro`; a league opened by URL shows `Esta competición no tiene eliminatorias`.
- `portal-teams` links each team card's avatar and name to its team page and keeps `Ver partidos` (the calendar filtered by that team).
- `portal-team` opens `/{slug}/{key}/teams/{teamRef}` inside the portal frame: the team name as `h2`, its club crest only when the server stored the one EA `/clubs/info` names for the connected club (#399; otherwise its initials avatar, and never a crest URL a player declared), the regions `Posición en la tabla` (one row per table, with the deduction), `Plantilla` (declared game accounts only) and `Resultados oficiales` (approved results only), and the link `Todos los equipos`. Each region says when it is empty. An unknown reference shows `Este equipo no está disponible` and `Ver equipos`, with HTTP 404 and `noindex`. `teamRef` is an opaque, competition-scoped reference, never the team id.
- `portal-organization` opens `/{slug}`: the organization name as the only `h1`, its uploaded logo or monogram, and the list `Competiciones` with one link per published, `listed` competition. With none it says `Aún no hay competiciones públicas`. An unknown slug shows `Esta organización no está disponible` with HTTP 404 and `noindex`. The portal header's organization name links here (`Ver las competiciones de <name>`). An organization whose stored slug is now a site page (`terms`) links to `/o/{slug}` instead, which renders the same page; `/o/{slug}` for any other slug answers 301 to `/{slug}`.
- `portal-media` serves uploaded images by public address: `/media/public/organizations/{slug}/logo` and `/media/public/organizations/{slug}/competitions/{key}/cover`. Every image is `public, max-age=300`, so unpublishing takes effect within five minutes. A `?v=` other than the current version (a replaced image) answers 404 with `no-store`, as do an unknown or unpublished address; an API failure 502 and a missing bucket 503. The R2 key (it holds the organization id) never appears in the response.
- `portal-rules` and `portal-rankings` (`?kind=scorer|assister|rating|mvp|goalkeeper`, navigation `Tipo de ranking`) each have an empty state, as does `portal-teams`.
- `portal-not-found` shows `Esta competición no está disponible` and `Ir a Futrob`, with HTTP 404.
- `portal-error` shows `No pudimos cargar esta sección` and `Reintentar` when the API fails (not on a 404).
- `portal-seo` (SEO-01): each portal page carries its own `<title>` (`Tabla · <name> | Futrob` on sections, `<team> · <name> | Futrob` on a team page, `<organization> | Futrob` on the organization page), one `rel="canonical"`, `og:url`, `og:image` and `twitter:*` in the initial HTML. `og:image` is the uploaded cover's media URL when there is one, without `og:image:width`/`height`; otherwise the absolute preset illustration with its size. The organization page uses its logo, or the default card. The root default `og:image` is absolute, and `/pricing` has its own canonical, `og:url`, `og:title` and `og:description`. `/robots.txt` disallows the signed-in area, `/api` and invitation paths and names `/sitemap.xml`, which lists `/`, `/pricing` and only published, paused or finished competitions. The portal 404, `/_app` pages and `/entry-invitations/link/$code` carry `<meta name="robots" content="noindex, nofollow">`.
- `portal-organizer-link` is the button `Ver portal público` on the organizer's competition overview `/orgs/$orgId/competitions/$competitionId`, shown only when the competition is published, paused or finished. It opens the portal in a new tab.

## How to get to it (user POV)

- Open a shared link `/{organizationSlug}/{competitionKey}` signed out. Today the key is the competition id.
- As organizer, open the competition overview and choose `Ver portal público`.
- Inside the portal, use the section tabs, the cover's `Ver calendario completo`, and the ranking kind links.
- From the portal header, the organization name opens `/{organizationSlug}`; its cards open each listed competition.
- From `Tabla` or `Equipos`, a team name opens its team page.

## Driving it with verify-futrob

Preconditions:

- API on `:8787` against a migrated database that belongs to this run, and web on `:3000`. The portal needs no auth worker and no session; the organizer link does.
- A published competition: `npm run cli -- e2e-golden-path --actor <actorId>` (org → entries → publish → fixture). Read the slug with `npm run cli -- org-profile <orgId>`.
- An officialized result needs the Match Center path (`results-match-center.md`) or EA egress. Without either, say the official-score proof is blocked rather than calling it verified. After approving, `statistics-rebuild` (superuser) or the in-process projection fills the table.

Steps:

- **SSR.** `curl -s -o page.html -w '%{http_code}' http://localhost:3000/<slug>/<competitionId>` returns 200, and `page.html` already contains the competition name and, after officialization, the score. Repeat for `/calendar`, `/standings`, `/bracket`, `/teams`, `/rankings`, `/rules`. `/rankings` must answer 200, not a redirect.
- **Organization and team pages.** `curl` `/<slug>` (200, competition names in the HTML), `/<unknown-slug>` (404), `/<slug>/<competitionId>/teams/<teamRef>` (200; take a `teamRef` from `GET /api/v1/public/organizations/<slug>/competitions/<competitionId>/teams?include=refs`) and `/<slug>/<competitionId>/teams/nadie` (404). Grep each HTML for exactly one `rel="canonical"`. Check `/pricing` resolves first, not as an organization. Mark an organization's competition `unlisted` and confirm it leaves `/<slug>` but its own URL still answers 200.
- **Team crest (#399).** Connect a team's EA club as organizer or captain (`PUT .../teams/<teamId>/external-club`), then read the team page JSON (`GET /api/v1/public/organizations/<slug>/competitions/<competitionId>/teams/<teamRef>`): right after connecting `crestUrl` is `null`, since the PUT never waits on EA. Run `npm run cli -- team-crests-run` (internal secret), the Cron batch, and read it again: `crestUrl` is the EA CDN URL of the `customKit.crestAssetId` that `/clubs/info` returns, or `null`. The runner prints how many lookups were verified, without crest, unavailable or discarded. A crest a player sent when linking a club must never appear. Without EA egress the crest stays `null`; say the live crest proof is blocked and cite `apps/api/src/http/routes/public-portal.test.ts` (simulated EA) as unit/contract evidence only.
- **Media.** Upload a cover and a logo as organizer, then `curl -sI` both media URLs from the API's `coverImageUrl`/`logoUrl`, without `?v=` and with a wrong `?v=` (404). Upload a new cover and check the old URL answers 404, and grep headers and body for the organization id. Without an `R2`/`MEDIA_BUCKET` binding the routes answer 503; say the image proof is blocked rather than verified.
- **Sanction.** Apply a points sanction to a team with an official result, then open `/standings` and the team page: the net total and `−N pts` both appear.
- **No private data.** Search every saved page for the organization id, team ids, actor ids, EA match or club ids and `providerMatchRef`. None may appear.
- **Browser.** Open the cover. Assert the `h1`, the badge and the tabs. Open each tab and take an ARIA snapshot and a screenshot (desktop and 390 px wide). Repeat the cover with JavaScript disabled; the content must still be there.
- **404.** Open `/<otherOrgSlug>/<competitionId>`, `/<slug>/does-not-exist` and a draft of the same organization. Each answers 404 with `Esta competición no está disponible` and no competition name in the HTML.
- **Crawling.** `curl -s http://localhost:3000/robots.txt` and `curl -s http://localhost:3000/sitemap.xml`; parse the XML. Archive the competition in your own database and fetch the sitemap again: the URL is gone and the portal answers 404. Restore it. `grep` the saved portal HTML for `<title>`, `rel="canonical"` and `og:image`, and the 404, `/orgs` and an invitation link for the `robots` meta.
- **Organizer link.** Signed in as the organizer, open the competition overview. `Ver portal público` points to `/<slug>/<competitionId>`. It is absent on a draft.

## Gotchas

- The tabs and the cover are one TanStack layout route; a 404 from any section read turns the whole portal into the not-found page. The team page is a child of that layout (`teams_.$teamRef.tsx`), not of the Teams tab, so its own 404 renders inside the portal frame.
- The layout's `head` drops its canonical on a page that is not a section (the team page), because TanStack concatenates `links` from every match instead of replacing them.
- Times are shown in the competition time zone (`Horarios en <zone>`), not the visitor's.
- Writing an official result straight into the database skips the in-process projections. If you do it to unblock a proof, say so and run `statistics-rebuild`; the table stays empty otherwise.
- Never point the run at the shared Neon database. Check `DATABASE_URL` in `apps/api/.env` and `apps/auth/.env` first.
