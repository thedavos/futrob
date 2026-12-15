import { useId, useRef, useState } from "react";
import { Link, useHydrated } from "@tanstack/react-router";
import { CalendarBlankIcon, CaretRightIcon } from "@phosphor-icons/react";
import type {
  GetPublicStandingsResponse,
  GetPublicTeamsResponse,
  PublicCompetitionDto,
  PublicTeamStandingDto,
} from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Caption,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  Heading,
  Text,
  TextLink,
  typography,
} from "@futrob/ui";
import squadUrl from "@/assets/illustration-squad.webp";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { publicStandingsTables, type PortalRef } from "./public-portal-model.ts";
import {
  PortalDirectoryFilters,
  PortalDirectoryToolbar,
  portalSearchName,
} from "./public-portal-directory-filters.tsx";
import {
  focusReturningTeam,
  PortalTeamIdentity,
  type PortalDirectorySource,
  type PortalDirectoryTarget,
} from "./public-portal-team-identity.tsx";
import { PortalEmptySection } from "./public-portal-empty-section.tsx";
import { portalAction } from "./public-portal-action.styles.ts";
import { StandingLabel, StandingPoints, StandingRecord } from "./public-portal-team-standing.tsx";
import { teamsStyles as styles } from "./public-portal-teams.styles.ts";

type Team = GetPublicTeamsResponse["teams"][number];
type Standings = GetPublicStandingsResponse["standings"];

// Both reads can omit references on older responses. Never join conflicting references by name.
function directoryStandings(teams: readonly Team[], standings: Standings | null) {
  const byRef = new Map(teams.filter((team) => team.ref).map((team) => [team.ref, team]));
  const byName = new Map<string, Team | null>();
  for (const team of teams) byName.set(team.name, byName.has(team.name) ? null : team);
  const positions = new Map<Team, PublicTeamStandingDto[]>();
  const groups = new Set<string>();
  for (const { stageKind, groupLabel, rows } of standings ? publicStandingsTables(standings) : []) {
    for (const row of rows) {
      const team = (row.teamRef && byRef.get(row.teamRef)) || byName.get(row.teamName);
      if (!team || (team.ref && row.teamRef && row.teamRef !== team.ref)) continue;
      if (groupLabel) groups.add(groupLabel);
      const entries = positions.get(team) ?? [];
      entries.push({ stageKind, groupLabel, row });
      positions.set(team, entries);
    }
  }
  return { positions, groups };
}

