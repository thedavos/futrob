"use client";

import { useCopyFeedback } from "@/shared/presentation/use-copy-feedback.ts";

import { useId, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { ExploreCompetitionDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Heading,
  Progress,
  ProgressIndicator,
  ProgressTrack,
  TextLink,
  typography,
} from "@futrob/ui";
import {
  ArrowRightIcon,
  CalendarBlankIcon,
  CheckIcon,
  GameControllerIcon,
  GlobeHemisphereWestIcon,
  type Icon,
  ShareNetworkIcon,
  ShieldCheckIcon,
  TrophyIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import pitch from "@/assets/background-match.webp";
import trophy from "@/assets/trophy-cup.webp";
import {
  competitionPlatformLabel,
  competitionRegionLabel,
  competitionScheduleLabel,
  competitionStatusLabel,
  competitionTeamsLabel,
} from "@/modules/competitions/presentation/competition-labels.ts";
import { competitionCoverSrc } from "@/modules/competitions/presentation/competition-cover-assets.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { styles } from "./explore-competitions-page.styles.ts";
import { exploreCompetitionShareUrl } from "./explore-search.ts";
import { EXPLORE_ACTIONS, type ExploreViewerRelation } from "./explore-viewer-relation.ts";

export function ExploreCompetitionCard({
  item,
  relation,
}: {
  readonly item: ExploreCompetitionDto;
  readonly relation: ExploreViewerRelation;
}) {
  const { locale, t } = useI18n();
  const { copyToClipboard, isCopied } = useCopyFeedback({
    failure: { message: t("player.competitions.detail.copyError") },
  });
  const titleId = useId();
  const actions = EXPLORE_ACTIONS[relation];
  const { competition, organization, approvedTeamCount } = item;
  const cover = competitionCoverSrc(competition.cover);
  const [failed, setFailed] = useState<string>();
  const schedule = competitionScheduleLabel(competition.schedule, locale, t);
  const max = competition.teams.max;
  const capacity = competitionTeamsLabel(approvedTeamCount, max, t);

  async function share() {
    await copyToClipboard(exploreCompetitionShareUrl(competition.id));
  }

  return (
    <article aria-labelledby={titleId} {...applyStyles(styles.card)}>
      <img src={pitch} alt="" data-outline="none" {...applyStyles(styles.texture)} />
      <div {...applyStyles(styles.cardHeader)}>
        <div {...applyStyles(styles.cardCopy)}>
          <StatusBadge
            domain="competition"
            status={competition.status}
            label={competitionStatusLabel(competition.status, t)}
            className={styles.badge}
          />
          <Heading id={titleId} as="h2" className={typography.title}>
            {competition.name}
          </Heading>
          <span {...applyStyles(typography.caption, styles.org)}>
            {t("player.competitions.explore.card.organizer", { name: organization.name })}
          </span>
        </div>
        <img
          alt=""
          data-outline="none"
          loading="lazy"
          src={failed === cover ? trophy : cover}
          onError={() => setFailed(cover)}
          {...applyStyles(styles.mark)}
        />
      </div>
      <div {...applyStyles(styles.facts)}>
        <CardFact icon={TrophyIcon}>{t(`competitionRules.format.${competition.format}`)}</CardFact>
        <CardFact icon={GameControllerIcon}>
          {competitionPlatformLabel(competition.platform)}
        </CardFact>
        <CardFact icon={GlobeHemisphereWestIcon}>
          {competitionRegionLabel(competition.region, t)}
        </CardFact>
      </div>
      <div {...applyStyles(styles.facts, styles.details)}>
        {schedule ? <CardFact icon={CalendarBlankIcon}>{schedule}</CardFact> : null}
        <CardFact icon={UsersThreeIcon}>
          {capacity}
          {max ? (
            <Progress
              className={styles.meter}
              aria-label={t("player.competitions.detail.meta.teams")}
              aria-valuetext={capacity}
              value={Math.min(approvedTeamCount, max)}
              max={max}
            >
              <ProgressTrack className={styles.track}>
                <ProgressIndicator />
              </ProgressTrack>
            </Progress>
          ) : null}
        </CardFact>
      </div>
      <footer {...applyStyles(styles.footer)}>
        {actions.participating ? (
          <span {...applyStyles(typography.caption, styles.participating)}>
            <ShieldCheckIcon aria-hidden size={16} />
            {t("player.competitions.explore.card.participating")}
          </span>
        ) : null}
        {actions.manage ? (
          <TextLink
            className={styles.action}
            render={
              <Link
                params={{ orgId: organization.id, competitionId: competition.id }}
                to="/orgs/$orgId/competitions/$competitionId"
              />
            }
          >
            {t("player.competitions.explore.card.manage")}
          </TextLink>
        ) : null}
        <div {...applyStyles(styles.actions)}>
          {actions.view ? (
            <TextLink
              text="label"
              className={styles.action}
              render={
                <Link
                  params={{ competitionId: competition.id }}
                  to="/player/competitions/$competitionId"
                />
              }
            >
              {t("player.competitions.explore.card.view")}
              <ArrowRightIcon aria-hidden size={16} />
            </TextLink>
          ) : null}
          {actions.share ? (
            <Button
              aria-label={t("player.competitions.explore.card.share")}
              onClick={() => void share()}
              size="icon"
              variant="ghost"
            >
              {isCopied ? <CheckIcon aria-hidden /> : <ShareNetworkIcon aria-hidden />}
            </Button>
          ) : null}
        </div>
      </footer>
    </article>
  );
}

function CardFact({ children, icon: Icon }: { readonly children: ReactNode; readonly icon: Icon }) {
  return (
    <div {...applyStyles(typography.caption, styles.fact)}>
      <Icon aria-hidden size={16} {...applyStyles(styles.factIcon)} />
      {children}
    </div>
  );
}
