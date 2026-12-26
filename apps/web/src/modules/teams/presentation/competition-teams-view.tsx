"use client";

import { useState } from "react";
import type {
  CompetitionTeamManagementDetailResponse,
  CompetitionTeamManagementSummaryDto,
  ExternalClubDto,
  RosterMembershipRoleDto,
} from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  applyStyles,
  Button,
  Caption,
  PageHeaderTitle,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { ArrowLeftIcon, LockIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { LoadingStatus } from "@/shared/presentation/loading-status.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  SupportErrorAlert,
  type SupportError,
} from "@/shared/presentation/support-error-alert.tsx";

import {
  summarizeCompetitionTeams,
  type CompetitionTeamsFilter,
} from "./competition-teams-model.ts";
import { TeamDetail } from "./competition-teams-view-detail.tsx";
import { TeamList } from "./competition-teams-view-list.tsx";

const styles = stylex.create({
  main: {
    containerType: "inline-size",
    display: "flex",
    width: "100%",
    minWidth: 0,
    flexDirection: "column",
    gap: "1rem",
    color: colors.foreground,
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    flexWrap: "wrap",
  },
  players: {
    display: "flex",
    alignItems: "center",
    gap: "0.375rem",
    color: colors.mutedForeground,
  },
  icon: { color: colors.primary },
  back: { alignSelf: "flex-start", color: colors.primary },
  alerts: {
    display: "grid",
    gap: "0.75rem",
  },
  content: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    flexDirection: "column",
    gap: "1rem",
  },
});

export type TeamConsoleCapabilities = {
  readonly manageRoster: boolean;
  readonly manageRoles: boolean;
  readonly manageInvitations: boolean;
  readonly manageExternalClub: boolean;
  readonly manageEntries: boolean;
  readonly unavailable: boolean;
};

export type CompetitionTeamsViewProps = {
  readonly items: readonly CompetitionTeamManagementSummaryDto[];
  readonly detail: CompetitionTeamManagementDetailResponse | null;
  readonly selectedTeamId: string | null;
  readonly loadingList?: boolean;
  readonly loadingDetail?: boolean;
  readonly hasMoreTeams?: boolean;
  readonly hasLoadedMoreTeams?: boolean;
  readonly loadMoreFailed?: boolean;
  readonly loadingMoreTeams?: boolean;
  readonly busy?: boolean;
  readonly error?: SupportError | null;
  readonly capabilities: TeamConsoleCapabilities;
  /** The competition types its results in, so EA clubs are neither shown nor asked for. */
  readonly manualResults?: boolean;
  readonly invitationUrl?: string | null;
  readonly onSelectTeam: (teamId: string | null) => void;
  readonly onLoadMoreTeams?: () => Promise<void>;
  readonly onChangeRole: (membershipId: string, role: RosterMembershipRoleDto) => Promise<void>;
  readonly onSetRosterOpen: (open: boolean) => Promise<void>;
  readonly onCreateInvitation: (input: {
    readonly role: RosterMembershipRoleDto;
    readonly redeemPolicy: "single" | "multi";
    readonly inviteeIdentifier: string | null;
    readonly message: string | null;
  }) => Promise<void>;
  readonly onSearchClubs: (
    query: string,
    options?: { readonly signal?: AbortSignal },
  ) => Promise<readonly ExternalClubDto[]>;
  readonly onConnectClub: (club: ExternalClubDto) => Promise<void>;
  readonly onDecideEntry: (decision: "approve" | "reject") => Promise<void>;
};

export function CompetitionTeamsView(props: CompetitionTeamsViewProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<CompetitionTeamsFilter>("all");
  const summary = summarizeCompetitionTeams(props.items, props.manualResults);
  const selected = Boolean(props.selectedTeamId);
  const loadingStatus = selected
    ? props.loadingDetail
      ? t("competition.teams.detail.loading")
      : ""
    : props.loadingList
      ? t("competition.teams.list.loading")
      : "";
  const showCounts = !props.loadingList && summary.loaded > 0;
  const back = applyStyles(styles.back);
  return (
    <main {...applyStyles(styles.main)}>
      <header {...applyStyles(styles.header)}>
        <div>
          <PageHeaderTitle>{t("competition.teams.title")}</PageHeaderTitle>
          {showCounts ? (
            <Caption as="p">
              {summary.approved === 1
                ? t("competition.teams.registeredOne")
                : t("competition.teams.registered", { count: summary.approved })}
            </Caption>
          ) : null}
        </div>
        {showCounts ? (
          <Caption className={styles.players}>
            <UsersThreeIcon aria-hidden="true" size={16} {...applyStyles(styles.icon)} />
            {summary.players === 1
              ? t("competition.teams.playerOne")
              : t("competition.teams.players", { count: summary.players })}
          </Caption>
        ) : null}
      </header>
      <LoadingStatus message={loadingStatus} />
      {props.hasMoreTeams ? (
        <Caption>{t("competition.teams.kpi.partialScope", { count: summary.loaded })}</Caption>
      ) : null}

      {props.error || props.capabilities.unavailable ? (
        <div {...applyStyles(styles.alerts)}>
          {props.error ? <SupportErrorAlert error={props.error} /> : null}
          {props.capabilities.unavailable ? (
            <Alert variant="warning" icon={LockIcon}>
              <AlertTitle>{t("competition.teams.permissions.title")}</AlertTitle>
              <AlertDescription>{t("competition.teams.permissions.description")}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      ) : null}

      <div {...applyStyles(styles.content)}>
        {selected ? (
          <>
            <Button
              className={back.className}
              style={back.style}
              dense
              variant="ghost"
              onClick={() => props.onSelectTeam(null)}
            >
              <ArrowLeftIcon aria-hidden="true" data-icon="inline-start" />
              {t("competition.teams.detail.back")}
            </Button>
            <TeamDetail key={props.selectedTeamId} {...props} />
          </>
        ) : props.error && !props.items.length && !props.loadingList ? null : (
          <TeamList
            {...props}
            filter={filter}
            onFilterChange={setFilter}
            onQueryChange={setQuery}
            query={query}
            summary={summary}
          />
        )}
      </div>
    </main>
  );
}

export { EntryBadge } from "./competition-teams-view-entry.tsx";
export { TeamDetail } from "./competition-teams-view-detail.tsx";
export { TeamList } from "./competition-teams-view-list.tsx";
