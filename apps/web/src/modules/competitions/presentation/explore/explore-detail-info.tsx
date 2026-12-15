import { useState } from "react";
import type {
  ExploreCompetitionDto,
  OrganizationLogoDto,
  GetPublicRulesResponse,
} from "@futrob/api-contracts";
import {
  applyStyles,
  Badge,
  Caption,
  Card,
  CardContent,
  Heading,
  PageHeaderTitle,
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
  Separator,
  TextLink,
  typography,
} from "@futrob/ui";
import {
  CalendarBlankIcon,
  ClockIcon,
  GameControllerIcon,
  GlobeHemisphereWestIcon,
  TrophyIcon,
  DiscIcon,
  ArrowUpRightIcon,
} from "@phosphor-icons/react";
import { OrganizationAvatar } from "@/modules/organizations/presentation/organization-avatar.tsx";
import {
  portalPath,
  type PortalRef,
} from "@/modules/public-portal/presentation/public-portal-model.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { competitionCoverSrc } from "../competition-cover-assets.ts";
import {
  competitionGameEditionLabel,
  competitionPlatformLabel,
  competitionRegionLabel,
  competitionScheduleLabel,
  competitionStatusLabel,
  competitionTeamsLabel,
} from "../competition-labels.ts";
import { detailStyles as styles } from "./explore-detail.styles.ts";

export function CompetitionIdentity({
  item,
  logo,
}: {
  readonly item: ExploreCompetitionDto;
  readonly logo?: OrganizationLogoDto;
}) {
  const { t } = useI18n();
  const { organization, competition: c } = item;
  const src = competitionCoverSrc(c.cover);
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <header {...applyStyles(styles.hero)}>
      {failed !== src ? (
        <img
          src={src}
          alt=""
          data-outline="none"
          onError={() => setFailed(src)}
          {...applyStyles(styles.art)}
        />
      ) : null}
      <div {...applyStyles(styles.heroBody)}>
        <div {...applyStyles(styles.summary)}>
          <StatusBadge
            domain="competition"
            label={competitionStatusLabel(c.status, t)}
            status={c.status}
          />
          <PageHeaderTitle className={styles.title}>{c.name}</PageHeaderTitle>
          <div {...applyStyles(styles.identity)}>
            <OrganizationAvatar name={organization.name} logo={logo} size="sm" />
            <span {...applyStyles(typography.label)}>{organization.name}</span>
          </div>
        </div>
        <div {...applyStyles(styles.chips)}>
          <Badge variant="neutral" className={styles.chip}>
            <TrophyIcon aria-hidden />
            {t(`competitionRules.format.${c.format}`)}
          </Badge>
          <Badge variant="neutral" className={styles.chip}>
            <GameControllerIcon aria-hidden />
            {competitionPlatformLabel(c.platform)}
          </Badge>
          <Badge variant="neutral" className={styles.chip}>
            <DiscIcon aria-hidden />
            {competitionGameEditionLabel(c.gameEdition)}
          </Badge>
          <Badge variant="neutral" className={styles.chip}>
            <GlobeHemisphereWestIcon aria-hidden />
            {competitionRegionLabel(c.region, t)}
          </Badge>
        </div>
      </div>
    </header>
  );
}

export function CompetitionFacts({ item }: { readonly item: ExploreCompetitionDto }) {
  const { t, locale } = useI18n();
  const { competition, approvedTeamCount: count } = item;
  const max = competition.teams.max;
  const capacity = competitionTeamsLabel(count, max, t);
  const label = t("player.competitions.detail.meta.teams");
  const schedule = competitionScheduleLabel(competition.schedule, locale, t);
  return (
    <Card>
      <CardContent className={styles.card}>
        {max ? (
          <Progress max={max} value={Math.min(count, max)} aria-valuetext={capacity}>
            <ProgressLabel>{label}</ProgressLabel>
            <ProgressValue>{() => capacity}</ProgressValue>
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
        ) : (
          <div {...applyStyles(styles.capacity)}>
            <span {...applyStyles(typography.label)}>{label}</span>
            <Caption>{capacity}</Caption>
          </div>
        )}
        <Separator />
        <div {...applyStyles(styles.schedule)}>
          <div {...applyStyles(styles.fact)}>
            <span {...applyStyles(styles.icon)}>
              <CalendarBlankIcon aria-hidden size={20} />
            </span>
            <dl>
              <dt {...applyStyles(typography.caption, styles.muted)}>
                {t("player.competitions.detail.meta.startsOn")}
              </dt>
              <dd {...applyStyles(typography.label)}>
                {schedule ?? t("player.competitions.detail.unscheduled")}
              </dd>
            </dl>
          </div>
          <div {...applyStyles(styles.fact)}>
            <span {...applyStyles(styles.icon)}>
              <ClockIcon aria-hidden size={20} />
            </span>
            <dl>
              <dt {...applyStyles(typography.caption, styles.muted)}>
                {t("player.competitions.detail.meta.timeZone")}
              </dt>
              <dd {...applyStyles(typography.label)}>{competition.timeZone}</dd>
            </dl>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function RulesSummary({
  rules,
  portal,
}: {
  readonly rules: GetPublicRulesResponse["rules"];
  readonly portal: PortalRef;
}) {
  const { t } = useI18n();
  if (!rules.stages.length && !rules.teams) return null;
  return (
    <Card>
      <CardContent className={styles.card}>
        <Heading>{t("portal.rules.competitionTitle")}</Heading>
        {rules.teams ? (
          <dl {...applyStyles(styles.capacity)}>
            <dt {...applyStyles(typography.body, styles.muted)}>{t("portal.rules.roster")}</dt>
            <dd {...applyStyles(typography.label)}>
              {rules.maxRosterSize === null
                ? t("portal.rules.roster.default")
                : t("portal.rules.roster.value", { count: rules.maxRosterSize })}
            </dd>
          </dl>
        ) : null}
        {rules.stages.map((stage) => (
          <section key={stage.stage} {...applyStyles(styles.stack)}>
            <Heading as="h3" className={typography.label}>
              {t(`portal.rules.stage.${stage.stage}`)}
            </Heading>
            <dl {...applyStyles(styles.actions)}>
              <div {...applyStyles(styles.capacity)}>
                <dt {...applyStyles(typography.body, styles.muted)}>{t("portal.rules.matches")}</dt>
                <dd {...applyStyles(typography.label)}>{stage.officialMatchesPerEncounter}</dd>
              </div>
              <div {...applyStyles(styles.capacity)}>
                <dt {...applyStyles(typography.body, styles.muted)}>{t("portal.rules.points")}</dt>
                <dd {...applyStyles(typography.label, styles.numbers)}>
                  {[stage.winPoints, stage.drawPoints, stage.lossPoints].join(" · ")}
                </dd>
              </div>
            </dl>
          </section>
        ))}
        <TextLink className={styles.link} href={portalPath(portal, "rules")}>
          {t("player.competitions.detail.fullRules")}
          <ArrowUpRightIcon aria-hidden />
        </TextLink>
      </CardContent>
    </Card>
  );
}