export function PortalTeamsView({
  competition,
  entryKey,
  returnTo,
  portalRef,
  standings = null,
  teams,
}: {
  readonly competition?: Pick<PublicCompetitionDto, "format" | "status">;
  readonly portalRef?: PortalRef;
  readonly standings?: Standings | null;
  readonly entryKey?: string;
  readonly returnTo?: PortalDirectoryTarget;
  readonly teams: GetPublicTeamsResponse["teams"];
}) {
  const { locale, t } = useI18n();
  const headingId = useId();
  const search = useRef<HTMLInputElement>(null);
  const hydrated = useHydrated();
  const [filters, setFilters] = useState<{ query: string; group: string; teamRef?: string }>(() =>
    hydrated && returnTo ? returnTo : { query: "", group: "" },
  );

  if (teams.length === 0) {
    return (
      <PortalEmptySection
        title={t("portal.teams.empty.title")}
        description={
          competition?.status === "finished" ? undefined : t("portal.teams.empty.description")
        }
        illustration={squadUrl}
        portalRef={portalRef}
        destination="rules"
        label={t("portal.section.rules")}
        detail={competition ? t(`competitionRules.format.${competition.format}`) : undefined}
      />
    );
  }

  const { positions, groups } = directoryStandings(teams, standings);
  const canFilter = teams.length > 3 || groups.size > 1;
  const query = canFilter ? filters.query : "";
  const activeGroup = groups.size > 1 && groups.has(filters.group) ? filters.group : "";
  const directory = { query, group: activeGroup, entryKey };
  const normalizedQuery = portalSearchName(query, locale);
  const filtered = teams.filter(
    (team) =>
      (!activeGroup || positions.get(team)?.some(({ groupLabel }) => groupLabel === activeGroup)) &&
      (!normalizedQuery || portalSearchName(team.name, locale).includes(normalizedQuery)),
  );
  const groupItems = [
    { value: "", label: t("portal.teams.allGroups") },
    ...Array.from(groups, (label) => ({
      value: label,
      label: t("standings.group.title", { label }),
    })),
  ];
  function clearFilters() {
    setFilters({ query: "", group: "" });
    search.current?.focus();
  }

  return (
    <section aria-labelledby={headingId} {...applyStyles(styles.section)}>
      <PortalDirectoryToolbar
        compact={groups.size <= 1}
        onClear={filtered.length > 0 && (activeGroup || normalizedQuery) ? clearFilters : undefined}
        heading={
          <Heading as="h2" id={headingId} aria-live="polite">
            {t("portal.header.teams", { count: filtered.length })}
          </Heading>
        }
      >
        {canFilter ? (
          <PortalDirectoryFilters
            search={search}
            searchLabel={t("portal.teams.search")}
            query={query}
            onQueryChange={(value) => setFilters({ query: value, group: activeGroup })}
            filterLabel={t("portal.teams.group")}
            items={groupItems}
            value={activeGroup}
            onValueChange={(value) => setFilters({ query, group: value })}
          />
        ) : null}
      </PortalDirectoryToolbar>
      {standings === null ? (
        <Caption as="p" role="status">
          {t("portal.teams.standingsUnavailable")}
        </Caption>
      ) : null}
      {filtered.length === 0 ? (
        <EmptyState>
          <EmptyStateCopy>
            <EmptyStateTitle>{t("portal.teams.filteredEmpty.title")}</EmptyStateTitle>
            <EmptyStateDescription>
              {t("portal.directory.filteredEmpty.description")}
            </EmptyStateDescription>
          </EmptyStateCopy>
          <EmptyStateActions>
            <Button onClick={clearFilters} type="button" variant="outline">
              {t("competition.rankings.clearFilters")}
            </Button>
          </EmptyStateActions>
        </EmptyState>
      ) : (
        <ul {...applyStyles(styles.list)}>
          {filtered.map((team) => (
            <DirectoryTeam
              key={team.ref ?? team.name}
              team={team}
              directory={directory}
              isTarget={!!team.ref && filters.teamRef === team.ref}
              portalRef={portalRef}
              entries={positions.get(team)}
              standingsAvailable={standings !== null}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function DirectoryTeam({
  team,
  directory,
  isTarget,
  portalRef,
  entries = [],
  standingsAvailable,
}: {
  readonly team: Team;
  readonly directory: PortalDirectorySource;
  readonly isTarget: boolean;
  readonly portalRef?: PortalRef;
  readonly entries?: readonly PublicTeamStandingDto[];
  readonly standingsAvailable: boolean;
}) {
  const { t } = useI18n();
  const [first, ...additional] = entries;
  const matches = t("portal.team.calendar", { team: team.name });
  return (
    <li
      ref={isTarget ? focusReturningTeam : undefined}
      tabIndex={isTarget ? -1 : undefined}
      {...applyStyles(styles.team, isTarget && styles.returnTeam)}
    >
      <div {...applyStyles(styles.row)}>
        <PortalTeamIdentity
          directory={directory}
          className={styles.identity}
          portalRef={portalRef}
          teamRef={team.ref}
        >
          <ClubCrestAvatar className={styles.crest} imageUrl={null} name={team.name} />
          <div {...applyStyles(styles.copy)}>
            <div {...applyStyles(styles.name)}>
              <Text className={styles.teamName} weight="semibold">
                {team.name}
              </Text>
              {portalRef && team.ref ? (
                <CaretRightIcon aria-hidden="true" size={14} {...applyStyles(styles.caret)} />
              ) : null}
            </div>
            {first ? (
              <StandingLabel standing={first} inHeader />
            ) : standingsAvailable ? (
              <Caption as="span">{t("portal.teams.unranked")}</Caption>
            ) : null}
          </div>
        </PortalTeamIdentity>
        {first ? <DirectoryStats standing={first} /> : null}
        {portalRef ? (
          <TextLink
            aria-label={matches}
            title={matches}
            className={[portalAction.action, styles.calendarLink]}
            render={
              <Link
                params={portalRef}
                search={{ team: team.name }}
                to="/$organizationSlug/$competitionKey/calendar"
              />
            }
            text="caption"
          >
            <span {...applyStyles(typography.label, portalAction.label, styles.calendarLabel)}>
              <CalendarBlankIcon aria-hidden="true" size={17} />
              <span {...applyStyles(styles.calendarText)}>{t("portal.teams.viewCalendar")}</span>
            </span>
          </TextLink>
        ) : null}
      </div>
      {additional.map((standing, index) => (
        <div key={index} {...applyStyles(styles.row, styles.additional)}>
          <div {...applyStyles(styles.inset)}>
            <StandingLabel standing={standing} inHeader />
          </div>
          <DirectoryStats standing={standing} />
        </div>
      ))}
    </li>
  );
}

function DirectoryStats({ standing }: { readonly standing: PublicTeamStandingDto }) {
  return (
    <>
      <div {...applyStyles(styles.points)}>
        <StandingPoints standing={standing} size="directory" />
      </div>
      <div {...applyStyles(styles.record)}>
        <StandingRecord standing={standing} />
      </div>
    </>
  );
}
