import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import { PageNavigation } from "@/shared/presentation/pagination/page-navigation.tsx";
import { FilterSearch } from "@/shared/presentation/filters/filter-search.tsx";
import { useId, useState, useTransition } from "react";
import type { RankingKindDto, RankingSnapshotDto } from "@futrob/api-contracts";
import { rankingHasPer90, filterRankingRows, type RankingRowFilters } from "@futrob/sdk";
import {
  applyStyles,
  Button,
  Caption,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  Field,
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
  vis,
} from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { RankingRow } from "./competition-rankings-row.tsx";
import type { RankingComparisonControls } from "./competition-rankings-comparison.tsx";
import { styles } from "./competition-rankings-page.styles.ts";
import {
  RANKING_KIND_COPY,
  rankingNamesOf,
  rankingNamesPending,
  rankingRowNamePending,
  type RankingFormatters,
  type RankingNamesState,
} from "./competition-rankings-view.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";

const ALL_TEAMS = "all";

export type RankingSelection = {
  readonly selectedId: string | null;
  readonly onSelect: (playerProfileId: string | null) => void;
};

export type RankingFilterControls = {
  readonly filters: RankingRowFilters;
  readonly onFiltersChange: (filters: RankingRowFilters) => void;
  /** Teams offered by the filter: only Teams whose names resolved, so none is guessed. */
  readonly teams: readonly { readonly id: string; readonly name: string }[];
};

const PAGE_SIZE = 10;
export function RankingTable({
  comparison,
  filterControls,
  formatters,
  kind,
  names,
  selection,
  snapshot,
  t,
}: {
  readonly comparison: RankingComparisonControls;
  readonly filterControls: RankingFilterControls;
  readonly formatters: RankingFormatters;
  readonly kind: RankingKindDto;
  readonly names: RankingNamesState;
  readonly selection: RankingSelection;
  readonly snapshot: RankingSnapshotDto;
  readonly t: Translator;
}) {
  const headingId = useId();
  const resolved = rankingNamesOf(names);
  const { filters, onFiltersChange } = filterControls;
  // While any roster read is pending a name search cannot tell a missing player from a
  // pending one, so it keeps the text and waits instead of announcing no matches. The Team
  // filter needs no names and still applies.
  const searchPending = rankingNamesPending(names) && filters.query.trim() !== "";
  const rows = filterRankingRows(
    snapshot.rows,
    resolved,
    searchPending ? { query: "", teamId: filters.teamId } : filters,
  );
  const [page, setPage] = useState(0);
  const start = Math.min(page, Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1)) * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, rows.length);
  const filtered = filters.query.trim() !== "" || filters.teamId !== null;
  // The filter controls keep their own draft; clearing from outside starts a fresh one.
  const [draftGeneration, setDraftGeneration] = useState(0);
  const clearFilters = () => {
    setPage(0);
    onFiltersChange({ query: "", teamId: null });
    setDraftGeneration((generation) => generation + 1);
  };
  return (
    <section aria-labelledby={headingId} {...applyStyles(styles.tableSection)}>
      <h2 id={headingId} {...applyStyles(vis.srOnly)}>
        {t(RANKING_KIND_COPY[kind].table)}
      </h2>
      <NamesNotice names={names} t={t} />
      <RankingFilters
        controls={{
          ...filterControls,
          onFiltersChange: (next) => {
            setPage(0);
            onFiltersChange(next);
          },
        }}
        key={draftGeneration}
        searchPending={searchPending}
        shown={rows.length}
        t={t}
        total={snapshot.rows.length}
      />
      {rows.length === 0 ? (
        <EmptyState visual="filtered">
          <EmptyStateCopy>
            <EmptyStateTitle>{t("competition.rankings.noMatches.title")}</EmptyStateTitle>
            <EmptyStateDescription>
              {t("competition.rankings.noMatches.description")}
            </EmptyStateDescription>
          </EmptyStateCopy>
          {filtered ? (
            <EmptyStateActions>
              <Button dense onClick={clearFilters} type="button" variant="outline">
                {t("competition.rankings.clearFilters")}
              </Button>
            </EmptyStateActions>
          ) : null}
        </EmptyState>
      ) : (
        <>
          <Table
            aria-labelledby={headingId}
            containerLabelledBy={headingId}
            dense
            className={styles.table}
          >
            <TableHeader>
              <TableRow>
                <TableHead align="end" scope="col" className={styles.position}>
                  <abbr
                    title={t("competition.rankings.column.positionTitle")}
                    {...applyStyles(styles.abbr)}
                  >
                    {t("competition.rankings.column.position")}
                  </abbr>
                </TableHead>
                <TableHead scope="col" className={styles.playerCell}>
                  {t("competition.rankings.column.player")}
                </TableHead>
                <TableHead align="end" scope="col" className={styles.secondaryHead}>
                  <abbr
                    title={t("competition.rankings.column.matchesTitle")}
                    {...applyStyles(styles.abbr)}
                  >
                    {t("competition.rankings.column.matches")}
                  </abbr>
                </TableHead>
                <TableHead align="end" scope="col" className={[styles.secondaryHead, styles.extra]}>
                  <abbr
                    title={t("competition.rankings.column.minutesTitle")}
                    {...applyStyles(styles.abbr)}
                  >
                    {t("competition.rankings.column.minutes")}
                  </abbr>
                </TableHead>
                {rankingHasPer90(kind) ? (
                  <TableHead
                    align="end"
                    scope="col"
                    className={[styles.secondaryHead, styles.extra]}
                  >
                    {t("competition.rankings.per90")}
                  </TableHead>
                ) : null}
                <TableHead
                  align="end"
                  aria-sort="descending"
                  scope="col"
                  className={[styles.metricHead, kind === "scorer" && styles.goalsHead]}
                >
                  {t(RANKING_KIND_COPY[kind].metric)}
                </TableHead>
                {comparison ? (
                  <TableHead scope="col" className={styles.action}>
                    <span {...applyStyles(vis.srOnly)}>{t("competition.rankings.compare")}</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(start, end).map((row) => (
                <RankingRow
                  comparison={comparison}
                  formatters={formatters}
                  key={row.playerProfileId}
                  kind={kind}
                  loadingNames={rankingRowNamePending(names, row)}
                  names={resolved}
                  row={row}
                  selection={selection}
                  t={t}
                />
              ))}
            </TableBody>
          </Table>
          {rows.length > PAGE_SIZE ? (
            <PageNavigation
              page={start / PAGE_SIZE + 1}
              pages={Math.ceil(rows.length / PAGE_SIZE)}
              onPage={(next) => setPage(next - 1)}
              summary={t("competition.rankings.range", {
                start: formatters.integer.format(start + 1),
                end: formatters.integer.format(end),
                total: formatters.integer.format(rows.length),
              })}
            />
          ) : null}
        </>
      )}
    </section>
  );
}

