import { type ReactNode, useId, useRef, useState } from "react";
import { Link, useHydrated } from "@tanstack/react-router";
import {
  CaretDownIcon,
  CaretUpIcon,
  CheckCircleIcon,
  CrownSimpleIcon,
} from "@phosphor-icons/react";
import type { GetPublicRankingResponse, PublicRankingKindDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Badge,
  Button,
  Caption,
  EmptyState,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  Score,
  Table,
  TableBody,
  TableCell,
  TableRow,
  typography,
  vis,
} from "@futrob/ui";
import emptyStatsUrl from "@/assets/illustration-my-stats.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  PORTAL_RANKING_KINDS,
  rankingUsesPerMatchRate,
  rankingComparisonLabel,
  type PortalProgress,
  type PortalRef,
} from "./public-portal-model.ts";
import { portalUpdateLabel } from "./public-portal-shared.tsx";
import { PortalDirectoryFilters } from "./public-portal-directory-filters.tsx";
import { PortalRankingsHeader } from "./public-portal-rankings-header.tsx";
import { PortalRankingSummaryStrip } from "./public-portal-rankings-summary.tsx";
import { rankingsStyles } from "./public-portal-rankings.styles.ts";
import { useActivePortalTab } from "./use-active-portal-tab.ts";
import { PortalEmptySection } from "./public-portal-empty-section.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";

type Ranking = GetPublicRankingResponse["ranking"];

const ALL_TEAMS = "";

