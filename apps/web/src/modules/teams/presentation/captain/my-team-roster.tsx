import { FilterSearch } from "@/shared/presentation/filters/filter-search.tsx";
import { useRef, useState, type ReactNode } from "react";
import { compareByTime } from "@futrob/shared-kernel";
import {
  applyStyles,
  Button,
  Caption,
  EmptyState,
  EmptyStateTitle,
  Heading,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  typography,
} from "@futrob/ui";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CrownSimpleIcon,
  DesktopIcon,
  GameControllerIcon,
  LockSimpleIcon,
  LockSimpleOpenIcon,
  MedalIcon,
  UserIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import stadium from "@/assets/landing-stadium.webp";
import stadiumSmall from "@/assets/landing-stadium-small.webp";
import { eaPlatformLabel } from "@/modules/game-data/presentation/ea-club-search-meta.ts";
import { TeamShield } from "@/shared/presentation/competition-team-shield.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { normalizeSearchText } from "@/shared/presentation/shell/command-palette-model.ts";
import { ExternalClubDialog, RosterRoleEditor } from "../competition-team-actions.tsx";
import { platformLabel } from "../platform-label.ts";
import { RosterPlayerCell } from "../roster-player-cell.tsx";
import { useRoleLabels } from "../roster-role-labels.ts";
import { CaptainEntryClosedAlert } from "./captain-entry-closed-alert.tsx";
import type { LoadedRosterProps } from "./captain-roster-page-view.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { RosterSummary } from "./roster-summary.tsx";
import { RosterCapacity } from "./roster-capacity.tsx";
import { styles } from "./my-team-roster.styles.ts";

function RosterClub({
  detail,
  writable,
  capabilities,
  onConnectClub,
  onSearchClubs,
  page,
}: LoadedRosterProps) {
  const { t } = useI18n();
  const club = detail.externalClub;
  const compact = page !== "competitionPlayer.team";
  return (
    <div {...applyStyles(!compact && styles.fact, styles.club)}>
      <div {...applyStyles(styles.copy, compact && styles.clubCopy)}>
        <Caption as="span" className={[styles.line, compact && styles.clubLabel]}>
          <GameControllerIcon aria-hidden="true" size={16} />
          {t("captain.stats.club")}
        </Caption>
        <div {...applyStyles(compact ? styles.clubData : styles.copy)}>
          <strong {...applyStyles(compact ? typography.body : styles.value, styles.emphasis)}>
            {club?.externalClubName ?? t("captain.stats.noClub")}
          </strong>
          <Caption as="span">
            {club ? eaPlatformLabel(club.platform) : t("captain.stats.noClubHint")}
          </Caption>
        </div>
      </div>
      {writable && capabilities.manageExternalClub && (
        <ExternalClubDialog
          iconOnly
          variant="ghost"
          triggerLabel={club ? t("captain.team.changeClub") : t("roster.club.trigger")}
          onConnectClub={onConnectClub}
          onSearchClubs={onSearchClubs}
        />
      )}
    </div>
  );
}

function TeamCover(props: LoadedRosterProps) {
  const { detail, membershipId } = props;
  const { t } = useI18n();
  const labels = useRoleLabels();
  const { team, roster, members } = detail;
  const current = members.find(({ membership }) => membership.id === membershipId);
  const open = roster.state === "open";
  const Lock = open ? LockSimpleOpenIcon : LockSimpleIcon;
  return (
    <section aria-label={team.name} {...applyStyles(styles.cover)}>
      <div {...applyStyles(styles.photo)}>
        <img
          alt=""
          data-outline="none"
          src={stadium}
          srcSet={`${stadiumSmall} 768w, ${stadium} 1536w`}
          sizes="(max-width: 64rem) 100vw, 80vw"
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
          {...applyStyles(styles.stadium)}
        />
        <div {...applyStyles(styles.identity)}>
          <span {...applyStyles(styles.shield)}>
            <TeamShield name={team.name} />
          </span>
          <div {...applyStyles(styles.copy)}>
            <Heading as="h2" className={styles.name}>
              {team.name}
            </Heading>
          </div>
        </div>
        <span {...applyStyles(typography.caption, styles.line, styles.state, open && styles.open)}>
          <Lock size={16} aria-hidden="true" />
          {t(open ? "captain.team.open" : "captain.team.closed")}
        </span>
      </div>
      <div {...applyStyles(styles.stats, !current && styles.noRole)}>
        <div {...applyStyles(styles.teamCapacity)}>
          <RosterCapacity used={roster.memberCount} max={roster.maxSize} />
        </div>
        {current && (
          <div {...applyStyles(styles.fact, styles.roleFact)}>
            <Caption as="span" className={styles.line}>
              <UserIcon aria-hidden="true" size={15} />
              {t("captain.team.role")}
            </Caption>
            <strong {...applyStyles(styles.value)}>{labels[current.membership.role]}</strong>
          </div>
        )}
        {props.manualResults ? null : <RosterClub {...props} />}
      </div>
    </section>
  );
}

