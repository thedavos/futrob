"use client";

import type { PlayerRecentProviderMatchDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Badge, typography, vis, type Icon, type IconWeight } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { HandshakeIcon, RectangleIcon, SoccerBallIcon, StarIcon } from "@phosphor-icons/react";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { playedAppearance, showsYellowCards } from "./player-match-view.ts";

const styles = stylex.create({
  strip: {
    display: "flex",
    minWidth: 0,
    maxWidth: "100%",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-start",
    columnGap: { default: "0.5rem", "@container (min-width: 37rem)": "1rem" },
    rowGap: "0.25rem",
  },
  mvp: { minWidth: 0, maxWidth: "100%" },
  mvpText: { overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" },
  badgeStrong: {
    fontWeight: 600,
    borderRadius: "var(--corner-md)",
  },
  rated: { color: colors.primary },
  icon: {
    width: "0.875rem",
    height: "0.875rem",
  },
  cqSrOnly: {
    position: {
      default: "absolute",
      "@container (min-width: 37rem)": "static",
    },
    width: {
      default: 1,
      "@container (min-width: 37rem)": "auto",
    },
    height: {
      default: 1,
      "@container (min-width: 37rem)": "auto",
    },
    padding: 0,
    margin: {
      default: -1,
      "@container (min-width: 37rem)": 0,
    },
    overflow: {
      default: "hidden",
      "@container (min-width: 37rem)": "visible",
    },
    clip: {
      default: "rect(0, 0, 0, 0)",
      "@container (min-width: 37rem)": "auto",
    },
    whiteSpace: {
      default: "nowrap",
      "@container (min-width: 37rem)": "normal",
    },
    borderWidth: 0,
  },
  mvpIcon: {
    color: colors.warning,
  },
  mvpLabel: {
    fontWeight: 500,
  },
  stat: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.25rem",
    color: colors.mutedForeground,
  },
  yellowIcon: {
    width: "0.875rem",
    height: "0.875rem",
    transform: "rotate(90deg)",
    color: colors.warning,
  },
  medium: {
    fontWeight: 500,
  },
  value: {
    fontVariantNumeric: "tabular-nums",
    color: colors.foreground,
  },
  valueStrong: {
    fontWeight: 600,
  },
});

export function MatchAppearanceStrip({
  item,
  mvpLabel,
  numberFormat,
  t,
}: {
  readonly item: PlayerRecentProviderMatchDto;
  readonly mvpLabel: string | null;
  readonly numberFormat: Intl.NumberFormat;
  readonly t: Translator;
}) {
  const appearance = playedAppearance(item);
  if (!appearance) return null;
  const showYellow = showsYellowCards(appearance.yellowCards);

  return (
    <div {...applyStyles(styles.strip)}>
      {mvpLabel ? (
        <MatchMvpBadge
          label={mvpLabel}
          text={
            appearance.isMvp && appearance.displayName === item.listedMvpDisplayName
              ? t("player.matches.mvp")
              : mvpLabel
          }
        />
      ) : null}
      <AppearanceStripStat
        icon={SoccerBallIcon}
        metric="recent-goals"
        numberFormat={numberFormat}
        t={t}
        unitKey="player.matches.appearance.goalsUnit"
        value={appearance.goals}
      />
      <AppearanceStripStat
        icon={HandshakeIcon}
        metric="recent-assists"
        numberFormat={numberFormat}
        t={t}
        unitKey="player.matches.appearance.assistsUnit"
        value={appearance.assists}
      />
      {showYellow ? (
        <AppearanceStripStat
          icon={RectangleIcon}
          iconStyle="yellow"
          iconWeight="fill"
          metric="recent-yellow"
          numberFormat={numberFormat}
          t={t}
          unitKey={null}
          value={appearance.yellowCards}
        />
      ) : null}
      <Badge
        variant={ratingBadgeVariant(appearance.rating)}
        className={[
          styles.badgeStrong,
          appearance.rating !== null && appearance.rating >= 7 && styles.rated,
        ]}
      >
        <StarIcon
          aria-hidden="true"
          data-metric-icon="recent-rating"
          weight="fill"
          {...applyStyles(styles.icon)}
        />
        <span {...applyStyles(vis.srOnly)}>
          <span {...applyStyles(styles.medium)}>{t("player.metric.rating")}</span>
        </span>
        {appearance.rating === null ? (
          <span data-size="empty" {...applyStyles(typography.caption)}>
            <span data-metric="recent-rating" {...applyStyles(styles.medium)}>
              {t("player.noData")}
            </span>
          </span>
        ) : (
          <span {...applyStyles(typography.subtitle)}>
            <span data-metric="recent-rating" {...applyStyles(styles.valueStrong)}>
              {numberFormat.format(appearance.rating)}
            </span>
          </span>
        )}
      </Badge>
    </div>
  );
}

function MatchMvpBadge({ label, text }: { readonly label: string; readonly text: string }) {
  return (
    <Badge data-mvp="" variant="warning" title={label} className={styles.mvp}>
      <StarIcon aria-hidden="true" weight="fill" {...applyStyles(styles.mvpIcon)} />
      <span {...applyStyles(styles.mvpLabel, styles.mvpText)}>{text}</span>
    </Badge>
  );
}

function AppearanceStripStat({
  icon: MetricIcon,
  iconStyle = "default",
  iconWeight = "regular",
  metric,
  numberFormat,
  t,
  unitKey,
  value,
}: {
  readonly icon: Icon;
  readonly iconStyle?: "default" | "yellow";
  readonly iconWeight?: IconWeight;
  readonly metric: string;
  readonly numberFormat: Intl.NumberFormat;
  readonly t: Translator;
  readonly unitKey:
    | "player.matches.appearance.goalsUnit"
    | "player.matches.appearance.assistsUnit"
    | null;
  readonly value: number | null;
}) {
  const unit =
    unitKey === null
      ? t("player.matches.metric.yellowCards")
      : value !== null
        ? t(unitKey, { count: value })
        : t(
            unitKey === "player.matches.appearance.goalsUnit"
              ? "player.metric.goals"
              : "player.metric.assists",
          );
  return (
    <span title={unit} {...applyStyles(styles.stat)}>
      <MetricIcon
        aria-hidden="true"
        data-metric-icon={metric}
        weight={iconWeight}
        {...applyStyles(iconStyle === "yellow" ? styles.yellowIcon : styles.icon)}
      />
      {value === null ? (
        <span data-size="empty" {...applyStyles(typography.caption)}>
          <span {...applyStyles(vis.srOnly)}>{unit} </span>
          <span data-metric={metric} {...applyStyles(styles.medium)}>
            {t("player.noData")}
          </span>
        </span>
      ) : (
        <>
          <span {...applyStyles(typography.caption, styles.value)}>
            <span data-metric={metric} {...applyStyles(styles.valueStrong)}>
              {numberFormat.format(value)}
            </span>
          </span>
          {unitKey === null ? (
            <span {...applyStyles(vis.srOnly)}>{unit}</span>
          ) : (
            <span {...applyStyles(typography.caption, styles.cqSrOnly)}>
              <span {...applyStyles(styles.medium)}>{unit}</span>
            </span>
          )}
        </>
      )}
    </span>
  );
}

function ratingBadgeVariant(rating: number | null): "primary" | "outline" {
  return rating !== null && rating >= 7 ? "primary" : "outline";
}
