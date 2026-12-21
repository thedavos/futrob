"use client";

import * as stylex from "@stylexjs/stylex";
import type { CompetitionFormatDto } from "@futrob/api-contracts";
import { applyStyles, Stat, StatLabel, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { MetricStatValue } from "@/shared/presentation/stats/metric-stat-value.tsx";
import { ShellPitch } from "@/shared/presentation/shell/shell-pitch.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { competitionDraftFormatLabel } from "./competition-draft-meta.ts";
import { FormatDiagram } from "./competition-format-picker.tsx";
import { estimateMatchCounts, parseExpectedTeams } from "./competition-format-estimate.ts";
import type { Legs } from "./competition-format-copy.ts";

const wide = "@container (min-width: 40rem)";
const styles = stylex.create({
  board: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    backgroundColor: colors.surface,
    borderRadius: "var(--corner-xl)",
    display: "grid",
    gap: "0.875rem",
    padding: { default: "1rem", [wide]: "1.25rem" },
  },
  pitch: {
    position: "absolute",
    width: "21rem",
    height: "21rem",
    right: "-5rem",
    top: "50%",
    transform: "translateY(-50%) rotate(-24deg)",
    zIndex: -1,
    pointerEvents: "none",
    color: colors.primary,
    opacity: 0.28,
  },
  heading: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: "0.5rem",
    flexWrap: "wrap",
  },
  title: { fontSize: "1rem", fontWeight: 600, margin: 0 },
  data: {
    display: "grid",
    alignItems: "center",
    gap: "1rem",
    gridTemplateColumns: { default: "minmax(0,1fr)", [wide]: "minmax(0,1.15fr) minmax(0,1fr)" },
  },
  graphic: {
    display: "flex",
    justifyContent: "space-evenly",
    alignItems: "center",
    gap: "1rem",
    color: colors.primary,
    minHeight: "6rem",
  },
  tree: { width: "100%", maxWidth: "16rem", height: "6.5rem", minWidth: 0 },
  symbol: {
    display: "grid",
    justifyItems: "center",
    color: colors.primary,
    gap: "0.375rem",
    textAlign: "center",
  },
  matches: { display: "grid", justifyItems: "center", flexShrink: 0, gap: "0.125rem" },
  value: {
    fontWeight: 700,
    fontSize: "1.75rem",
    lineHeight: 1.1,
    fontVariantNumeric: "tabular-nums",
  },
  facts: {
    display: "grid",
    gridTemplateColumns: "repeat(3,minmax(0,1fr))",
    gap: 0,
    alignItems: "center",
  },
  stat: {
    display: "grid",
    justifyItems: "center",
    minWidth: 0,
    textAlign: "center",
    paddingInline: "0.25rem",
  },
  divider: {
    borderInlineStartWidth: 1,
    borderInlineStartStyle: "solid",
    borderInlineStartColor: colors.border,
  },
  label: {
    color: colors.mutedForeground,
    whiteSpace: "normal",
    overflowWrap: "anywhere",
    textAlign: "center",
    fontSize: "var(--text-xs)",
  },
  hint: { color: colors.mutedForeground, margin: 0 },
});

export function FormatPlayEstimate({
  format,
  legs,
  expectedTeams,
  regularMatches,
  knockoutMatches,
}: {
  readonly format: CompetitionFormatDto;
  readonly legs: Legs;
  readonly expectedTeams: string;
  readonly regularMatches: 1 | 2;
  readonly knockoutMatches: 1 | 2;
}) {
  const { t } = useI18n();
  const teams = parseExpectedTeams(expectedTeams);
  const estimate =
    teams === null
      ? null
      : estimateMatchCounts(format, teams, legs, regularMatches, knockoutMatches);
  const counts = [
    [t("competitions.setup.estimate.teams"), teams],
    [
      t(
        format === "league"
          ? "competitions.setup.estimate.matchdays"
          : "competitions.setup.estimate.rounds",
      ),
      estimate?.rounds,
    ],
    [t("competitions.setup.estimate.encounters"), estimate?.encounters],
  ] as const;
  return (
    <section {...applyStyles(styles.board)}>
      <ShellPitch {...applyStyles(styles.pitch)} />
      <div {...applyStyles(styles.heading)}>
        <h2 {...applyStyles(styles.title)}>{t("competitions.setup.estimate.title")}</h2>
        <span {...applyStyles(typography.caption, styles.hint)}>
          {teams === null
            ? t("competitions.setup.estimate.needTeams")
            : t("competitions.setup.estimate.withTeams", { count: teams })}
        </span>
      </div>
      <div aria-live="polite" aria-atomic="true" {...applyStyles(styles.data)}>
        <div {...applyStyles(styles.graphic)}>
          {format === "knockout" && teams !== null && [2, 4, 8, 16].includes(teams) ? (
            <KnockoutTree teams={teams} />
          ) : (
            <div {...applyStyles(styles.symbol)}>
              <FormatDiagram format={format} />
              <span {...applyStyles(typography.caption)}>
                {competitionDraftFormatLabel(format, t)}
              </span>
            </div>
          )}
          <div {...applyStyles(styles.matches)}>
            <strong {...applyStyles(styles.value)}>{estimate?.matches ?? "—"}</strong>
            <span {...applyStyles(typography.caption, styles.label)}>
              {t("competitions.setup.estimate.matches")}
            </span>
          </div>
        </div>
        <div {...applyStyles(styles.facts)}>
          {counts.map(([label, value], index) => (
            <Stat key={label} align="center" className={[styles.stat, index > 0 && styles.divider]}>
              <MetricStatValue
                emptyLabel="—"
                size="compact"
                value={value == null ? null : String(value)}
              />
              <StatLabel className={styles.label}>{label}</StatLabel>
            </Stat>
          ))}
        </div>
      </div>
      <p {...applyStyles(typography.caption, styles.hint)}>
        {t("competitions.setup.estimate.notice")}
      </p>
    </section>
  );
}

// Other field sizes use the format symbol, so a schematic never invents byes or seeding.
function KnockoutTree({ teams }: { teams: number }) {
  const rounds = Math.log2(teams);
  const width = 240 / rounds;
  return (
    <svg viewBox="0 0 258 144" aria-hidden="true" fill="currentColor" {...applyStyles(styles.tree)}>
      {Array.from({ length: rounds }, (_, round) => {
        const count = teams / 2 ** round;
        const height = 144 / count;
        const x = 8 + round * width;
        return Array.from({ length: count }, (_, n) => {
          const y = (n + 0.5) * height;
          return (
            <g key={round + "-" + n}>
              <path
                d={`M${x} ${y} h${width / 2} v${((n % 2 === 0 ? 1 : -1) * height) / 2} h${width / 2}`}
                fill="none"
                stroke="currentColor"
                strokeOpacity=".6"
                strokeWidth="1.5"
              />
              <circle cx={x} cy={y} r={count > 8 ? 3 : 4.5} />
            </g>
          );
        });
      })}
      <circle cx={248} cy={72} r={7} />
    </svg>
  );
}
