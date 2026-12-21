import { useState } from "react";
import { SwapIcon } from "@phosphor-icons/react";
import { applyStyles, typography } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { ComparisonMetric, ComparisonPicker, type ComparisonSlot } from "../ranking-comparison.tsx";
import { styles } from "../ranking-comparison.styles.ts";
import {
  TEAM_PERFORMANCE_METRICS,
  teamPerformanceWeight,
  type TeamPerformanceRowView,
} from "./team-performance-model.ts";

type ScoredTeam = TeamPerformanceRowView & { readonly score: number; readonly position: number };
type Pair = Record<ComparisonSlot, ScoredTeam>;
const other = (slot: ComparisonSlot) => (slot === "A" ? "B" : "A");

export function useTeamComparison(rows: readonly TeamPerformanceRowView[]) {
  const [picked, setPicked] = useState<Record<ComparisonSlot, string> | null>(null);
  const [target, setTarget] = useState<ComparisonSlot>("B");
  const teams = rows.filter(
    (row): row is ScoredTeam => row.score !== null && row.position !== null,
  );
  const [first, second] = teams;
  if (!first || !second) return null;
  // Resolve IDs against the latest snapshot so a refresh cannot retain stale names or scores.
  const a = teams.find((team) => team.teamId === picked?.A);
  const b = teams.find((team) => team.teamId === picked?.B);
  const pair: Pair = a && b ? { A: a, B: b } : { A: first, B: second };
  function choose(slot: ComparisonSlot, id: string) {
    const opposite = other(slot);
    const swap = id === pair[opposite].teamId;
    setPicked(
      swap
        ? { A: pair.B.teamId, B: pair.A.teamId }
        : { A: pair.A.teamId, B: pair.B.teamId, [slot]: id },
    );
    setTarget(opposite);
  }
  return { teams, pair, target, setTarget, choose };
}

export type TeamComparisonControls = NonNullable<ReturnType<typeof useTeamComparison>>;

function name(team: ScoredTeam, t: Translator) {
  return team.name ?? t("teamPerformance.fallback", { position: String(team.position) });
}

function summary({ A, B }: Pair, t: Translator) {
  if (A.score === B.score) return t("teamPerformance.draw", { score: String(A.score) });
  const [winner, runner] = A.score > B.score ? [A, B] : [B, A];
  const lead = t("teamPerformance.lead", {
    team: name(winner, t),
    gap: winner.score - runner.score,
  });
  // The biggest gap in raw values may not have the largest impact on the index.
  const gaps = winner.components.map(({ contribution }, index) => {
    const rival = runner.components[index]?.contribution;
    return contribution === null || rival == null ? 0 : contribution - rival;
  });
  const max = Math.max(...gaps);
  const metric = TEAM_PERFORMANCE_METRICS[gaps.indexOf(max)];
  if (!metric || max <= 0 || gaps.filter((gap) => Math.abs(gap - max) < 1e-9).length !== 1)
    return lead;
  return `${lead} ${t("teamPerformance.advantage", { metric: t(`teamPerformance.metric.${metric}`) })}`;
}

const maxWeight = Math.max(...TEAM_PERFORMANCE_METRICS.map(teamPerformanceWeight));

export function TeamComparison({
  controls,
  t,
}: {
  readonly controls: TeamComparisonControls;
  readonly t: Translator;
}) {
  const [points, setPoints] = useState(false);
  const { teams, pair, choose } = controls;
  const decimal = getNumberFormat(t.locale, { maximumFractionDigits: 1 });
  const format = (value: number | null) => (value === null ? "—" : decimal.format(value));
  const picker = (slot: ComparisonSlot) => {
    const current = pair[slot];
    const caption = t("teamPerformance.place", {
      position: String(current.position),
      count: current.encounters,
    });
    return (
      <ComparisonPicker
        slot={slot}
        name={name(current, t)}
        caption={caption}
        crest={current.name ?? undefined}
        label={t("teamPerformance.pick", { slot, team: name(current, t) })}
        optionCount={teams.length - 1}
        options={() =>
          teams
            .filter((team) => team.teamId !== current.teamId)
            .map((team) => ({ id: team.teamId, label: `${team.position} · ${name(team, t)}` }))
        }
        onChoose={(id) => choose(slot, id)}
      />
    );
  };
  const key = points ? "contribution" : "value";
  return (
    <section aria-label={t("teamPerformance.compare")} {...applyStyles(styles.panel)}>
      <div {...applyStyles(styles.head)}>
        {picker("A")}
        <span aria-hidden="true" {...applyStyles(typography.caption, styles.vs)}>
          VS
        </span>
        {picker("B")}
      </div>
      <div {...applyStyles(styles.metrics)}>
        <ComparisonMetric
          left={pair.A.score}
          right={pair.B.score}
          max={100}
          format={format}
          label={t("teamPerformance.index")}
          total
        />
        {pair.A.components.map((component, index) => (
          <ComparisonMetric
            key={component.metric}
            left={component[key]}
            right={pair.B.components[index]?.[key] ?? null}
            max={points ? maxWeight : 100}
            format={format}
            label={t(
              component.metric === "results"
                ? "teamPerformance.metric.results"
                : component.metric === "recentForm"
                  ? "teamPerformance.metric.recentForm"
                  : `teamPerformance.short.${component.metric}`,
            )}
          />
        ))}
      </div>
      <div {...applyStyles(typography.caption, styles.footer)}>
        <span aria-live="polite">{points ? t("teamPerformance.rounded") : summary(pair, t)}</span>
        <button
          type="button"
          {...applyStyles(styles.hint, styles.swap)}
          onClick={() => setPoints(!points)}
        >
          {t(points ? "teamPerformance.values" : "teamPerformance.points")}
          <SwapIcon size={15} aria-hidden />
        </button>
      </div>
    </section>
  );
}
