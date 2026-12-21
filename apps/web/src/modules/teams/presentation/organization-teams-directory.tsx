"use client";
import { useId } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRightIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  CaretUpIcon,
  ClockCountdownIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import { applyStyles, Skeleton, typography } from "@futrob/ui";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { TEAM_PERMISSION } from "@futrob/teams";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { competitionCoverSrc } from "@/modules/competitions/presentation/competition-cover-assets.ts";
import { useCapabilities } from "@/shared/presentation/permissions/index.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import {
  formatTeamCreatedAt,
  type TeamParticipation,
  type TeamGroup,
  type DirectoryTeam,
} from "./organization-teams-model.ts";
import { pageStyles as styles } from "./organization-teams.styles.ts";

const DESTINATION_PARTICIPANTS = {
  readParticipants: COMPETITION_PERMISSION.participantsRead,
} as const;
const DESTINATION_ROSTER = { readRoster: TEAM_PERMISSION.rosterRead } as const;

type DirectoryProps = {
  readonly organizationId: string;
  readonly groups: readonly {
    readonly group: TeamGroup;
    readonly items: readonly DirectoryTeam[];
  }[];
  readonly pendingEntries: number | null;
  readonly loading: boolean;
  readonly expanded?: string;
  readonly collapsed: readonly TeamGroup[];
  readonly onToggle: (group: TeamGroup) => void;
  readonly onExpand: (teamId?: string) => void;
};

