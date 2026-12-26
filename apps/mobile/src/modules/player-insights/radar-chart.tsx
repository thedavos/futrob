import { View } from "react-native";
import Svg, { Circle, Line, Polygon, Text as SvgText } from "react-native-svg";
import type { ComparedPlayerDto, PlayerFindingDto } from "@futrob/api-contracts";
import { theme } from "@/theme/theme";

type Attribute = PlayerFindingDto["attribute"];
export interface RadarSeries {
  readonly id: string;
  readonly radar: ComparedPlayerDto["radar"];
  readonly color: "chart-1" | "chart-2";
  /** The second series is also dashed, so it never depends on color alone. */
  readonly dashed?: boolean;
}

const SIZE = 280;
const CENTER = SIZE / 2;
const RADIUS = 88;
const RINGS = [0.25, 0.5, 0.75, 1];

function point(index: number, count: number, distance: number) {
  const angle = (index / count) * 2 * Math.PI - Math.PI / 2;
  return { x: CENTER + Math.cos(angle) * distance, y: CENTER + Math.sin(angle) * distance };
}

const toPoints = (points: readonly { x: number; y: number }[]) =>
  points.map(({ x, y }) => `${x},${y}`).join(" ");

/** Attributes every series has: a missing score would draw a false zero. */
export function comparableAttributes(series: readonly RadarSeries[]): Attribute[] {
  const [first] = series;
  if (!first) return [];
  return first.radar
    .map(({ attribute }) => attribute)
    .filter((attribute) =>
      series.every(({ radar }) =>
        radar.some((item) => item.attribute === attribute && item.score !== null),
      ),
    );
}

/** Overlaid 0–100 radars. Decorative: the rows beside it carry the same values as text. */
export function RadarChart({
  series,
  labels,
}: {
  series: readonly RadarSeries[];
  labels: Record<Attribute, string>;
}) {
  const axes = comparableAttributes(series);
  if (axes.length < 3) return null;
  const ring = (scale: number) =>
    toPoints(axes.map((_, index) => point(index, axes.length, RADIUS * scale)));

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={{ alignItems: "center" }}
    >
      <Svg width="100%" height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
        {RINGS.map((scale) => (
          <Polygon
            key={scale}
            points={ring(scale)}
            fill="none"
            stroke={theme.colors.border}
            strokeWidth={1}
          />
        ))}
        {axes.map((attribute, index) => {
          const end = point(index, axes.length, RADIUS);
          const label = point(index, axes.length, RADIUS + 20);
          const side =
            Math.abs(label.x - CENTER) < 8 ? "middle" : label.x > CENTER ? "start" : "end";
          return [
            <Line
              key={`${attribute}-axis`}
              x1={CENTER}
              y1={CENTER}
              x2={end.x}
              y2={end.y}
              stroke={theme.colors.border}
              strokeWidth={1}
            />,
            <SvgText
              key={`${attribute}-label`}
              x={side === "start" ? label.x - 12 : side === "end" ? label.x + 12 : label.x}
              y={label.y + 4}
              textAnchor={side}
              fill={theme.colors["muted-foreground"]}
              fontFamily={theme.fontFamily.medium}
              fontSize={12}
            >
              {labels[attribute]}
            </SvgText>,
          ];
        })}
        {series.map(({ id, radar, color, dashed }) => {
          const vertices = axes.map((attribute, index) => {
            const score = radar.find((item) => item.attribute === attribute)?.score ?? 0;
            return point(index, axes.length, (score / 100) * RADIUS);
          });
          return [
            <Polygon
              key={`${id}-area`}
              points={toPoints(vertices)}
              fill={theme.colors[color]}
              fillOpacity={0.16}
              stroke={theme.colors[color]}
              strokeWidth={2}
              strokeDasharray={dashed ? "6 4" : undefined}
            />,
            ...vertices.map(({ x, y }, index) => (
              <Circle key={`${id}-${axes[index]}`} cx={x} cy={y} r={3} fill={theme.colors[color]} />
            )),
          ];
        })}
      </Svg>
    </View>
  );
}
