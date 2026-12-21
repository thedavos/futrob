"use client";

import * as stylex from "@stylexjs/stylex";
import { applyStyles, Card, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import {
  StarIcon,
  SoccerBallIcon,
  HandshakeIcon,
  MedalIcon,
  CaretDownIcon,
} from "@phosphor-icons/react";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type { MatchHighlight, MatchHighlightKind } from "./provider-match-detail-model.ts";

const HIGHLIGHT_TITLE_KEYS = {
  mvp: "player.matchDetail.highlights.mvp",
  scorer: "player.matchDetail.highlights.scorer",
  playmaker: "player.matchDetail.highlights.playmaker",
  rival: "player.matchDetail.highlights.rival",
} as const satisfies Record<MatchHighlightKind, ParameterlessMessageKey>;

const icons = { mvp: StarIcon, scorer: SoccerBallIcon, playmaker: HandshakeIcon, rival: MedalIcon };
const styles = stylex.create({
  section: {
    minWidth: 0,
    paddingInline: { default: "1rem", "@container (min-width: 48rem)": "1.25rem" },
    paddingBlock: "0.875rem",
    containerType: "inline-size",
  },
  empty: { marginTop: "0.75rem", color: colors.mutedForeground },
  list: { marginTop: "0.375rem" },
  item: {
    borderTopStyle: "solid",
    borderTopWidth: { default: 1, ":first-child": 0 },
    borderTopColor: colors.border,
  },
  row: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0,1fr) auto 1rem",
      "@container (min-width: 21rem)": "minmax(0,1.1fr) minmax(0,1fr) auto 1rem",
    },
    columnGap: "0.625rem",
    alignItems: "center",
    minHeight: "var(--control-height-touch)",
    paddingBlock: "0.375rem",
    listStyle: "none",
  },
  interactive: {
    cursor: "pointer",
    color: { default: colors.foreground, ":hover": colors.primary },
    outlineColor: colors.primary,
    borderRadius: "var(--corner-sm)",
  },
  title: { display: "flex", alignItems: "center", gap: "0.5rem", color: colors.mutedForeground },
  icon: { color: colors.primary, flexShrink: 0 },
  star: { color: colors.warning },
  name: {
    fontWeight: 600,
    overflowWrap: "anywhere",
    gridColumn: { default: "1", "@container (min-width: 21rem)": "2" },
  },
  metric: {
    gridRow: { default: "1 / span 2", "@container (min-width: 21rem)": "1" },
    gridColumn: "-3",
    display: "flex",
    alignItems: "baseline",
    gap: "0.375rem",
    fontVariantNumeric: "tabular-nums",
    fontWeight: 600,
  },
  unit: { color: colors.mutedForeground },
  arrow: {
    gridColumn: "-2",
    gridRow: { default: "1 / span 2", "@container (min-width: 21rem)": "1" },
    color: colors.mutedForeground,
    transform: { default: null, ":is(details[open] *)": "rotate(180deg)" },
  },
  secondary: { paddingBottom: "0.75rem", color: colors.mutedForeground },
});

export function MatchHighlightsSection({
  highlights,
  numberFormat,
  percentFormat,
  t,
}: {
  readonly highlights: readonly MatchHighlight[];
  readonly numberFormat: Intl.NumberFormat;
  readonly percentFormat: Intl.NumberFormat;
  readonly t: Translator;
}) {
  return (
    <Card data-match-highlights="" className={styles.section}>
      <h2 {...applyStyles(typography.title)}>{t("player.matchDetail.highlights")}</h2>
      {highlights.length === 0 ? (
        <p {...applyStyles(typography.caption, styles.empty)}>
          {t("player.matchDetail.highlights.empty")}
        </p>
      ) : (
        <ul {...applyStyles(styles.list)}>
          {highlights.map((item) => (
            <HighlightItem
              item={item}
              key={`${item.kind}:${item.player.externalPlayerId}`}
              numberFormat={numberFormat}
              percentFormat={percentFormat}
              t={t}
            />
          ))}
        </ul>
      )}
    </Card>
  );
}

