"use client";

import { FilterSearch } from "@/shared/presentation/filters/filter-search.tsx";
import { useRef, useState } from "react";
import { ArrowRightIcon, CaretRightIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import type { MembershipSummaryDto } from "@futrob/api-contracts";
import { applyStyles, Button, Caption, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { normalizeSearchText } from "@/shared/presentation/shell/command-palette-model.ts";
import { workspaceRoleMessageKey } from "@/shared/presentation/shell/workspace-role-icons.ts";
import { OrganizationAvatar } from "./organization-avatar.tsx";

const LIST_THRESHOLD = 6;
const narrow = "@container (max-width: 35rem)";
const styles = stylex.create({
  directory: { display: "grid", gap: "1rem" },
  cards: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(auto-fit,minmax(min(100%,18.5rem),1fr))",
      [narrow]: "minmax(0,1fr)",
    },
    gap: "0.875rem",
  },
  list: { borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: colors.borderSubtle },
  link: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    color: colors.foreground,
    textDecorationLine: "none",
    transitionProperty: "background-color, border-color",
    transitionDuration: "var(--duration-fast)",
    transitionTimingFunction: "var(--ease-standard)",
  },
  row: {
    paddingBlock: "0.75rem",
    paddingInline: { default: "0.75rem", [narrow]: "0.25rem" },
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.borderSubtle,
    backgroundColor: { default: null, ":hover": colors.surface },
  },
  card: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    display: "grid",
    gridTemplateColumns: { default: "minmax(0,1fr) auto", [narrow]: "auto minmax(0,1fr) auto" },
    height: "100%",
    minHeight: { default: "10.375rem", [narrow]: "6.375rem" },
    padding: { default: "1.375rem", [narrow]: "0.875rem" },
    borderWidth: 1,
    borderStyle: "solid",
    borderRadius: "var(--corner-xl)",
    borderColor: {
      default: colors.border,
      ":hover": colors.primary,
      ":focus-visible": colors.ring,
    },
    backgroundColor: { default: colors.surface, ":hover": colors.muted },
  },
  logo: { display: "flex", flexShrink: 0, gridColumnEnd: { default: "span 2", [narrow]: "auto" } },
  identity: {
    display: "flex",
    flexDirection: "column",
    gap: "0.125rem",
    minWidth: 0,
    overflowWrap: "anywhere",
  },
  name: { fontWeight: 600 },
  arrow: {
    display: "grid",
    placeItems: "center",
    marginInlineStart: "auto",
    color: colors.mutedForeground,
    flexShrink: 0,
  },
  disc: {
    width: "2.125rem",
    height: "2.125rem",
    borderRadius: "50%",
    backgroundColor: colors.muted,
    color: colors.primary,
  },
  art: {
    position: "absolute",
    inset: 0,
    zIndex: -1,
    pointerEvents: "none",
    color: colors.primary,
    backgroundImage: "repeating-linear-gradient(111deg,transparent 0 42px,currentColor 42px 84px)",
    opacity: 0.035,
    maskImage: "linear-gradient(90deg,transparent 12%,black 80%)",
  },
  pitch: {
    position: "absolute",
    zIndex: -1,
    pointerEvents: "none",
    color: colors.primary,
    top: -4,
    right: -7,
    width: { default: "15.625rem", [narrow]: "10rem" },
    height: "auto",
    maskImage: { default: null, [narrow]: "linear-gradient(90deg,transparent,black)" },
  },
  empty: { display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center" },
});

function PitchDetail({ goal }: { goal: boolean }) {
  return (
    <>
      <span aria-hidden="true" {...applyStyles(styles.art)} />
      <svg
        aria-hidden="true"
        focusable="false"
        fill="none"
        viewBox="0 0 208 140"
        stroke="currentColor"
        strokeWidth="1.35"
        {...applyStyles(styles.pitch)}
      >
        {goal ? (
          <g transform="rotate(18 122 60)">
            <path
              opacity=".18"
              d="M16 4H198V156H16ZM140 4V65H74V4M91 4V26H123V4M88 65A23 23 0 0 0 126 65"
            />
            <circle cx="107" cy="52" r="2" fill="currentColor" opacity=".18" />
            <path d="M183 93Q176 55 136 45L94 34" strokeDasharray="4 5" opacity=".55" />
            <circle cx="183" cy="93" r="4" fill="currentColor" opacity=".6" />
          </g>
        ) : (
          <g transform="rotate(-19 122 60)">
            <path opacity=".18" d="M0 -35H225V131H0ZM0 40H220" />
            <circle cx="125" cy="40" r="35" opacity=".18" />
            <circle cx="125" cy="40" r="2" opacity=".18" fill="currentColor" />
            <path d="M56 90Q88 99 116 68L155 23" strokeDasharray="4 5" opacity=".55" />
            <circle cx="56" cy="90" r="4" fill="currentColor" opacity=".6" />
          </g>
        )}
      </svg>
    </>
  );
}

export function OrganizationPicker({
  memberships,
}: {
  readonly memberships: readonly MembershipSummaryDto[];
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const compact = memberships.length >= LIST_THRESHOLD;
  const term = compact ? normalizeSearchText(query) : "";
  const matches = term
    ? memberships.filter((item) => normalizeSearchText(item.organizationName).includes(term))
    : memberships;
  const link = applyStyles(styles.link, compact ? styles.row : styles.card);
  const Arrow = compact ? CaretRightIcon : ArrowRightIcon;
  function clear() {
    setQuery("");
    input.current?.focus();
  }
  return (
    <div {...applyStyles(styles.directory)}>
      {compact && (
        <FilterSearch
          label={t("organizations.picker.search")}
          value={query}
          inputRef={input}
          onValueChange={setQuery}
        />
      )}
      {matches.length === 0 ? (
        <div {...applyStyles(styles.empty)}>
          <Caption role="status">{t("organizations.picker.noResults")}</Caption>
          <Button dense variant="link" onClick={clear}>
            {t("organizations.picker.clear")}
          </Button>
        </div>
      ) : (
        <ul {...applyStyles(compact ? styles.list : styles.cards)}>
          {matches.map(({ organizationId, organizationName, organizationLogo, role }, index) => (
            <li key={organizationId}>
              <Link {...link} to="/orgs/$orgId" params={{ orgId: organizationId }}>
                {!compact && <PitchDetail goal={index % 2 === 1} />}
                <span aria-hidden="true" {...applyStyles(styles.logo)}>
                  <OrganizationAvatar name={organizationName} logo={organizationLogo} />
                </span>
                <span {...applyStyles(styles.identity)}>
                  <span {...applyStyles(compact ? typography.body : typography.title, styles.name)}>
                    {organizationName}
                  </span>
                  <Caption>{t(workspaceRoleMessageKey(role))}</Caption>
                </span>
                <span {...applyStyles(styles.arrow, !compact && styles.disc)}>
                  <Arrow size={17} aria-hidden="true" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
