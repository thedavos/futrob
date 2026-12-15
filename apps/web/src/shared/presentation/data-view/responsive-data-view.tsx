"use client";

import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyProps, applyStyles, type HostClassName } from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";

const styles = stylex.create({
  root: {
    minWidth: 0,
  },
  desktop: {
    display: {
      default: "none",
      [media.md]: "block",
    },
    minWidth: 0,
  },
  mobile: {
    display: {
      default: "block",
      [media.md]: "none",
    },
    minWidth: 0,
  },
  list: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "grid",
    minWidth: 0,
  },
  item: {
    display: "grid",
    gap: "0.5rem",
    paddingBlock: "0.875rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "color-mix(in oklab, var(--border-subtle) 65%, transparent)",
    minWidth: 0,
  },
  itemCard: {
    paddingInline: "1.25rem",
    borderBottomWidth: {
      default: 1,
      ":last-child": 0,
    },
  },
});

export type ResponsiveDataViewSurface = "plain" | "card";

/**
 * Shared table ↔ stacked editorial list container switching purely via CSS at `md` (48rem).
 * Views own their table columns, mobile item layout and row actions; this container owns the
 * responsive boundary, `min-width: 0` overflow containment and editorial item dividers.
 */
export function ResponsiveDataView<T>({
  items,
  getKey,
  renderTable,
  renderMobileItem,
  listLabel,
  listLabelledBy,
  surface = "plain",
  mobileItemClassName,
  className,
}: {
  readonly items: readonly T[];
  readonly getKey: (item: T, index: number) => string;
  readonly renderTable: (items: readonly T[]) => ReactNode;
  readonly renderMobileItem: (item: T, index: number) => ReactNode;
  readonly listLabel?: string;
  readonly listLabelledBy?: string;
  /** `"card"` aligns horizontal padding with a parent CardHeader and drops the trailing divider. */
  readonly surface?: ResponsiveDataViewSurface;
  readonly mobileItemClassName?: HostClassName;
  readonly className?: HostClassName;
}) {
  return (
    <div data-slot="responsive-data-view" {...applyProps(className, undefined, styles.root)}>
      <div data-responsive-view="table" {...applyStyles(styles.desktop)}>
        {renderTable(items)}
      </div>
      <div data-responsive-view="list" {...applyStyles(styles.mobile)}>
        <ul aria-label={listLabel} aria-labelledby={listLabelledBy} {...applyStyles(styles.list)}>
          {items.map((item, index) => (
            <li
              key={getKey(item, index)}
              {...applyProps(
                mobileItemClassName,
                undefined,
                styles.item,
                surface === "card" && styles.itemCard,
              )}
            >
              {renderMobileItem(item, index)}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
