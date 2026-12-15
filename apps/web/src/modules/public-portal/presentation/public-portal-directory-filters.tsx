import { type ReactNode, type RefObject, useId, useState } from "react";
import { useHydrated } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { MagnifyingGlassIcon, PencilSimpleIcon, XIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  Field,
  InputWithIcon,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  Text,
  useExternalSync,
} from "@futrob/ui";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { layoutStyles } from "./public-portal-layout.styles.ts";

export function portalSearchName(name: string, locale: string) {
  return name.trim().toLocaleLowerCase(locale).normalize("NFD").replace(/\p{M}/gu, "");
}

export function PortalDirectoryToolbar({
  compact = false,
  heading,
  onClear,
  clearLabel,
  children,
}: {
  readonly compact?: boolean;
  readonly heading: ReactNode;
  readonly onClear?: () => void;
  readonly clearLabel?: ReactNode;
  readonly children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.toolbar)}>
      <div {...applyStyles(styles.heading)}>
        {heading}
        {onClear ? (
          <Button className={styles.clear} type="button" variant="ghost" onClick={onClear}>
            {clearLabel ?? t("competition.rankings.clearFilters")}
          </Button>
        ) : null}
      </div>
      {children ? (
        <div {...applyStyles(styles.inline, compact && styles.compact)}>{children}</div>
      ) : null}
    </div>
  );
}

export function PortalDirectorySummary({
  search,
  query,
  filter,
  fallback,
}: {
  readonly search: RefObject<HTMLInputElement | null>;
  readonly query: string;
  readonly filter: string;
  readonly fallback: string;
}) {
  const { t } = useI18n();
  const description = useId();
  const [pastSearch, setPastSearch] = useState(false);
  useExternalSync(() => {
    const input = search.current;
    if (!input || !globalThis.IntersectionObserver) return;
    const observer = new IntersectionObserver((entries) => {
      const entry = entries.at(-1);
      if (entry) setPastSearch(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(input);
    return () => observer.disconnect();
  }, [search]);

  if (!pastSearch) return null;
  const term = query.trim();

  function editFilters() {
    const input = search.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    input.select();
    input.scrollIntoView?.({ block: "center", inline: "nearest" });
  }

  return (
    <div {...applyStyles(styles.summary)}>
      <div {...applyStyles(layoutStyles.container, styles.summaryRow)}>
        <div id={description} {...applyStyles(styles.summaryText)}>
          {term ? <Text truncate>{term}</Text> : null}
          {filter || !term ? (
            <Text className={styles.summaryFilter}>
              {term ? " · " : ""}
              {filter || fallback}
            </Text>
          ) : null}
        </div>
        <Button
          type="button"
          variant="link"
          className={styles.edit}
          aria-label={t("portal.directory.editFilters")}
          aria-describedby={description}
          onClick={editFilters}
        >
          {t("common.edit")}
          <PencilSimpleIcon aria-hidden="true" size={16} />
        </Button>
      </div>
    </div>
  );
}

export function PortalDirectoryFilters({
  search,
  searchLabel,
  label = searchLabel,
  query,
  onQueryChange,
  filterLabel,
  items,
  value,
  onValueChange,
}: {
  readonly search: RefObject<HTMLInputElement | null>;
  readonly searchLabel: string;
  readonly label?: string;
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
  readonly filterLabel: string;
  readonly items: { value: string; label: string }[];
  readonly value: string;
  readonly onValueChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const hydrated = useHydrated();
  // The first option resets the filter. Keep a single choice only when selected.
  const hasFilter = items.length > 2 || !!value;
  const selected = value && items.find((item) => item.value === value)?.label;
  return (
    <div
      role="search"
      aria-label={label}
      {...applyStyles(styles.controls, hasFilter && styles.joined)}
    >
      <div {...applyStyles(styles.searchBox)}>
        <Field name="portal-directory-search">
          <InputWithIcon
            ref={search}
            aria-label={searchLabel}
            className={[styles.input, hasFilter && styles.joinedInput, hasFilter && styles.segment]}
            disabled={!hydrated}
            endAction={
              query ? (
                <Button
                  aria-label={t("portal.directory.clearSearch")}
                  onClick={() => {
                    onQueryChange("");
                    search.current?.focus();
                  }}
                  size="icon"
                  type="button"
                  variant="ghost"
                >
                  <XIcon aria-hidden="true" size={16} />
                </Button>
              ) : undefined
            }
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={searchLabel}
            startIcon={MagnifyingGlassIcon}
            type="search"
            value={query}
          />
        </Field>
      </div>
      {hasFilter ? (
        <Select
          disabled={!hydrated}
          items={items}
          value={value}
          onValueChange={(next) => onValueChange(next ?? "")}
        >
          <SelectTrigger aria-label={filterLabel} className={[styles.filter, styles.segment]}>
            <Text truncate className={selected ? styles.active : undefined}>
              {selected || filterLabel}
            </Text>
          </SelectTrigger>
          <SelectContent align="end" className={styles.menu}>
            {items.map((item) => (
              <SelectItem className={styles.option} key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
    </div>
  );
}

const styles = stylex.create({
  summary: {
    position: "fixed",
    top: 0,
    insetInline: 0,
    zIndex: 10,
    backgroundColor: colors.sidebar,
    borderBottomColor: colors.border,
    borderBottomStyle: "solid",
    borderBottomWidth: 1,
  },
  summaryRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s3,
    paddingBlock: space.s1,
  },
  summaryText: { display: "flex", alignItems: "center", minWidth: 0, gap: space.s1 },
  summaryFilter: { flexShrink: 0 },
  edit: {
    minHeight: "var(--control-height-touch)",
    flexShrink: 0,
    paddingLeft: 0,
    paddingRight: 0,
  },
  toolbar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s3,
  },
  heading: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    flexGrow: 1,
    gap: space.s2,
  },
  clear: {
    color: colors.primary,
    marginBlock: "-0.625rem",
    paddingInline: space.s2,
  },
  controls: {
    display: "flex",
    minWidth: 0,
    width: "100%",
  },
  inline: {
    width: { default: "100%", [media.sm]: "min(26rem, 100%)" },
  },
  compact: { maxWidth: { default: null, [media.sm]: "16rem" } },
  searchBox: { minWidth: 0, flexGrow: 1, flexBasis: 0, containerType: "inline-size" },
  input: {
    textOverflow: "ellipsis",
    "::placeholder": {
      fontSize: "clamp(0.875rem, 7cqi, 1rem)",
    },
  },
  joined: {
    borderRadius: "var(--corner-lg)",
    outlineStyle: "solid",
    outlineColor: colors.ring,
    outlineOffset: 2,
    outlineWidth: { default: 0, ":focus-within": 2 },
  },
  segment: {
    borderColor: colors.input,
    boxShadow: "none",
    backgroundColor: {
      default: colors.surface,
      ":focus-visible": colors.surfaceRaised,
      ":disabled": colors.muted,
    },
  },
  joinedInput: {
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
    borderRightWidth: 0,
  },
  filter: {
    position: "relative",
    width: "auto",
    minWidth: { default: 0, [media.sm]: "min(9.375rem, 46%)" },
    maxWidth: "46%",
    flexShrink: 0,
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
    borderLeftWidth: 0,
    "::before": {
      content: '""',
      position: "absolute",
      left: 0,
      height: "1.5rem",
      width: 1,
      backgroundColor: colors.input,
      opacity: 0.5,
    },
  },
  active: { color: colors.primary },
  menu: { maxWidth: "min(22rem, 100vw - 2rem)" },
  option: { minHeight: "var(--control-height-touch)", overflowWrap: "anywhere" },
});