function HighlightItem({
  item,
  numberFormat,
  percentFormat,
  t,
}: {
  readonly item: MatchHighlight;
  readonly numberFormat: Intl.NumberFormat;
  readonly percentFormat: Intl.NumberFormat;
  readonly t: Translator;
}) {
  const primary = highlightPrimary(item, numberFormat, t);
  const secondary = highlightSecondary(item, numberFormat, percentFormat, t);
  const Icon = icons[item.kind];
  const row = (
    <>
      <span {...applyStyles(typography.caption, styles.title)}>
        <Icon
          aria-hidden
          size={18}
          {...applyStyles(styles.icon, item.kind === "mvp" && styles.star)}
        />
        {t(HIGHLIGHT_TITLE_KEYS[item.kind])}
      </span>
      <span {...applyStyles(typography.body, styles.name)}>{item.player.displayName}</span>
      <span {...applyStyles(typography.subtitle, styles.metric)}>
        {primary.value ?? t("player.noData")}
        <span {...applyStyles(typography.caption, styles.unit)}>{primary.label}</span>
      </span>
      {secondary ? <CaretDownIcon size={14} aria-hidden {...applyStyles(styles.arrow)} /> : null}
    </>
  );
  return (
    <li data-highlight={item.kind} {...applyStyles(styles.item)}>
      {secondary ? (
        <details>
          <summary {...applyStyles(styles.row, styles.interactive)}>{row}</summary>
          <p {...applyStyles(typography.caption, styles.secondary)}>{secondary}</p>
        </details>
      ) : (
        <div {...applyStyles(styles.row)}>{row}</div>
      )}
    </li>
  );
}

interface HighlightPrimary {
  readonly label: string;
  readonly value: string | null;
}

function highlightPrimary(
  item: MatchHighlight,
  numberFormat: Intl.NumberFormat,
  t: Translator,
): HighlightPrimary {
  switch (item.kind) {
    case "mvp":
    case "rival": {
      const primary: HighlightPrimary = {
        label: t("player.metric.rating"),
        value: item.rating === null ? null : numberFormat.format(item.rating),
      };
      return primary;
    }
    case "scorer": {
      const primary: HighlightPrimary = {
        label: t("player.metric.goals"),
        value: item.goals === null ? null : numberFormat.format(item.goals),
      };
      return primary;
    }
    case "playmaker": {
      const primary: HighlightPrimary = {
        label: t("player.metric.assists"),
        value: item.assists === null ? null : numberFormat.format(item.assists),
      };
      return primary;
    }
    default: {
      const _exhaustive: never = item;
      return _exhaustive;
    }
  }
}

function highlightSecondary(
  item: MatchHighlight,
  numberFormat: Intl.NumberFormat,
  percentFormat: Intl.NumberFormat,
  t: Translator,
): string | null {
  switch (item.kind) {
    case "mvp":
      return joinHighlightLines([
        item.assists === null
          ? null
          : t("player.matchDetail.highlights.assists", { count: item.assists }),
        passLine(item.passesMade, item.passAttempts, percentFormat, t),
      ]);
    case "scorer":
      return joinHighlightLines([
        item.shots === null
          ? null
          : t("player.matchDetail.highlights.shots", { count: item.shots }),
        item.rating === null
          ? null
          : t("player.matchDetail.highlights.rating", {
              rating: numberFormat.format(item.rating),
            }),
      ]);
    case "playmaker":
      return joinHighlightLines([
        passLine(item.passesMade, item.passAttempts, percentFormat, t),
        item.rating === null
          ? null
          : t("player.matchDetail.highlights.rating", {
              rating: numberFormat.format(item.rating),
            }),
      ]);
    case "rival":
      return joinHighlightLines([
        passLine(item.passesMade, item.passAttempts, percentFormat, t),
        item.tacklesMade === null
          ? null
          : t("player.matchDetail.highlights.tackles", { count: item.tacklesMade }),
      ]);
    default: {
      const _exhaustive: never = item;
      return _exhaustive;
    }
  }
}

function passLine(
  made: number | null,
  attempts: number | null,
  percentFormat: Intl.NumberFormat,
  t: Translator,
): string | null {
  if (made === null || attempts === null || attempts === 0) return null;
  return t("player.matchDetail.highlights.passAccuracy", {
    percent: percentFormat.format(made / attempts),
  });
}

function joinHighlightLines(parts: readonly (string | null)[]): string | null {
  const lines = parts.filter((part): part is string => part !== null);
  return lines.length === 0 ? null : lines.join(" · ");
}
