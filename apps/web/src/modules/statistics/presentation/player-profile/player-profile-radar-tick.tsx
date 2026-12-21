import * as stylex from "@stylexjs/stylex";
import { applyStyles } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { chartCoordSchema } from "./player-profile-chart-coord.ts";

const styles = stylex.create({
  axisTick: {
    cursor: "pointer",
    fill: colors.mutedForeground,
    fontSize: "var(--text-xs)",
  },
  vertex: { cursor: "pointer", fill: colors.primary },
  active: { fill: colors.primary, fontWeight: 700 },
});

export type RadarPoint = {
  readonly category: string;
  readonly selected: boolean;
  readonly select: () => void;
};

export function RadarAxisTick({
  payload,
  points,
  textAnchor = "middle",
  x = 0,
  y = 0,
}: {
  readonly payload?: { readonly index?: number };
  readonly points: readonly RadarPoint[];
  readonly textAnchor?: "start" | "middle" | "end";
  readonly x?: number | string;
  readonly y?: number | string;
}) {
  const point = payload?.index === undefined ? undefined : points[payload.index];
  if (point === undefined) return null;
  const parsedX = chartCoordSchema.safeParse(x);
  const parsedY = chartCoordSchema.safeParse(y);
  if (!parsedX.success || !parsedY.success) return null;
  const tickX = parsedX.data;
  const tickY = parsedY.data;
  return (
    <text
      onPointerUp={point.select}
      textAnchor={textAnchor}
      x={tickX}
      y={tickY}
      dominantBaseline="central"
      {...applyStyles(styles.axisTick, point.selected && styles.active)}
    >
      {point.category}
    </text>
  );
}

// The list beside the chart provides the equivalent keyboard and screen-reader controls.
export function RadarVertex({
  payload: point,
  cx,
  cy,
}: {
  readonly payload?: RadarPoint;
  readonly cx?: number;
  readonly cy?: number;
}) {
  if (!point || cx === undefined || cy === undefined) return null;
  return (
    <g {...applyStyles(styles.vertex)} onPointerUp={point.select}>
      {point.selected && <circle cx={cx} cy={cy} r={9} opacity={0.25} />}
      <circle cx={cx} cy={cy} r={point.selected ? 4.5 : 3} />
      <circle cx={cx} cy={cy} r={22} fill="transparent" />
    </g>
  );
}
