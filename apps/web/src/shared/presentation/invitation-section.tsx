import { Children, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, SectionTitle, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { CaretRightIcon, ClockIcon } from "@phosphor-icons/react";
import { calendarDaysBetween } from "@futrob/shared-kernel";
import { useI18n } from "./i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "./intl-formatters.ts";

const wide = "@container (min-width: 40rem)";
const styles = stylex.create({
  title: { display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.625rem" },
  muted: { color: colors.mutedForeground },
  list: {
    margin: 0,
    padding: 0,
    listStyleType: "none",
    backgroundColor: colors.card,
    borderRadius: "var(--corner-2xl)",
    borderStyle: "solid",
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  row: {
    display: "grid",
    gridTemplateColumns: {
      default: "auto minmax(0,1fr) auto",
      [wide]: "auto minmax(0,1fr) auto auto",
    },
    alignItems: "center",
    columnGap: { default: "0.625rem", [wide]: "0.875rem" },
    rowGap: "0.25rem",
    paddingInline: { default: "0.75rem", [wide]: "1.125rem" },
    paddingBlock: "1rem",
    minHeight: "5rem",
    width: "100%",
    textAlign: "start",
    color: colors.foreground,
    backgroundColor: { default: "transparent", ":hover": colors.muted },
    textDecorationLine: "none",
    cursor: "pointer",
    outlineOffset: -3,
    borderWidth: 0,
  },
  divider: {
    borderTopWidth: { default: 1, ":first-child": 0 },
    borderTopColor: colors.border,
    borderTopStyle: "solid",
  },
  icon: { gridRowEnd: { default: "span 2", [wide]: "span 1" } },
  copy: { display: "grid", gap: "0.125rem", overflowWrap: "anywhere" },
  meta: {
    gridColumnStart: { default: 2, [wide]: 3 },
    gridRowStart: { default: 2, [wide]: 1 },
    justifySelf: "start",
    display: "flex",
    alignItems: "center",
    gap: "1rem",
  },
  caret: {
    gridColumnStart: { default: 3, [wide]: 4 },
    gridRowStart: 1,
    gridRowEnd: { default: "span 2", [wide]: "span 1" },
    color: colors.mutedForeground,
  },
  expiry: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.375rem",
    color: colors.mutedForeground,
  },
  warning: {
    color: colors.warning,
    backgroundColor: "color-mix(in oklab, var(--warning) 12%, var(--card))",
    borderRadius: "var(--corner-md)",
    paddingInline: "0.5rem",
    paddingBlock: "0.25rem",
  },
  open: { display: { default: "none", [wide]: "inline" }, color: colors.primary },
});
export function InvitationSection({
  title,
  count,
  children,
}: {
  readonly title: string;
  readonly count: number;
  readonly children: ReactNode;
}) {
  return (
    <section>
      <SectionTitle className={styles.title}>
        {title}
        <span {...applyStyles(typography.caption, styles.muted)} aria-hidden>
          {count}
        </span>
      </SectionTitle>
      <ul {...applyStyles(styles.list)}>
        {Children.map(children, (child) => (
          <li {...applyStyles(styles.divider)}>{child}</li>
        ))}
      </ul>
    </section>
  );
}

export function InvitationExpiry({
  expiresAt,
  now,
}: {
  readonly expiresAt: Date;
  readonly now: Date;
}) {
  const { locale, t } = useI18n();
  const today = calendarDaysBetween(now, expiresAt) === 0;
  const date = getDateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: now.getFullYear() === expiresAt.getFullYear() ? undefined : "numeric",
  }).format(expiresAt);
  return (
    <time
      dateTime={expiresAt.toISOString()}
      {...applyStyles(typography.caption, styles.expiry, today && styles.warning)}
    >
      <ClockIcon size={16} aria-hidden />
      {today ? t("player.invitations.today") : t("player.invitations.expires", { date })}
    </time>
  );
}

export const invitationRow = applyStyles(styles.row);
export function InvitationRowContent({
  icon,
  name,
  meta,
  children,
  action,
}: {
  readonly icon: ReactNode;
  readonly name: string;
  readonly meta: ReactNode;
  readonly children: ReactNode;
  readonly action?: string;
}) {
  return (
    <>
      <span {...applyStyles(styles.icon)}>{icon}</span>
      <span {...applyStyles(styles.copy)}>
        <span {...applyStyles(typography.title)}>{name}</span>
        <span {...applyStyles(typography.caption, styles.muted)}>{children}</span>
      </span>
      <span {...applyStyles(styles.meta)}>
        {meta}
        {action ? <span {...applyStyles(typography.label, styles.open)}>{action}</span> : null}
      </span>
      <CaretRightIcon size={16} aria-hidden {...applyStyles(styles.caret)} />
    </>
  );
}
