import { ShellPitch } from "./shell-pitch.tsx";
import type { ComponentType, CSSProperties } from "react";
import type { SidebarLayoutDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import {
  applyStyles,
  Button,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  useSidebar,
} from "@futrob/ui";
import {
  CheckSquareOffsetIcon,
  SidebarIcon as SidebarExpandIcon,
  SidebarSimpleIcon,
} from "@phosphor-icons/react";
import { contextNavFor, generalNavFor } from "@/shared/presentation/shell/nav-registry.ts";
import {
  NavItemList,
  NavItemListSkeleton,
} from "@/shared/presentation/shell/shell-nav-item-list.tsx";
import { AccountMenu } from "@/shared/presentation/shell/shell-account-menu.tsx";
import type { WorkspaceSelection } from "@/shared/presentation/shell/workspace-selection.ts";
import { WorkspaceSelector } from "@/shared/presentation/shell/workspace-selector.tsx";
import type { WorkspaceSelectorModel } from "@/shared/presentation/shell/workspace-selector-model.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { ShellPendingQueue } from "@/modules/notifications/presentation/shell-pending-queue.tsx";

const styles = stylex.create({
  touchTargets: {
    "--control-height-dense": {
      default: null,
      "@media (max-width: 47.999rem), (any-pointer: coarse)": "var(--control-height-touch)",
    },
  },
  headerCompact: {
    alignItems: "center",
    gap: "0.5rem",
    padding: "0.5rem",
  },
  headerExpanded: { gap: 0, padding: 0 },
  accountRow: { paddingBlock: "0.625rem", paddingInline: "0.75rem" },
  workspaceRow: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    minHeight: "4.625rem",
    paddingInline: "0.75rem",
    paddingBlock: "0.625rem",
    backgroundColor: colors.surface,
  },
  pendingWorkspace: { minHeight: "3.875rem", paddingBlock: "0.375rem" },
  pitch: {
    pointerEvents: "none",
    position: "absolute",
    zIndex: -1,
    top: "50%",
    right: "-3.9375rem",
    width: "10.625rem",
    height: "10.625rem",
    transform: "translateY(-50%) rotate(-18deg)",
    color: colors.primary,
  },
  headerRow: {
    display: "flex",
    width: "100%",
    alignItems: "center",
    gap: "0.25rem",
  },
  headerRowCompact: {
    flexDirection: "column",
  },
  collapseButton: {
    marginLeft: "auto",
    flexShrink: 0,
  },
  contentCompact: {
    alignItems: "center",
    padding: "0.5rem",
  },
  queueFooter: { maxHeight: "62%", overflowY: "auto", scrollbarWidth: "thin" },
  footerCompact: { paddingInline: "0.3125rem" },
  navigationHeaderCompact: {
    alignItems: "center",
    minHeight: "3.5rem",
    justifyContent: "center",
    padding: "0.3125rem",
  },
  selectorSlot: {
    minWidth: 0,
    flexGrow: 1,
  },
  navContentCompact: {
    paddingInline: "0.3125rem",
  },
  accountFooterCompact: {
    display: "flex",
    justifyContent: "center",
    padding: "0.5rem",
  },
  queueGroup: {
    display: "flex",
    minHeight: 0,
    flexGrow: 1,
    flexDirection: "column",
  },
});

export type ShellSidebarProps = {
  readonly selection: WorkspaceSelection;
  readonly pathname: string;
  readonly sidebarLayout: SidebarLayoutDto;
  readonly model: WorkspaceSelectorModel;
  readonly allowedPermissions: ReadonlySet<string>;
  /** Access for the selected workspace is still resolving; nav items are not known yet. */
  readonly navPending?: boolean;
  readonly onSelect: (selection: WorkspaceSelection) => void;
  readonly onRequestAddClub: () => void;
  readonly onPrefetchWorkspace?: (selection: WorkspaceSelection) => void;
};

export function DesktopSidebar(props: ShellSidebarProps) {
  const { t } = useI18n();
  return (
    <Sidebar className={styles.touchTargets} aria-label={t("shell.sidebar.label")}>
      <ShellSidebarBody {...props} />
    </Sidebar>
  );
}

function ShellSidebarBody(props: ShellSidebarProps) {
  const Body = SIDEBAR_BODIES[props.sidebarLayout];
  return <Body {...props} />;
}

function sidebarNavItems(
  selection: WorkspaceSelection,
  allowedPermissions: ReadonlySet<string>,
  t: Translator,
) {
  const context = contextNavFor(selection, allowedPermissions, t);
  return context.items.length > 0
    ? context.items
    : generalNavFor(selection, allowedPermissions, t).items;
}