const filters = ["all", "captains", "players"] as const;

export function MyTeamRoster(props: LoadedRosterProps & { readonly toggle: ReactNode }) {
  const { detail, capabilities, membershipId, onChangeRole, busy, writable, toggle, footer } =
    props;
  const { t, locale } = useI18n();
  const management = props.page !== "competitionPlayer.team";
  const labels = useRoleLabels();
  const [descending, setDescending] = useState(false);
  const SortIcon = descending ? ArrowDownIcon : ArrowUpIcon;
  const dateFormat = getDateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const captain = detail.members.find(({ membership }) => membership.role === "captain");
  const players = detail.members.filter(({ membership }) => membership.role === "player").length;
  const counts = { all: detail.members.length, captains: detail.members.length - players, players };
  const [filter, setFilter] = useState<(typeof filters)[number]>("all");
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const search = normalizeSearchText(query);
  const members = detail.members.filter(({ membership, presentation }) => {
    const player = membership.role === "player";
    return (
      (filter === "all" || (filter === "players" ? player : !player)) &&
      normalizeSearchText(presentation.displayName).includes(search)
    );
  });
  if (management)
    members.sort(
      compareByTime(
        ({ membership }) => new Date(membership.createdAt),
        descending ? "desc" : "asc",
      ),
    );
  const alone =
    detail.members.length === 1 &&
    capabilities.manageInvitations &&
    writable &&
    detail.roster.state === "open" &&
    detail.roster.maxSize > 1;
  return (
    <>
      {!writable && <CaptainEntryClosedAlert />}
      {management ? (
        <RosterSummary
          detail={detail}
          club={props.manualResults ? undefined : <RosterClub {...props} />}
        />
      ) : (
        <TeamCover {...props} />
      )}
      <section aria-label={t("captain.roster.players")} {...applyStyles(styles.roster)}>
        <div {...applyStyles(styles.toolbar)}>
          <div role="group" aria-label={t("captain.team.filter")} {...applyStyles(styles.filters)}>
            {filters.map((option) => (
              <Button
                key={option}
                variant="ghost"
                aria-pressed={filter === option}
                aria-label={t(
                  option === "players" ? "captain.roster.players" : `captain.team.${option}`,
                )}
                className={[styles.filter, filter === option && styles.active]}
                onClick={() => setFilter(option)}
              >
                {t(option === "players" ? "captain.roster.players" : `captain.team.${option}`)}
                {management && <span {...applyStyles(styles.count)}>{counts[option]}</span>}
              </Button>
            ))}
          </div>
          <div {...applyStyles(styles.search)}>
            <FilterSearch
              maxLength={120}
              label={t("captain.team.search")}
              value={query}
              inputRef={input}
              onValueChange={setQuery}
            />
          </div>
          {toggle}
        </div>
        {members.length ? (
          <Table dense className={styles.table} aria-label={t("captain.roster.players")}>
            <TableHeader className={styles.desktop}>
              <TableRow>
                <TableHead
                  className={[
                    styles.head,
                    management ? styles.managementPlayerHead : styles.playerHead,
                  ]}
                >
                  {t("captain.roster.column.player")}
                </TableHead>
                <TableHead className={[styles.head, management && styles.managementRoleHead]}>
                  {t("captain.roster.column.role")}
                </TableHead>
                <TableHead className={styles.head}>{t("captain.roster.column.platform")}</TableHead>
                {management && (
                  <TableHead
                    className={[styles.head, styles.dateHead]}
                    aria-sort={descending ? "descending" : "ascending"}
                  >
                    <Button
                      variant="ghost"
                      className={styles.sort}
                      onClick={() => setDescending(!descending)}
                    >
                      {t("captain.roster.column.joined")} <SortIcon aria-hidden="true" />
                    </Button>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map(({ membership, presentation }) => {
                const mine = membership.id === membershipId;
                const { displayName, avatarUrl, gameAccount } = presentation;
                const platform = gameAccount
                  ? platformLabel(gameAccount.platform)
                  : t("captain.roster.platform.missing");
                const PlatformIcon =
                  gameAccount?.platform === "pc" ? DesktopIcon : GameControllerIcon;
                const RoleIcon =
                  membership.role === "captain"
                    ? CrownSimpleIcon
                    : membership.role === "vice_captain"
                      ? MedalIcon
                      : management
                        ? UserIcon
                        : null;
                const roleIcon = RoleIcon && (
                  <RoleIcon
                    size={16}
                    aria-hidden="true"
                    {...applyStyles(
                      styles.roleIcon,
                      membership.role === "captain" ? styles.primary : styles.muted,
                    )}
                  />
                );
                return (
                  <TableRow key={membership.id} className={mine ? styles.mine : undefined}>
                    <TableCell className={[styles.cell, management && styles.tightCell]}>
                      <RosterPlayerCell
                        displayName={displayName}
                        avatarUrl={avatarUrl}
                        highlightLabel={mine ? t("captain.team.you") : undefined}
                        secondary={
                          <Caption as="span" className={styles.mobile}>
                            {platform}
                          </Caption>
                        }
                      />
                    </TableCell>
                    <TableCell
                      className={[
                        styles.cell,
                        management && styles.tightCell,
                        styles.roleCell,
                        management && styles.manageRoleCell,
                      ]}
                    >
                      {capabilities.manageRoles ? (
                        <RosterRoleEditor
                          compact
                          icon={management ? roleIcon : undefined}
                          transferWarning={
                            captain && captain.membership.id !== membership.id
                              ? captain.membership.id === membershipId
                                ? t("roster.role.transferSelf")
                                : t("roster.role.transferOther", {
                                    name: captain.presentation.displayName,
                                  })
                              : undefined
                          }
                          busy={busy || !writable}
                          displayName={displayName}
                          membershipId={membership.id}
                          onChangeRole={onChangeRole}
                          role={membership.role}
                        />
                      ) : (
                        <span {...applyStyles(styles.line, styles.role)}>
                          {roleIcon}
                          {labels[membership.role]}
                        </span>
                      )}
                    </TableCell>
                    <TableCell
                      className={[styles.desktop, styles.cell, management && styles.tightCell]}
                    >
                      <span {...applyStyles(styles.line, styles.muted)}>
                        {gameAccount && <PlatformIcon size={16} aria-hidden="true" />}
                        {platform}
                      </span>
                    </TableCell>
                    {management && (
                      <TableCell
                        className={[styles.desktop, styles.cell, styles.tightCell, styles.muted]}
                      >
                        <time dateTime={membership.createdAt}>
                          {dateFormat.format(new Date(membership.createdAt))}
                        </time>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <EmptyState visual={detail.members.length ? "filtered" : UsersThreeIcon}>
            <div role="status">
              <EmptyStateTitle>
                {t(detail.members.length ? "captain.team.noMatches" : "captain.team.empty")}
              </EmptyStateTitle>
            </div>
            {detail.members.length > 0 && (
              <Button
                dense
                variant="outline"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                  input.current?.focus();
                }}
              >
                {t("filters.clear")}
              </Button>
            )}
          </EmptyState>
        )}
        {alone && members.length > 0 && (
          <Caption>
            <strong>{t("captain.roster.alone.title")}</strong>.{" "}
            {t("captain.roster.alone.description")}
          </Caption>
        )}
      </section>
      {footer}
    </>
  );
}
