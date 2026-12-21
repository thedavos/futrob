import { SectionHeading } from "@/shared/presentation/section-heading.tsx";
import { useId, useRef, useState } from "react";
import type { PlayerGameProfileDto } from "@futrob/api-contracts";
import { ChartPolarIcon, TrendUpIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Caption,
  Heading,
  motion,
  Progress,
  ProgressIndicator,
  ProgressTrack,
  typography,
  vis,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
} from "recharts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { COMPONENT_KEYS, categoryLabel, formatComponentRaw } from "./player-profile-copy.ts";
import { preventChartMouseFocus } from "./player-profile-chart-focus.ts";
import {
  CHART_COLORS,
  attributeExtremes,
  defaultAttributeCategory,
  type AttributeCategory,
} from "./player-profile-model.ts";
import { profileLayout } from "./player-profile-layout.ts";
import { RadarAxisTick, RadarVertex } from "./player-profile-radar-tick.tsx";

const styles = stylex.create({
  panel: { containerType: "inline-size", padding: "0.75rem" },
  strength: { display: "flex", alignItems: "center", gap: "0.5rem", color: colors.mutedForeground },
  accent: { color: colors.primary },
  layout: {
    marginTop: "0.5rem",
    display: "grid",
    gap: "0.75rem",
    alignItems: "center",
    gridTemplateColumns: {
      default: "minmax(0,1fr)",
      "@container (36rem <= width < 54rem)": "repeat(2,minmax(0,1fr))",
      "@container (min-width: 54rem)": "minmax(0,1fr) minmax(0,1fr) minmax(0,1.2fr)",
    },
  },
  short: {
    gridTemplateColumns: {
      default: "minmax(0,1fr)",
      "@container (min-width: 36rem)": "repeat(2,minmax(0,1fr))",
    },
  },
  radar: { width: "100%", height: "12.5rem" },
  list: { listStyleType: "none", padding: 0, margin: 0 },
  category: {
    transitionProperty: "background-color, color",
    transitionDuration: "var(--duration-fast)",
    transitionTimingFunction: "var(--ease-emphasized)",
    display: "grid",
    alignItems: "center",
    gridTemplateColumns: "4.125rem minmax(0,1fr) 2rem",
    gap: "0.5rem",
    width: "100%",
    minHeight: { default: "2.5rem", [media.denseTouch]: "var(--control-height-touch)" },
    paddingInline: "0.625rem",
    paddingBlock: 0,
    borderWidth: 0,
    borderRadius: "var(--corner-md)",
    textAlign: "start",
    cursor: "pointer",
    color: colors.foreground,
    fontWeight: 600,
    backgroundColor: { default: "transparent", ":hover": colors.muted },
  },
  selected: {
    backgroundColor: "color-mix(in oklab, var(--primary) 9%, var(--surface))",
    color: colors.primary,
  },
  track: { height: "0.375rem", backgroundColor: colors.border },
  inactive: { backgroundColor: colors.mutedForeground },
  value: {
    fontVariantNumeric: "tabular-nums",
    textAlign: "end",
    fontSize: "var(--text-sm)",
    fontWeight: 700,
  },
  detail: {
    display: "flex",
    flexDirection: "column",
    gap: "0.625rem",
    alignSelf: "stretch",
    padding: "0.75rem",
    backgroundColor: "color-mix(in oklab, var(--background) 45%, var(--surface))",
    borderRadius: "var(--corner-lg)",
    gridColumn: { default: null, "@container (36rem <= width < 54rem)": "1/-1" },
  },
  shortDetail: { gridColumn: "auto" },
  score: {
    fontSize: "var(--text-xl)",
    fontWeight: 700,
    color: colors.primary,
    fontVariantNumeric: "tabular-nums",
  },
  components: { display: "grid", gap: "0.5rem" },
  component: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: "0.5rem",
  },
});