function CollapseButton({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: CSSProperties;
}) {
  const { collapsed, toggleCollapsed } = useSidebar();
  const { t } = useI18n();
  return (
    <Button
      aria-label={collapsed ? t("shell.sidebar.expand") : t("shell.sidebar.collapse")}
      className={className}
      dense
      onClick={toggleCollapsed}
      size="icon"
      style={style}
      variant="ghost"
    >
      {collapsed ? (
        <SidebarExpandIcon aria-hidden="true" />
      ) : (
        <SidebarSimpleIcon aria-hidden="true" />
      )}
    </Button>
  );
}

function WorkspaceRow({
  selection,
  model,
  onSelect,
  onRequestAddClub,
  onPrefetchWorkspace,

  sidebarLayout,
}: ShellSidebarProps) {
  const navigation = sidebarLayout === "navigation";
  return (
    <div
      {...applyStyles(
        styles.headerRow,
        styles.workspaceRow,
        !navigation && styles.pendingWorkspace,
      )}
    >
      <ShellPitch {...applyStyles(styles.pitch)} />
      <div {...applyStyles(styles.selectorSlot)}>
        <WorkspaceSelector
          borderless
          model={model}
          onPrefetchOption={onPrefetchWorkspace}
          onRequestAddClub={onRequestAddClub}
          onSelect={onSelect}
          selection={selection}
        />
      </div>
      {navigation ? <CollapseButton /> : null}
    </div>
  );
}

function NavigationSidebarBody(props: ShellSidebarProps) {
  const { selection, pathname, allowedPermissions, navPending } = props;
  const { collapsed } = useSidebar();
  const { t } = useI18n();
  const compact = collapsed;
  const items = sidebarNavItems(selection, allowedPermissions, t);
  return (
    <>
      <SidebarHeader className={compact ? styles.navigationHeaderCompact : styles.headerExpanded}>
        {compact ? <CollapseButton /> : <WorkspaceRow {...props} />}
      </SidebarHeader>
      <SidebarContent className={compact && styles.navContentCompact}>
        {navPending ? (
          <NavItemListSkeleton compact={compact} />
        ) : (
          <NavItemList
            compact={compact}
            groupBy={selection.kind}
            items={items}
            pathname={pathname}
          />
        )}
      </SidebarContent>
      <SidebarFooter className={compact && styles.accountFooterCompact}>
        <AccountMenu compact={compact} placement="footer" surface="sidebar" />
      </SidebarFooter>
    </>
  );
}

function PendingQueueSidebarBody(props: ShellSidebarProps) {
  const { selection, pathname, allowedPermissions, navPending } = props;
  const { collapsed, toggleCollapsed, setOpenMobile } = useSidebar();
  const { t } = useI18n();
  const compact = collapsed;
  const footerItems = sidebarNavItems(selection, allowedPermissions, t);

  const collapse = applyStyles(styles.collapseButton);

  return (
    <>
      <SidebarHeader className={compact ? styles.headerCompact : styles.headerExpanded}>
        <div
          {...applyStyles(styles.headerRow, compact ? styles.headerRowCompact : styles.accountRow)}
        >
          <AccountMenu compact={compact} surface="sidebar" />

          <CollapseButton
            className={compact ? undefined : collapse.className}
            style={compact ? undefined : collapse.style}
          />
        </div>
        {compact ? null : <WorkspaceRow {...props} />}
      </SidebarHeader>
      {compact ? (
        <SidebarContent className={styles.contentCompact}>
          <Button
            aria-label={t("shell.queue.expand")}
            dense
            onClick={toggleCollapsed}
            size="icon"
            title={t("shell.queue.expand")}
            variant="ghost"
          >
            <CheckSquareOffsetIcon aria-hidden="true" />
          </Button>
        </SidebarContent>
      ) : (
        <SidebarContent>
          <SidebarGroup className={styles.queueGroup}>
            <ShellPendingQueue
              onNavigate={() => setOpenMobile(false)}
              allowedPermissions={allowedPermissions}
              selection={selection}
            />
          </SidebarGroup>
        </SidebarContent>
      )}
      <SidebarFooter className={[styles.queueFooter, compact && styles.footerCompact]}>
        {navPending ? (
          <NavItemListSkeleton compact={compact} />
        ) : (
          <NavItemList compact={compact} items={footerItems} pathname={pathname} />
        )}
      </SidebarFooter>
    </>
  );
}

const SIDEBAR_BODIES = {
  navigation: NavigationSidebarBody,
  "pending-queue": PendingQueueSidebarBody,
} satisfies Record<SidebarLayoutDto, ComponentType<ShellSidebarProps>>;
