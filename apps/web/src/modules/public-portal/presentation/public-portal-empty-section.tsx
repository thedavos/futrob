import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import {
  BookOpenIcon,
  CalendarBlankIcon,
  CaretRightIcon,
  HouseIcon,
  ShieldIcon,
  TableIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import {
  applyStyles,
  Caption,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  typography,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { portalOrganizationLink, type PortalRef } from "./public-portal-model.ts";

const destinations = {
  cover: { to: "/$organizationSlug/$competitionKey", icon: HouseIcon },
  calendar: { to: "/$organizationSlug/$competitionKey/calendar", icon: CalendarBlankIcon },
  standings: { to: "/$organizationSlug/$competitionKey/standings", icon: TableIcon },
  teams: { to: "/$organizationSlug/$competitionKey/teams", icon: UsersThreeIcon },
  rules: { to: "/$organizationSlug/$competitionKey/rules", icon: BookOpenIcon },
} as const;

interface EmptyContent {
  readonly title: string;
  readonly description?: string;
  readonly illustration: string;
}

export function PortalEmptyLayout({
  title,
  description,
  illustration,
  children,
}: EmptyContent & { readonly children?: ReactNode }) {
  return (
    <div {...applyStyles(styles.empty)}>
      <img
        {...applyStyles(styles.emptyIllustration)}
        alt=""
        data-outline="none"
        decoding="async"
        src={illustration}
      />
      <EmptyStateCopy className={styles.emptyCopy}>
        <EmptyStateTitle>{title}</EmptyStateTitle>
        {description ? <EmptyStateDescription>{description}</EmptyStateDescription> : null}
      </EmptyStateCopy>
      {children}
    </div>
  );
}

export function PortalEmptySection({
  portalRef,
  destination,
  label,
  detail,
  ...content
}: EmptyContent & {
  readonly portalRef?: PortalRef;
  readonly destination: keyof typeof destinations | "organization";
  readonly label: string;
  readonly detail?: string;
}) {
  const Icon = destination === "organization" ? ShieldIcon : destinations[destination].icon;
  return (
    <PortalEmptyLayout {...content}>
      {portalRef ? (
        <Link
          {...applyStyles(typography.label, styles.emptyLink)}
          {...(destination === "organization"
            ? portalOrganizationLink(portalRef.organizationSlug)
            : { params: portalRef, to: destinations[destination].to })}
        >
          <Icon aria-hidden="true" size={18} {...applyStyles(styles.linkIcon)} />
          <span {...applyStyles(styles.emptyLinkLabel)}>{label}</span>{" "}
          {detail ? (
            <Caption
              as="span"
              className={destination === "organization" ? styles.organizationName : undefined}
            >
              {detail}
            </Caption>
          ) : null}
          <CaretRightIcon aria-hidden="true" size={16} {...applyStyles(styles.linkIcon)} />
        </Link>
      ) : null}
    </PortalEmptyLayout>
  );
}

const styles = stylex.create({
  empty: {
    display: "grid",
    gridTemplateColumns: {
      default: "3.75rem minmax(0, 1fr)",
      [media.sm]: "3.75rem minmax(0, 1fr) auto",
    },
    columnGap: { default: space.s3, [media.sm]: space.s5 },
    rowGap: space.s4,
    alignItems: "center",
  },
  emptyIllustration: {
    width: "100%",
    aspectRatio: "1",
    objectFit: "contain",
  },
  emptyCopy: {
    alignItems: "flex-start",
    gap: space.s1,
  },
  emptyLink: {
    gridColumn: { default: "1 / -1", [media.sm]: "auto" },
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    minHeight: "var(--control-height-touch)",
    paddingBlock: space.s4,
    borderTopWidth: { default: 1, [media.sm]: 0 },
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    textDecoration: "none",
    color: colors.primary,
  },
  linkIcon: { flexShrink: 0 },
  organizationName: {
    maxWidth: "9rem",
    overflowWrap: "anywhere",
    textAlign: "end",
  },
  emptyLinkLabel: {
    flexGrow: 1,
    color: { default: colors.foreground, ":hover": colors.primary },
  },
});
