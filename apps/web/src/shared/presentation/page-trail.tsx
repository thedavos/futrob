import { Fragment, useState, type ReactElement, type ReactNode } from "react";
import { ArrowLeftIcon, CaretDownIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  vis,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "./i18n/i18n-provider.tsx";

const styles = stylex.create({
  trail: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    minWidth: 0,
  },
  list: { minWidth: 0, overflowWrap: "anywhere" },
  desktop: { display: { default: null, [media.maxSm]: "none" } },
  mobile: { display: { default: "none", [media.maxSm]: "inline-flex" }, flexShrink: 0 },
  parent: { display: "inline-flex", alignItems: "center", gap: "0.375rem", minWidth: 0 },
  menu: {
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr)",
    gap: "0.125rem",
    overflowWrap: "anywhere",
  },
  destination: {
    width: "100%",
    display: "flex",
    alignItems: "center",
    paddingInline: "0.5rem",
    minHeight: "var(--control-height-touch)",
    color: { default: colors.foreground, ":hover": colors.primary },
    backgroundColor: { default: null, ":hover": colors.muted },
  },
  here: { padding: "0.5rem", color: colors.primary },
});

export type PageBreadcrumbItem = { readonly label: string; readonly link?: ReactElement };

/** The last, unlinked item is announced even when its title is already visible below. */
export function PageTrail({
  items,
  label,
  showCurrent = false,
  pending,
}: {
  readonly items: readonly PageBreadcrumbItem[];
  readonly label?: string;
  readonly showCurrent?: boolean;
  readonly pending?: ReactNode;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const last = items.at(-1);
  const current = last && !last.link ? last.label : undefined;
  const ancestors = current ? items.slice(0, -1) : items;
  if (!ancestors.length) return null;
  const name = label ?? t("common.breadcrumb");
  return (
    <Breadcrumb aria-label={name} className={styles.trail}>
      <BreadcrumbList className={styles.list}>
        {ancestors.map(({ link, label }, index) => {
          const parent = index === ancestors.length - 1;
          return (
            <Fragment key={index}>
              {index > 0 && <BreadcrumbSeparator className={styles.desktop} />}
              <BreadcrumbItem className={!parent ? styles.desktop : undefined}>
                {link ? (
                  <BreadcrumbLink render={link} className={styles.parent}>
                    {parent && (
                      <span {...applyStyles(styles.mobile)}>
                        <ArrowLeftIcon aria-hidden size={16} />
                      </span>
                    )}
                    {label}
                  </BreadcrumbLink>
                ) : (
                  label
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
        {((current && showCurrent) || pending) && (
          <BreadcrumbSeparator className={styles.desktop} />
        )}
        {current ? (
          <BreadcrumbItem className={showCurrent ? styles.desktop : vis.srOnly}>
            <BreadcrumbPage>{current}</BreadcrumbPage>
          </BreadcrumbItem>
        ) : pending ? (
          <BreadcrumbItem className={styles.desktop}>{pending}</BreadcrumbItem>
        ) : null}
      </BreadcrumbList>
      {(current || ancestors.length > 1) && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={<Button type="button" dense variant="ghost" className={styles.mobile} />}
          >
            {t("common.pagePath")}
            <CaretDownIcon aria-hidden data-caret="expand" size={14} />
          </PopoverTrigger>
          <PopoverContent align="end" aria-label={name} sideOffset={4}>
            <BreadcrumbList className={styles.menu}>
              {items.map(({ link, label }, index) => (
                <BreadcrumbItem key={index}>
                  {link ? (
                    <BreadcrumbLink
                      className={styles.destination}
                      render={link}
                      onClick={() => setOpen(false)}
                    >
                      {label}
                    </BreadcrumbLink>
                  ) : (
                    <BreadcrumbPage className={styles.here}>{label}</BreadcrumbPage>
                  )}
                </BreadcrumbItem>
              ))}
            </BreadcrumbList>
          </PopoverContent>
        </Popover>
      )}
    </Breadcrumb>
  );
}
