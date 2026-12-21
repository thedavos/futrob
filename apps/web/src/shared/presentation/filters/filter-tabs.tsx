import { useI18n } from "../i18n/i18n-provider.tsx";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  ChoiceGroup,
  ChoiceGroupItem,
  Tabs,
  TabsCount,
  TabsList,
  TabsTrigger,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";

const styles = stylex.create({
  root: { width: "100%", minWidth: 0 },
  list: {
    height: "auto",
    maxWidth: "100%",
    justifyContent: "flex-start",
    gap: "0.25rem",
    backgroundColor: colors.surface,
    scrollbarWidth: "none",
  },
  group: {
    display: "flex",
    width: "fit-content",
    minWidth: 0,
    alignItems: "center",
    padding: "0.1875rem",
    borderRadius: "var(--corner-lg)",
    overflowX: "auto",
  },
  choice: {
    borderWidth: 0,
    borderRadius: "var(--corner-md)",
    gap: "0.375rem",
    whiteSpace: "nowrap",
    paddingInline: { default: "0.75rem", [media.maxSm]: "0.5rem" },
  },
  tab: {
    flexShrink: 0,
    flexGrow: 0,
    height: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
    paddingInline: { default: "0.875rem", [media.maxSm]: "0.625rem" },
    fontSize: { default: "var(--typo-body-size)", [media.maxSm]: "var(--typo-caption-size)" },
    color: {
      default: colors.mutedForeground,
      ":hover": colors.foreground,
      ":is([data-active],[data-checked])": colors.primary,
    },
    backgroundColor: {
      default: "transparent",
      ":hover": colors.muted,
      ":is([data-active],[data-checked])": colors.accent,
    },
  },
  count: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    paddingInline: "0.3125rem",
    minWidth: "1.125rem",
    height: "1.125rem",
    fontVariantNumeric: "tabular-nums",
    fontWeight: 600,
    borderRadius: "var(--corner-full)",
    color: colors.mutedForeground,
    backgroundColor: colors.muted,
  },
  active: { color: colors.primaryForeground, backgroundColor: colors.primary },
});

type FilterOptions<T extends string> = {
  readonly label: string;
  readonly value: T;
  readonly items: readonly { readonly value: T; readonly label: string; readonly count?: number }[];
  readonly onChange: (value: T) => void;
};

// A deep link can select the last option before its result count arrives.
// Scroll just this strip, preserving the page's restored vertical position.
function revealSelection(item: HTMLElement | null) {
  const strip = item?.parentElement;
  if (!item || !strip) return;
  const reveal = () => {
    if (strip.scrollWidth <= strip.clientWidth) return;
    const bounds = strip.getBoundingClientRect();
    const selected = item.getBoundingClientRect();
    if (selected.right > bounds.right) strip.scrollLeft += selected.right - bounds.right;
    else if (selected.left < bounds.left) strip.scrollLeft += selected.left - bounds.left;
  };
  reveal();
  if (!globalThis.ResizeObserver) return;
  const observer = new ResizeObserver(reveal);
  observer.observe(strip);
  observer.observe(item);
  return () => observer.disconnect();
}

function countBadge(count: number | undefined, selected: boolean) {
  if (count === undefined) return null;
  return (
    <span aria-hidden {...applyStyles(typography.caption, styles.count, selected && styles.active)}>
      {count}
    </span>
  );
}

/** Single-choice filters that update a list in place keep radio semantics. */
export function FilterChoices<T extends string>({
  label,
  value,
  items,
  onChange,
}: FilterOptions<T>) {
  return (
    <ChoiceGroup
      aria-label={label}
      className={[styles.list, styles.group]}
      value={value}
      onValueChange={(next) => {
        const item = items.find((option) => option.value === next);
        if (item) onChange(item.value);
      }}
    >
      {items.map((item) => (
        <ChoiceGroupItem
          appearance="pill"
          dense
          key={item.value}
          ref={item.value === value ? revealSelection : undefined}
          value={item.value}
          className={[styles.tab, styles.choice]}
          aria-label={item.count === undefined ? item.label : `${item.label} ${item.count}`}
        >
          {item.label}
          {countBadge(item.count, item.value === value)}
        </ChoiceGroupItem>
      ))}
    </ChoiceGroup>
  );
}

/** Only show counts supplied by the list. A paginated response may only know the selected total. */
export function FilterTabs<T extends string>({ label, value, items, onChange }: FilterOptions<T>) {
  const { t } = useI18n();
  return (
    <Tabs
      variant="pills"
      value={value}
      className={styles.root}
      onValueChange={(next) => {
        const item = items.find((option) => option.value === next);
        if (item) onChange(item.value);
      }}
    >
      <TabsList moreLabel={t("common.more")} aria-label={label}>
        {items.map((item) => (
          <TabsTrigger
            key={item.value}
            aria-description={item.count?.toString()}
            value={item.value}
          >
            {item.label}
            {item.count !== undefined && <TabsCount aria-hidden>{item.count}</TabsCount>}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
