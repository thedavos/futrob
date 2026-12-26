import type { ComparedPlayerDto } from "@futrob/api-contracts";
import { applyStyles, Caption } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CATEGORY_KEYS } from "../player-profile/player-profile-copy.ts";
import { styles } from "./player-insights.styles.ts";
import { radarPoint, radarOutline } from "./radar-geometry.ts";

const CENTER = { x: 160, y: 130 };
const RADIUS = 92;

/** Decorative: the attribute table beside it carries the same values. */
export function ComparedRadar({
  player,
  teammate,
  ownLabel,
}: {
  readonly player: ComparedPlayerDto;
  readonly teammate: ComparedPlayerDto;
  readonly ownLabel: string;
}) {
  const { t } = useI18n();
  const axes = player.radar.map(({ attribute }) => attribute);
  const lines = [
    { key: "own", radar: player.radar, name: ownLabel, tone: styles.own, dash: undefined },
    {
      key: "other",
      radar: teammate.radar,
      name: teammate.displayName,
      tone: styles.other,
      dash: "5 4",
    },
  ] as const;
  const path = (points: readonly { readonly x: number; readonly y: number }[]) =>
    points.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <div aria-hidden>
      <svg viewBox="0 0 320 250" {...applyStyles(styles.radar)}>
        <g fill="none" stroke="currentColor" {...applyStyles(styles.grid)}>
          {[25, 50, 75, 100].map((ring) => (
            <polygon
              key={ring}
              points={path(axes.map((_, i) => radarPoint(CENTER, RADIUS, i, axes.length, ring)))}
            />
          ))}
        </g>
        {axes.map((attribute, i) => {
          const label = radarPoint(CENTER, RADIUS + 16, i, axes.length, 100);
          const offset = label.x - CENTER.x;
          return (
            <text
              key={attribute}
              x={label.x}
              y={label.y}
              dominantBaseline="central"
              textAnchor={Math.abs(offset) < 1 ? "middle" : offset > 0 ? "start" : "end"}
              {...applyStyles(styles.axis)}
            >
              {t(CATEGORY_KEYS[attribute])}
            </text>
          );
        })}
        {lines.map(({ key, radar, tone, dash }) => {
          const outline = radarOutline(
            radar.map(({ score }) => score),
            CENTER,
            RADIUS,
          );
          return (
            <g key={key} {...applyStyles(tone)}>
              {outline.closed ? (
                <polygon
                  points={path(outline.points)}
                  fill="currentColor"
                  fillOpacity={0.14}
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeDasharray={dash}
                />
              ) : null}
              {outline.points.map(({ x, y }) => (
                <circle key={`${x}-${y}`} cx={x} cy={y} r={3} fill="currentColor" />
              ))}
            </g>
          );
        })}
      </svg>
      <div {...applyStyles(styles.legend)}>
        {lines.map(({ key, name, tone, dash }) => (
          <span key={key} {...applyStyles(styles.title, styles.name)}>
            <svg viewBox="0 0 24 8" {...applyStyles(styles.swatch, tone)}>
              <line
                x1="0"
                x2="24"
                y1="4"
                y2="4"
                stroke="currentColor"
                strokeWidth={3}
                strokeDasharray={dash}
              />
            </svg>
            <Caption as="span">{name}</Caption>
          </span>
        ))}
      </div>
    </div>
  );
}
