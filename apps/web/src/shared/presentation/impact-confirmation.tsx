import type { FormEventHandler, ReactNode } from "react";
import { ClockCounterClockwiseIcon, WarningCircleIcon, type Icon } from "@phosphor-icons/react";
import {
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  applyStyles,
  Caption,
} from "@futrob/ui";
import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";

const styles = stylex.create({
  form: { display: "flex", flexDirection: "column", minHeight: 0 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    paddingInline: { default: "1.125rem", [media.md]: "1.375rem" },
    paddingTop: { default: "1rem", [media.md]: "1.375rem" },
    paddingBottom: "1rem",
  },
  context: { display: "flex", alignItems: "center", gap: "0.375rem", minWidth: 0 },
  name: { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  body: {
    display: "flex",
    flexDirection: "column",
    gap: "0.875rem",
    overflowY: "auto",
    overscrollBehavior: "contain",
    minHeight: 0,
    paddingInline: { default: "1.125rem", [media.md]: "1.375rem" },
    paddingBottom: "1.125rem",
  },
  facts: { display: "grid", gap: "0.625rem", color: colors.foreground, lineHeight: 1.5 },
  row: { display: "flex", gap: "0.625rem", alignItems: "flex-start" },
  icon: { flexShrink: 0, marginTop: "0.0625rem" },
  notice: {
    display: "flex",
    gap: "0.5rem",
    alignItems: "flex-start",
    marginTop: "0.25rem",
    paddingBlock: "0.625rem",
    paddingInline: "0.75rem",
    borderRadius: "var(--corner-lg)",
    fontSize: "var(--text-sm)",
    fontWeight: 500,
    backgroundColor: "color-mix(in srgb, currentColor 8%, var(--surface))",
  },
  danger: { color: colors.danger },
  warning: { color: colors.warning },
  primary: { color: colors.primary },
  footer: {
    flexShrink: 0,
    marginTop: 0,
    paddingBlock: "1rem",
    paddingInline: { default: "1.125rem", [media.md]: "1.375rem" },
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
  },
});

/** Inside an impact AlertDialogContent, only the consequences and optional fields scroll. */
export function ImpactConfirmation({
  icon: ActionIcon,
  title,
  context,
  tone,
  facts,
  notice,
  children,
  actions,
  onSubmit,
  pending,
}: {
  readonly icon: Icon;
  readonly title: string;
  readonly context?: readonly [Icon, string];
  readonly tone: "primary" | "warning" | "danger";
  readonly facts: readonly (readonly [Icon, string])[];
  readonly notice: string;
  readonly children?: ReactNode;
  readonly actions: ReactNode;
  readonly onSubmit?: FormEventHandler<HTMLFormElement>;
  readonly pending?: boolean;
}) {
  const NoticeIcon = tone === "primary" ? ClockCounterClockwiseIcon : WarningCircleIcon;
  const ContextIcon = context?.[0];
  const content = (
    <>
      <AlertDialogHeader className={styles.header} icon={<ActionIcon size={22} />} tone={tone}>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        {context && ContextIcon ? (
          <Caption as="span" className={styles.context}>
            <ContextIcon size={15} aria-hidden />
            <span {...applyStyles(styles.name)} title={context[1]}>
              {context[1]}
            </span>
          </Caption>
        ) : null}
      </AlertDialogHeader>
      <div {...applyStyles(styles.body)}>
        <AlertDialogDescription className={styles.facts}>
          {facts.map(([FactIcon, text]) => (
            <span key={text} {...applyStyles(styles.row)}>
              <FactIcon size={18} aria-hidden {...applyStyles(styles.icon)} />
              <span>{text}</span>
            </span>
          ))}
          <span {...applyStyles(styles.notice, styles[tone])}>
            <NoticeIcon size={18} aria-hidden {...applyStyles(styles.icon)} />
            <span>{notice}</span>
          </span>
        </AlertDialogDescription>
        {children}
      </div>
      <AlertDialogFooter className={styles.footer}>{actions}</AlertDialogFooter>
    </>
  );
  return onSubmit ? (
    <form {...applyStyles(styles.form)} noValidate aria-busy={pending} onSubmit={onSubmit}>
      {content}
    </form>
  ) : (
    content
  );
}
