"use client";

import { useId } from "react";
import { Link } from "@tanstack/react-router";
import {
  CaretRightIcon,
  ClockCounterClockwiseIcon,
  CreditCardIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Heading, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

const styles = stylex.create({
  section: {
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    paddingTop: "1.125rem",
    display: "grid",
    gap: "0.5rem",
  },
  adminList: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "grid",
    gridAutoFlow: { default: "row", "@container (min-width: 40rem)": "column" },
    gridAutoColumns: "minmax(0,1fr)",
  },
  adminItem: {
    minWidth: 0,
    borderTopWidth: { default: 1, ":first-child": 0, "@container (min-width: 40rem)": 0 },
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    borderInlineStartWidth: {
      default: 0,
      "@container (min-width: 40rem)": { default: 1, ":first-child": 0 },
    },
    borderInlineStartStyle: "solid",
    borderInlineStartColor: colors.border,
  },
  adminLink: {
    display: "flex",
    minHeight: "var(--control-height-touch)",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    paddingInline: "0.5rem",
    paddingBlock: "0.5rem",
    borderRadius: "var(--corner-md)",
    color: colors.foreground,
    textDecorationLine: "none",
    backgroundColor: {
      default: null,
      ":hover": colors.muted,
    },
    transitionProperty: "background-color",
    transitionDuration: "var(--duration-fast)",
    transitionTimingFunction: "var(--ease-standard)",
    outlineStyle: "none",
    boxShadow: {
      default: null,
      ":focus-visible": "0 0 0 2px color-mix(in oklab, var(--ring) 25%, transparent)",
    },
  },
  adminLinkLabel: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.625rem",
    minWidth: 0,
    fontWeight: 500,
  },
  adminIcon: {
    width: "1.125rem",
    height: "1.125rem",
    flexShrink: 0,
    color: colors.mutedForeground,
  },
  chevron: {
    width: "1rem",
    height: "1rem",
    flexShrink: 0,
    color: colors.mutedForeground,
  },
});

export function AdministrationLinks({
  organizationId,
  canMembers,
  canPlan,
  canAudit,
}: Readonly<{
  organizationId: string;
  canMembers: boolean;
  canPlan: boolean;
  canAudit: boolean;
}>) {
  const { t } = useI18n();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} {...applyStyles(styles.section)}>
      <Heading className={typography.title} id={headingId}>
        {t("organizations.settings.admin.title")}
      </Heading>
      <ul {...applyStyles(styles.adminList)}>
        {canMembers ? (
          <li {...applyStyles(styles.adminItem)}>
            <Link
              params={{ orgId: organizationId }}
              to="/orgs/$orgId/settings/members"
              {...applyStyles(styles.adminLink)}
            >
              <span {...applyStyles(styles.adminLinkLabel, typography.body)}>
                <UsersThreeIcon
                  aria-hidden="true"
                  weight="regular"
                  {...applyStyles(styles.adminIcon)}
                />
                <span>{t("pages.organization.members.title")}</span>
              </span>
              <CaretRightIcon aria-hidden="true" {...applyStyles(styles.chevron)} />
            </Link>
          </li>
        ) : null}
        {canPlan ? (
          <li {...applyStyles(styles.adminItem)}>
            <Link
              params={{ orgId: organizationId }}
              to="/orgs/$orgId/settings/plan"
              {...applyStyles(styles.adminLink)}
            >
              <span {...applyStyles(styles.adminLinkLabel, typography.body)}>
                <CreditCardIcon
                  aria-hidden="true"
                  weight="regular"
                  {...applyStyles(styles.adminIcon)}
                />
                <span>{t("pages.organization.plan.title")}</span>
              </span>
              <CaretRightIcon aria-hidden="true" {...applyStyles(styles.chevron)} />
            </Link>
          </li>
        ) : null}
        {canAudit ? (
          <li {...applyStyles(styles.adminItem)}>
            <Link
              params={{ orgId: organizationId }}
              to="/orgs/$orgId/settings/audit"
              {...applyStyles(styles.adminLink)}
            >
              <span {...applyStyles(styles.adminLinkLabel, typography.body)}>
                <ClockCounterClockwiseIcon
                  aria-hidden="true"
                  weight="regular"
                  {...applyStyles(styles.adminIcon)}
                />
                <span>{t("audit.title")}</span>
              </span>
              <CaretRightIcon aria-hidden="true" {...applyStyles(styles.chevron)} />
            </Link>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
