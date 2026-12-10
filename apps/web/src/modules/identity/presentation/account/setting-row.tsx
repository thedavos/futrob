import { useId, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Caption, Label, SectionTitle, Text } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";

const styles = stylex.create({
  group: { display: "flex", flexDirection: "column", gap: "0.75rem", minWidth: 0 },
  rows: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
    margin: 0,
    paddingBlock: 0,
    paddingInline: { default: "1rem", [media.md]: "1.25rem" },
    listStyle: "none",
    borderRadius: "var(--corner-xl)",
    backgroundColor: colors.surface,
  },
  row: {
    display: "flex",
    flexDirection: { default: "column", [media.md]: "row" },
    alignItems: { default: "stretch", [media.md]: "flex-start" },
    justifyContent: "space-between",
    gap: { default: "0.75rem", [media.md]: "1.5rem" },
    minWidth: 0,
    paddingBlock: "1rem",
    borderTopWidth: { default: 1, ":first-child": 0 },
    borderTopStyle: "solid",
    borderTopColor: colors.borderSubtle,
  },
  rowInline: {
    flexDirection: "row",
    alignItems: "center",
  },
  leading: { display: "flex", flexShrink: 0, alignSelf: "center" },
  head: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    minWidth: 0,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
  },
  copy: { display: "flex", flexDirection: "column", gap: "0.25rem", minWidth: 0 },
  label: { cursor: "default" },
  control: {
    display: "flex",
    flexDirection: "column",
    gap: "0.75rem",
    minWidth: 0,
    flexShrink: 0,
  },
  compact: { width: { default: "100%", [media.md]: "14rem" } },
  wide: { width: { default: "100%", [media.md]: "20rem" } },
  fit: { width: "auto", alignItems: "flex-end" },
});

type SettingRowProps = {
  readonly label: ReactNode;
  readonly description?: ReactNode;
  /** Makes the title a `<label>` for this control id. */
  readonly htmlFor?: string;
  readonly labelId?: string;
  readonly descriptionId?: string;
  /** Icon or avatar before the copy. */
  readonly leading?: ReactNode;
  /**
   * `compact` and `wide` stack below the copy under `md` (inputs, selects, choice groups);
   * `fit` stays beside it on every width (switches, badges, single buttons).
   */
  readonly control?: "compact" | "wide" | "fit";
  readonly as?: "div" | "li";
  readonly children?: ReactNode;
};

/** One setting: title and description on the left, its control on the right. */
export function SettingRow({
  label,
  description,
  htmlFor,
  labelId,
  descriptionId,
  leading,
  control = "compact",
  as: Tag = "div",
  children,
}: SettingRowProps) {
  const fit = control === "fit";
  return (
    <Tag data-slot="setting-row" {...applyStyles(styles.row, fit && styles.rowInline)}>
      <div {...applyStyles(styles.head)}>
        {leading ? <span {...applyStyles(styles.leading)}>{leading}</span> : null}
        <div {...applyStyles(styles.copy)}>
          {htmlFor ? (
            <Label className={styles.label} htmlFor={htmlFor} id={labelId}>
              {label}
            </Label>
          ) : (
            <Text id={labelId} weight="medium">
              {label}
            </Text>
          )}
          {description ? <Caption id={descriptionId}>{description}</Caption> : null}
        </div>
      </div>
      {children == null ? null : (
        <div {...applyStyles(styles.control, styles[control])}>{children}</div>
      )}
    </Tag>
  );
}

/** A titled run of `SettingRow`s on one surface, divided by subtle rules. */
export function SettingsGroup({
  title,
  description,
  headingLevel = "h3",
  list = false,
  children,
  footer,
}: {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly headingLevel?: "h2" | "h3";
  /** Renders the rows as a list; pass `SettingRow as="li"`. */
  readonly list?: boolean;
  /** The rows. Without them (loading, error) only the title, description and footer show. */
  readonly children?: ReactNode;
  /** Loading, status, errors and actions that belong to the whole group. */
  readonly footer?: ReactNode;
}) {
  const id = useId();
  const Rows = list ? "ul" : "div";
  return (
    <section aria-labelledby={id} {...applyStyles(styles.group)}>
      <div {...applyStyles(styles.copy)}>
        <SectionTitle as={headingLevel} id={id}>
          {title}
        </SectionTitle>
        {description ? <Caption>{description}</Caption> : null}
      </div>
      {children ? <Rows {...applyStyles(styles.rows)}>{children}</Rows> : null}
      {footer}
    </section>
  );
}
