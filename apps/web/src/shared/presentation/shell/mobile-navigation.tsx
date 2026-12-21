import { useRef, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowsLeftRightIcon,
  DotsThreeIcon,
  ListIcon,
  MagnifyingGlassIcon,
  SoccerBallIcon,
} from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogContent,
  AdaptiveDialogFooter,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  AdaptiveDialogTrigger,
  applyStyles,
  Button,
  Skeleton,
  typography,
  useSidebar,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import {
  PendingQueueGroup,
  useShellPendingQueue,
} from "@/modules/notifications/presentation/shell-pending-queue.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { ParameterlessMessageKey } from "../i18n/catalogs.ts";
import { SHELL_NAV_ICONS } from "./nav-icons.ts";
import {
  resolveActiveNavHref,
  contextNavFor,
  generalNavFor,
  type ShellNavItem,
} from "./nav-registry.ts";
import { AccountMenu } from "./shell-account-menu.tsx";
import type { ShellSidebarProps } from "./shell-sidebar-nav.tsx";

const styles = stylex.create({
  bar: { display: "flex", alignItems: "stretch", width: "100%" },
  target: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: "0.125rem",
    textAlign: "center",
    color: colors.mutedForeground,
    textDecoration: "none",
    minHeight: "3.25rem",
    minWidth: "var(--control-height-touch)",
    flexBasis: 0,
    flexGrow: 1,
    padding: 0,
    borderRadius: "var(--corner-md)",
    fontWeight: 500,
    backgroundColor: { default: "transparent", ":active": colors.muted },
    borderWidth: 0,
    cursor: "pointer",
  },
  wide: { flexGrow: 1.25 },
  icon: {
    position: "relative",
    display: "grid",
    placeItems: "center",
    borderRadius: "var(--corner-full)",
    width: "2.75rem",
    height: "1.625rem",
  },
  active: { color: colors.primary, fontWeight: 600 },
  highlight: { backgroundColor: "color-mix(in oklab, var(--primary) 12%, transparent)" },
  dot: {
    position: "absolute",
    top: "0.125rem",
    right: "0.375rem",
    height: "0.4375rem",
    width: "0.4375rem",
    borderRadius: "var(--corner-full)",
    backgroundColor: colors.primary,
  },
  body: { display: "flex", flexDirection: "column", gap: "1rem", paddingInline: "1rem" },
  grid: { display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: "0.5rem" },
  tile: {
    minHeight: "4.5rem",
    paddingBlock: "0.375rem",
    paddingInline: "0.25rem",
    backgroundColor: { default: colors.muted, ":active": colors.accent },
    color: colors.foreground,
    overflowWrap: "anywhere",
  },
  tools: { display: "flex", flexWrap: "wrap", gap: "0.5rem" },
  tool: { flexGrow: 1, minHeight: "var(--control-height-touch)" },
  footer: {
    alignItems: "flex-start",
    justifyContent: "flex-start",
    paddingBlock: "0.5rem",
    paddingInline: "0.75rem",
  },
  placeholder: {
    minWidth: "var(--control-height-touch)",
    flexGrow: 1,
    height: "3.25rem",
    marginInline: "0.25rem",
  },
});

type MobileNavProps = Pick<
  ShellSidebarProps,
  "pathname" | "selection" | "allowedPermissions" | "navPending" | "sidebarLayout"
> & {
  readonly menuOnly?: boolean;
  readonly onSwitch: () => void;
  readonly onSearch: (trigger: HTMLElement | null) => void;
};

const shortLabels = new Map<string, ParameterlessMessageKey>([
  ["matches", "shell.mobile.matches"],
  ["stats", "shell.mobile.stats"],
  ["statistics", "shell.mobile.stats"],
  ["competitions", "shell.mobile.competitions"],
  ["standings", "shell.mobile.standings"],
  ["encounters", "shell.mobile.encounters"],
  ["team", "shell.mobile.team"],
]);

function Destination({
  item,
  active,
  tile = false,
}: {
  readonly item: ShellNavItem;
  readonly active: boolean;
  readonly tile?: boolean;
}) {
  const { t } = useI18n();
  const { setOpenMobile } = useSidebar();
  const label = shortLabels.get(item.id);
  const Icon =
    item.id === "matches" ? SoccerBallIcon : item.icon ? SHELL_NAV_ICONS[item.icon] : null;
  return (
    <Link
      to={item.href}
      activeOptions={{ exact: true }}
      aria-current={active ? "page" : undefined}
      onClick={() => setOpenMobile(false)}
      {...applyStyles(
        typography.caption,
        styles.target,
        !tile && (label === "shell.mobile.stats" || item.id === "fixture") && styles.wide,
        tile && styles.tile,
        active && styles.active,
        active && tile && styles.highlight,
      )}
    >
      <span {...applyStyles(styles.icon, active && !tile && styles.highlight)}>
        {Icon ? <Icon aria-hidden="true" size={22} weight={active ? "fill" : "regular"} /> : null}
      </span>
      {label && (!tile || item.id === "competitions") ? t(label) : item.label}
    </Link>
  );
}

