import type { ComponentProps } from "react";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";

import type { Icon } from "#lib/icon";
import { applyProps, applyStyles, type HostClassName } from "#styles/apply";
import { colors } from "#styles/tokens.stylex";
import { textTone } from "#styles/text-tone";
import { typography } from "#styles/typography";

const styles = stylex.create({
  root: {
    display: "flex",
    width: "100%",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    paddingBlock: "2rem",
    textAlign: "center",
  },
  fill: {
    flexGrow: 1,
    minHeight: 0,
  },
  stack: {
    display: "flex",
    width: "100%",
    maxWidth: "28rem",
    flexDirection: "column",
    alignItems: "center",
    gap: "1.5rem",
  },
  dense: { paddingBlock: "1.5rem" },
  compactStack: {
    "--empty-copy-gap": "0.375rem",
    gap: "0.875rem",
    maxWidth: "24rem",
    textWrap: "balance",
    overflowWrap: "anywhere",
  },
  pitch: {
    display: "grid",
    placeItems: "center",
    width: "100%",
    maxWidth: "14.5rem",
    color: colors.primary,
  },
  lines: { gridArea: "1 / 1", width: "100%", height: "auto" },
  marker: {
    gridArea: "1 / 1",
    width: "24%",
    aspectRatio: "1",
    borderRadius: "50%",
    display: "grid",
    placeItems: "center",
    backgroundColor: colors.background,
  },
  search: {
    display: "grid",
    placeItems: "center",
    width: "3rem",
    height: "3rem",
    borderRadius: "var(--corner-xl)",
    backgroundColor: colors.surfaceRaised,
    color: colors.mutedForeground,
  },
  icon: {
    display: "block",
    flexShrink: 0,
    color: colors.mutedForeground,
  },
  copy: {
    display: "flex",
    width: "100%",
    flexDirection: "column",
    alignItems: "center",
    gap: "var(--empty-copy-gap, 0.75rem)",
  },
  description: {
    maxWidth: "100%",
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: "0.75rem",
  },
  footer: {
    marginTop: "0.5rem",
  },
});

/** The illustration is decorative. The heading always states what is missing. */
function EmptyStatePitch({ icon: Marker }: { icon: Icon }) {
  return (
    <div aria-hidden="true" {...applyStyles(styles.pitch)}>
      <svg
        viewBox="0 0 284 114"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        {...applyStyles(styles.lines)}
      >
        <g stroke="var(--border)" strokeWidth="1.5">
          <path d="M55 11H229V103H55Z M142 11V103M55 31H80V83H55M229 31H204V83H229M55 45H65V69H55M229 45H219V69H229" />
          <path d="M80 46Q92 57 80 68M204 46Q192 57 204 68M55 17Q61 17 61 11M55 97Q61 97 61 103M223 103Q223 97 229 97M223 11Q223 17 229 17" />
          <circle cx="142" cy="57" r="35" />
        </g>
        <g stroke="var(--text-disabled)" strokeWidth="1.75">
          <path d="M89 24l6 6m0 -6l-6 6M172 84l6 6m0 -6l-6 6M208 21l5 5m0 -5l-5 5" />
          <circle cx="193" cy="63" r="3.5" />
          <circle cx="97" cy="57" r="3.5" />
        </g>
        <path
          d="M30 86C63 100 91 93 112 71 M169 43Q193 9 253 37"
          stroke="currentColor"
          opacity=".75"
          strokeWidth="1.75"
          strokeDasharray="4 6"
        />
        <path d="M244 27L255 37L240 39" stroke="currentColor" strokeWidth="2" />
        <circle cx="30" cy="86" r="4" fill="currentColor" />
      </svg>
      <span {...applyStyles(styles.marker)}>
        <Marker size="86%" />
      </span>
    </div>
  );
}

export type EmptyStateProps = Omit<ComponentProps<"div">, "className"> & {
  className?: HostClassName;
  /** Stretch to fill the parent so the stack sits in the remaining viewport. */
  fill?: boolean;
  /** Pick a pitch marker for first use or a compact search symbol for filtered lists. */
  visual?: Icon | "filtered";
};

function EmptyState({
  className,
  style,
  fill = false,
  visual,
  children,
  ...props
}: EmptyStateProps) {
  return (
    <div
      data-fill={fill ? "true" : undefined}
      data-slot="empty-state"
      {...applyProps(className, style, styles.root, !!visual && styles.dense, fill && styles.fill)}
      {...props}
    >
      <div
        data-slot="empty-state-stack"
        {...applyStyles(styles.stack, !!visual && styles.compactStack)}
      >
        {visual === "filtered" ? (
          <span aria-hidden="true" {...applyStyles(styles.search)}>
            <MagnifyingGlassIcon size={26} />
          </span>
        ) : visual ? (
          <EmptyStatePitch icon={visual} />
        ) : null}
        {children}
      </div>
    </div>
  );
}

function EmptyStateIcon({
  className,
  style,
  ...props
}: Omit<ComponentProps<"div">, "className"> & { className?: HostClassName }) {
  return (
    <div
      aria-hidden="true"
      data-slot="empty-state-icon"
      {...applyProps(className, style, styles.icon)}
      {...props}
    />
  );
}

function EmptyStateCopy({
  className,
  style,
  ...props
}: Omit<ComponentProps<"div">, "className"> & { className?: HostClassName }) {
  return (
    <div data-slot="empty-state-copy" {...applyProps(className, style, styles.copy)} {...props} />
  );
}

function EmptyStateTitle({
  className,
  style,
  ...props
}: Omit<ComponentProps<"h2">, "className"> & { className?: HostClassName }) {
  return (
    <h2
      data-slot="empty-state-title"
      {...applyProps(className, style, typography.host, typography.title, textTone.default)}
      {...props}
    />
  );
}

function EmptyStateDescription({
  className,
  style,
  ...props
}: Omit<ComponentProps<"p">, "className"> & { className?: HostClassName }) {
  return (
    <p
      data-slot="empty-state-description"
      {...applyProps(
        className,
        style,
        typography.host,
        typography.subtitle,
        textTone.muted,
        styles.description,
      )}
      {...props}
    />
  );
}

function EmptyStateActions({
  className,
  style,
  ...props
}: Omit<ComponentProps<"div">, "className"> & { className?: HostClassName }) {
  return (
    <div
      data-slot="empty-state-actions"
      {...applyProps(className, style, styles.actions)}
      {...props}
    />
  );
}

function EmptyStateFooter({
  className,
  style,
  ...props
}: Omit<ComponentProps<"p">, "className"> & { className?: HostClassName }) {
  return (
    <p
      data-slot="empty-state-footer"
      {...applyProps(
        className,
        style,
        typography.host,
        typography.caption,
        textTone.muted,
        styles.footer,
      )}
      {...props}
    />
  );
}

export {
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateFooter,
  EmptyStateIcon,
  EmptyStateTitle,
};
