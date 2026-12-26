"use client";

import { useState } from "react";
import { Link } from "@tanstack/react-router";
import type { GetMyRecentMatchesResponse } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  LoadingIndicator,
  Button,
  PageHeader,
  PageHeaderActions,
  TextLink,
  typography,
  vis,
  PageHeaderTitle,
  TooltipProvider,
} from "@futrob/ui";
import {
  PlusIcon,
  GameControllerIcon,
  ShieldPlusIcon,
  CaretRightIcon,
} from "@phosphor-icons/react";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { usePlayerMatchContext } from "./player-matches-context.ts";
import { AddClubDialog } from "@/modules/teams/presentation/add-club-dialog.tsx";
import { EaLinkPrompt } from "./ea-link-prompt.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { useWorkspaceSelectedClubId } from "@/shared/presentation/shell/use-workspace-selection.tsx";
import { RecordLoading } from "./player-match-record.tsx";
import type { MatchSortOrder, PlayerMatchesView } from "./player-match-view.ts";
import { playerDataScope, useMyRecentMatchesQuery } from "./statistics-queries.ts";
import {
  MatchesEmpty,
  MatchesLoading,
  MatchesToolbar,
  ReadyMatches,
  SectionError,
  sectionStatus,
} from "./player-matches-list.tsx";
import type { SectionStatus } from "./player-matches-list.tsx";
import { getDateTimeFormat, getNumberFormat } from "@/shared/presentation/intl-formatters.ts";

const styles = stylex.create({
  header: { alignItems: "center", marginBottom: "0.875rem", rowGap: 0 },
  title: { display: "flex", gap: "0.875rem", alignItems: "center", flexWrap: "wrap" },
  window: {
    display: { default: "none", "@container (min-width: 32rem)": "block" },
    paddingInlineStart: "0.875rem",
    borderInlineStartWidth: 1,
    borderInlineStartStyle: "solid",
    borderInlineStartColor: colors.border,
    color: colors.mutedForeground,
  },
  actions: { gridRowEnd: "span 1" },
  stats: {
    display: "inline-flex",
    minHeight: "var(--control-height-touch)",
    alignItems: "center",
    gap: "0.25rem",
    fontWeight: 600,
    textDecorationLine: "none",
  },
  main: {
    containerType: "inline-size",
    display: "flex",
    width: "100%",
    minHeight: 0,
    flexGrow: 1,
    flexDirection: "column",
  },
  body: {
    display: "flex",
    minHeight: 0,
    flexGrow: 1,
    flexDirection: "column",
  },
  pending: {
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
  },
});

export type { PlayerMatchesView };

export function PlayerMatchesPage({
  externalClubId: clubIdProp,
  now,
  onSortChange,
  onViewChange,
  sortOrder,
  view,
}: {
  readonly externalClubId?: string;
  readonly now?: Date;
  readonly onSortChange?: (order: MatchSortOrder) => void;
  readonly onViewChange?: (view: PlayerMatchesView) => void;
  readonly sortOrder?: MatchSortOrder;
  readonly view?: PlayerMatchesView;
}) {
  if (clubIdProp !== undefined) {
    return (
      <PlayerMatchesPageLoaded
        externalClubId={clubIdProp}
        now={now}
        onSortChange={onSortChange}
        onViewChange={onViewChange}
        profileReady
        sortOrder={sortOrder}
        view={view}
      />
    );
  }
  return (
    <PlayerMatchesFromWorkspace
      now={now}
      onSortChange={onSortChange}
      onViewChange={onViewChange}
      sortOrder={sortOrder}
      view={view}
    />
  );
}

function PlayerMatchesFromWorkspace({
  now,
  onSortChange,
  onViewChange,
  sortOrder,
  view,
}: {
  readonly now?: Date;
  readonly onSortChange?: (order: MatchSortOrder) => void;
  readonly onViewChange?: (view: PlayerMatchesView) => void;
  readonly sortOrder?: MatchSortOrder;
  readonly view?: PlayerMatchesView;
}) {
  const selectedClub = useWorkspaceSelectedClubId();
  return (
    <PlayerMatchesPageLoaded
      externalClubId={selectedClub.externalClubId}
      scope={playerDataScope(selectedClub.player)}
      now={now}
      onSortChange={onSortChange}
      onViewChange={onViewChange}
      profileReady={selectedClub.profileReady}
      sortOrder={sortOrder}
      view={view}
    />
  );
}

