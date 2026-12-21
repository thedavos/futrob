"use client";

import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowSquareOutIcon, TrophyIcon } from "@phosphor-icons/react";
import type { CompetitionCoverDto, CompetitionDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  Caption,
  typography,
  PageHeaderDescription,
  PageHeaderTitle,
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { organizationCompetitionStatusLabel } from "@/modules/organizations/presentation/organization-home-copy.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import stadium from "@/assets/landing-stadium-small.webp";
import { media } from "@futrob/ui/styles/media.stylex";
import { competitionDraftFormatLabel } from "../competition-draft-meta.ts";
import { competitionCoverSrc } from "../competition-cover-assets.ts";
import {
  competitionPlatformLabel,
  competitionScheduleLabel,
  competitionTeamsLabel,
} from "../competition-labels.ts";
import type { CompetitionProgressSummary, OverviewSlice } from "./competition-overview-model.ts";
import { OverviewHeaderSkeleton } from "./competition-overview-skeleton.tsx";
import { overviewLayout } from "./competition-overview.styles.ts";

const styles = stylex.create({
  coverImage: {
    display: "block",
    width: "100%",
    height: "100%",
    objectFit: "contain",
  },
  backdrop: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    objectPosition: "center 45%",
    zIndex: -2,
  },
  shade: {
    position: "absolute",
    inset: 0,
    zIndex: -1,
    backgroundImage: {
      default: "linear-gradient(90deg, #101214fa, #101214cf 60%, #10121460)",
      [media.sm]: "linear-gradient(90deg, #101214f5, #101214e6 40%, #10121456)",
    },
  },
  status: { display: "inline-flex", alignItems: "center", gap: "0.375rem", color: colors.primary },
  title: {
    margin: 0,
  },
  action: {
    marginTop: "0.5rem",
    maxWidth: "100%",
    whiteSpace: "normal",
    height: "auto",
    minHeight: { default: "2.75rem", "@media (min-width: 40rem) and (pointer: fine)": "2.25rem" },
    paddingBlock: "0.5rem",
  },
  progressValue: {
    color: colors.primary,
    fontWeight: 600,
  },
});

export function CompetitionOverviewHeader({
  approvedTeams,
  competition,
  competitionId,
  organizationId,
  portalHref,
}: {
  readonly approvedTeams: number | null;
  readonly competition: OverviewSlice<CompetitionDto>;
  readonly competitionId: string;
  readonly organizationId: string;
  readonly portalHref: string | null;
}) {
  const { locale, t } = useI18n();
  if (competition.status === "loading") return <OverviewHeaderSkeleton />;
  if (competition.status === "error")
    return (
      <header>
        <PageHeaderTitle>{t("shell.nav.competition.overview")}</PageHeaderTitle>
        <PageHeaderDescription>{t("competition.overview.description")}</PageHeaderDescription>
      </header>
    );
  const { name, status, cover } = competition.data;
  const summaryMeta = [
    competitionDraftFormatLabel(competition.data.format, t),
    competitionPlatformLabel(competition.data.platform),
    approvedTeams === null
      ? null
      : competitionTeamsLabel(approvedTeams, competition.data.teams.max, t),
    competitionScheduleLabel(competition.data.schedule, locale, t),
  ]
    .filter(Boolean)
    .join(" · ");
  const params = { orgId: organizationId, competitionId };
  return (
    <header {...applyStyles(overviewLayout.header)}>
      <img alt="" data-outline="none" src={stadium} {...applyStyles(styles.backdrop)} />
      <span aria-hidden {...applyStyles(styles.shade)} />
      <div {...applyStyles(overviewLayout.identityCopy)}>
        <span {...applyStyles(typography.caption, styles.status)}>
          <TrophyIcon aria-hidden size={15} />
          {organizationCompetitionStatusLabel(status, t)}
        </span>
        <PageHeaderTitle className={styles.title}>{name}</PageHeaderTitle>
        <Caption as="p" tone="default">
          {summaryMeta}
        </Caption>
        {status === "draft" ? (
          <Button
            dense
            className={styles.action}
            role="link"
            render={<Link params={params} to="/orgs/$orgId/competitions/$competitionId/setup" />}
          >
            {t("competition.overview.continueSetup")}
          </Button>
        ) : status === "registration" ? (
          <Button
            dense
            className={styles.action}
            role="link"
            render={<Link params={params} to="/orgs/$orgId/competitions/$competitionId/teams" />}
          >
            {t("competition.overview.reviewEntries")}
          </Button>
        ) : portalHref ? (
          <Button
            dense
            className={styles.action}
            render={<a href={portalHref} rel="noopener" target="_blank" />}
            role="link"
            variant="outline"
          >
            <ArrowSquareOutIcon aria-hidden />
            {t("competition.overview.viewPortal")}
          </Button>
        ) : null}
      </div>
      <CompetitionCoverMark key={competitionCoverSrc(cover)} cover={cover} />
    </header>
  );
}

function CompetitionCoverMark({ cover }: { readonly cover: CompetitionCoverDto }) {
  const [failed, setFailed] = useState(false);
  return (
    <div aria-hidden="true" {...applyStyles(overviewLayout.coverFrame)}>
      {failed ? (
        <TrophyIcon size="70%" />
      ) : (
        <img
          alt=""
          data-outline="none"
          onError={() => setFailed(true)}
          src={competitionCoverSrc(cover)}
          {...applyStyles(styles.coverImage)}
        />
      )}
    </div>
  );
}

export function CompetitionProgressBanner({
  progress,
}: {
  readonly progress: CompetitionProgressSummary;
}) {
  const { t } = useI18n();
  const label =
    progress.kind === "encounters"
      ? t(
          progress.completed
            ? "competition.overview.progress.completed"
            : "competition.overview.progress.encounters",
          { official: progress.official, total: progress.total },
        )
      : t("competition.overview.progress.teams", {
          approved: progress.approved,
          max: progress.max,
        });

  return (
    <section
      aria-label={label}
      data-slot="competition-overview-progress"
      {...applyStyles(overviewLayout.progressPanel)}
    >
      <Progress className={overviewLayout.progress} max={100} value={progress.percent}>
        <ProgressLabel>{label}</ProgressLabel>
        <ProgressValue className={styles.progressValue}>
          {() => `${progress.percent}%`}
        </ProgressValue>
        <ProgressTrack className={overviewLayout.progressTrack}>
          <ProgressIndicator />
        </ProgressTrack>
      </Progress>
    </section>
  );
}