export function PlayerProfileAttributes({
  numberFormat,
  percentFormat,
  profile,
  t,
}: {
  readonly numberFormat: Intl.NumberFormat;
  readonly percentFormat: Intl.NumberFormat;
  readonly profile: PlayerGameProfileDto;
  readonly t: Translator;
}) {
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const [selectedKey, setSelectedKey] = useState<AttributeCategory["category"] | null>(null);
  const { attributes } = profile;
  const selected =
    attributes.find((c) => c.category === selectedKey) ?? defaultAttributeCategory(attributes);
  if (!selected) return null;
  const extremes = attributeExtremes(attributes);
  const radarData = attributes.map((c) => ({
    category: categoryLabel(c.category, t),
    score: c.score,
    selected: c === selected,
    select: () => setSelectedKey(c.category),
  }));
  const showRadar = attributes.length >= 3;
  const name = categoryLabel(selected.category, t);
  return (
    <section {...applyStyles(profileLayout.panel, styles.panel)}>
      <SectionHeading
        icon={ChartPolarIcon}
        title={t("player.statistics.attributes")}
        end={
          extremes && (
            <div {...applyStyles(typography.caption, styles.strength)}>
              <TrendUpIcon size={16} aria-hidden {...applyStyles(styles.accent)} />
              <span>{t("player.statistics.strength")}</span>
              <strong {...applyStyles(styles.accent)}>
                {categoryLabel(extremes.strength.category, t)}
              </strong>
            </div>
          )
        }
      />
      <div {...applyStyles(styles.layout, !showRadar && styles.short)}>
        {showRadar && (
          <div
            aria-hidden
            data-slot="player-chart"
            onMouseDown={preventChartMouseFocus}
            {...applyStyles(styles.radar)}
          >
            <ResponsiveContainer height="100%" width="100%">
              <RadarChart
                accessibilityLayer={false}
                data={radarData}
                margin={{ left: 62, right: 62, top: 16, bottom: 10 }}
                outerRadius="86%"
              >
                <PolarGrid stroke={CHART_COLORS.grid} />
                <PolarAngleAxis
                  dataKey="category"
                  stroke={CHART_COLORS.axis}
                  tick={<RadarAxisTick points={radarData} />}
                  tickLine={false}
                />
                <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                <Radar
                  dataKey="score"
                  fill={CHART_COLORS.radarFill}
                  isAnimationActive={false}
                  stroke={CHART_COLORS.radarStroke}
                  strokeWidth={2}
                  dot={<RadarVertex />}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        )}
        <ul
          ref={list}
          aria-label={t("player.statistics.attributes.select")}
          {...applyStyles(styles.list)}
        >
          {attributes.map((category, index) => {
            const active = category === selected;
            const label = categoryLabel(category.category, t);
            return (
              <li key={category.category}>
                <button
                  aria-controls={id}
                  aria-pressed={active}
                  aria-label={label + " " + category.score}
                  onClick={() => setSelectedKey(category.category)}
                  onKeyDown={(event) => {
                    const next = {
                      ArrowUp: index - 1,
                      ArrowLeft: index - 1,
                      ArrowDown: index + 1,
                      ArrowRight: index + 1,
                      Home: 0,
                      End: attributes.length - 1,
                    }[event.key];
                    if (next === undefined) return;
                    event.preventDefault();
                    const target = attributes[next];
                    if (!target) return;
                    setSelectedKey(target.category);
                    list.current?.children[next]?.querySelector("button")?.focus();
                  }}
                  type="button"
                  {...applyStyles(typography.caption, styles.category, active && styles.selected)}
                >
                  <span>{label}</span>
                  <Progress aria-hidden value={category.score}>
                    <ProgressTrack className={styles.track}>
                      <ProgressIndicator className={active ? undefined : styles.inactive} />
                    </ProgressTrack>
                  </Progress>
                  <span {...applyStyles(styles.value)}>{category.score}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div
          key={selected.category}
          id={id}
          {...applyStyles(motion.reveal, styles.detail, !showRadar && styles.shortDetail)}
        >
          <Heading as="h3" className={[profileLayout.header, profileLayout.title]}>
            <span>{name}</span>{" "}
            <span>
              <strong {...applyStyles(styles.score)}>{selected.score}</strong>{" "}
              <Caption as="span">/ 100</Caption>
            </span>
          </Heading>
          <ul {...applyStyles(styles.list, styles.components)}>
            {selected.components.map((component) => {
              const points = t("player.statistics.component.points", { points: component.points });
              return (
                <li key={component.key} {...applyStyles(typography.caption, styles.component)}>
                  <span>{t(COMPONENT_KEYS[component.key])}</span>
                  <strong title={points} {...applyStyles(styles.value)}>
                    {formatComponentRaw(component, numberFormat, percentFormat, t)}
                    <span {...applyStyles(vis.srOnly)}> · {points}</span>
                  </strong>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