export function OrganizationTeamsDirectory({
  organizationId,
  groups,
  pendingEntries,
  loading,
  expanded,
  collapsed,
  onToggle,
  onExpand,
}: DirectoryProps) {
  const { t } = useI18n();
  const prefix = useId();
  return (
    <div {...applyStyles(styles.groups)}>
      {groups.map(({ group, items }) => {
        const open = !collapsed.includes(group);
        const title = t(`org.teams.group.${group}`);
        const id = prefix + group;
        const Chevron = open ? CaretUpIcon : CaretDownIcon;
        return (
          <section key={group} aria-labelledby={id}>
            <h2 {...applyStyles(styles.groupTitle)}>
              <button
                id={id}
                type="button"
                aria-expanded={open}
                aria-controls={open ? id + "-list" : undefined}
                onClick={() => onToggle(group)}
                {...applyStyles(typography.title, styles.toggle, !open && styles.muted)}
              >
                {title}
                <span
                  {...applyStyles(
                    typography.caption,
                    styles.count,
                    group === "pending" && styles.pendingCount,
                  )}
                >
                  {items.length}
                </span>
                {group === "pending" && pendingEntries !== null ? (
                  <span {...applyStyles(typography.caption, styles.queue)}>
                    <ClockCountdownIcon size={16} aria-hidden {...applyStyles(styles.clock)} />
                    {t("org.teams.entriesCount", { count: pendingEntries })}
                  </span>
                ) : null}
                <Chevron
                  aria-hidden
                  size={16}
                  {...applyStyles(
                    styles.chevron,
                    group === "pending" && pendingEntries !== null && styles.queueChevron,
                  )}
                />
              </button>
            </h2>
            {open ? (
              <ul id={id + "-list"} aria-label={title} {...applyStyles(styles.list)}>
                {items.map((item) => (
                  <TeamRow
                    key={item.team.id}
                    organizationId={organizationId}
                    item={item}
                    loading={loading}
                    open={expanded === item.team.id}
                    onExpand={onExpand}
                  />
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function EntryBadge({
  status,
  label,
}: {
  readonly status: TeamParticipation["status"];
  readonly label?: string;
}) {
  return (
    <StatusBadge
      domain="entry"
      status={status}
      label={label}
      appearance="inline"
      className={styles.badge}
    />
  );
}

function TeamRow({
  organizationId,
  item,
  loading,
  open,
  onExpand,
}: Pick<DirectoryProps, "organizationId" | "onExpand" | "loading"> & {
  readonly item: DirectoryTeam;
  readonly open: boolean;
}) {
  const { t, locale } = useI18n();
  const { team, entries, summary } = item;
  const first = entries[0];
  const expanded = !!first && open;
  const Chevron = expanded ? CaretUpIcon : CaretDownIcon;
  const id = useId();
  const date = t("org.teams.created", { date: formatTeamCreatedAt(team.createdAt, locale) });
  const content = (
    <>
      <WorkspaceClubCrest name={team.name} imageUrl={null} className={styles.crest} />
      <span {...applyStyles(styles.identity)}>
        <span {...applyStyles(typography.body, styles.name)}>{team.name}</span>
        <span {...applyStyles(typography.caption, styles.subtitle)}>
          {first ? (
            <>
              <span {...applyStyles(styles.truncate)}>{first.competitionName}</span>
              {entries.length > 1 ? (
                <span {...applyStyles(styles.count)}>+{entries.length - 1}</span>
              ) : null}
            </>
          ) : loading ? (
            <Skeleton {...applyStyles(styles.loadingText)} />
          ) : summary.kind === "none" ? (
            t("org.teams.noCompetitions")
          ) : (
            t("org.teams.competitionsUnavailable")
          )}
        </span>
      </span>
      <span {...applyStyles(typography.caption, styles.date, !first && styles.showDate)}>
        <CalendarBlankIcon aria-hidden size={15} />
        {date}
      </span>
      {"count" in summary ? (
        <span {...applyStyles(styles.status)}>
          <EntryBadge
            status={summary.kind}
            label={t(`org.teams.status.${summary.kind}`, { count: summary.count })}
          />
        </span>
      ) : null}
      {first ? <Chevron aria-hidden size={16} {...applyStyles(styles.rowArrow)} /> : null}
    </>
  );
  return (
    <li {...applyStyles(styles.team, expanded && styles.opened)}>
      {first ? (
        <button
          type="button"
          onClick={() => onExpand(expanded ? undefined : team.id)}
          aria-expanded={expanded}
          aria-controls={expanded ? id : undefined}
          {...applyStyles(styles.row, styles.action)}
        >
          {content}
        </button>
      ) : (
        <div {...applyStyles(styles.row)}>{content}</div>
      )}
      {expanded ? (
        <div id={id} {...applyStyles(styles.detail)}>
          <div {...applyStyles(typography.caption, styles.detailHeading)}>
            {t("org.teams.entries")}
            <span {...applyStyles(styles.mobileDate)}> · {date}</span>
          </div>
          <ul aria-label={t("org.teams.entries")} {...applyStyles(styles.list)}>
            {entries.map((entry) => (
              <li key={entry.competitionId} {...applyStyles(styles.entry)}>
                <CompetitionEntry
                  entry={entry}
                  organizationId={organizationId}
                  teamId={team.id}
                  teamName={team.name}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}

function CompetitionEntry({
  entry,
  organizationId,
  teamId,
  teamName,
}: {
  readonly entry: TeamParticipation;
  readonly organizationId: string;
  readonly teamId: string;
  readonly teamName: string;
}) {
  const { t } = useI18n();
  // The destination lists participants (competition scope) and reads one roster (team scope);
  // each is resolved in its own scope because a narrower grant or deny overrides the organization's.
  const participants = useCapabilities(
    { organizationId, competitionId: entry.competitionId },
    DESTINATION_PARTICIPANTS,
  );
  const canReadParticipants =
    !participants.loading && !participants.unavailable && participants.readParticipants;
  const roster = useCapabilities(
    { organizationId, competitionId: entry.competitionId, teamId },
    DESTINATION_ROSTER,
    { enabled: canReadParticipants },
  );
  const linked = canReadParticipants && !roster.loading && !roster.unavailable && roster.readRoster;
  const statusLabel = t(`org.teams.entry.${entry.status}`);
  const content = (
    <>
      {entry.cover ? (
        <img
          alt=""
          data-outline="none"
          src={competitionCoverSrc(entry.cover)}
          {...applyStyles(styles.cup)}
        />
      ) : (
        <TrophyIcon aria-hidden size={18} />
      )}
      <span {...applyStyles(styles.competitionName)}>{entry.competitionName}</span>
      <EntryBadge status={entry.status} />
      {linked ? <ArrowUpRightIcon aria-hidden size={16} {...applyStyles(styles.arrow)} /> : null}
    </>
  );
  if (!linked) return <div {...applyStyles(styles.competition)}>{content}</div>;
  return (
    <Link
      aria-label={t("org.teams.link", {
        competition: entry.competitionName,
        status: statusLabel,
        team: teamName,
      })}
      params={{ orgId: organizationId, competitionId: entry.competitionId }}
      search={{ teamId }}
      to="/orgs/$orgId/competitions/$competitionId/teams"
      {...applyStyles(typography.body, styles.competition, styles.link)}
    >
      {content}
    </Link>
  );
}
