# Organization and competition audit

An organizer reads who acted, what changed, when and why from organization settings or the competition audit tab. The read-only timeline combines existing owner histories and new operational facts without rewriting historical records (ADR-0029). Entries belong to one organization and can link to the affected object.

## Sub-features

- `audit-organization` is `Auditoría` under organization settings, with the `Historial de auditoría` region. `Cronología` groups the page by local date and shows the organization or competition on each row. `Por ámbito` (`?view=scope`) groups the same page by organization first and then by competition ID. Each group folds independently.
- `audit-competition` is the competition sidebar entry `Auditoría`. The URL fixes the competition. `Cronología` groups events by local date. `Por recurso` groups this page only, newest resource first. Entry decisions can share the competition ID, so verify that different teams stay separate. The sidebar offers `Resumen` to return.
- Choose `Últimos 7 días` or `Últimos 30 días` in `Fechas`. The selection remains a draft until `Aplicar rango`. Check both UTC boundaries, an open-ended range and cancellation.
- `audit-filters` is the shared `FilterBar` (form `Filtrar auditoría`): `Competición` on the organization page, `Actor`, `Acción`, a date range and `Búsqueda avanzada` (popover with textbox `ID del actor` and `Filtrar`, for an actor not on the picker). Filters live in the URL (`?competition=&actor=&action=&from=&to=&pages=`); each applied filter shows a chip `Quitar filtro Nombre: valor` in list `Filtros activos`, and `Limpiar filtros` restores the unfiltered timeline. Any change restarts pagination; an inverted date range in a shared link is ignored.
- `audit-pagination` uses `Anterior` and `Siguiente`, newest first, with `Mostrando N eventos · Más recientes primero` and `Página X` between the controls (the page number is left out once early pages were dropped). Filters apply before pagination and remain active across pages.
- `audit-detail` is one sheet per page, opened from `Ver detalle de {acción}` or a row: a bottom sheet below 48rem, a right panel from it. Its title is a headline such as `María Torres impuso una sanción` (fallbacks `Alguien…`, `Un actor no registrado…`, never an ID); a transition the system decided (integrity review, reused match, migrated proposal, expiry, finished sync) has no subject and shows the recorded actor under `Iniciado por` (`Propuesta original de` for a migrated proposal's review). On the organization page a `Competición` section links the event's competition, or reads `Nombre no disponible` without a link when the catalog is denied; text links in the sheet are at least 44 px tall on touch; `Fecha UTC` copies the ISO instant. The sheet opens with focus on its headline. `Motivo` appears only when one was recorded. Inline actions next to the actor and competition offer `Filtrar por este actor` and, on the organization page only, `Filtrar por esta competición`. `Detalles técnicos` is folded; inside, each ID has `Copiar {campo}` and `Copiar referencia` copies them all. `Eventos de esta página` jumps directly to a visible event, preserving the page order. Navigation `Recorrer eventos` holds `Anterior` / `Siguiente` (`Evento N de M`) over the rows on screen; arrow keys are not bound. Closing returns focus to the row's `Ver detalle` button. Both timelines show the local time with the exact timestamp available in the detail.
- `audit-links` are in-app links (no reload): the object in each organization or timeline row and in the sheet, and `Abrir recurso`. Following a row's link does not open the sheet.
- `audit-states` distinguishes `Sin actividad registrada`, `Sin resultados con estos filtros`, loading, retryable failure and `Auditoría no disponible`.
- `audit-permission` needs `organizations.audit.read`. Organizers receive it by default; staff needs a grant. Players and captains do not receive it by default. API authorization is independent of navigation visibility.

## How to get to it (user POV)

- Organization sidebar `Auditoría`, `Ajustes` then `Auditoría`, or `Miembros y roles` then `Ver auditoría`, at `/orgs/$orgId/settings/audit`.
- Competition sidebar → `Auditoría` at `/orgs/$orgId/competitions/$competitionId/audit`.
- SDK `client.audit.list(organizationId, filters)` and BFF `GET /api/v1/organizations/$organizationId/audit`.
- CLI `audit-list <orgId>` and `audit-smoke <orgId> --outsider <actorId>`.

## Driving it with verify-futrob

Preconditions are a doctor-ready stack with local migrated Postgres, a signed-in organizer with a competition, a captain/player without an audit grant and a second organization. Retain real auth sessions; never mock Better Auth or the BFF.

1. Open organization `Ajustes` and follow `Auditoría`. Capture the action, URL, timeline and actor/reason/object content. Open `Filtros` on phones. Switch to `Por ámbito`, fold one competition, navigate to it through the sheet and close it. Check focus and the group count. Reload to check the view, filter and cursor.
2. Filter `Acción` to `sanctions.imposed` or another existing action. Apply, reload the read through the BFF and compare its entries to the timeline. Use a nonexistent actor to see filtered-empty; `Limpiar filtros` restores rows. Remove one chip and confirm the other filters stay and focus moves to the next chip.
3. Apply `Desde (UTC)` later than `Hasta (UTC)`. Read the validation message and confirm no request changed the applied timeline.
4. With more than 25 entries, use `Siguiente` then `Anterior`. Confirm no duplicates, descending dates and preserved filters. Change filters and confirm `Anterior` becomes disabled. Past 50 pages the oldest cursor is dropped (`trimmed=true` in the URL); `Anterior` walks the kept pages in order and at the oldest one reads `Ir a la primera página`. A link whose cursor the API refuses (400) offers `Ir a la primera página` with filters kept.
5. Open a row's detail at desktop width and at 360–390 px: confirm the side (right / bottom), the headline, `Anterior` / `Siguiente` within the page, the folded `Detalles técnicos` and the copies. Press Escape and confirm focus returns to that row’s `Ver detalle`. Reopen the detail and choose `Filtrar` (accessible name `Filtrar por este actor`). Check that the panel closes automatically and the actor chip appears. Use `Búsqueda avanzada` with an actor ID and read the `Actor` chip back.
6. From the competition summary follow the sidebar link `Auditoría`. Check that the competition filter is fixed and every returned row belongs to it. Follow an affected-object link (the page must not reload) and go Back: filters, page and scroll come back from the URL. The sheet offers no competition shortcut here. At phone width, open `Filtros` before using the form. Switch to `Por recurso`, change the expanded group and follow `Siguiente` across resources in the sheet. Close and check focus on the new event. Apply an action and reload with `view=resource`. Change pages and switch to `Cronología` without losing the cursor or filter. Verify the grouped count against the current page only.
7. As the captain/player, open each direct URL. Read `Auditoría no disponible`; direct GET to its BFF returns 403. The organizer cannot read another organization's entries.
8. Run `npm run cli -- audit-smoke <orgId> --outsider <actorId> --actor <organizer> --json` and the same command with `--competition <id>`. Retain command, output and exit code.
9. POST, PATCH and DELETE against the audit collection and an entry do not expose mutation operations. A subsequent GET retains the same history.

Capture ARIA snapshots and screenshots for navigation, populated, filtered-empty and denied states, including a narrow viewport. Record the feature id and entry point in the evidence run notes. Unit/contract tests cover simulated loading and service errors separately from live proof.

## Gotchas

- Older records can lack actor, reason or correlation. The viewer displays missing values honestly and does not infer an actor from current membership.
- Dates in filters cover whole UTC days. Rows display the viewer's locale and browser timezone.
- A cursor belongs to its organization and filters; changing either requires restarting pagination.
- The endpoint offers only GET. Revoke a sanction or change roles from their owning screens; audit entries themselves are immutable.
- Native screens and the public portal are outside this web viewer task. The shared SDK can read the same contract.
