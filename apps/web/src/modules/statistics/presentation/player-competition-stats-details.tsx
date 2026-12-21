import { SectionDetail } from "@/shared/presentation/section-heading.tsx";
import type { ReactNode } from "react";
import type { PlayerPersonalStatsDto } from "@futrob/api-contracts";
import { applyStyles, Caption, typography, vis } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { competitionMetric, type StatView } from "./competition-statistics.ts";
import { styles } from "./player-competition-stats.styles.ts";

const facets = [
  {
    id: "attack",
    metrics: ["goals", "assists", "shots"],
    made: "goals",
    attempts: "shots",
    label: "conversion",
  },
  {
    id: "passing",
    metrics: ["passesMade", "passAttempts"],
    made: "passesMade",
    attempts: "passAttempts",
    label: "passing",
  },
  {
    id: "defense",
    metrics: ["tacklesMade", "tackleAttempts", "saves"],
    made: "tacklesMade",
    attempts: "tackleAttempts",
    label: "tackling",
  },
  { id: "discipline", metrics: ["yellowCards", "redCards"] },
] as const;
type Facet = (typeof facets)[number];
type Efficiency = Exclude<Facet, { id: "discipline" }>;
export type StatsProps = {
  readonly stats: PlayerPersonalStatsDto;
  readonly unit: StatView;
  readonly t: Translator;
  readonly format: Intl.NumberFormat;
};

export function PartialMark({ t }: { readonly t: Translator }) {
  return (
    <>
      <span aria-hidden {...applyStyles(styles.marker)}>
        *
      </span>
      <span {...applyStyles(vis.srOnly)}>{t("competition.teamStats.partial.marker")}</span>
    </>
  );
}

export function StatRing({
  ratio,
  tone,
  children,
}: {
  readonly ratio: number | null;
  readonly tone: Efficiency["id"];
  readonly children: ReactNode;
}) {
  return (
    <div {...applyStyles(styles.ring)}>
      <svg
        viewBox="0 0 100 100"
        fill="none"
        stroke="currentColor"
        strokeWidth={7}
        aria-hidden
        {...applyStyles(styles.circle)}
      >
        <circle cx={50} cy={50} r={44} {...applyStyles(styles.track)} />
        {ratio !== null && ratio > 0 ? (
          <circle
            cx={50}
            cy={50}
            r={44}
            pathLength={1}
            strokeDasharray={`${Math.min(ratio, 1)} 1`}
            strokeLinecap="round"
            {...applyStyles(styles[tone])}
          />
        ) : null}
      </svg>
      {children}
    </div>
  );
}

function EfficiencyIndicator({
  stats,
  facet,
  t,
  format,
}: Omit<StatsProps, "unit"> & { readonly facet: Efficiency }) {
  // Totals can only be compared when both observations cover the same matches.
  const { value: made, partial: partialMade } = competitionMetric(stats, "totals", facet.made);
  const { value: attempts, partial: partialAttempts } = competitionMetric(
    stats,
    "totals",
    facet.attempts,
  );
  function efficiency() {
    if (partialMade || partialAttempts)
      return { ratio: null, hint: t("player.competitionStats.sample") };
    if (made === null || attempts === null || made > attempts)
      return { ratio: null, hint: t("player.noData") };
    if (attempts === 0) return { ratio: null, hint: t("player.competitionStats.noAttempts") };
    return {
      ratio: made / attempts,
      hint: t("player.competitionStats.fraction", {
        made: format.format(made),
        attempts: format.format(attempts),
      }),
    };
  }
  const { ratio, hint } = efficiency();
  return (
    <div {...applyStyles(styles.badge)}>
      <StatRing ratio={ratio} tone={facet.id}>
        {ratio === null ? "—" : `${Math.round(ratio * 100)}%`}
      </StatRing>
      <div {...applyStyles(styles.note)}>
        <strong>{t(`player.competitionStats.${facet.label}`)}</strong>
        <Caption as="p">{hint}</Caption>
      </div>
    </div>
  );
}

export function PlayerStatsDetails({ stats, unit, format, t }: StatsProps) {
  function reading(key: Facet["metrics"][number]) {
    const cell = competitionMetric(stats, unit, key);
    return (
      <>
        {cell.value === null ? t("player.noData") : format.format(cell.value)}
        {cell.partial ? <PartialMark t={t} /> : null}
      </>
    );
  }
  return (
    <div>
      {facets.map((facet) => {
        const key = facet.metrics[0];
        return (
          <SectionDetail
            key={facet.id}
            defaultOpen={facet.id === "attack"}
            title={t(`competition.teamStats.${facet.id}`)}
            summary={
              <>
                {t(`player.metric.${key}`)} · {reading(key)}
              </>
            }
          >
            <div {...applyStyles(styles.body)}>
              <dl {...applyStyles(styles.list)}>
                {facet.metrics.map((metric) => (
                  <div key={metric} {...applyStyles(typography.body, styles.row)}>
                    <dt>{t(`player.metric.${metric}`)}</dt>
                    <dd {...applyStyles(styles.number)}>{reading(metric)}</dd>
                  </div>
                ))}
              </dl>
              {facet.id !== "discipline" ? (
                <EfficiencyIndicator stats={stats} t={t} format={format} facet={facet} />
              ) : null}
            </div>
          </SectionDetail>
        );
      })}
    </div>
  );
}
