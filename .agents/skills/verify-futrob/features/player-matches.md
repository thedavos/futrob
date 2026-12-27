# Player matches

The personal matches surface lists `ProviderMatch` rows for the ExternalClub selected in context. It is not the official results history. Without a club association it shows an empty state and must not query the provider.

## Sub-features

- `matches-entry` opens Mis partidos from `/player` or from `/player/matches`.
- `matches-needs-club` shows `Asocia tu club de EA` when the profile has no club association.
- `matches-views` exposes radios `Todos`, `Liga`, `Playoff`, `Amistosos` once matches can load.
- `matches-period` follows `Ver estos partidos` from My statistics, including an empty appearance sample.
- `matches-pagination` reveals ten at a time with `Cargar más partidos`. Check that the record covers every filtered match, opening a later match and returning keeps the expanded list, and sorting resets it.
- `matches-detail` opens `/player/matches/:providerKey/:externalMatchId` from the row link named `Ver {home} {homeGoals} – {awayGoals} {away}` and keeps the club, dates, mode and sort order in the URL.
- `matches-vs-official` keeps official standings off Mis partidos. `/player/statistics` is `Mis estadísticas`, the personal EA recent-profile.

## How to get to it (user POV)

- Complete player onboarding, then open `/player` and choose the sidebar link `Mis partidos`.
- Open `/player/matches` directly (default view is `all`; the `view` search param may be omitted).
- From a match row, choose the link named like `Ver Inter 2 – 1 Milan` (score-based accessible name).
- Open `/player/statistics` for the personal EA recent profile (`Mis estadísticas`).

## Driving it with verify-futrob

Preconditions:

- Signed-in actor with **completed** player onboarding.
- `helpers/verify-futrob doctor` exits 0.
- Seed proof uses an actor **without** a `PlayerExternalClubAssociation` unless the run documents a linked club.

