import * as React from "react";
import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import * as stylex from "@stylexjs/stylex";

import { applyProps, type HostClassName } from "#styles/apply";
import { motion } from "#styles/motion";
import { media } from "#styles/media.stylex";
import { colors, space } from "#styles/tokens.stylex";
import { focusRing } from "./focus-ring.styles";
import { TabsOverflow } from "./tabs-overflow";
import { typography } from "#styles/typography";

type TabsVariant = "line" | "pills";

const TabsVariantContext = React.createContext<TabsVariant>("line");

function useTabsVariant(): TabsVariant {
  return React.useContext(TabsVariantContext);
}

type TabsProps = Omit<TabsPrimitive.Root.Props, "className"> & {
  className?: HostClassName | TabsPrimitive.Root.Props["className"];
  readonly variant?: TabsVariant;
};

type TabsListProps = Omit<TabsPrimitive.List.Props, "className"> & {
  /** Localized shortcut for horizontal lists that do not fit their container. */
  readonly moreLabel?: string;
  className?: HostClassName | TabsPrimitive.List.Props["className"];
};

type TabsTriggerProps = Omit<TabsPrimitive.Tab.Props, "className"> & {
  className?: HostClassName | TabsPrimitive.Tab.Props["className"];
};

type TabsContentProps = Omit<TabsPrimitive.Panel.Props, "className"> & {
  className?: HostClassName | TabsPrimitive.Panel.Props["className"];
};

function Tabs({ variant = "line", className, style, ...props }: TabsProps) {
  const resolvedVariant = variant ?? "line";

  return (
    <TabsVariantContext.Provider value={resolvedVariant}>
      <TabsPrimitive.Root
        data-slot="tabs"
        data-variant={resolvedVariant}
        {...applyProps(className, style, styles.root)}
        {...props}
      />
    </TabsVariantContext.Provider>
  );
}

const styles = stylex.create({
  // List → content is 24 px: root gap 8 px + content padding-top 16 px. The parent owns the
  // space after the panel, so content has no bottom padding.
  root: {
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
  },
  list: {
    minWidth: 0,
    maxWidth: "100%",
    scrollbarWidth: "none",
    position: "relative",
    display: "flex",
    overflowX: "auto",
    color: colors.mutedForeground,
  },
  scrollable: { scrollSnapType: "x mandatory", scrollPaddingInline: 3 },
  listLine: {
    width: "100%",
    minHeight: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
    alignItems: "flex-end",
    gap: { default: space.s5, [media.maxSm]: space.s3 },
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  listPills: {
    isolation: "isolate",
    display: "inline-flex",
    width: "fit-content",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 2,
    borderRadius: "var(--corner-lg)",
    backgroundColor: colors.surface,
    padding: 3,
  },
  trigger: {
    minWidth: "var(--control-height-touch)",
    minHeight: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
    fontWeight: "var(--font-weight-semibold)",
    letterSpacing: "normal",
    scrollSnapAlign: "start",
    opacity: { default: 1, ":is([data-partial]):not(:focus-visible)": 0 },

    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: "0.375rem",
    whiteSpace: "nowrap",
    color: {
      default: colors.mutedForeground,
      ":hover": colors.foreground,
      ":is([data-active])": colors.foreground,
      // Base UI keeps disabled tabs focusable, so the button never matches `:disabled`.
      ":is([data-disabled])": colors.textDisabled,
    },
    transitionProperty: "color, background-color",
    transitionDuration: "var(--duration-fast)",
    transitionTimingFunction: "var(--ease-emphasized)",
    pointerEvents: {
      default: null,
      ":is([data-disabled])": "none",
      ":is([data-partial]):not(:focus-visible)": "none",
    },
  },
  triggerLine: {
    paddingInline: 0,
    paddingBlock: 0,
    borderBottomWidth: 2,
    borderBottomStyle: "solid",
    borderBottomColor: "transparent",
    borderRadius: { default: null, ":focus-visible": "var(--corner-sm)" },
  },
  triggerPills: {
    position: "relative",
    zIndex: 1,
    flexGrow: 1,
    maxWidth: "100%",
    whiteSpace: "normal",
    overflowWrap: "anywhere",
    borderRadius: "var(--corner-md)",
    paddingInline: { default: space.s3, [media.maxSm]: space.s2 },
    paddingBlock: space.s1,
    color: {
      default: colors.mutedForeground,
      ":hover": colors.foreground,
      ":is([data-active])": colors.primary,
      ":is([data-disabled])": colors.textDisabled,
    },
    backgroundColor: {
      default: "transparent",
      ":hover": colors.surfaceRaised,
      ":is([data-active])": "transparent",
    },
  },
  count: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    minWidth: "1.125rem",
    paddingInline: space.s1,
    height: "1.125rem",
    fontVariantNumeric: "tabular-nums",
    fontSize: "var(--text-xs)",
    fontWeight: 600,
    borderRadius: "var(--corner-sm)",
    color: {
      default: colors.mutedForeground,
      [stylex.when.ancestor("[data-active]")]: colors.primaryForeground,
    },
    backgroundColor: {
      default: colors.surfaceRaised,
      [stylex.when.ancestor("[data-active]")]: colors.primary,
    },
  },
  alertCount: {
    color: colors.warning,
    backgroundColor: "color-mix(in oklab, var(--warning) 12%, transparent)",
  },
  indicator: {
    position: "absolute",
    bottom: 0,
    left: 0,
    height: "0.125rem",
    width: "var(--active-tab-width)",
    translate: "var(--active-tab-left) 0",
    borderRadius: "var(--corner-full)",
    backgroundColor: colors.primary,
    transitionProperty: "translate, width",
    transitionDuration: { default: "var(--duration-normal)", [media.reduceMotion]: "0ms" },
    transitionTimingFunction: "var(--ease-emphasized)",
  },
  pillIndicator: {
    top: 0,
    bottom: "auto",
    height: "var(--active-tab-height)",
    translate: "var(--active-tab-left) var(--active-tab-top)",
    borderRadius: "var(--corner-md)",
    backgroundColor: colors.accent,
    pointerEvents: "none",
    transitionProperty: "translate, width, height",
  },
  content: {
    flexGrow: 1,
    paddingTop: space.s4,
  },
});

