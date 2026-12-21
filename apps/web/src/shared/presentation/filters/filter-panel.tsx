"use client";

import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { SlidersHorizontalIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

const styles = stylex.create({
  trigger: {
    flexShrink: 0,
    gap: "0.5rem",
    paddingInline: { default: "0.875rem", "@container (max-width: 35rem)": "0.625rem" },
    minWidth: "var(--control-height-touch)",
  },
  text: { display: { default: "inline", "@container (max-width: 35rem)": "none" } },
  active: {
    color: colors.primary,
    backgroundColor: colors.accent,
    borderColor: "color-mix(in oklab, var(--primary) 35%, var(--border))",
  },
  count: {
    minWidth: "1.125rem",
    paddingInline: "0.25rem",
    lineHeight: "1.125rem",
    fontWeight: 700,
    backgroundColor: colors.primary,
    color: colors.primaryForeground,
    borderRadius: "var(--corner-full)",
  },
  popup: {
    width: "min(24rem, var(--available-width))",
  },
  content: {
    display: "grid",
    gap: "0.75rem",
  },
  row: {
    flexDirection: "row",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    flexWrap: "wrap",
  },
  fields: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2,minmax(0,1fr))",
      "@media (max-width: 22rem)": "minmax(0,1fr)",
    },
    gap: "0.75rem",
  },
  field: { display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: "0.375rem", minWidth: 0 },
  select: { minWidth: 0, gap: "0.375rem", fontSize: "var(--typo-body-size)" },
  wide: { gridColumn: "1/-1" },
});

type FilterField = {
  readonly label: string;
  readonly value?: string;
  /** First option is the unfiltered value. */
  readonly options: readonly { readonly value: string; readonly label: string }[];
};

/** Editing is local until Apply. A new opening always starts from the current route. */
export function FilterPanel<Key extends string>({
  fields,
  onApply,
}: {
  readonly fields: Readonly<Record<Key, FilterField>>;
  readonly onApply: (values: Readonly<Partial<Record<Key, string>>>) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Partial<Record<Key, string>>>({});
  const entries: [Key, FilterField][] = [];
  for (const key in fields) {
    if (Object.hasOwn(fields, key)) entries.push([key, fields[key]]);
  }
  const count = entries.filter(
    ([, field]) => field.value && field.value !== field.options[0]?.value,
  ).length;
  const label = t("filters.title");
  function toggle(next: boolean) {
    if (next) {
      const values: Partial<Record<Key, string>> = {};
      for (const [key, field] of entries)
        values[key] = field.value ?? field.options[0]?.value ?? "";
      setDraft(values);
    }
    setOpen(next);
  }
  const trigger = (
    <Button
      type="button"
      aria-label={label}
      aria-description={count ? t("filters.count", { count }) : undefined}
      dense
      variant="outline"
      className={[styles.trigger, count > 0 && styles.active]}
    >
      <SlidersHorizontalIcon aria-hidden size={17} />
      <span {...applyStyles(styles.text)}>{label}</span>
      {count > 0 ? <span {...applyStyles(typography.caption, styles.count)}>{count}</span> : null}
    </Button>
  );
  const controls = (
    <div {...applyStyles(styles.fields)}>
      {entries.map(([key, field], index) => {
        const value = draft[key] ?? field.options[0]?.value ?? "";
        return (
          <div
            key={key}
            {...applyStyles(styles.field, index === 0 && entries.length % 2 === 1 && styles.wide)}
          >
            <span {...applyStyles(typography.label)}>{field.label}</span>
            <OptionSelect
              items={field.options}
              value={value}
              onValueChange={(next) => {
                if (next !== null) setDraft((previous) => ({ ...previous, [key]: next }));
              }}

              dense
              aria-label={field.label}
              className={[styles.select, value !== field.options[0]?.value && styles.active]}
            />
          </div>
        );
      })}
    </div>
  );
  const actions = (
    <>
      <Button type="button" dense variant="ghost" onClick={() => setDraft({})}>
        {t("filters.resetDraft")}
      </Button>
      <Button
        type="button"
        dense
        onClick={() => {
          onApply(draft);
          setOpen(false);
        }}
      >
        {t("filters.apply")}
      </Button>
    </>
  );
  return (
    <Popover mobileSheet open={open} onOpenChange={toggle}>
      <PopoverTrigger render={trigger} />
      <PopoverContent
        align="end"
        className={styles.popup}
        bodyClassName={styles.content}
        header={{
          title: label,
          icon: <SlidersHorizontalIcon aria-hidden size={18} />,
          closeLabel: t("common.close"),
        }}
      >
        {controls}
        <div {...applyStyles(styles.row)}>{actions}</div>
      </PopoverContent>
    </Popover>
  );
}
