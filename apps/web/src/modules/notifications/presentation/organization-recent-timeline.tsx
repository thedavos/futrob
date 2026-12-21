import { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { CaretDownIcon, CaretRightIcon, CaretUpIcon } from "@phosphor-icons/react";
import type { ActivityEntryDto } from "@futrob/api-contracts";
import { calendarDaysBetween } from "@futrob/shared-kernel";
import { applyStyles, Button, Caption, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat, getRelativeTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { activityRowView } from "./activity-view.ts";

const PREVIEW_LIMIT = 4;
const mobile = "@container (max-width: 36rem)";
const styles = stylex.create({
  list: { containerType: "inline-size", listStyleType: "none", margin: 0, padding: 0 },
  day: {
    display: "block",
    color: colors.mutedForeground,
    marginBlock: "0.5rem",
    fontWeight: 600,
    "::first-letter": { textTransform: "uppercase" },
  },
  row: {
    display: "flex",
    alignItems: "center",
    minHeight: "2.875rem",
    gap: "0.75rem",
    textDecorationLine: "none",
    color: colors.foreground,
    borderRadius: "var(--corner-md)",
    paddingBlock: "0.375rem",
    position: "relative",
  },
  link: { backgroundColor: { default: null, ":hover": colors.muted } },
  node: {
    display: "grid",
    placeItems: "center",
    width: "2rem",
    height: "2rem",
    flexShrink: 0,
    zIndex: 1,
    color: colors.mutedForeground,
    backgroundColor: colors.muted,
    borderRadius: "var(--corner-full)",
  },
  rail: {
    position: "absolute",
    left: "1rem",
    top: "50%",
    height: "100%",
    width: 1,
    backgroundColor: colors.border,
  },
  urgent: { color: colors.danger },
  waiting: { color: colors.info },
  resolved: { color: colors.primary },
  copy: {
    display: "grid",
    alignItems: "center",
    gridTemplateColumns: { default: "minmax(0, 2fr) minmax(0, 3fr)", [mobile]: "minmax(0, 1fr)" },
    columnGap: "1rem",
    rowGap: "0.125rem",
    flex: 1,
    minWidth: 0,
    overflowWrap: "anywhere",
  },
  title: { fontWeight: 600 },
  arrow: { color: colors.mutedForeground, flexShrink: 0 },
  expand: {
    width: "100%",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    borderRadius: 0,
    color: colors.mutedForeground,
  },
});

export function OrganizationRecentTimeline({
  activities,
  now = new Date(),
}: {
  readonly activities: readonly ActivityEntryDto[];
  readonly now?: Date | undefined;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const remaining = activities.length - PREVIEW_LIMIT;
  const relative = getRelativeTimeFormat(locale, { numeric: "auto" });
  const full = getDateTimeFormat(locale, { dateStyle: "long", timeStyle: "short" });
  const rows = (expanded ? activities : activities.slice(0, PREVIEW_LIMIT)).map((entry) => {
    const view = activityRowView(entry, now);
    return { ...view, day: calendarDaysBetween(now, view.at) };
  });
  return (
    <>
      <ul id={id} aria-label={t("activity.recent.title")} {...applyStyles(styles.list)}>
        {rows.map(
          ({ id: key, at, day, titleKey, subtitle, icon: Icon, tone, destination }, index) => {
            const content = (
              <>
                {rows[index + 1]?.day === day && <span aria-hidden {...applyStyles(styles.rail)} />}
                <span aria-hidden {...applyStyles(styles.node, tone !== "default" && styles[tone])}>
                  <Icon size={16} />
                </span>
                <span {...applyStyles(styles.copy)}>
                  <span {...applyStyles(typography.body, styles.title)}>{t(titleKey)}</span>
                  {subtitle && <Caption as="span">{subtitle}</Caption>}
                </span>
                {destination && (
                  <CaretRightIcon aria-hidden size={14} {...applyStyles(styles.arrow)} />
                )}
              </>
            );
            return (
              <li key={key}>
                {rows[index - 1]?.day !== day && (
                  <time
                    dateTime={at.toISOString()}
                    {...applyStyles(typography.caption, styles.day)}
                  >
                    {relative.format(day, "day")}
                  </time>
                )}
                {destination ? (
                  <Link
                    {...destination}
                    title={full.format(at)}
                    {...applyStyles(styles.row, styles.link)}
                  >
                    {content}
                  </Link>
                ) : (
                  <div title={full.format(at)} {...applyStyles(styles.row)}>
                    {content}
                  </div>
                )}
              </li>
            );
          },
        )}
      </ul>
      {remaining > 0 && (
        <Button
          dense
          variant="ghost"
          className={[typography.caption, styles.expand]}
          aria-controls={id}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? t("activity.recent.less") : t("activity.recent.more", { count: remaining })}
          {expanded ? (
            <CaretUpIcon aria-hidden size={16} />
          ) : (
            <CaretDownIcon aria-hidden size={16} />
          )}
        </Button>
      )}
    </>
  );
}
