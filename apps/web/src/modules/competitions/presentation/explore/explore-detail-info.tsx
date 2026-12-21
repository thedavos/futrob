import { useState } from "react";
import type {
  ExploreCompetitionDto,
  OrganizationLogoDto,
  GetPublicRulesResponse,
} from "@futrob/api-contracts";
import {
  applyStyles,
  Card,
  CardContent,
  Heading,
  PageHeaderTitle,
  Progress,
  ProgressIndicator,
  ProgressTrack,
  TextLink,
  typography,
} from "@futrob/ui";
import {
  BookOpenTextIcon,
  UsersThreeIcon,
  CalendarBlankIcon,
  ClockIcon,
  GameControllerIcon,
  GlobeHemisphereWestIcon,
  TrophyIcon,
  ArrowUpRightIcon,
} from "@phosphor-icons/react";
import stadium from "@/assets/landing-stadium.webp";
import stadiumSmall from "@/assets/landing-stadium-small.webp";
import { OrganizationAvatar } from "@/modules/organizations/presentation/organization-avatar.tsx";
import {
  portalPath,
  type PortalRef,
} from "@/modules/public-portal/presentation/public-portal-model.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { competitionCoverSrc } from "../competition-cover-assets.ts";
import {
  competitionPlatformLabel,
  competitionRegionLabel,
  competitionScheduleDates,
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
    <header {...applyStyles(styles.panel)}>
      <div {...applyStyles(styles.hero)}>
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
        <div {...applyStyles(styles.heroBody)}>
          {failed !== src ? (
            <img
              src={src}
              alt=""
              data-outline="none"
              onError={() => setFailed(src)}
              {...applyStyles(styles.art)}
            />
          ) : null}
          <StatusBadge
            domain="competition"
            label={competitionStatusLabel(c.status, t)}
            className={styles.badge}
            status={c.status}
          />
          <PageHeaderTitle className={styles.title}>{c.name}</PageHeaderTitle>
          <div {...applyStyles(styles.identity, typography.body)}>
            <OrganizationAvatar name={organization.name} logo={logo} size="sm" />
            <span>{organization.name}</span>
          </div>
          <div {...applyStyles(styles.chips, typography.body)}>
            <span {...applyStyles(styles.chip)}>
              <TrophyIcon aria-hidden size={16} />
              {t(`competitionRules.format.${c.format}`)}
            </span>
            <span {...applyStyles(styles.chip)}>
              <GameControllerIcon aria-hidden size={16} />
              {competitionPlatformLabel(c.platform)}
            </span>
            <span {...applyStyles(styles.chip)}>
              <GlobeHemisphereWestIcon aria-hidden size={16} />
              {competitionRegionLabel(c.region, t)}
            </span>
          </div>
        </div>
      </div>
      <CompetitionFacts item={item} />
    </header>
  );
}

function CompetitionFacts({ item }: { readonly item: ExploreCompetitionDto }) {
  const { t, locale } = useI18n();
  const { competition, approvedTeamCount: count } = item;
  const {
    schedule,
    teams: { max },
  } = competition;
  const capacity = competitionTeamsLabel(count, max, t);
  const teamsLabel = t("player.competitions.detail.meta.teams");
  const dateLabel =
    schedule.startsOn && !schedule.endsOn
      ? t("competitions.form.startsOn")
      : schedule.endsOn && !schedule.startsOn
        ? t("competitions.form.endsOn")
        : t("player.competitions.detail.meta.startsOn");
  return (
    <dl {...applyStyles(styles.facts)}>
      <div {...applyStyles(styles.fact)}>
        <dt {...applyStyles(typography.caption, styles.factLabel)}>
          <CalendarBlankIcon aria-hidden size={16} />
          {dateLabel}
        </dt>
        <dd {...applyStyles(typography.body, styles.value)}>
          {competitionScheduleDates(schedule, locale) ??
            t("player.competitions.detail.unscheduled")}
        </dd>
      </div>
      <div {...applyStyles(styles.fact, styles.divider)}>
        <dt {...applyStyles(typography.caption, styles.factLabel)}>
          <ClockIcon aria-hidden size={16} />
          {t("player.competitions.detail.meta.timeZone")}
        </dt>
        <dd {...applyStyles(typography.body, styles.value)}>{competition.timeZone}</dd>
      </div>
      <div {...applyStyles(styles.fact, styles.divider, styles.teams)}>
        <dt {...applyStyles(typography.caption, styles.factLabel)}>
          <UsersThreeIcon aria-hidden size={16} />
          {teamsLabel}
        </dt>
        <dd {...applyStyles(typography.body, styles.value)}>{capacity}</dd>
        {max ? (
          <dd {...applyStyles(styles.meter)}>
            <Progress
              aria-label={teamsLabel}
              max={max}
              value={Math.min(count, max)}
              aria-valuetext={capacity}
            >
              <ProgressTrack className={[styles.track, max <= 32 && styles.segments(max)]}>
                <ProgressIndicator />
              </ProgressTrack>
            </Progress>
          </dd>
        ) : null}
      </div>
    </dl>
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
    <Card variant="flat">
      <CardContent className={styles.card}>
        <Heading className={[typography.title, styles.sectionTitle]}>
          <BookOpenTextIcon aria-hidden size={20} {...applyStyles(styles.live)} />
          {t("portal.rules.competitionTitle")}
        </Heading>
        {rules.teams ? (
          <dl {...applyStyles(styles.spread)}>
            <dt {...applyStyles(typography.body, styles.muted)}>{t("portal.rules.roster")}</dt>
            <dd {...applyStyles(typography.label)}>
              {rules.maxRosterSize === null
                ? t("portal.rules.roster.default")
                : t("portal.rules.roster.value", { count: rules.maxRosterSize })}
            </dd>
          </dl>
        ) : null}
        {rules.stages.map((stage) => (
          <section key={stage.stage} {...applyStyles(styles.stage)}>
            <Heading as="h3" className={typography.label}>
              {t(`portal.rules.stage.${stage.stage}`)}
            </Heading>
            <dl {...applyStyles(styles.ruleFacts)}>
              <div {...applyStyles(styles.spread)}>
                <dt {...applyStyles(typography.body, styles.muted)}>{t("portal.rules.matches")}</dt>
                <dd {...applyStyles(typography.label)}>{stage.officialMatchesPerEncounter}</dd>
              </div>
              {(["win", "draw", "loss"] as const).map((outcome) => (
                <div key={outcome} {...applyStyles(styles.point)}>
                  <dt {...applyStyles(typography.caption, styles.muted)}>
                    {t(`competitionRules.scoring.${outcome}`)}
                  </dt>
                  <dd {...applyStyles(typography.title, styles.numbers)}>
                    {t("portal.rules.pointValue", {
                      count: stage[`${outcome}Points`],
                      points: String(stage[`${outcome}Points`]),
                    })}
                  </dd>
                </div>
              ))}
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
