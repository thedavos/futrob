# Organization teams

An organizer finds a team across competitions and opens its roster in the selected competition.

## Sub-features

- `org-teams-directory` groups teams by entry status and filters by team name, status and competition.
- `org-teams-roster` expands a team to reach each permitted competition roster.

## How to get to it (user POV)

Choose **Equipos** in the organization sidebar or the **Equipos** tile on its home page. The former `/orgs/$orgId/players` link redirects to `/orgs/$orgId/teams`.

## Driving it with verify-futrob

1. Use an organization with pending and approved entries. Open the directory from each entry point and capture the groups at desktop and phone widths.
2. Expand a team with several entries. Follow a permitted competition link to **Equipos y plantillas** and return with Back. Verify that the same team is expanded.
3. Collapse a group and search for a team inside it. Try the name without accents. With no other filters, enter an unmatched name and choose **Limpiar búsqueda**.
4. Filter by **Pendientes** and a competition, reload and confirm both selections. Search for a missing name and choose **Limpiar filtros**. Check a second competition where the same team is approved.

## Gotchas

A team may have multiple pending entries. Partial results cannot prove absence of entries. A denied participants read omits those entries and shows a partial-results notice. A visible entry without roster access has no roster link. These checks require no mutations.
