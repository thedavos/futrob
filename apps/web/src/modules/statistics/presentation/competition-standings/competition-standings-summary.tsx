import type { CompetitionStandingSnapshotDto } from "@futrob/api-contracts";
import { ShieldIcon, SoccerBallIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Caption,
  Score,
  Stat,
  StatGroup,
  StatLabel,
  StatHint,
  typography,
} from "@futrob/ui";
import stadium from "@/assets/landing-stadium-small.webp";
import trophy from "@/assets/trophy-league.webp";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { MetricStatValue } from "@/shared/presentation/stats/metric-stat-value.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import {
  leaderComparison,
  standingsTables,
  standingsTeamName,
  type StandingsSummary,
  type TeamNames,
} from "./competition-standings-model.ts";
import { summaryStyles as styles } from "./competition-standings-summary.styles.ts";

type Props = {
  readonly names: TeamNames;
  readonly summary: StandingsSummary;
  readonly t: Translator;
};

export function StandingsLeader({
  snapshot,
  names,
  summary,
  t,
}: Props & { readonly snapshot: CompetitionStandingSnapshotDto }) {
  const { leader } = summary;
  const table = standingsTables(snapshot)[0];
  if (!leader || !table || table.stageKind === "groups" || table.rows[0]?.swiss?.withdrawn)
    return null;
  const first = standingsTeamName(leader.teamId, names);
  if (first.kind !== "name") return null;
  const second = table.rows[1] && standingsTeamName(table.rows[1].teamId, names);
  const comparison = leaderComparison(snapshot);
  const metric = getNumberFormat(t.locale, {
    signDisplay: comparison?.field === "goalDifference" ? "exceptZero" : "auto",
  });
  const gap = leader.leadOverSecond;
  return (
    <section {...applyStyles(styles.hero)} aria-label={t("standings.legend.leader")}>
      <img src={stadium} alt="" {...applyStyles(styles.stadium)} />
      <div {...applyStyles(styles.shade)} />
      <img src={trophy} alt="" {...applyStyles(styles.trophy)} />
      <div {...applyStyles(styles.content)}>
        <span {...applyStyles(typography.caption, styles.label)}>
          {t("standings.summary.leader")}
        </span>
        <div {...applyStyles(styles.line)}>
          <h2 {...applyStyles(typography.heading, styles.title)}>{first.value}</h2>
          <Score as="span" size="table" className={styles.score}>
            {t("standings.summary.points", {
              points: getNumberFormat(t.locale).format(leader.points),
            })}
          </Score>
        </div>
        {gap !== null && (
          <p {...applyStyles(styles.reason)}>
            {gap > 0
              ? t("standings.summary.gap", { points: gap })
              : comparison
                ? t(`standings.summary.tie.${comparison.field}`)
                : t("standings.summary.leader.tied")}
          </p>
        )}
        {comparison && second?.kind === "name" && (
          <div {...applyStyles(styles.line, styles.pair)}>
            {[first.value, second.value].map((name, index) => (
              <span key={index} {...applyStyles(typography.caption, styles.club)}>
                <WorkspaceClubCrest className={styles.crest} imageUrl={null} name={name} />
                {name}{" "}
                <strong {...applyStyles(index === 0 && styles.lime)}>
                  {metric.format(index === 0 ? comparison.first : comparison.second)}
                </strong>
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function CompetitionStandingsSummary({ names, summary, t }: Props) {
  const integer = getNumberFormat(t.locale);
  const rate = getNumberFormat(t.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <section aria-label={t("standings.summary.label")}>
      <StatGroup className={styles.stats}>
        {(["bestAttack", "bestDefense"] as const).map((key) => {
          const metric = summary[key];
          const attack = key === "bestAttack";
          const Icon = attack ? SoccerBallIcon : ShieldIcon;
          const id = metric?.teamIds[0];
          const team = id && standingsTeamName(id, names);
          const label = team && team.kind === "name" ? team.value : null;
          const otherTeams = (metric?.teamIds.length ?? 1) - 1;
          return (
            <Stat key={key} className={[styles.stat, !attack && styles.divided]}>
              <StatLabel className={styles.statLabel}>
                <Icon size={16} aria-hidden {...applyStyles(styles.lime)} />
                {t(`standings.summary.${key}`)}
              </StatLabel>
              <div {...applyStyles(styles.line)}>
                <MetricStatValue
                  emptyLabel={t("standings.summary.unavailable")}
                  value={
                    metric
                      ? `${integer.format(metric.value)} ${t(attack ? "standings.col.goalsFor" : "standings.col.goalsAgainst")}`
                      : null
                  }
                />
                {label && (
                  <Caption as="span">
                    {otherTeams
                      ? t("standings.summary.tiedTeams", { team: label, count: otherTeams })
                      : label}
                  </Caption>
                )}
                {metric && !otherTeams && metric.perMatch !== null && (
                  <StatHint>
                    {t("standings.summary.perMatch", { rate: rate.format(metric.perMatch) })}
                  </StatHint>
                )}
              </div>
            </Stat>
          );
        })}
      </StatGroup>
    </section>
  );
}
