import { createLink } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import {
  applyStyles,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuLink,
  Skeleton,
  useSidebar,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { SHELL_NAV_ICONS } from "@/shared/presentation/shell/nav-icons.ts";
import {
  resolveActiveNavHref,
  type ShellNavItem,
} from "@/shared/presentation/shell/nav-registry.ts";

import type { WorkspaceSelectionKind } from "./workspace-selection.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";

const SidebarNavLink = createLink(SidebarMenuLink);
// Only resolveActiveNavHref should mark a parent current on nested routes.
const activeOptions = { exact: true } as const;

const styles = stylex.create({
  link: {
    gap: "0.625rem",
    paddingInline: "0.75rem",
    borderRadius: "var(--corner-md)",
    minHeight: {
      default: "var(--control-height-dense)",
      "@media (max-width: 47.999rem), (any-pointer: coarse)": "var(--control-height-touch)",
    },
  },
  active: {
    backgroundColor: {
      default: null,
      ':is([aria-current="page"])': "color-mix(in oklab, var(--primary) 9%, var(--sidebar))",
    },
    fontWeight: { default: null, ':is([aria-current="page"])': 600 },
  },
  navIcon: {
    width: "1rem",
    height: "1rem",
    color: colors.mutedForeground,
    flexShrink: 0,
  },
  selected: { color: colors.primary },
  heading: {
    fontSize: "var(--text-xs)",
    fontWeight: 500,
    letterSpacing: "normal",
    paddingInline: "0.75rem",
    paddingBlock: "0.25rem",
  },
  navLabel: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  navCompact: {
    justifyContent: "center",
    paddingInline: 0,
    width: "var(--control-height-dense)",
    marginInline: "auto",
  },
  navSkeletonRow: {
    display: "flex",
    minHeight: {
      default: "var(--control-height-dense)",
      [media.maxSm]: "var(--control-height-touch)",
    },
    alignItems: "center",
    gap: "0.5rem",
    paddingInline: "0.625rem",
  },
  navSkeletonRowCompact: {
    justifyContent: "center",
    paddingInline: 0,
  },
  navSkeletonIcon: {
    width: "1rem",
    height: "1rem",
    flexShrink: 0,
  },
  navSkeletonLabel: {
    width: "60%",
    height: "0.75rem",
  },
});

const NAV_SKELETON_ROWS = 4;

export function NavItemListSkeleton({ compact }: { readonly compact: boolean }) {
  const { t } = useI18n();

  return (
    <SidebarMenu aria-busy="true" aria-label={t("shell.nav.loading")}>
      {Array.from({ length: NAV_SKELETON_ROWS }, (_, index) => (
        <SidebarMenuItem key={index}>
          <div {...applyStyles(styles.navSkeletonRow, compact && styles.navSkeletonRowCompact)}>
            <Skeleton {...applyStyles(styles.navSkeletonIcon)} />
            {compact ? null : <Skeleton {...applyStyles(styles.navSkeletonLabel)} />}
          </div>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}

function groupLabel(kind: WorkspaceSelectionKind, id: string, t: Translator) {
  if (kind === "personal") {
    if (id === "invitations" || id === "activity") return t("shell.nav.community");
    if (id === "matches" || id === "statistics" || id === "game-accounts")
      return t("shell.nav.myGame");
    return t("shell.nav.general");
  }
  if (kind === "organization") {
    return ["organization", "plan", "audit", "settings"].includes(id)
      ? t("shell.nav.admin")
      : t("shell.nav.general");
  }
  if (["team", "roster", "team-invitations"].includes(id)) return t("shell.nav.team");
  if (["teams", "disputes", "activity", "audit", "sanctions", "rules"].includes(id))
    return t("shell.nav.admin");
  return t("shell.workspace.competitionFallback");
}

export function NavItemList({
  items,
  pathname,
  compact = false,
  groupBy,
}: {
  readonly items: readonly ShellNavItem[];
  readonly pathname: string;
  readonly compact?: boolean;
  readonly groupBy?: WorkspaceSelectionKind;
}) {
  const { t } = useI18n();
  const { setOpenMobile } = useSidebar();
  const activeHref = resolveActiveNavHref(pathname, items);
  function renderItem(item: ShellNavItem) {
    const active = item.href === activeHref;
    const button = applyStyles(
      styles.link,
      active && !compact && styles.active,
      compact && styles.navCompact,
    );
    const icon = applyStyles(styles.navIcon, active && styles.selected);
    const Icon = item.icon ? SHELL_NAV_ICONS[item.icon] : null;
    const label = (
      <>
        {Icon ? <Icon aria-hidden="true" className={icon.className} style={icon.style} /> : null}
        {compact ? null : (
          <span {...applyStyles(styles.navLabel, active && styles.selected)}>{item.label}</span>
        )}
      </>
    );
    const props = {
      ...button,
      active,
      dense: true,
      "aria-current": active ? ("page" as const) : undefined,
      "aria-label": item.label,
      title: item.label,
    };
    return (
      <SidebarMenuItem key={item.id}>
        {item.stub ? (
          <SidebarMenuButton {...props} disabled>
            {label}
          </SidebarMenuButton>
        ) : (
          <SidebarNavLink
            {...props}
            activeOptions={activeOptions}
            onClick={() => setOpenMobile(false)}
            to={item.href}
          >
            {label}
          </SidebarNavLink>
        )}
      </SidebarMenuItem>
    );
  }

  if (!groupBy || compact) return <SidebarMenu>{items.map(renderItem)}</SidebarMenu>;
  // Only group the destinations that survived the workspace permission check.
  const groups = new Map<string, ShellNavItem[]>();
  for (const item of items) {
    const label = groupLabel(groupBy, item.id, t);
    const group = groups.get(label);
    if (group) group.push(item);
    else groups.set(label, [item]);
  }
  return [...groups].map(([label, links]) => (
    <SidebarGroup key={label}>
      <SidebarGroupLabel className={styles.heading}>{label}</SidebarGroupLabel>
      <SidebarMenu aria-label={label}>{links.map(renderItem)}</SidebarMenu>
    </SidebarGroup>
  ));
}
