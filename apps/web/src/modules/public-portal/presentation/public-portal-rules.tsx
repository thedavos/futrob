import { useId } from "react";
import { Link } from "@tanstack/react-router";
import { CaretRightIcon, TableIcon, TreeStructureIcon } from "@phosphor-icons/react";
import type { GetPublicRulesResponse, PublicStageRulesDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Caption,
  Card,
  CardContent,
  Heading,
  Score,
  Separator,
  Text,
  TextLink,
  typography,
} from "@futrob/ui";
import rulesUrl from "@/assets/illustration-rules.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { hasBracket, type PortalProgress, type PortalRef } from "./public-portal-model.ts";
import { PortalEmptySection } from "./public-portal-empty-section.tsx";
import { rulesStyles as styles } from "./public-portal-rules.styles.ts";

type Rules = GetPublicRulesResponse["rules"];

function rescheduleLabel(rule: PublicStageRulesDto["rescheduling"], t: Translator) {
  if (!rule.allowed) return t("portal.rules.rescheduling.none");
  const hours = rule.minimumNoticeHours;
  return rule.maxPerTeam === null
    ? t("portal.rules.rescheduling.unlimited", { hours })
    : t("portal.rules.rescheduling.limited", { count: rule.maxPerTeam, hours });
}

function StagePoints({ stage }: { readonly stage: PublicStageRulesDto }) {
  const { locale, t } = useI18n();
  const number = getNumberFormat(locale);
  return (
    <dl {...applyStyles(styles.points)}>
      {(["win", "draw", "loss"] as const).map((outcome) => {
        const value = stage[`${outcome}Points`];
        return (
          <div key={outcome} {...applyStyles(styles.outcome)}>
            <dt {...applyStyles(typography.caption, styles.term)}>
              {t(`competitionRules.scoring.${outcome}`)}
            </dt>
            <dd {...applyStyles(styles.value)}>
              <Score as="span" size="table" className={styles.score}>
                {t("portal.rules.pointValue", { points: number.format(value), count: value })}
              </Score>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function stageTitle(format: Rules["format"], knockout: boolean, t: Translator) {
  if (knockout)
    return format === "league-playoffs"
      ? t("competitionRules.stage.playoffs")
      : t("portal.rules.stage.knockout");
  if (format === "groups-knockout") return t("competitions.setup.format.phase.groups");
  if (format === "swiss") return t("competitionRules.stage.swiss");
  return t("portal.rules.stage.regular");
}

function StageRules({
  format,
  stage,
  portalRef,
}: {
  readonly format: Rules["format"];
  readonly stage: PublicStageRulesDto;
  readonly portalRef?: PortalRef;
}) {
  const { t } = useI18n();
  const headingId = useId();
  const knockout = stage.stage === "knockout";
  const Icon = knockout ? TreeStructureIcon : TableIcon;
  const twoMatches = stage.officialMatchesPerEncounter === 2;
  const aggregate = stage.resolutionMode === "aggregate_score";
  return (
    <section aria-labelledby={headingId}>
      <Card>
        <div {...applyStyles(styles.header)}>
          <div {...applyStyles(styles.title)}>
            <Icon aria-hidden="true" size={18} {...applyStyles(styles.icon)} />
            <Heading as="h3" className={typography.title} id={headingId}>
              {stageTitle(format, knockout, t)}
            </Heading>
          </div>
          {portalRef && (!knockout || hasBracket(format)) ? (
            <TextLink
              className={styles.link}
              text="caption"
              render={
                <Link
                  params={portalRef}
                  to={
                    knockout
                      ? "/$organizationSlug/$competitionKey/bracket"
                      : "/$organizationSlug/$competitionKey/standings"
                  }
                />
              }
            >
              {knockout ? t("portal.rules.bracketLink") : t("portal.viewTable")}
              <CaretRightIcon aria-hidden="true" size={14} />
            </TextLink>
          ) : null}
        </div>
        <CardContent className={styles.body}>
          <div {...applyStyles(styles.copy)}>
            <Text weight="semibold">
              {t("portal.rules.matchesPerTie", { count: stage.officialMatchesPerEncounter })}
            </Text>
            {twoMatches ? (
              <Text look="caption" weight="semibold">
                {aggregate
                  ? t("portal.rules.resolution.aggregate_score")
                  : knockout
                    ? t("portal.rules.resolution.wins")
                    : t("portal.rules.resolution.independent_matches")}
              </Text>
            ) : null}
            {knockout ? (
              <Caption as="p">
                {aggregate ? t("portal.rules.aggregate") + " " : null}
                {t("portal.rules.pending")}
              </Caption>
            ) : null}
          </div>
          {knockout ? null : <StagePoints stage={stage} />}
          <div {...applyStyles(styles.fact)}>
            <Caption as="span">{t("portal.rules.rescheduling")}</Caption>
            <Text look="caption">{rescheduleLabel(stage.rescheduling, t)}</Text>
          </div>
          {knockout ? (
            <details {...applyStyles(styles.details)}>
              <summary {...applyStyles(typography.label, styles.summary)}>
                {t("portal.rules.stagePoints")}
              </summary>
              <StagePoints stage={stage} />
            </details>
          ) : null}
        </CardContent>
      </Card>
    </section>
  );
}

function PlatformRules({ rules }: { readonly rules: Rules }) {
  const { t } = useI18n();
  const swiss = rules.format === "swiss";
  const hasTable = rules.stages.some(({ stage }) => stage === "regular");
  const criteria = [
    t("competitionRules.tiebreaks.points"),
    ...(swiss ? [t("competitionRules.tiebreaks.buchholz")] : []),
    t("competitionRules.tiebreaks.goalDifference"),
    t("competitionRules.tiebreaks.goalsFor"),
    ...(swiss ? [t("portal.rules.seed")] : []),
  ];
  return (
    <div {...applyStyles(styles.stack)}>
      <Heading as="h2" className={typography.title}>
        {t("competitionRules.platform.title")}
      </Heading>
      <Card>
        <CardContent className={styles.body}>
          {hasTable ? (
            <>
              <Heading as="h3" className={typography.subtitle}>
                {t("portal.rules.tableOrder")}
              </Heading>
              <ol {...applyStyles(styles.criteria)}>
                {criteria.map((label, index) => (
                  <li key={label} {...applyStyles(styles.criterion)}>
                    <span aria-hidden="true" {...applyStyles(styles.ordinal)}>
                      {index + 1}
                    </span>
                    <Text>{label}</Text>
                  </li>
                ))}
              </ol>
              {swiss ? <Caption as="p">{t("portal.rules.buchholz")}</Caption> : null}
              <Separator />
            </>
          ) : null}
          <Heading as="h3" className={typography.subtitle}>
            {t("competitionRules.results.title")}
          </Heading>
          <Text>{t("competitionRules.results.officialOnly")}</Text>
          <div {...applyStyles(styles.fact)}>
            <Caption as="span">{t("competitionRules.results.confirmation")}</Caption>
            <Text look="caption" weight="semibold">
              {t("competitionRules.results.windowValue")}
            </Text>
          </div>
          <Caption as="p">{t("competitionRules.results.fallback")}</Caption>
        </CardContent>
      </Card>
    </div>
  );
}

type RulesProgress = Pick<PortalProgress, "official" | "total">;

function emptyRulesAction(t: Translator, progress: RulesProgress | null, count: number) {
  if (progress && progress.total > 0) {
    return {
      destination: "calendar" as const,
      label: t("portal.viewCalendar"),
      detail:
        progress.official <= progress.total
          ? t("portal.calendar.roundSummary", progress)
          : undefined,
    };
  }
  if (count > 0) {
    return {
      destination: "teams" as const,
      label: t("portal.viewTeams"),
      detail: t("portal.confirmedTeams", { count }),
    };
  }
  return { destination: "cover" as const, label: t("portal.viewCover") };
}

export function PortalRulesView({
  rules,
  portalRef,
  progress = null,
  approvedTeamCount = 0,
}: {
  readonly progress?: RulesProgress | null;
  readonly approvedTeamCount?: number;
  readonly rules: Rules;
  readonly portalRef?: PortalRef;
}) {
  const { t } = useI18n();
  if (!rules.teams && rules.stages.length === 0) {
    return (
      <PortalEmptySection
        {...emptyRulesAction(t, progress, approvedTeamCount)}
        portalRef={portalRef}
        description={`${t("competitionRules.format.title")} · ${t(`competitionRules.format.${rules.format}`)}`}
        illustration={rulesUrl}
        title={t("portal.rules.empty.title")}
      />
    );
  }

  return (
    <div {...applyStyles(styles.columns)}>
      <div {...applyStyles(styles.stack)}>
        <Heading as="h2" className={typography.title}>
          {t("portal.rules.competitionTitle")}
        </Heading>
        {rules.stages.map((stage) => (
          <StageRules key={stage.stage} format={rules.format} stage={stage} portalRef={portalRef} />
        ))}
        <dl {...applyStyles(styles.limits)}>
          {rules.teams ? (
            <div {...applyStyles(styles.copy)}>
              <dt {...applyStyles(typography.caption, styles.term)}>{t("portal.rules.teams")}</dt>
              <dd {...applyStyles(typography.body, styles.value)}>
                {rules.teams.max === null
                  ? t("portal.rules.teams.min", { min: rules.teams.min })
                  : t("portal.rules.teams.range", { min: rules.teams.min, max: rules.teams.max })}
              </dd>
            </div>
          ) : null}
          <div {...applyStyles(styles.copy)}>
            <dt {...applyStyles(typography.caption, styles.term)}>{t("portal.rules.roster")}</dt>
            <dd {...applyStyles(typography.body, styles.value)}>
              {rules.maxRosterSize === null
                ? t("portal.rules.roster.default")
                : t("portal.rules.roster.value", { count: rules.maxRosterSize })}
            </dd>
          </div>
        </dl>
      </div>
      <PlatformRules rules={rules} />
    </div>
  );
}
