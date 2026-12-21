import { useState, type ReactNode } from "react";
import { TrendDownIcon, TrendUpIcon, MinusIcon, CaretRightIcon } from "@phosphor-icons/react";
import type { GetMyGameProfileResponse } from "@futrob/api-contracts";
import { applyStyles, Caption, Heading, typography } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { RoleRatings } from "./player-role-ratings.tsx";
import { profileLayout } from "./player-profile-layout.ts";
import { styles } from "./player-comparison.styles.ts";

type Insights = NonNullable<Extract<GetMyGameProfileResponse, { status: "ready" }>["insights"]>;
type Ready = Extract<Insights, { status: "ready" }>;
const metrics = {
  rating: "player.metric.rating",
  goals: "player.metric.goals",
  assists: "player.metric.assists",
  accuracy: "plus.passes",
} as const;
type Metric = keyof typeof metrics;
export function PlayerComparison({
  insights,
  periodFilter,
}: {
  insights: Insights;
  periodFilter: ReactNode;
}) {
  const { t } = useI18n();
  if (insights.status === "partial") return <Caption>{t("plus.partial")}</Caption>;
  if (insights.status === "insufficient")
    return (
      <div {...applyStyles(profileLayout.panel, styles.progress)}>
        <div {...applyStyles(styles.stack)}>
          <div {...applyStyles(profileLayout.header)}>
            <Heading as="h3" className={profileLayout.title}>
              {t("plus.blocks")}
            </Heading>
            <strong {...applyStyles(typography.body, styles.lime)}>{insights.count}/10</strong>
          </div>
          <div aria-hidden {...applyStyles(styles.segments)}>
            {Array.from({ length: 10 }, (_, i) => (
              <span key={i} {...applyStyles(styles.segment, i < insights.count && styles.done)} />
            ))}
          </div>
          <Caption>{t("plus.few")}</Caption>
        </div>
        {periodFilter}
      </div>
    );
  return (
    <div {...applyStyles(styles.grid)}>
      <MetricComparison insights={insights} />
      <RoleRatings roles={insights.roles} />
    </div>
  );
}

function metricValues(insights: Ready, key: Metric, locale: string) {
  const percent = key === "accuracy";
  const number = getNumberFormat(locale, {
    maximumFractionDigits: 2,
    minimumFractionDigits: percent ? 0 : 1,
  });
  const signed = getNumberFormat(locale, { maximumFractionDigits: 2, signDisplay: "exceptZero" });
  const before = insights.previous[key],
    now = insights.current[key];
  const scale = percent ? 1 : key === "rating" ? 10 : Math.max(1, before ?? 0, now ?? 0);
  const format = (v: number | null) =>
    v === null ? "—" : number.format(v * (percent ? 100 : 1)) + (percent ? " %" : "");
  const change =
    before === null || now === null
      ? null
      : Number(((now - before) * (percent ? 100 : 1)).toFixed(2));
  const height = (v: number | null) => (v === null ? null : Math.min(1, Math.max(0, v / scale)));
  return {
    key,
    previous: format(before),
    current: format(now),
    first: height(before),
    last: height(now),
    change,
    delta: change === null ? "—" : signed.format(change) + (percent ? " pp" : ""),
  };
}
type Values = ReturnType<typeof metricValues>;
function Delta({ value }: { value: Values }) {
  const up = value.change !== null && value.change > 0,
    down = value.change !== null && value.change < 0;
  const Mark = up ? TrendUpIcon : down ? TrendDownIcon : MinusIcon;
  return (
    <span
      {...applyStyles(
        typography.caption,
        styles.delta,
        up && styles.positive,
        down && styles.negative,
      )}
    >
      {value.change !== null ? <Mark size={16} aria-hidden /> : null}
      {value.delta}
    </span>
  );
}

