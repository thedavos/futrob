# Explore competitions

Authenticated players browse discoverable competitions, filter the catalog, check entry status and open the appropriate action. Drafts stay hidden. Application proof requires a competition in registration.

## Sub-features

- `explore-list` opens `/player/competitions/explore` with heading `Explorar competiciones`.
- `explore-pagination` uses `Cargar más` when a cursor is available. Check the loaded count, disabled pending button, retry after a transient failure and `Fin de la lista` after the final batch.
- `explore-filters` keeps `q`, `format`, `status`, `region`, `platform` and `sort` in the URL.
- `explore-empty-filtered` shows `No encontramos competiciones` and `Limpiar búsqueda y filtros` when filters hide every row.
- `explore-empty-none` shows `Aún no hay competiciones publicadas` when the catalog is empty without filters.
- `explore-detail` opens `/player/competitions/$competitionId` from `Ver competición`.
- `explore-unlisted` hides a competition from every list: on the organizer overview `/orgs/$orgId/competitions/$competitionId`, card `Visibilidad en Explorar`, switch `Mostrar en Explorar`. Off reads `Oculta de Explorar: solo quien tenga el enlace podrá verla.`; the detail URL still opens.
- `explore-share` distinguishes the signed-in player link from a listed public portal. Both confirm a successful copy with `Enlace copiado`.

## How to get to it (user POV)

- Complete player onboarding, then open `/player/competitions` and choose `Explorar competiciones`.
- Open `/player/competitions/explore` directly.
- From a card, choose `Ver competición` or share the detail URL.

## Driving it with verify-futrob

Preconditions:

- Signed-in actor with **completed** player onboarding.
- `helpers/verify-futrob doctor` exits 0.
- At least one published competition exists if the ready list is the proof target. Publish requires two approved entries (`npm run cli -- e2e-golden-path` then `comp-explore`).

- **Workspace entry.** Open `/player/competitions`. Choose `Explorar competiciones`. The URL is `/player/competitions/explore`. The heading is `Explorar competiciones`.
- **Ready or empty.** If items exist, the status region names the count (`1 competición` / `N competiciones`). Each card has `Ver competición` and a share control whose accessible name is `Compartir competición` (icon button, not a text label). A published competition shows badge `En curso` (not the wire status `published`). Organizer/staff of the owning org also see `Gestionar`. If none exist and the URL has no filters, the empty title is `Aún no hay competiciones publicadas`.
- **Catalog controls.** Check desktop and phone. Use the status tabs and search by name. Open `Filtros`, select format, platform and region, then choose `Aplicar filtros`. Check the chips and reload with a non-default sort. The count, filters and order must survive. Close an edited dialog without applying, then remove one chip. Clear the rest and check that the order survives. A competition without a maximum has a team count and no capacity bar.
- **Filtered empty (only if you can force no matches).** Set `?q=zzzzzzzz`. The empty title is `No encontramos competiciones`. Choose `Limpiar búsqueda y filtros`. The search box is empty and `q` leaves the URL.
- **Detail.** From a card, choose `Ver competición`. The URL is `/player/competitions/<id>`. The heading is the competition name. An unknown or draft id shows `Competición no disponible`.
- **Detail and access.** Check 360 and 390 px widths and desktop. The stadium cover, organizer, status, format, platform, region and facts strip precede the action. At 56 rem of available width the main action sits beside its explanation. On a narrow screen it follows the explanation. Compare the approved count to the maximum. A missing maximum has no progress bar. Check a start date, end date, range and unscheduled tournament. Verify dates, timezone, ES/EN labels, focus order, 44 px targets, long names and a failed image.
- **Role and application.** Check `Gestionar` against scoped `competitions.update`, including staff without that permission. With competition membership check the matches link. With neither, check the open form, landing handoff with focus and team name, closed state, pending and rejected status. Confirm an authorized application against the actor's own application readback. A failed permissions or application read must not expose a fresh form. Check retry, denied access, not found and both breadcrumb exits.
- **Portal and copy.** As a signed-in player with no membership or participation, open a published, paused or finished competition. Check the organization logo (monogram on failure), public rules and public page against the detail response. Verify that management and participant actions are absent. During registration keep the logo without a portal. With an older response, use only the matching membership as a fallback. A missing slug must never be guessed. A rules 404 removes portal links. A transient rules error is retryable. Check `Copiar enlace para jugadores` yields only `/player/competitions/<id>` on the current origin even from a prefilled application. Check `Copiar enlace público` yields only `/<organizationSlug>/<competitionId>` and opens anonymously. No public copy action for unlisted competitions. Deny both clipboard methods and verify inline feedback. Record only sanitized URLs.
- **Approved application.** As the applicant, open a competition showing `Equipo inscrito`. Choose `Ver partidos de la competición` and check the URL is `/player/competitions/<id>/matches` with heading `Partidos`. Browser Back returns to the application status. A pending or rejected application alone does not grant that action.
- **Unlisted.** As the organizer, turn `Mostrar en Explorar` off on the overview. The competition leaves `/player/competitions/explore` for another actor and the landing list; `/player/competitions/<id>` still shows it. A member without `competitions.update` gets 403 from `PUT /api/v1/organizations/<org>/competitions/<id>/explore-listing`. Turn it back on and it returns.
- **API twin.** `npm run cli -- e2e-golden-path --actor <id>` then `npm run cli -- comp-explore --actor <id> --json`. The published id appears. `comp-explore-show <id>` returns the same name. Confirm only the authenticated detail adds the organization slug and logo. Check that the public rules URL works anonymously and that a draft remains inaccessible.
- **Proof.** Screenshot + ARIA of the explore list or the applicable empty state, plus the detail heading or not-found state.

## Gotchas

- This catalog is authenticated. It is not the public portal. The only signed-out read is the landing list of open, listed competitions.
- Unknown or draft ids must be opened as `/player/competitions/<id>`. A bare `/competitions/<id>` is a different generic `Not Found`, not `Competición no disponible`.
- `draft` and `archived` never appear, even with a guessed id.
- Cards show `Gestionar` for organizers and staff of the owning organization. Detail checks `competitions.update`. `Tu equipo participa` is presentational; the manage route still authorizes.
- Share confirmation is the toast `Enlace copiado` in region `Notificaciones` (the app-wide `Toast` viewport, `aria-live=polite`), from the card and from each detail copy action. At phone width, check that the toast leaves the bottom action bar clear. Resize to desktop and check that it moves to the bottom right without keeping the hidden bar’s space. Only the activated button changes to a check. Failed writes on detail show an inline error.
- A competition in `registration` can show an apply form on detail for a visitor; a scoped manager sees `Gestionar` in place of that form. Do not treat a published detail with `Gestionar` as proof of apply.
