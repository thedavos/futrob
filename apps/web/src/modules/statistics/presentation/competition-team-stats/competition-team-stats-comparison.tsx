import { useState } from "react";
import type { TeamCompetitionStatsDto } from "@futrob/api-contracts";
import { applyStyles, Button, SectionTitle } from "@futrob/ui";
import { SwapIcon, CaretDownIcon, CaretUpIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { ComparisonPicker, ComparisonMetric, type ComparisonSlot } from "../ranking-comparison.tsx";
import { styles } from "../ranking-comparison.styles.ts";
import {
  TEAM_STATS_METRIC_COLUMNS,
  teamStatsCell,
  teamStatsLeader,
  type TeamStatsMetricColumn,
  type TeamStatsView,
} from "./competition-team-stats-model.ts";
import type { TeamNamesState } from "./competition-team-stats-state.ts";
import {
  MetricCell,
  COLUMN_LABEL,
  type TeamStatsFormats,
} from "./competition-team-stats-metric.tsx";

const local = stylex.create({
  heading: {
    display: "flex",
    gap: "0.375rem",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
  },
  panel: { paddingBottom: "1rem" },
});
const featured: readonly TeamStatsMetricColumn[] = [
  "rating",
  "goals",
  "assists",
  "shots",
  "passesMade",
  "tacklesMade",
  "saves",
];
const all = [
  "rating" as const,
  ...TEAM_STATS_METRIC_COLUMNS.filter(
    (c) => c !== "rating" && c !== "minutes" && c !== "matchesPlayed",
  ),
];

export function TeamStatsComparison({
  left,
  right,
  teams,
  names,
  view,
  t,
  formats,
  onChange,
}: {
  readonly left: TeamCompetitionStatsDto;
  readonly right: TeamCompetitionStatsDto;
  readonly teams: readonly TeamCompetitionStatsDto[];
  readonly names: TeamNamesState;
  readonly view: TeamStatsView;
  readonly t: Translator;
  readonly formats: TeamStatsFormats;
  readonly onChange: (ids: readonly [string, string]) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const Caret = expanded ? CaretUpIcon : CaretDownIcon;
  const swap = () => onChange([right.teamId, left.teamId]);
  const nameOf = (id: string) => (names.kind === "ready" ? (names.names[id] ?? id) : id);
  const picker = (slot: ComparisonSlot) => {
    const team = slot === "A" ? left : right;
    const name = nameOf(team.teamId);
    return (
      <ComparisonPicker
        slot={slot}
        name={name}
        crest={name}
        label={t("teamPerformance.pick", { slot, team: name })}
        caption={
          t("competition.teamStats.record", {
            matches: team.matchesPlayed,
            minutes: formats.count.format(team.minutes),
          }) + (team.partial.minutes ? "*" : "")
        }
        optionCount={teams.length - 1}
        options={() =>
          teams
            .filter((row) => row.teamId !== team.teamId)
            .map((row) => ({ id: row.teamId, label: nameOf(row.teamId) }))
        }
        onChoose={(id) => {
          if (id === left.teamId || id === right.teamId) swap();
          else onChange(slot === "A" ? [id, right.teamId] : [left.teamId, id]);
        }}
      />
    );
  };
  return (
    <>
      <div {...applyStyles(local.heading)}>
        <SectionTitle>{t("teamPerformance.compare")}</SectionTitle>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          {...applyStyles(styles.swap)}
        >
          {t(expanded ? "competition.teamStats.showLess" : "competition.teamStats.showAll")}{" "}
          <Caret aria-hidden size={13} />
        </button>
      </div>
      <section
        aria-label={t("teamPerformance.compare")}
        {...applyStyles(styles.panel, local.panel)}
      >
        <div {...applyStyles(styles.head)}>
          {picker("A")}
          <Button
            size="icon"
            dense
            variant="outline"
            onClick={swap}
            aria-label={t("competition.teamStats.swap")}
          >
            <SwapIcon aria-hidden size={16} />
          </Button>
          {picker("B")}
        </div>
        <div {...applyStyles(styles.metrics)}>
          {(expanded ? all : featured).map((column) => (
            <ComparisonMetric
              wideNumbers
              key={column}
              label={t(COLUMN_LABEL[column])}
              total={column === "rating"}
              max={teamStatsLeader(teams, view, column)?.value ?? 0}
              left={teamStatsCell(left, view, column).value}
              right={teamStatsCell(right, view, column).value}
              format={(_, slot) => (
                <MetricCell
                  team={slot === "A" ? left : right}
                  view={view}
                  column={column}
                  formats={formats}
                  t={t}
                />
              )}
            />
          ))}
        </div>
      </section>
    </>
  );
}