function MetricComparison({ insights }: { insights: Ready }) {
  const { t, locale } = useI18n();
  const [selected, setSelected] = useState<Metric | null>(null);
  const values = (["rating", "goals", "assists", "accuracy"] as const).map((key) =>
    metricValues(insights, key, locale),
  );
  const focused = values.find((v) => v.key === selected);
  const rating = values[0].change;
  return (
    <section aria-label={t("plus.compare")} {...applyStyles(profileLayout.panel, styles.stack)}>
      <Heading as="h3" className={profileLayout.title}>
        {t("plus.blocks")}
      </Heading>
      <div {...applyStyles(typography.caption, styles.legend)}>
        <span {...applyStyles(styles.pair)}>
          <i {...applyStyles(styles.key)} />
          {t("plus.previous")}
        </span>
        <span {...applyStyles(styles.pair)}>
          <i {...applyStyles(styles.key, styles.done)} />
          {t("plus.current")}
        </span>
      </div>
      <div>
        {values.map((v, index) => {
          const pressed = selected === v.key;
          return (
            <div key={v.key} {...applyStyles(index > 0 && styles.divider)}>
              <button
                type="button"
                aria-pressed={pressed}
                onClick={() => setSelected(pressed ? null : v.key)}
                aria-label={
                  t(metrics[v.key]) +
                  ", " +
                  t("plus.previous") +
                  " " +
                  v.previous +
                  ", " +
                  t("plus.current") +
                  " " +
                  v.current +
                  ", " +
                  t("plus.delta") +
                  " " +
                  v.delta
                }
                {...applyStyles(typography.body, styles.row, pressed && styles.selected)}
              >
                <span {...applyStyles(styles.stack)}>
                  <span {...applyStyles(styles.values)}>
                    <span>{t(metrics[v.key])}</span>
                    <span {...applyStyles(typography.caption, styles.pair)}>
                      {v.previous}
                      <span aria-hidden>→</span>
                      <strong {...applyStyles(typography.body, styles.value)}>{v.current}</strong>
                    </span>
                  </span>
                  <svg
                    width="100%"
                    height="14"
                    viewBox="0 0 100 14"
                    preserveAspectRatio="none"
                    aria-hidden
                    {...applyStyles(styles.tracks)}
                  >
                    {[v.first, v.last].map((amount, i) => (
                      <g key={i} transform={i ? "translate(0 9)" : undefined}>
                        <rect width="100" height="5" rx=".7" ry="2.5" fill="currentColor" />
                        {amount !== null ? (
                          <rect
                            width={amount * 100}
                            height="5"
                            rx=".7"
                            ry="2.5"
                            fill="currentColor"
                            {...applyStyles(i ? styles.lime : styles.muted)}
                          />
                        ) : null}
                      </g>
                    ))}
                  </svg>
                </span>
                <Delta value={v} />
                <CaretRightIcon
                  aria-hidden
                  size={13}
                  {...applyStyles(styles.caret, pressed && styles.expanded)}
                />
              </button>
            </div>
          );
        })}
      </div>
      <div aria-live="polite">
        {focused ? (
          <MetricDetail value={focused} />
        ) : (
          <Caption>
            {rating !== null
              ? t(rating > 0 ? "plus.up" : rating < 0 ? "plus.down" : "plus.equal") + " "
              : null}
            {t("plus.choose")}
          </Caption>
        )}
      </div>
    </section>
  );
}

function MetricDetail({ value }: { value: Values }) {
  const { t } = useI18n();
  const { first, last, change, key } = value;
  if (change === null || first === null || last === null)
    return <Caption>{t("plus.missing")}</Caption>;
  const direction = change > 0 ? 0 : change < 0 ? 1 : 2;
  const messages =
    key === "accuracy"
      ? (["plus.passUp", "plus.passDown", "plus.passEqual"] as const)
      : key === "rating"
        ? (["plus.up", "plus.down", "plus.equal"] as const)
        : (["plus.trendUp", "plus.trendDown", "plus.trendEqual"] as const);
  const y1 = 84 - 72 * first,
    y2 = 84 - 72 * last;
  return (
    <div {...applyStyles(styles.detail)}>
      <div {...applyStyles(profileLayout.header)}>
        <strong {...applyStyles(typography.body, styles.value)}>{t(metrics[key])}</strong>
        <Delta value={value} />
      </div>
      <Caption>{t(messages[direction])}</Caption>
      <svg
        aria-hidden
        viewBox="0 0 300 96"
        preserveAspectRatio="none"
        width="100%"
        height={84}
        {...applyStyles(styles.lime)}
      >
        <path
          d="M10 12H290 M10 48H290 M10 84H290"
          strokeDasharray="3 4"
          stroke="currentColor"
          {...applyStyles(styles.tracks)}
        />
        <path d={`M10 ${y1} L290 ${y2} V96 H10Z`} fill="currentColor" opacity=".08" />
        <line
          x1="10"
          y1={y1}
          x2="290"
          y2={y2}
          stroke="currentColor"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        <line
          x1="10"
          y1={y1}
          x2="10"
          y2={y1}
          strokeLinecap="round"
          strokeWidth="9"
          vectorEffect="non-scaling-stroke"
          stroke="currentColor"
          {...applyStyles(styles.muted)}
        />
        <line
          x1="290"
          y1={y2}
          x2="290"
          y2={y2}
          strokeLinecap="round"
          strokeWidth="9"
          vectorEffect="non-scaling-stroke"
          stroke="currentColor"
        />
      </svg>
      <div {...applyStyles(profileLayout.header)}>
        <div>
          <strong {...applyStyles(typography.title)}>{value.previous}</strong>
          <Caption>{t("plus.previous")}</Caption>
        </div>
        <div {...applyStyles(styles.end)}>
          <strong {...applyStyles(typography.title, styles.lime)}>{value.current}</strong>
          <Caption>{t("plus.current")}</Caption>
        </div>
      </div>
    </div>
  );
}
