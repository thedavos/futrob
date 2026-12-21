import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { useI18n } from "./i18n/i18n-provider.tsx";
import {
  DropdownMenu,
  DropdownMenuActionsTrigger,
  DropdownMenuContent,
  applyStyles,
  PageHeader,
  PageHeaderActions,
  PageHeaderTitle,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { PageTrail, type PageBreadcrumbItem } from "./page-trail.tsx";

const styles = stylex.create({
  block: {
    minWidth: 0,
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr)",
    gap: { default: "0.375rem", [media.maxSm]: "0.25rem" },
  },
  header: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 0,
    rowGap: "0.75rem",
  },
  identity: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    minWidth: 0,
    flex: "1 1 min(100%,14rem)",
  },
  crest: { display: "flex", fontSize: "2.5rem", flexShrink: 0 },
  copy: { display: "grid", gap: "0.125rem", minWidth: 0, overflowWrap: "anywhere" },
  line: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.25rem 0.625rem" },
  actions: {
    alignSelf: "center",
    minWidth: 0,
    maxWidth: "100%",
    justifyContent: "flex-start",
    flexGrow: { default: 0, [media.maxSm]: 1 },
  },
});

export function PageHeading({
  title,
  breadcrumb,
  identity,
  status,
  description,
  actions,
  moreActions,
}: Readonly<{
  title: string;
  breadcrumb?: readonly PageBreadcrumbItem[];
  identity?: ReactNode;
  status?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Additional permitted DropdownMenuItems. Omit when there are no secondary commands. */
  moreActions?: ReactNode;
}>) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.block)}>
      {breadcrumb && <PageTrail items={breadcrumb} />}
      <PageHeader className={styles.header}>
        <div {...applyStyles(styles.identity)}>
          {identity && (
            <span aria-hidden {...applyStyles(styles.crest)}>
              {identity}
            </span>
          )}
          <div {...applyStyles(styles.copy)}>
            <div {...applyStyles(styles.line)}>
              <PageHeaderTitle>{title}</PageHeaderTitle>
              {status}
            </div>
            {description}
          </div>
        </div>
        {(actions || moreActions) && (
          <PageHeaderActions className={styles.actions}>
            {actions}
            {moreActions && (
              <DropdownMenu>
                <DropdownMenuActionsTrigger label={t("common.more")} />
                <DropdownMenuContent align="end" contextLabel={title}>
                  {moreActions}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </PageHeaderActions>
        )}
      </PageHeader>
    </div>
  );
}
