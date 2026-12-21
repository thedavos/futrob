"use client";

import { useId } from "react";
import {
  applyStyles,
  applyProps,
  Avatar,
  AvatarFallback,
  Badge,
  Card,
  Stat,
  StatLabel,
  typography,
  vis,
} from "@futrob/ui";
import { HandshakeIcon, SoccerBallIcon, StarIcon, TargetIcon } from "@phosphor-icons/react";
import { initialsFromName } from "@/shared/presentation/initials-from-name.ts";
import { MetricStatValue } from "@/shared/presentation/stats/metric-stat-value.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { providerPositionLabelKey, type PlayedAppearance } from "./provider-match-detail-model.ts";
import { ratingTone, ratioLabel } from "./provider-match-detail-roster-view.ts";
import { styles } from "./provider-match-detail-summary-performance.styles.ts";

interface PerformanceProps {
  readonly appearance: PlayedAppearance;
  readonly numberFormat: Intl.NumberFormat;
  readonly t: Translator;
}

const stats = [
  { metric: "rating", icon: StarIcon, label: "player.metric.rating" },
  { metric: "goals", icon: SoccerBallIcon, label: "player.metric.goals" },
  { metric: "assists", icon: HandshakeIcon, label: "player.metric.assists" },
  { metric: "shots", icon: TargetIcon, label: "player.metric.shots" },
] as const;

export function YourPerformanceSection({ appearance, numberFormat, t }: PerformanceProps) {
  const id = useId();
  const positionKey = appearance.position ? providerPositionLabelKey(appearance.position) : null;
  const positionLabel = appearance.position
    ? positionKey
      ? t(positionKey)
      : appearance.position
    : t("player.position.unknown");
  const minutesLabel =
    appearance.minutesPlayed === null
      ? null
      : t("player.matchDetail.minutesPlayed", { minutes: appearance.minutesPlayed });
  const identityMeta = [positionLabel, minutesLabel].filter(
    (part): part is string => part !== null,
  );

  return (
    <Card aria-labelledby={id} data-personal-summary="" className={styles.strip}>
      <h2 id={id} {...applyStyles(vis.srOnly)}>
        {t("player.matchDetail.performance")}
      </h2>
      <div {...applyStyles(styles.identity)}>
        <Avatar className={styles.avatar}>
          <AvatarFallback className={styles.lime}>
            {initialsFromName(appearance.displayName)}
          </AvatarFallback>
        </Avatar>
        <div {...applyStyles(styles.identityCopy)}>
          <div {...applyStyles(styles.nameRow)}>
            <p {...applyStyles(typography.subtitle, styles.name)}>{appearance.displayName}</p>
            {appearance.isMvp === true ? (
              <Badge variant="warning">
                <StarIcon aria-hidden />
                {t("player.matches.mvp")}
              </Badge>
            ) : null}
          </div>
          <p {...applyStyles(typography.caption, styles.secondary)}>{identityMeta.join(" · ")}</p>
        </div>
      </div>
      <ul {...applyStyles(styles.list)}>
        {stats.map(({ metric, icon: Icon, label }) => {
          const value = appearance[metric];
          const tone = metric === "rating" ? ratingTone(value) : undefined;
          return (
            <li
              key={metric}
              data-performance-item={metric}
              data-rating-tone={tone}
              {...applyStyles(styles.item)}
            >
              <span {...applyStyles(styles.icon, styles.lime)}>
                <Icon size={22} aria-hidden />
              </span>
              <Stat className={styles.stat}>
                <StatLabel className={styles.label}>{t(label)}</StatLabel>
                <MetricStatValue
                  className={
                    value === null
                      ? styles.empty
                      : [styles.value, !!tone && tone !== "normal" && styles.rating]
                  }
                  emptyLabel={t("player.noData")}
                  metric={metric}
                  value={value === null ? null : numberFormat.format(value)}
                />
              </Stat>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

const precision = [
  {
    metric: "passesMade",
    attempts: "passAttempts",
    label: "player.metric.passesMade",
    accuracy: "passAccuracy",
    description: "player.matchDetail.performance.passAccuracy",
  },
  {
    metric: "tacklesMade",
    attempts: "tackleAttempts",
    label: "player.metric.tacklesMade",
    accuracy: "tackleAccuracy",
    description: "player.matchDetail.performance.tackleAccuracy",
  },
] as const;

export function PerformanceBreakdown({
  appearance,
  numberFormat,
  percentFormat,
  t,
}: PerformanceProps & { readonly percentFormat: Intl.NumberFormat }) {
  const id = useId();
  return (
    <Card className={styles.breakdown} aria-labelledby={id}>
      <h2 id={id} {...applyStyles(typography.title)}>
        {t("player.matchDetail.performance.breakdown")}
      </h2>
      {precision.map(({ metric, attempts, label, accuracy, description }) => {
        const made = appearance[metric];
        const total = appearance[attempts];
        const fraction = made !== null && total !== null && total > 0 ? made / total : null;
        return (
          <div key={metric} {...applyStyles(styles.skill)}>
            <span {...applyStyles(typography.caption, styles.label)}>{t(label)}</span>
            {made !== null && total !== null ? (
              <span data-metric={metric} {...applyStyles(typography.caption, styles.secondary)}>
                {ratioLabel(made, total, numberFormat)}
              </span>
            ) : null}
            <span
              {...applyStyles(
                typography.subtitle,
                styles.accuracy,
                (made === null || total === null) && styles.missingRatio,
              )}
            >
              <span {...applyStyles(vis.srOnly)}>{t(description)} </span>
              <span data-metric={accuracy}>
                {fraction === null ? t("player.noData") : percentFormat.format(fraction)}
              </span>
            </span>
            {fraction === null ? null : (
              <div aria-hidden {...applyStyles(styles.track)}>
                <div {...applyProps(undefined, { width: `${fraction * 100}%` }, styles.fill)} />
              </div>
            )}
          </div>
        );
      })}
      <div {...applyStyles(styles.skill)}>
        <span {...applyStyles(typography.caption, styles.label)}>
          {t("player.matchDetail.performance.cards")}
        </span>
        {(["yellowCards", "redCards"] as const).map((metric) => {
          const label = t(
            metric === "yellowCards" ? "player.metric.yellowCards" : "player.metric.redCards",
          );
          const value = appearance[metric];
          return (
            <span
              key={metric}
              title={label}
              {...applyStyles(typography.subtitle, styles.cardCount)}
            >
              <span {...applyStyles(vis.srOnly)}>{label} </span>
              <span
                aria-hidden
                {...applyStyles(styles.card, metric === "redCards" && styles.red)}
              />
              <span data-metric={metric}>
                {value === null ? t("player.noData") : numberFormat.format(value)}
              </span>
            </span>
          );
        })}
      </div>
    </Card>
  );
}