- **Workspace entry.** Open `/player`. Choose `Mis partidos` in the sidebar, the latest form card, Home quick links or the compact EA recap. Check the available EA figures below the name and the stadium behind the featured recap. With Home open, cross the two-hour boundary and check the fixture takes the lead until kickoff. After kickoff, check the personal recap leads again. With no fixture and no EA history, check the refresh action and absence of stats. Both team crests remain beside the score. On desktop, a club result without an appearance has `No jugaste` and `Ver partido` with no individual numbers. With a featured appearance, check that `Ver mi partido` opens provider detail and return to Home before opening the list. The URL is `/player/matches`. Default view is `all`; the `view` search param may be omitted when it is that default. The heading is `Mis partidos`.
- **Needs club.** With no club association, an empty state title `Asocia tu club de EA` is visible. The run must not show a provider error that implies a failed EA fetch for this empty case.
- **Direct route.** Open `/player/matches`. Same heading and empty or populated region. If populated, the radiogroup includes `Todos`, `Liga`, `Playoff`, `Amistosos`. Choosing `Todos` keeps `aria-checked=true` on that radio. The region name for all-matches is `Todos los partidos`.
- **Compact history.** Compare the filtered club total with the number of appearances. Check the four summary tiles, day headings and the full-row link on desktop and mobile. Verify that a match without an appearance shows the club score and `No jugaste` without personal figures. Check keyboard focus and narrow screens for clipping.
- **Official split.** Open `/player` and choose the sidebar link `Mis estadísticas` (not the unused string `Abrir tu perfil`), or open `/player/statistics`. The heading is `Mis estadísticas`. A needs-club empty title is `Asocia un club para reconocer tus partidos`. A ready profile may also show the player display name. This page is the EA recent game-profile, not official competition standings. Mis partidos must not present official standings or dispute admin.
- **Interactive statistics.** In a populated period on `/player/statistics`, check the four indicators beside the player identity. Select a rating bar by mouse, touch and keyboard. Use Home, End, the arrow keys and the previous/next buttons. Compare the dashed mean with the period rating. Hide the mean if missing or partial. A missing rating must differ from zero. On desktop compare the date, time, outcome and rating with the newest five rows, then select a row and check the corresponding bar. On narrow screens check that the newest bar is initially visible, earlier observations are reachable and the list only appears when the chart is unavailable. Select an attribute by its radar label, vertex and bar. Use the arrow keys on the bars. Verify that the score and component values change while the strongest attribute stays independent.
- **Team comparison.** In the personal match summary, compare the score and club order with the match header. Switch between `Ataque`, `Pase` and `Defensa` with touch and keyboard. Check that the groups show three, two and three metrics respectively. Choose `Todo` to restore all eight. Verify identical values and scales for the same row across filters.
- **Contextual help.** Focus or tap a scoring badge with a known scorer. Check the player name and actual goal count, then dismiss with Escape or a second tap. The match detail must stay closed. In the statistics date filter, verify the inclusive day count and try an inverted range. Cross 768 px with a field focused and confirm the sheet and anchored panel preserve the draft and focus. Cancel and check that the applied period is unchanged.
- **Statistics to list.** With a linked account and club, open `Rango de fechas` using the keyboard. Set two inclusive local dates. Check the crest, account, four KPI placeholders and lazy charts. A period change may show the previous sample with an updating label. A club or account change must remove it. Include partial, zero, absent, failed and retried results. Verify `Ver estos partidos` passes the associated `club` plus `from` and `to` (YYYY-MM-DD). Use the parsed values because the router can quote numeric strings. Compare appearances with club matches, including `No jugaste`, within the latest 50 available. Check empty periods and `Quitar fechas`, which retains the club, mode and order. Try reversed dates and an unassociated club. Only the signed-in player's associated clubs may be queried.
- **Player Plus.** Compare the sidebar entry with `/player/statistics?plus=manage`. The latter puts the same section first, including after a date change. With active access and ten appearances, select each metric by keyboard and touch, then choose it again to close. Check goals and assists per match, accuracy differences in percentage points, missing values versus zero, role counts and the pitch. With a shorter sample use `Ampliar periodo`. With partial data check the provider warning. After revocation, reload and check the personal comparison and analysis disappear. The example comparison in the offer can remain. See [Plan y uso](./billing-plan.md) for subscription states.
- **Player Plus analysis.** Use active access, a linked club and a period with at least one appearance. Even below ten matches, check `Informe`, `Compañeros`, `Regularidad` and `Tarjeta`. Select `Lima` and `Barras`, use `Descargar PNG` and compare the file with the preview without sharing it. With zero appearances, expect a period or coverage message instead of tabs. For local proof use `jugador-solo` with temporary access via [Plan y uso](./billing-plan.md), then revoke it and recheck. The seeded `premium` account has access but may have no appearances.
- **Return.** Choose a mode and `Más antiguos`, scroll to a row, open it and use the breadcrumb. Repeat with browser Back and a modified click. Confirm the same club, dates, mode, order and original list position for same-tab returns. Follow `Mis estadísticas` to the original period. Save URL, ARIA and before/after screenshots on 360–390 px phones and desktop in both locales. Capture any missing prerequisites separately.
- **Detail (only if a row exists).** Choose the row link whose accessible name is `Ver {home} {homeGoals} – {awayGoals} {away}` (catalog key `player.matches.openMatchLabel`). The unused string `Ver partido` is not the control name. The URL matches `/player/matches/<providerKey>/<externalMatchId>` and preserves `view` and `sort`. Invalid `providerKey` shows the feature `not_found` state (`Partido no encontrado`) without a backend fetch.
- **Detail summary.** Check the compact score, date, time and outcome. With an appearance, verify rating, goals, assists and shots, plus the separate passing, tackling and cards panel. Without an appearance, verify that both personal sections are absent. Exercise the award disclosures by keyboard, all three tabs, retry and the return to the filtered list.
- **Proof.** Screenshot + ARIA of the needs-club empty state (seed) or of a populated `Todos` list plus the statistics page heading. Record whether a club was linked.

## Gotchas

- There is no Recientes time-window tab. `view=recent` in the URL is remapped to `all`. Radios `Todos` / `Liga` / `Playoff` / `Amistosos` filter provider match mode, not calendar days.
- KPI on Mis partidos follow the active **period and view**, not official standings.
- `No jugaste` on a row is valid when the identifier did not appear for the selected club. Do not treat it as a load error.
- Linking a club during this recipe is a different feature (EA search). If you link one, say so; do not silently switch the empty-state proof.
- Radios `Todos` / `Liga` / `Playoff` / `Amistosos` stay hidden on the needs-club empty state. That is expected, not a missing-control bug.
- A club without a game identifier is a different empty (`Añade una cuenta de juego` on Mis partidos, `Registra tu identificador de juego` on Mis estadísticas). Seed proof uses no club association; do not treat those strings as the needs-club title.
- Official standings and disputes stay off this list. `/player/statistics` (`Mis estadísticas`) is the personal EA recent-profile, not a separate official-history list.
