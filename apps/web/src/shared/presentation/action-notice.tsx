import type { ComponentProps, ReactNode } from "react";
import { ArrowRightIcon, type Icon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { Alert, AlertTitle, AlertDescription, applyStyles, Button } from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";

const styles = stylex.create({
  frame: { containerType: "inline-size", minWidth: 0 },
  row: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      "@container (min-width: 27rem)": "minmax(0, 1fr) auto",
    },
    alignItems: "center",
    columnGap: "0.75rem",
    rowGap: "0.125rem",
  },
  copy: {
    display: "flex",
    flexDirection: { default: "column", "@container (min-width: 48rem)": "row" },
    alignItems: "baseline",
    flexWrap: "wrap",
    columnGap: "0.75rem",
    rowGap: "0.125rem",
    minWidth: 0,
  },
  description: { maxWidth: "100%" },
  full: { display: { default: "none", "@container (min-width: 27rem)": "inline" } },
  compact: { display: { default: "inline", "@container (min-width: 27rem)": "none" } },
  action: {
    justifySelf: "start",
    maxWidth: "100%",
    paddingLeft: 0,
    paddingRight: 0,
    whiteSpace: "normal",
    color: { default: "var(--alert-accent)", ":disabled": "var(--muted-foreground)" },
    backgroundColor: { default: "transparent", ":hover": "transparent", ":active": "transparent" },
    minHeight: {
      default: "var(--control-height-dense)",
      [media.maxSm]: "var(--control-height-touch)",
      "@media (pointer: coarse)": "var(--control-height-touch)",
    },
  },
  label: {
    display: "inline-flex",
    justifyContent: "center",
    alignItems: "center",
    gap: "0.375rem",
    minHeight: "2rem",
    paddingInline: "0.75rem",
    paddingBlock: "0.25rem",
    borderRadius: "var(--corner-md)",
    fontSize: "var(--text-xs)",
    lineHeight: 1.4,
    backgroundColor: {
      default: "color-mix(in srgb, currentColor 11%, transparent)",
      [stylex.when.ancestor(":hover")]: "color-mix(in srgb, currentColor 18%, transparent)",
    },
  },
});

type ActionButtonProps = Pick<
  ComponentProps<typeof Button>,
  "onClick" | "render" | "role" | "disabled" | "aria-busy" | "aria-label" | "children"
>;

export function NoticeAction({ children, ...props }: ActionButtonProps) {
  return (
    <Button {...props} dense variant="ghost" className={styles.action}>
      <span {...applyStyles(styles.label)}>{children}</span>
    </Button>
  );
}

/** Use the space available beside the badge, including in paired notices and dialogs. */
export function NoticeRow({ children }: { readonly children: ReactNode }) {
  return (
    <div {...applyStyles(styles.frame)}>
      <div {...applyStyles(styles.row)}>{children}</div>
    </div>
  );
}

type ActionNoticeProps = {
  readonly tone: "warning" | "primary";
  readonly icon: Icon;
  readonly title: string;
  readonly description: string;
  readonly compactDescription?: string;
  readonly action: string;
  readonly button: ActionButtonProps;
};

export function ActionNotice({
  tone,
  icon,
  title,
  description,
  compactDescription,
  action,
  button,
}: ActionNoticeProps) {
  return (
    <Alert variant={tone} icon={icon} role="group">
      <NoticeRow>
        <div role="status" {...applyStyles(styles.copy)}>
          <AlertTitle>{title}</AlertTitle>
          <AlertDescription className={styles.description}>
            {compactDescription ? (
              <>
                <span {...applyStyles(styles.full)}>{description}</span>
                <bdi {...applyStyles(styles.compact)}>{compactDescription}</bdi>
              </>
            ) : (
              description
            )}
          </AlertDescription>
        </div>
        <NoticeAction {...button}>
          {action}
          <ArrowRightIcon aria-hidden size={16} />
        </NoticeAction>
      </NoticeRow>
    </Alert>
  );
}
