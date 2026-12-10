"use client";

import { useRef, type ReactNode } from "react";
import { XIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Button, useExternalSync } from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

const styles = stylex.create({
  bar: {
    display: "grid",
    gap: "0.75rem",
    minWidth: 0,
  },
  toolbar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem",
    minWidth: 0,
  },
  field: {
    width: { default: "100%", [media.sm]: "auto" },
    minWidth: { default: 0, [media.sm]: "12rem" },
    maxWidth: { default: "100%", [media.sm]: "16rem" },
  },
  applied: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem",
    minWidth: 0,
  },
  chips: {
    display: "flex",
    flexWrap: "wrap",
    gap: "0.5rem",
    minWidth: 0,
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  chipItem: {
    minWidth: 0,
    maxWidth: "100%",
  },
  chip: {
    maxWidth: "100%",
    gap: "0.375rem",
    fontWeight: 500,
  },
  chipText: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  chipValue: {
    fontWeight: 600,
  },
});

/** One applied filter, as the reader sees it: «Acción: Sanción impuesta». */
export interface FilterBarChip {
  /** Stable key, normally the search param the chip removes. */
  readonly id: string;
  readonly name: string;
  readonly value: string;
  readonly onRemove: () => void;
}

/**
 * Filter toolbar for lists whose filters live in the URL (`validateSearch`). The page owns the
 * validated filters and navigates on change; the bar only renders controls, one removable chip
 * per applied filter and «Limpiar filtros». Changing a filter must reset pagination.
 */
export function FilterBar({
  label,
  chips,
  onClear,
  children,
}: {
  /** Accessible name of the filter form, such as «Filtrar auditoría». */
  readonly label: string;
  readonly chips: readonly FilterBarChip[];
  readonly onClear: () => void;
  /** The filter controls, each wrapped in `FilterBarField` unless it sizes itself. */
  readonly children: ReactNode;
}) {
  const { t } = useI18n();
  const appliedRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // Removing a chip unmounts the focused button. Once the URL drops the filter, focus moves to
  // the chip that took its place, or back to the controls when none is left.
  const focusAfterRemove = useRef<number | null>(null);
  const chipKey = chips.map((chip) => chip.id).join("|");

  useExternalSync(() => {
    const index = focusAfterRemove.current;
    if (index === null) return;
    focusAfterRemove.current = null;
    const buttons = appliedRef.current?.querySelectorAll<HTMLButtonElement>("button");
    const next = buttons?.length
      ? buttons[Math.min(index, buttons.length - 1)]
      : formRef.current?.querySelector<HTMLElement>("button, input, [tabindex='0']");
    next?.focus();
  }, [chipKey]);

  return (
    <div data-slot="filter-bar" {...applyStyles(styles.bar)}>
      <form
        aria-label={label}
        onSubmit={(event) => event.preventDefault()}
        ref={formRef}
        {...applyStyles(styles.toolbar)}
      >
        {children}
      </form>
      {chips.length > 0 ? (
        <div ref={appliedRef} {...applyStyles(styles.applied)}>
          <ul aria-label={t("filters.active")} {...applyStyles(styles.chips)}>
            {chips.map((chip, index) => (
              <li key={chip.id} {...applyStyles(styles.chipItem)}>
                <Button
                  aria-label={t("filters.remove", {
                    filter: t("filters.chip", { name: chip.name, value: chip.value }),
                  })}
                  className={styles.chip}
                  dense
                  onClick={() => {
                    focusAfterRemove.current = index;
                    chip.onRemove();
                  }}
                  title={t("filters.chip", { name: chip.name, value: chip.value })}
                  type="button"
                  variant="secondary"
                >
                  <span {...applyStyles(styles.chipText)}>
                    {chip.name}: <span {...applyStyles(styles.chipValue)}>{chip.value}</span>
                  </span>
                  <XIcon aria-hidden="true" size={14} />
                </Button>
              </li>
            ))}
          </ul>
          <Button
            dense
            onClick={() => {
              focusAfterRemove.current = 0;
              onClear();
            }}
            type="button"
            variant="ghost"
          >
            {t("filters.clear")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Sizes one control in the toolbar: full width on phones, 12–16 rem from `sm`. */
export function FilterBarField({ children }: { readonly children: ReactNode }) {
  return <div {...applyStyles(styles.field)}>{children}</div>;
}