function PlayerMatchesPageLoaded({
  externalClubId,
  now = new Date(),
  onSortChange,
  onViewChange,
  profileReady,
  scope,
  sortOrder: sortOrderProp = "newest",
  view = "all",
}: {
  readonly externalClubId: string | undefined;
  readonly now?: Date;
  readonly onSortChange?: (order: MatchSortOrder) => void;
  readonly onViewChange?: (view: PlayerMatchesView) => void;
  readonly profileReady: boolean;
  readonly scope?: string;
  readonly sortOrder?: MatchSortOrder;
  readonly view?: PlayerMatchesView;
}) {
  const { t, locale } = useI18n();
  const recentQuery = useMyRecentMatchesQuery(externalClubId, profileReady, scope);
  const [addClubOpen, setAddClubOpen] = useState(false);
  const [uncontrolledView, setUncontrolledView] = useState<PlayerMatchesView>(view);
  const [uncontrolledSort, setUncontrolledSort] = useState<MatchSortOrder>(sortOrderProp);
  const activeView = onViewChange === undefined ? uncontrolledView : view;
  const sortOrder = onSortChange === undefined ? uncontrolledSort : sortOrderProp;
  const numberFormat = getNumberFormat(locale === "en" ? "en-GB" : "es-ES", {
    maximumFractionDigits: 2,
  });
  const dateTimeFormat = getDateTimeFormat(locale === "en" ? "en-GB" : "es-ES", {
    dateStyle: "medium",
    timeStyle: "short",
    hour12: false,
    hourCycle: "h23",
  });
  const dayDateFormat = getDateTimeFormat(locale === "en" ? "en-GB" : "es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const context = usePlayerMatchContext();
  const status = sectionStatus(recentQuery);
  const result = recentQuery.data;

  function setActiveView(next: PlayerMatchesView) {
    if (onViewChange === undefined) {
      setUncontrolledView(next);
      return;
    }
    onViewChange(next);
  }

  function setSortOrder(next: MatchSortOrder) {
    if (onSortChange === undefined) {
      setUncontrolledSort(next);
      return;
    }
    onSortChange(next);
  }

  return (
    <main {...applyStyles(styles.main)}>
      <TooltipProvider>
        <PageHeader className={styles.header}>
          <div {...applyStyles(styles.title)}>
            <PageHeaderTitle>{t("player.matches.title")}</PageHeaderTitle>
            <span aria-hidden {...applyStyles(typography.caption, styles.window)}>
              {t("player.matches.window")}
            </span>
            <span {...applyStyles(vis.srOnly)}>{t("player.matches.description")}</span>
          </div>
          <PageHeaderActions className={styles.actions}>
            {recentQuery.isRefetching && result ? (
              <LoadingIndicator label={t("player.home.updating")} />
            ) : null}
            <TextLink
              text="caption"
              className={styles.stats}
              render={<Link to="/player/statistics" search={context} />}
            >
              {t("player.statistics.title")}
              <CaretRightIcon size={14} aria-hidden />
            </TextLink>
          </PageHeaderActions>
        </PageHeader>

        <div {...applyStyles(styles.body)}>
          <MatchesBody
            activeView={activeView}
            dateTimeFormat={dateTimeFormat}
            dayDateFormat={dayDateFormat}
            now={now}
            numberFormat={numberFormat}
            onAddClub={() => setAddClubOpen(true)}
            onRetry={() => void recentQuery.refetch()}
            onSortChange={setSortOrder}
            onViewChange={setActiveView}
            result={result}
            sortOrder={sortOrder}
            status={status}
            t={t}
          />
        </div>

        <AddClubDialog onOpenChange={setAddClubOpen} open={addClubOpen} />
      </TooltipProvider>
    </main>
  );
}

function MatchesBody({
  activeView,
  dateTimeFormat,
  dayDateFormat,
  now,
  numberFormat,
  onAddClub,
  onRetry,
  onSortChange,
  onViewChange,
  result,
  sortOrder,
  status,
  t,
}: {
  readonly activeView: PlayerMatchesView;
  readonly dateTimeFormat: Intl.DateTimeFormat;
  readonly dayDateFormat: Intl.DateTimeFormat;
  readonly now: Date;
  readonly numberFormat: Intl.NumberFormat;
  readonly onAddClub: () => void;
  readonly onRetry: () => void;
  readonly onSortChange: (order: MatchSortOrder) => void;
  readonly onViewChange: (view: PlayerMatchesView) => void;
  readonly result: GetMyRecentMatchesResponse | undefined;
  readonly sortOrder: MatchSortOrder;
  readonly status: SectionStatus;
  readonly t: Translator;
}) {
  if (status === "pending") {
    return (
      <div {...applyStyles(styles.pending)}>
        <MatchesToolbar
          activeView={activeView}
          onSortChange={onSortChange}
          onViewChange={onViewChange}
          sortOrder={sortOrder}
          t={t}
        />
        <RecordLoading />
        <MatchesLoading label={t("player.matches.loading")} />
      </div>
    );
  }

  if (status === "error") {
    return <SectionError message={t("player.matches.error")} onRetry={onRetry} t={t} />;
  }

  if (result === undefined) return null;

  switch (result.status) {
    case "needs_club":
      return (
        <EaLinkPrompt>
          <MatchesEmpty
            actions={
              <Button dense onClick={onAddClub}>
                <PlusIcon size={16} aria-hidden />
                {t("shell.workspace.addClub")}
              </Button>
            }
            description={t("player.matches.recent.needsClub.description")}
            fill
            visual={ShieldPlusIcon}
            title={t("player.matches.recent.needsClub.title")}
          />
        </EaLinkPrompt>
      );
    case "needs_game_account":
      return (
        <EaLinkPrompt>
          <MatchesEmpty
            actions={
              <Button dense render={<Link to="/player/game-accounts" />}>
                {t("player.gameData.review")}
              </Button>
            }
            description={t("player.matches.recent.needsGameAccount.description")}
            fill
            visual={GameControllerIcon}
            title={t("player.matches.recent.needsGameAccount.title")}
          />
        </EaLinkPrompt>
      );
    case "ready":
      return (
        <ReadyMatches
          activeView={activeView}
          dateTimeFormat={dateTimeFormat}
          dayDateFormat={dayDateFormat}
          matches={result.matches}
          now={now}
          numberFormat={numberFormat}
          onSortChange={onSortChange}
          onViewChange={onViewChange}
          sortOrder={sortOrder}
          t={t}
        />
      );
    default: {
      const _exhaustive: never = result;
      return _exhaustive;
    }
  }
}
