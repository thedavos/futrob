import { useId, useState, type ReactElement, type ReactNode } from "react";
import { CaretRightIcon, type Icon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Heading, TextLink, typography } from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";

const styles = stylex.create({
  header: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s2,
    rowGap: space.s1,
    minWidth: 0,
    minHeight: "2.25rem",
    overflowWrap: "anywhere",
  },
  title: { display: "flex", alignItems: "center", gap: space.s2, minWidth: 0 },
  icon: {
    display: "grid",
    placeItems: "center",
    flexShrink: 0,
    width: "1.875rem",
    height: "1.875rem",
    borderRadius: "var(--corner-md)",
    color: colors.primary,
    backgroundColor: "color-mix(in oklab, var(--primary) 9%, transparent)",
  },
  end: { display: "flex", alignItems: "center", minWidth: 0, marginInlineStart: "auto" },
  link: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s1,
    fontWeight: 500,
    minHeight: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
    textDecorationLine: { default: "none", ":hover": "underline" },
    textUnderlineOffset: "0.1875rem",
  },
  disclosure: { borderTopColor: colors.border, borderTopWidth: 1, borderTopStyle: "solid" },
  trigger: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    minHeight: "var(--control-height-touch)",
    width: "100%",
    paddingInline: 0,
    paddingBlock: space.s2,
    backgroundColor: "transparent",
    borderWidth: 0,
    color: { default: colors.foreground, ":hover": colors.primary },
    cursor: "pointer",
    textAlign: "start",
    overflowWrap: "anywhere",
    outlineColor: colors.primary,
    outlineOffset: 2,
  },
  arrow: { flexShrink: 0, color: colors.mutedForeground },
  expanded: { transform: "rotate(90deg)", color: colors.primary },
  summary: { marginInlineStart: "auto", textAlign: "end", color: colors.mutedForeground },
});

/** Use an icon on an independent card. Plain headings share the same baseline above lists. */
export function SectionHeading({
  id,
  title,
  icon: Glyph,
  end,
  children,
}: Readonly<{
  id?: string;
  title: ReactNode;
  icon?: Icon;
  end?: ReactNode;
  children?: ReactNode;
}>) {
  return (
    <header {...applyStyles(styles.header)}>
      <Heading as="h2" id={id} className={[typography.title, styles.title]}>
        {Glyph && (
          <span aria-hidden {...applyStyles(styles.icon)}>
            <Glyph size={18} />
          </span>
        )}
        <span>{title}</span>
      </Heading>
      {children}
      {end && <div {...applyStyles(styles.end)}>{end}</div>}
    </header>
  );
}

export function SectionLink({
  render,
  children,
  label,
}: Readonly<{
  render: ReactElement;
  children: ReactNode;
  label?: string;
}>) {
  return (
    <TextLink text="caption" render={render} aria-label={label} className={styles.link}>
      {children}
      <CaretRightIcon aria-hidden size={16} />
    </TextLink>
  );
}

/** A detail under a section can be opened independently for side-by-side reading. */
export function SectionDetail({
  title,
  summary,
  defaultOpen = false,
  children,
}: Readonly<{
  title: string;
  summary: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}>) {
  const [open, setOpen] = useState(defaultOpen);
  const panel = useId();
  return (
    <section {...applyStyles(styles.disclosure)}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen(!open)}
          {...applyStyles(typography.label, styles.trigger)}
        >
          <CaretRightIcon
            aria-hidden
            size={16}
            {...applyStyles(styles.arrow, open && styles.expanded)}
          />
          {title}
          {!open && <span {...applyStyles(typography.caption, styles.summary)}>{summary}</span>}
        </button>
      </h3>
      <div id={panel} hidden={!open}>
        {open && children}
      </div>
    </section>
  );
}
