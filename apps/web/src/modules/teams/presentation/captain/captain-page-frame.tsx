"use client";

import { PageHeading } from "@/shared/presentation/page-heading.tsx";
import { TeamShield } from "@/shared/presentation/competition-team-shield.tsx";
import type { CompetitionTeamManagementDetailResponse } from "@futrob/api-contracts";
import { useContext, type ReactNode } from "react";
import { WorkspaceSelectionContext } from "@/shared/presentation/shell/workspace-selection-context.ts";
import { WORKSPACE_SELECTION_KIND } from "@/shared/presentation/shell/workspace-selection.ts";
import { Link } from "@tanstack/react-router";
import {
  applyStyles,
  LoadingIndicator,
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  Badge,
  Caption,
  Skeleton,
} from "@futrob/ui";
import { LockSimpleIcon, UsersThreeIcon, WarningCircleIcon } from "@phosphor-icons/react";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  SupportErrorAlert,
  type SupportError,
} from "@/shared/presentation/support-error-alert.tsx";
import type { CaptainLinks } from "./captain-links.tsx";
import type { CaptainTeamAccess } from "./captain-team-access.ts";
import { styles } from "./captain-page.styles.ts";

type CaptainPage = "captain.roster" | "captain.invitations" | "competitionPlayer.team";

/**
 * Header plus every state a captain page can be in: loading, no team, no access, access check
 * failed, and, once ready, the team detail with its own loading and error handling.
 */
export function CaptainPageFrame({
  page,
  access,
  forbiddenKey,
  links,
  competitionName,
  actions,
  detail,
  error,
  onRetry,
  onRetryDetail,
  children,
}: Readonly<{
  page: CaptainPage;
  access: CaptainTeamAccess;
  /** Explains who may use the page when the actor lacks the permission. */
  forbiddenKey: ParameterlessMessageKey;
  links: CaptainLinks;
  competitionName?: string;
  /** Header actions, rendered only when access is ready. */
  actions?: ReactNode;
  detail: CompetitionTeamManagementDetailResponse | null;
  error: SupportError | null;
  onRetry: () => void;
  onRetryDetail: () => void;
  children: (detail: CompetitionTeamManagementDetailResponse) => ReactNode;
}>) {
  const { t } = useI18n();
  const ready = access.kind === "ready";
  const myTeam = page === "competitionPlayer.team";
  const title = t(`pages.${page}.title`);
  const teamDetail = ready && !myTeam ? detail : null;
  const workspace = useContext(WorkspaceSelectionContext);
  const clubInShell =
    workspace?.selection.kind === WORKSPACE_SELECTION_KIND.personal &&
    workspace.playerIdentity.clubName === teamDetail?.team.name &&
    workspace.selection.externalClubId != null &&
    workspace.selection.externalClubId === teamDetail?.externalClub?.externalClubId;
  const closed = teamDetail?.roster.state === "closed";
  const content = (
    <div {...applyStyles(styles.content)}>
      {ready ? (
        <>
          {error ? (
            <div {...applyStyles(styles.errorBlock)}>
              <SupportErrorAlert error={error} />
              <Button onClick={onRetryDetail} type="button" variant="outline">
                {t("common.retry")}
              </Button>
            </div>
          ) : null}
          {detail ? children(detail) : error ? null : <CaptainPageSkeleton myTeam={myTeam} />}
        </>
      ) : null}
      {access.kind === "loading" ? <CaptainPageSkeleton myTeam={myTeam} /> : null}
      {access.kind === "no-team" ? (
        <EmptyState visual={UsersThreeIcon}>
          <EmptyStateCopy>
            <EmptyStateTitle>{t("captain.noTeam.title")}</EmptyStateTitle>
            <EmptyStateDescription>{t("captain.noTeam.description")}</EmptyStateDescription>
          </EmptyStateCopy>
          <EmptyStateActions>
            <Button dense render={<Link to="/invitations" />} role="link" variant="outline">
              {t("captain.noTeam.action")}
            </Button>
          </EmptyStateActions>
        </EmptyState>
      ) : null}
      {access.kind === "forbidden" ? (
        <EmptyState>
          <EmptyStateIcon>
            <LockSimpleIcon />
          </EmptyStateIcon>
          <EmptyStateCopy>
            <EmptyStateTitle>{t("captain.forbidden.title")}</EmptyStateTitle>
            <EmptyStateDescription>{t(forbiddenKey)}</EmptyStateDescription>
          </EmptyStateCopy>
          {page === "competitionPlayer.team" ? null : (
            <EmptyStateActions>
              <Button render={links.team} role="link" variant="outline">
                {t("captain.forbidden.action")}
              </Button>
            </EmptyStateActions>
          )}
        </EmptyState>
      ) : null}
      {access.kind === "unavailable" ? (
        <EmptyState>
          <EmptyStateIcon>
            <WarningCircleIcon />
          </EmptyStateIcon>
          <EmptyStateCopy>
            <EmptyStateTitle>{t("captain.unavailable.title")}</EmptyStateTitle>
            <EmptyStateDescription>{t("captain.unavailable.description")}</EmptyStateDescription>
          </EmptyStateCopy>
          <EmptyStateActions>
            <Button onClick={onRetry} type="button" variant="outline">
              {t("common.retry")}
            </Button>
          </EmptyStateActions>
        </EmptyState>
      ) : null}
    </div>
  );
  return (
    <main {...applyStyles(styles.teamPage)}>
      <PageHeading
        title={title}
        breadcrumb={[
          {
            label: t("player.competitions.explore.breadcrumb.competitions"),
            link: links.competitions,
          },
          ...(ready && competitionName
            ? [{ label: competitionName, link: links.competition }]
            : []),
          ...(!myTeam && ready
            ? [{ label: t("pages.competitionPlayer.team.title"), link: links.team }]
            : []),
          { label: title },
        ]}
        identity={teamDetail && !clubInShell && <TeamShield name={teamDetail.team.name} />}
        description={teamDetail && <Caption as="p">{teamDetail.team.name}</Caption>}
        status={
          teamDetail && (
            <Badge appearance="inline" variant={closed ? "neutral" : "approved"}>
              <span aria-hidden {...applyStyles(styles.dot)} />
              {t(closed ? "captain.team.closed" : "captain.team.open")}
            </Badge>
          )
        }
        actions={ready ? actions : null}
      />
      {content}
    </main>
  );
}

function CaptainPageSkeleton({ myTeam }: { readonly myTeam: boolean }) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.loading)}>
      <LoadingIndicator label={t("captain.loading")} />
      <Skeleton className={myTeam ? styles.skeletonCover : styles.skeletonStats} />
      <Skeleton className={styles.skeletonTable} />
    </div>
  );
}