export function MobileNav(props: MobileNavProps) {
  const { t } = useI18n();
  if (props.navPending)
    return (
      <div
        aria-busy="true"
        aria-label={t("shell.nav.loading")}
        {...applyStyles(!props.menuOnly && styles.bar)}
      >
        <Skeleton {...applyStyles(styles.placeholder)} />
      </div>
    );
  return <ResolvedNavigation {...props} />;
}

function ResolvedNavigation(props: MobileNavProps) {
  const queue = useShellPendingQueue(props.selection, props.allowedPermissions);
  return (
    <MobileNavigationView
      {...props}
      queue={queue}
      account={<AccountMenu placement="footer" surface="sheet" />}
    />
  );
}

export function MobileNavigationView({
  queue,
  account,
  pathname,
  selection,
  allowedPermissions,
  menuOnly,
  sidebarLayout,
  onSwitch,
  onSearch,
}: MobileNavProps & {
  readonly queue: ReturnType<typeof useShellPendingQueue>;
  readonly account: ReactNode;
}) {
  const { t } = useI18n();
  const { openMobile, setOpenMobile } = useSidebar();
  const trigger = useRef<HTMLButtonElement>(null);

  const hasPending = queue.state.status === "success" && queue.state.activities.length > 0;
  const sectionFor = selection.kind === "competition" ? contextNavFor : generalNavFor;
  const items = sectionFor(selection, allowedPermissions, t).items.filter((item) => !item.stub);
  const active = resolveActiveNavHref(pathname, items);
  const primaryIds =
    selection.kind === "personal"
      ? ["home", "matches", "statistics", "competitions"]
      : selection.kind === "organization"
        ? ["home", "competitions", "teams", "activity"]
        : ["overview", "fixture", "standings", "encounters", "matches", "stats", "team"];
  const primary = menuOnly
    ? []
    : primaryIds.flatMap((id) => items.filter((item) => item.id === id)).slice(0, 4);
  const shortcuts = items.filter((item) => !primary.includes(item));
  const selected = !menuOnly && shortcuts.some((item) => item.href === active);
  const MenuIcon = menuOnly ? ListIcon : DotsThreeIcon;

  return (
    <nav aria-label={t("shell.sidebar.label")} {...applyStyles(!menuOnly && styles.bar)}>
      {primary.map((item) => (
        <Destination key={item.id} item={item} active={item.href === active} />
      ))}
      <AdaptiveDialog open={openMobile} onOpenChange={setOpenMobile}>
        <AdaptiveDialogTrigger
          ref={trigger}
          aria-label={menuOnly ? t("shell.nav.open") : undefined}
          aria-current={selected ? "true" : undefined}
          aria-description={hasPending ? t("shell.queue.label") : undefined}
          {...applyStyles(typography.caption, styles.target, selected && styles.active)}
        >
          <span {...applyStyles(styles.icon, selected && styles.highlight)}>
            <MenuIcon aria-hidden="true" size={menuOnly ? 22 : 24} weight="bold" />
            {hasPending ? <span {...applyStyles(styles.dot)} /> : null}
          </span>
          {!menuOnly ? t("common.more") : null}
        </AdaptiveDialogTrigger>
        <AdaptiveDialogContent closeLabel={t("common.close")}>
          <AdaptiveDialogHeader>
            <AdaptiveDialogTitle>{t("shell.nav.title")}</AdaptiveDialogTitle>
          </AdaptiveDialogHeader>
          <AdaptiveDialogBody className={styles.body}>
            {sidebarLayout === "pending-queue" || hasPending || queue.state.status === "error" ? (
              <div>
                <PendingQueueGroup
                  {...queue}
                  preview={sidebarLayout !== "pending-queue"}
                  onNavigate={() => setOpenMobile(false)}
                />
              </div>
            ) : null}
            {shortcuts.length ? (
              <nav aria-label={t("shell.mobile.shortcuts")} {...applyStyles(styles.grid)}>
                {shortcuts.map((item) => (
                  <Destination key={item.id} tile item={item} active={item.href === active} />
                ))}
              </nav>
            ) : null}
            <div {...applyStyles(styles.tools)}>
              <Button
                className={styles.tool}
                variant="outline"
                onClick={() => {
                  setOpenMobile(false);
                  onSwitch();
                }}
              >
                <ArrowsLeftRightIcon aria-hidden="true" />
                {t("shell.workspace.switch")}
              </Button>
              <Button
                className={styles.tool}
                variant="outline"
                onClick={() => {
                  setOpenMobile(false);
                  onSearch(trigger.current);
                }}
              >
                <MagnifyingGlassIcon aria-hidden="true" />
                {t("shell.mobile.search")}
              </Button>
            </div>
          </AdaptiveDialogBody>
          <AdaptiveDialogFooter className={styles.footer}>{account}</AdaptiveDialogFooter>
        </AdaptiveDialogContent>
      </AdaptiveDialog>
    </nav>
  );
}
