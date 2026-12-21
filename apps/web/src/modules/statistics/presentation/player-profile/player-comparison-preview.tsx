import { useState } from "react";
import { TShirtIcon, TrendDownIcon, TrendUpIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Caption,
  Tabs,
  TabsContent,
  TabsIndicator,
  TabsList,
  TabsTrigger,
  typography,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { metricValues, metrics, type Metric, type Ready } from "./player-comparison-values.ts";
import { PitchLines } from "./player-role-ratings.tsx";
import { styles } from "./player-comparison-preview.styles.ts";

// Fictional, local data only. Never populate the player's profile cache with a demo.
const example = {
  status: "ready",
  previous: { rating: 7, goals: 0.4, assists: 0.6, accuracy: 0.79 },
  current: { rating: 7.6, goals: 0.8, assists: 0.4, accuracy: 0.86 },
  roles: [
    { role: "attack", count: 5, rating: 7.8 },
    { role: "midfield", count: 3, rating: 7.2 },
    { role: "defense", count: 2, rating: 6.2 },
  ],
} satisfies Ready;

const roleNames = {
  attack: "player.matchDetail.position.forward",
  midfield: "player.matchDetail.position.midfielder",
  defense: "player.matchDetail.position.defender",
} as const;

type SampleRole = keyof typeof roleNames;

export function PlayerComparisonPreview() {
  const { t } = useI18n();
  const [metric, setMetric] = useState<Metric>("rating");
  const [position, setPosition] = useState<SampleRole>("attack");
  return (
    <Tabs defaultValue="performance" className={styles.preview}>
      <div {...applyStyles(styles.header)}>
        <div {...applyStyles(styles.tabBar)}>
          <TabsList aria-label={t("plus.preview.example")}>
            <TabsTrigger value="performance">{t("plus.preview.performance")}</TabsTrigger>
            <TabsTrigger value="positions">{t("plus.preview.positions")}</TabsTrigger>
            <TabsIndicator />
          </TabsList>
        </div>
        <span {...applyStyles(typography.caption, styles.badge)}>{t("plus.preview.example")}</span>
      </div>
      <TabsContent value="performance" className={styles.panel}>
        <div role="group" aria-label={t("plus.metric")} {...applyStyles(styles.metrics)}>
          {(["rating", "goals", "assists", "accuracy"] as const).map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={metric === key}
              onClick={() => setMetric(key)}
              {...applyStyles(typography.caption, styles.choice, metric === key && styles.chosen)}
            >
              {t(key === "accuracy" ? "player.statistics.attribute.pass" : metrics[key])}
            </button>
          ))}
        </div>
        <SampleComparison metric={metric} />
      </TabsContent>
      <TabsContent value="positions" className={styles.panel}>
        <SamplePitch selected={position} select={setPosition} />
      </TabsContent>
    </Tabs>
  );
}

function SampleComparison({ metric }: { metric: Metric }) {
  const { t, locale } = useI18n();
  const v = metricValues(example, metric, locale);
  const down = (v.change ?? 0) < 0;
  const Trend = down ? TrendDownIcon : TrendUpIcon;
  return (
    <div {...applyStyles(styles.comparison)} aria-live="polite" aria-atomic="true">
      <div {...applyStyles(styles.bars)}>
        {(
          [
            ["plus.previous", v.previous, v.first],
            ["plus.current", v.current, v.last],
          ] as const
        ).map(([label, value, amount]) => (
          <div key={label}>
            <div {...applyStyles(styles.label)}>
              <Caption>{t(label)}</Caption>
              <strong {...applyStyles(typography.body, styles.value)}>{value}</strong>
            </div>
            <svg width="100%" height="6" aria-hidden {...applyStyles(styles.track)}>
              <rect width="100%" height="6" rx="3" fill="currentColor" />
              <rect
                width={String((amount ?? 0) * 100) + "%"}
                height="6"
                rx="3"
                fill="currentColor"
                {...applyStyles(label === "plus.current" ? styles.current : styles.previous)}
              />
            </svg>
          </div>
        ))}
      </div>
      <div {...applyStyles(styles.change)}>
        <strong {...applyStyles(typography.title, styles.delta, down && styles.negative)}>
          <Trend size={19} aria-hidden {...applyStyles(styles.arrow)} />
          {v.delta}
        </strong>
        <Caption>{t(`plus.preview.${metric}`)}</Caption>
      </div>
    </div>
  );
}

function SamplePitch({
  selected,
  select,
}: {
  selected: SampleRole;
  select: (role: SampleRole) => void;
}) {
  const { locale, t } = useI18n();
  const number = getNumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <div {...applyStyles(styles.positions)}>
      <div {...applyStyles(styles.pitch)} role="group" aria-label={t("plus.roles")}>
        <svg viewBox="0 0 200 128" aria-hidden {...applyStyles(styles.field)}>
          <PitchLines half />
        </svg>
        {example.roles.map(({ role, rating }) => (
          <button
            type="button"
            key={role}
            aria-pressed={selected === role}
            aria-label={t(roleNames[role]) + " · " + number.format(rating)}
            onClick={() => select(role)}
            {...applyStyles(styles.pin, styles[role])}
          >
            <strong
              {...applyStyles(
                typography.body,
                styles.marker,
                selected === role && styles.activeMarker,
              )}
            >
              {number.format(rating)}
            </strong>
          </button>
        ))}
      </div>
      <div {...applyStyles(styles.list)}>
        {example.roles.map(({ role, rating, count }) => (
          <button
            type="button"
            key={role}
            aria-pressed={selected === role}
            onClick={() => select(role)}
            {...applyStyles(typography.body, styles.row, selected === role && styles.activeRow)}
          >
            <TShirtIcon
              size={17}
              aria-hidden
              {...applyStyles(selected === role && styles.current)}
            />
            <span>{t(roleNames[role])}</span>
            <span {...applyStyles(typography.caption, styles.count)}>
              {t("player.matches.results.count", { count })}
            </span>
            <strong {...applyStyles(styles.rating, selected === role && styles.current)}>
              {number.format(rating)}
            </strong>
          </button>
        ))}
        <Caption role="status">{t(`plus.preview.${selected}`)}</Caption>
      </div>
    </div>
  );
}
