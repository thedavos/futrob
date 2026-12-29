import { svgTextStyle } from "@/ui/text";
import { View } from "react-native";
import Svg, { Circle, G, Line, Polygon, Text as SvgText } from "react-native-svg";
import { theme } from "@/theme/theme";

type Axis = { readonly score: number | null; readonly label?: string };

const RADIUS = 91;
const RINGS = [18, 36, 54, 72, RADIUS];

/** Centered at the origin so the same plot can be embedded in the exported card. */
export function RadarPlot({
  axes,
  accent = theme.colors.primary,
  track = theme.colors["muted-foreground"],
  text = theme.colors.foreground,
}: {
  axes: readonly Axis[];
  accent?: string;
  track?: string;
  text?: string;
}) {
  // A missing score does not mean zero.
  const values = axes.flatMap(({ score, label }) => (score === null ? [] : [{ score, label }]));
  if (values.length < 3) return null;
  function point(index: number, radius: number) {
    const angle = (index / values.length) * 2 * Math.PI;
    return { x: Math.sin(angle) * radius, y: -Math.cos(angle) * radius };
  }
  function polygon(radius?: number) {
    return values
      .map(({ score }, i) => {
        const { x, y } = point(i, radius ?? (RADIUS * score) / 100);
        return x + "," + y;
      })
      .join(" ");
  }
  return (
    <G>
      {RINGS.map((radius) => (
        <Polygon
          key={radius}
          points={polygon(radius)}
          fill="none"
          stroke={track}
          strokeOpacity={1 / 3}
        />
      ))}
      {values.map((_, i) => {
        const { x, y } = point(i, RADIUS);
        return <Line key={i} x1={0} y1={0} x2={x} y2={y} stroke={track} strokeOpacity={1 / 3} />;
      })}
      <Polygon
        points={polygon()}
        fill={accent}
        fillOpacity={0.19}
        stroke={accent}
        strokeWidth={2.5}
      />
      {values.map(({ label, score }, i) => {
        const { x, y } = point(i, (RADIUS * score) / 100);
        const caption = point(i, 101);
        return (
          <G key={i}>
            <Circle cx={x} cy={y} r={4} fill={accent} />
            {label ? (
              <SvgText
                x={caption.x}
                y={caption.y + 4}
                textAnchor="middle"
                {...svgTextStyle("bold", 12, text)}
              >
                {label}
              </SvgText>
            ) : null}
          </G>
        );
      })}
    </G>
  );
}

/** Decorative. The list alongside it includes every attribute and score. */
export function RadarChart({ axes }: { axes: readonly Axis[] }) {
  if (axes.filter((axis) => axis.score !== null).length < 3) return null;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <Svg width="100%" height={157} viewBox="-110 -106 220 210">
        <RadarPlot axes={axes} />
      </Svg>
    </View>
  );
}