const listVariantStyles = {
  line: styles.listLine,
  pills: styles.listPills,
} as const;

const triggerVariantStyles = {
  line: styles.triggerLine,
  pills: styles.triggerPills,
} as const;

function TabsList({ className, style, moreLabel, children, ...props }: TabsListProps) {
  const variant = useTabsVariant();

  const list = (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      {...applyProps(
        className,
        style,
        styles.list,
        listVariantStyles[variant],
        Boolean(moreLabel) && styles.scrollable,
      )}
      {...props}
    >
      {children}
      {variant === "pills" && (
        <TabsPrimitive.Indicator
          data-slot="tabs-pill-indicator"
          aria-hidden
          {...applyProps(undefined, undefined, styles.indicator, styles.pillIndicator)}
        />
      )}
    </TabsPrimitive.List>
  );
  return moreLabel ? <TabsOverflow label={moreLabel}>{list}</TabsOverflow> : list;
}

export function TabsCount({
  children,
  alert = false,
  ...props
}: React.ComponentProps<"span"> & { alert?: boolean }) {
  return (
    <span
      data-slot="tabs-count"
      {...props}
      {...applyProps(props.className, props.style, styles.count, alert && styles.alertCount)}
    >
      {children}
    </span>
  );
}

function TabsTrigger({ className, style, ...props }: TabsTriggerProps) {
  const variant = useTabsVariant();

  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      {...applyProps(
        className,
        style,
        stylex.defaultMarker(),
        typography.label,
        styles.trigger,
        triggerVariantStyles[variant],
        focusRing.inset,
      )}
      {...props}
    />
  );
}

function TabsIndicator({
  className,
  style,
  ...props
}: Omit<TabsPrimitive.Indicator.Props, "className"> & {
  className?: HostClassName | TabsPrimitive.Indicator.Props["className"];
}) {
  const variant = useTabsVariant();

  switch (variant) {
    case "pills":
      return null;
    case "line":
      return (
        <TabsPrimitive.Indicator
          data-slot="tabs-indicator"
          {...applyProps(className, style, styles.indicator)}
          {...props}
        />
      );
    default: {
      const _exhaustive: never = variant;
      return _exhaustive;
    }
  }
}

function TabsContent({ className, style, ...props }: TabsContentProps) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      {...applyProps(className, style, styles.content, motion.panel, focusRing.inset)}
      {...props}
    />
  );
}

export { Tabs, TabsContent, TabsIndicator, TabsList, TabsTrigger };
export type { TabsProps, TabsVariant };