function RankingKinds({
  current,
  team,
  portalRef,
}: {
  readonly current: PublicRankingKindDto;
  readonly team?: string;
  readonly portalRef: PortalRef;
}) {
  const { t } = useI18n();
  const strip = useActivePortalTab<HTMLElement>(current);
  return (
    <nav
      ref={strip}
      aria-label={t("portal.rankings.kinds")}
      {...applyStyles(rankingsStyles.kindsWrap)}
    >
      <ul {...applyStyles(rankingsStyles.kinds)}>
        {PORTAL_RANKING_KINDS.map((kind) => (
          <li key={kind}>
            <Link
              aria-current={kind === current ? "page" : undefined}
              params={portalRef}
              search={{ kind, team }}
              to="/$organizationSlug/$competitionKey/rankings"
              {...applyStyles(
                typography.label,
                rankingsStyles.kind,
                kind === current && rankingsStyles.kindActive,
              )}
            >
              {t(`competition.rankings.kind.${kind}`)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function PortalRankingView({
  portalRef,
  progress,
  ranking,
  timeZone = "UTC",
  team,
  onTeamChange,
}: {
  readonly timeZone?: string;
  readonly team?: string;
  readonly onTeamChange?: (team: string | undefined) => void;
  readonly portalRef: PortalRef;
  readonly progress?: Pick<PortalProgress, "official" | "total"> | null;
  readonly ranking: Ranking;
}) {
  const { locale, t } = useI18n();
  const headingId = useId();
  const hydrated = useHydrated();
  const [query, setQuery] = useState("");
  const [localTeam, setLocalTeam] = useState(team);
  const teamFilter = onTeamChange ? team : localTeam;
  const changeTeam = onTeamChange ?? setLocalTeam;
  const searchRef = useRef<HTMLInputElement>(null);
  function clearFilters() {
    setQuery("");
    changeTeam(undefined);
    searchRef.current?.focus();
  }

  const integer = getNumberFormat(locale);
  const updated = portalUpdateLabel(ranking.updatedAt, timeZone, locale);
  const empty = ranking.rows.length === 0;

  const teams = [
    ...new Set(
      ranking.rows.map((row) => row.teamName).filter((name): name is string => name !== null),
    ),
  ].sort((left, right) => left.localeCompare(right, locale));

  const activeTeam = teamFilter && teams.includes(teamFilter) ? teamFilter : null;
  const teamRows = activeTeam
    ? ranking.rows.filter((row) => row.teamName === activeTeam)
    : ranking.rows;
  const normalizedQuery = query.trim().toLocaleLowerCase(locale);
  const filteredRows = teamRows.filter((row) => {
    if (normalizedQuery.length > 0) {
      const hay = `${row.playerName} ${row.teamName ?? ""}`.toLocaleLowerCase(locale);
      if (!hay.includes(normalizedQuery)) return false;
    }
    return true;
  });
  const hasFilters = normalizedQuery.length > 0 || !!teamFilter;
  const teamItems = [
    { value: ALL_TEAMS, label: t("competition.rankings.allTeams") },
    ...teams.map((name) => ({ value: name, label: name })),
  ];

  return (
    <section aria-labelledby={headingId} {...applyStyles(rankingsStyles.stack)}>
      <h2 id={headingId} {...applyStyles(vis.srOnly)}>
        {t(`competition.rankings.table.${ranking.kind}`)}
      </h2>

      <RankingKinds team={activeTeam ?? undefined} current={ranking.kind} portalRef={portalRef} />

      <div
        aria-label={t("competition.rankings.meta.label")}
        role="group"
        {...applyStyles(rankingsStyles.meta)}
      >
        <Badge variant="approved">
          <CheckCircleIcon aria-hidden="true" size={14} />
          {t("competition.rankings.officialBadge")}
        </Badge>
        {!empty ? (
          <Caption as="span" className={rankingsStyles.metaStrong}>
            {t(`competition.rankings.criterion.${ranking.kind}`)}
          </Caption>
        ) : null}
        {updated && ranking.updatedAt ? (
          <Caption as="span">
            <time dateTime={ranking.updatedAt}>
              {t("standings.table.updated", { time: updated })}
            </time>
          </Caption>
        ) : null}
      </div>

      {empty ? (
        <PortalEmptySection
          title={t(`portal.rankings.empty.title.${ranking.kind}`)}
          description={t(`portal.rankings.empty.description.${ranking.kind}`)}
          illustration={emptyStatsUrl}
          portalRef={portalRef}
          destination="calendar"
          label={t("portal.viewCalendar")}
          detail={
            progress && progress.total > 0 && progress.official <= progress.total
              ? t("portal.calendar.roundSummary", progress)
              : undefined
          }
        />
      ) : (
        <>
          {teamFilter && !activeTeam ? (
            <Caption as="p" role="status">
              {t("portal.rankings.missingTeam")}
            </Caption>
          ) : null}
          <RankingResults
            key={ranking.kind}
            headingId={headingId}
            ranking={{ ...ranking, rows: teamRows }}
            filtered={!!activeTeam}
            visibleRows={filteredRows}
          >
            <div {...applyStyles(rankingsStyles.toolbar, rankingsStyles.beforeSummary)}>
              <div {...applyStyles(rankingsStyles.search)}>
                <PortalDirectoryFilters
                  label={t("competition.rankings.filters.label")}
                  search={searchRef}
                  searchLabel={t("competition.rankings.search")}
                  query={query}
                  onQueryChange={setQuery}
                  filterLabel={t("competition.rankings.teamFilter")}
                  items={teamItems}
                  value={activeTeam ?? ALL_TEAMS}
                  onValueChange={(value) => changeTeam(value || undefined)}
                />
              </div>
              <div {...applyStyles(rankingsStyles.resultBar)}>
                <span
                  aria-hidden="true"
                  {...applyStyles(typography.heading, rankingsStyles.kindTitle)}
                >
                  {t(`competition.rankings.kind.${ranking.kind}`)}
                </span>
                <Caption aria-live="polite" as="p">
                  {t("competition.rankings.filters.count", {
                    shown: integer.format(filteredRows.length),
                    total: integer.format(ranking.rows.length),
                  })}
                </Caption>
                {hasFilters && hydrated ? (
                  <Button
                    className={rankingsStyles.clear}
                    onClick={clearFilters}
                    type="button"
                    variant="ghost"
                  >
                    {t("competition.rankings.clearFilters")}
                  </Button>
                ) : null}
              </div>
            </div>
          </RankingResults>
        </>
      )}
    </section>
  );
}

// Free text narrows the list without changing the published leader or comparison.
function RankingResults({
  ranking,
  visibleRows,
  filtered,
  headingId,
  children,
}: {
  readonly ranking: Ranking;
  readonly visibleRows: Ranking["rows"];
  readonly filtered: boolean;
  readonly headingId: string;
  readonly children: ReactNode;
}) {
  const { locale, t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const hydrated = useHydrated();
  const detailsId = useId();
  const [first, second] = ranking.rows;
  if (!first) return null;
  const integer = getNumberFormat(locale);
  const valueFormat = getNumberFormat(locale, { maximumFractionDigits: 2 });
  const rateFormat = getNumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const usesRate = rankingUsesPerMatchRate(ranking.kind);
  const label = filtered
    ? t("portal.rankings.teamLeader", { position: first.position })
    : t("competition.rankings.summary.leader");
  const comparison = second
    ? (rankingComparisonLabel(first.value, second, valueFormat, t) ?? second.playerName)
    : t("competition.rankings.summary.leadAlone");
  const Caret = expanded ? CaretUpIcon : CaretDownIcon;
  const toggle = (
    <Button
      variant="ghost"
      type="button"
      disabled={!hydrated}
      aria-controls={expanded ? detailsId : undefined}
      aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}
    >
      {t("portal.rankings.details")} <Caret aria-hidden="true" />
    </Button>
  );
  return (
    <div {...applyStyles(rankingsStyles.stack)}>
      <PortalRankingSummaryStrip
        ranking={ranking}
        label={label}
        inTable={visibleRows[0] === first}
        comparison={comparison}
        toggle={toggle}
        detailsId={expanded ? detailsId : undefined}
      />
      {children}
      {visibleRows.length === 0 ? (
        <EmptyState>
          <EmptyStateCopy>
            <EmptyStateTitle>{t("competition.rankings.noMatches.title")}</EmptyStateTitle>
            <EmptyStateDescription>
              {t("competition.rankings.noMatches.description")}
            </EmptyStateDescription>
          </EmptyStateCopy>
        </EmptyState>
      ) : (
        <Table containerLabelledBy={headingId} dense>
          <PortalRankingsHeader kind={ranking.kind} />
          <TableBody>
            {visibleRows.map((row) => {
              const leader = row === first;
              return (
                <TableRow
                  className={[rankingsStyles.row, leader && rankingsStyles.leaderRow]}
                  key={`${row.position}:${row.playerName}:${row.teamName}`}
                >
                  <TableCell className={rankingsStyles.positionCell}>
                    {leader ? (
                      <span
                        aria-hidden="true"
                        {...applyStyles(
                          rankingsStyles.leaderBar,
                          row.position !== 1 && rankingsStyles.desktopOnly,
                        )}
                      />
                    ) : null}
                    <div {...applyStyles(rankingsStyles.position)}>
                      <Score as="span" size="table">
                        {integer.format(row.position)}
                      </Score>
                      {leader ? (
                        <span
                          role="img"
                          aria-label={label}
                          title={label}
                          {...applyStyles(rankingsStyles.crown)}
                        >
                          <CrownSimpleIcon weight="fill" size={18} aria-hidden="true" />
                        </span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div {...applyStyles(rankingsStyles.player)}>
                      <div {...applyStyles(rankingsStyles.identity)}>
                        <span
                          {...applyStyles(
                            rankingsStyles.playerName,
                            leader && rankingsStyles.firstPlayer,
                          )}
                        >
                          {row.playerName}
                        </span>
                        <Caption
                          as="span"
                          className={[rankingsStyles.wrap, rankingsStyles.mobileOnly]}
                        >
                          {row.teamName ?? "—"}
                        </Caption>
                        {leader ? (
                          <Caption as="span" className={rankingsStyles.comparison}>
                            {comparison}
                          </Caption>
                        ) : null}
                      </div>
                      {leader ? (
                        <div {...applyStyles(rankingsStyles.desktopOnly)}>{toggle}</div>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className={rankingsStyles.teamColumn}>{row.teamName ?? "—"}</TableCell>
                  <TableCell align="end">{integer.format(row.matchesPlayed)}</TableCell>
                  {usesRate ? (
                    <TableCell align="end" className={rankingsStyles.wideOnly}>
                      {row.matchesPlayed > 0
                        ? rateFormat.format(row.value / row.matchesPlayed)
                        : "—"}
                    </TableCell>
                  ) : null}
                  <TableCell
                    align="end"
                    className={[
                      rankingsStyles.metricCell,
                      leader && rankingsStyles.firstMetric,
                      row.position === 1 && rankingsStyles.metricLeader,
                    ]}
                  >
                    {valueFormat.format(row.value)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
