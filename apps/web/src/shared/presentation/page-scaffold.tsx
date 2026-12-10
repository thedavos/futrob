import { Fragment, type ReactElement, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  PageHeader,
  PageHeaderActions,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@futrob/ui";
import type { MessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useLiveStatus } from "@/shared/presentation/live-status-region.tsx";

const styles = stylex.create({
  main: {
    width: "100%",
    minWidth: 0,
    marginInline: "auto",
  },
  /** Forms and settings: one readable column. */
  narrow: { maxWidth: "36rem" },
  /** Most operational pages: cards, lists and side panels. */
  default: { maxWidth: "72rem" },
  /** Dense tables, calendars and brackets: the whole shell column. */
  wide: { maxWidth: "none" },
  /** The content takes the remaining height, e.g. for a centered `EmptyState fill`. */
  fill: {
    display: "flex",
    minHeight: 0,
    flexGrow: 1,
    flexDirection: "column",
  },
  breadcrumb: {
    marginBottom: "0.75rem",
  },
});

export type PageScaffoldWidth = "default" | "narrow" | "wide";

/** One crumb: an ancestor with its typed `<Link>` element, or the current page without one. */
export type PageBreadcrumbItem = {
  readonly label: string;
  readonly link?: ReactElement;
};

/** Page ids with a `pages.<id>.title` / `pages.<id>.subtitle` pair in the catalogs. */
export type ScaffoldPageId = {
  [K in MessageKey]: K extends `pages.${infer Id}.title` ? Id : never;
}[MessageKey];

/**
 * Page shell: width, optional breadcrumb, title and subtitle from the catalogs, optional
 * header actions and content. `loading` is announced once through the layout's
 * `LiveStatusRegion`, so pages do not mount their own status regions. Without content it
 * is the navigable placeholder for a page that is not built yet.
 */
export function PageScaffold({
  page,
  width = "default",
  breadcrumb,
  actions,
  loading,
  fill = false,
  children,
}: Readonly<{
  page: ScaffoldPageId;
  width?: PageScaffoldWidth;
  /** Stretch to the shell's remaining height so a centered empty state can fill it. */
  fill?: boolean;
  breadcrumb?: readonly PageBreadcrumbItem[];
  actions?: ReactNode;
  /** What is loading, announced politely while set; omit or pass `null` once ready. */
  loading?: string | null;
  children?: ReactNode;
}>) {
  const { t } = useI18n();
  useLiveStatus(loading ?? "");
  return (
    <main {...applyStyles(styles.main, styles[width], fill && styles.fill)}>
      {breadcrumb?.length ? (
        <Breadcrumb aria-label={t("common.breadcrumb")} className={styles.breadcrumb}>
          <BreadcrumbList>
            {breadcrumb.map((item, index) => (
              <Fragment key={`${index}-${item.label}`}>
                {index > 0 ? <BreadcrumbSeparator /> : null}
                <BreadcrumbItem>
                  {item.link ? (
                    <BreadcrumbLink render={item.link}>{item.label}</BreadcrumbLink>
                  ) : (
                    <BreadcrumbPage>{item.label}</BreadcrumbPage>
                  )}
                </BreadcrumbItem>
              </Fragment>
            ))}
          </BreadcrumbList>
        </Breadcrumb>
      ) : null}
      <PageHeader>
        <PageHeaderTitle>{t(`pages.${page}.title`)}</PageHeaderTitle>
        <PageHeaderDescription>{t(`pages.${page}.subtitle`)}</PageHeaderDescription>
        {actions ? <PageHeaderActions>{actions}</PageHeaderActions> : null}
      </PageHeader>
      {children}
    </main>
  );
}