function RankingFilters({
  controls,
  searchPending,
  shown,
  t,
  total,
}: {
  readonly controls: RankingFilterControls;
  readonly searchPending: boolean;
  readonly shown: number;
  readonly t: Translator;
  readonly total: number;
}) {
  const { filters, onFiltersChange, teams } = controls;
  // Typing and picking a Team update this draft at once; the table (hundreds of rows in a big
  // league) re-renders in a transition, so a keystroke never waits for it and a newer one
  // interrupts it.
  const [draft, setDraft] = useState(filters);
  const [filtering, startFiltering] = useTransition();
  const change = (next: RankingRowFilters) => {
    setDraft(next);
    startFiltering(() => onFiltersChange(next));
  };
  const teamItems = [
    { value: ALL_TEAMS, label: t("competition.rankings.allTeams") },
    ...teams.map((team) => ({ value: team.id, label: team.name })),
  ];
  const integer = getNumberFormat(t.locale);
  return (
    <div
      aria-busy={filtering || undefined}
      aria-label={t("competition.rankings.filters.label")}
      role="search"
      {...applyStyles(styles.filters)}
    >
      <Field name="rankings-search">
        <FilterSearch
          label={t("competition.rankings.search")}
          value={draft.query}
          onValueChange={(query) => change({ ...draft, query })}
        />
      </Field>
      {teams.length > 1 ? (
        <Field name="rankings-team-filter">
          <OptionSelect
            items={teamItems}
            onValueChange={(value) =>
              change({
                ...draft,
                // "all" or a value outside the offered Teams shows every Team.
                teamId: teams.find((team) => team.id === value)?.id ?? null,
              })
            }
            value={draft.teamId ?? ALL_TEAMS}
            aria-label={t("competition.rankings.teamFilter")}
            dense
            teamOptions
            allTeamsValue={ALL_TEAMS}
          >
            <span {...applyStyles(styles.selectValue)}>
              {!draft.teamId ? (
                <>
                  <span {...applyStyles(styles.allTeams)}>
                    {t("competition.rankings.allTeams")}
                  </span>
                  <span {...applyStyles(styles.shortTeam)}>
                    {t("competition.rankings.teamFilter")}
                  </span>
                </>
              ) : (
                teams.find((team) => team.id === draft.teamId)?.name
              )}
            </span>
          </OptionSelect>
        </Field>
      ) : null}
      <Caption
        aria-live="polite"
        as="p"
        className={[styles.filterCount, shown === total && !searchPending && styles.hideCount]}
      >
        {searchPending
          ? t("competition.rankings.names.searchPending")
          : t("competition.rankings.filters.count", {
              shown: integer.format(shown),
              total: integer.format(total),
            })}
      </Caption>
    </div>
  );
}

/** Restriction and failure of the settled roster reads stay visible while others load. */
function NamesNotice({ names, t }: { readonly names: RankingNamesState; readonly t: Translator }) {
  return (
    <>
      {names.restricted === "none" ? null : (
        <Caption as="p">
          {t(
            names.restricted === "all"
              ? "competition.rankings.names.restricted"
              : "competition.rankings.names.partiallyRestricted",
          )}
        </Caption>
      )}
      {names.status === "failed" ? (
        <RetryAlert message={t("competition.rankings.names.error")} retry={names.retry} t={t} />
      ) : null}
    </>
  );
}
