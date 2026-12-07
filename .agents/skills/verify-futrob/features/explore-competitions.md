# Explore competitions

Authenticated players browse published competitions across organizations, filter the catalog in the URL, open a minimal detail, and share that URL. Drafts stay hidden. Self-registration is out of scope.

## Sub-features

- `explore-list` opens `/player/competitions/explore` with heading `Explorar competiciones`.
- `explore-filters` keeps `q`, `format`, `status`, `region`, `platform` and `sort` in the URL.
- `explore-empty-filtered` shows `No encontramos competiciones` and `Limpiar búsqueda y filtros` when filters hide every row.
- `explore-empty-none` shows `Aún no hay competiciones publicadas` when the catalog is empty without filters.
- `explore-detail` opens `/player/competitions/$competitionId` from `Ver competición`.
- `explore-unlisted` hides a competition from every list: on the organizer overview `/orgs/$orgId/competitions/$competitionId`, card `Publicación y alcance`, switch `Mostrar en Explorar`. Off reads `Oculta de Explorar: solo quien tenga el enlace podrá verla.`; the detail URL still opens.
- `explore-share` copies that detail URL and shows `Enlace copiado` on the card.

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
- **Filtered empty (only if you can force no matches).** Set `?q=zzzzzzzz`. The empty title is `No encontramos competiciones`. Choose `Limpiar búsqueda y filtros`. The search box is empty and `q` leaves the URL.
- **Detail.** From a card, choose `Ver competición`. The URL is `/player/competitions/<id>`. The heading is the competition name. An unknown or draft id shows `Competición no disponible`.
- **Unlisted.** As the organizer, on the overview card `Publicación y alcance`, turn `Mostrar en Explorar` off. The competition leaves `/player/competitions/explore` for another actor and the landing list; `/player/competitions/<id>` still shows it. A member without `competitions.update` gets 403 from `PUT /api/v1/organizations/<org>/competitions/<id>/explore-listing`. Turn it back on and it returns.
- **API twin.** `npm run cli -- e2e-golden-path --actor <id>` then `npm run cli -- comp-explore --actor <id> --json`. The published id appears. `comp-explore-show <id>` returns the same name.
- **Proof.** Screenshot + ARIA of the explore list or the applicable empty state, plus the detail heading or not-found state.

## Gotchas

- This catalog is authenticated. It is not the public portal. The only signed-out read is the landing list of open, listed competitions.
- Unknown or draft ids must be opened as `/player/competitions/<id>`. A bare `/competitions/<id>` is a different generic `Not Found`, not `Competición no disponible`.
- `draft` and `archived` never appear, even with a guessed id.
- `Gestionar` appears only for organizer/staff of the owning organization. `Tu equipo participa` is presentational; the manage route still authorizes.
- There is no toast system. Card share confirmation is `Enlace copiado` in an `aria-live` region that is visually hidden (`srOnly`). The detail header control is labeled `Compartir` and swaps its visible label to `Enlace copiado` after a successful clipboard write; a clipboard-permission miss leaves the label as `Compartir`.
- Self-registration is out of this seed. A competition in `registration` can show an apply form on detail for a visitor; organizer `Gestionar` hides that form. Do not treat a published detail with `Gestionar` as proof of apply.
