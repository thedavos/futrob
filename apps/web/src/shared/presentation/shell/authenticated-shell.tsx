import { useNavigate, useRouterState } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, SidebarInset, SidebarProvider, SidebarRail } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { type ReactNode, useRef, useState } from "react";
import {
  CommandPaletteTrigger,
  ShellCommandPalette,
} from "@/shared/presentation/shell/command-palette.tsx";
import {
  ShellActionBarHost,
  ShellActionBarProvider,
} from "@/shared/presentation/shell/shell-action-bar.tsx";
import { ShellAccountDialogsProvider } from "@/shared/presentation/shell/shell-account-dialogs.tsx";
import { useShellChromeCollapsed } from "@/shared/presentation/shell/shell-chrome-store.ts";
import { commandsFor } from "@/shared/presentation/shell/shell-commands.ts";
import { selectionAfterAssociatingClub } from "@/shared/presentation/shell/workspace-selection.ts";
import {
  WorkspaceSelectionProvider,
  useWorkspaceSelection,
} from "@/shared/presentation/shell/use-workspace-selection.tsx";
import { AddClubDialog } from "@/modules/teams/presentation/add-club-dialog.tsx";
import {
  DEFAULT_SIDEBAR_LAYOUT,
  useActorPreferencesQuery,
} from "@/modules/identity/presentation/identity-queries.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  commandBarIdentityLabel,
  commandBarWorkspace,
  commandBarWorkspaceLabel,
  type CommandBarIdentity,
  type CommandBarWorkspace,
} from "@/shared/presentation/shell/command-bar-identity.ts";
import {
  CommandBarIdentityMark,
  CommandBarWorkspaceMark,
} from "@/shared/presentation/shell/command-bar-identity-mark.tsx";
import { workspaceRoleMessageKey } from "@/shared/presentation/shell/workspace-role-icons.ts";
import {
  ShellCommandButtons,
  useShellCommandActions,
} from "@/shared/presentation/shell/shell-command-buttons.tsx";
import type { ShellBarAction } from "@/shared/presentation/shell/shell-bar-actions.ts";
import { DesktopSidebar, MobileNav } from "@/shared/presentation/shell/shell-sidebar-nav.tsx";
import { EmailVerificationNotice } from "@/modules/identity/presentation/email-verification.tsx";

const styles = stylex.create({
  skipLink: {
    position: { default: "absolute", ":focus": "absolute" },
    width: { default: 1, ":focus": "auto" },
    height: { default: 1, ":focus": "auto" },
    paddingInline: { default: 0, ":focus": "0.75rem" },
    paddingBlock: { default: 0, ":focus": "0.5rem" },
    margin: { default: -1, ":focus": "0.75rem" },
    overflow: { default: "hidden", ":focus": "visible" },
    clip: { default: "rect(0, 0, 0, 0)", ":focus": "auto" },
    whiteSpace: { default: "nowrap", ":focus": "normal" },
    borderWidth: 0,
    zIndex: { default: null, ":focus": 50 },
    borderRadius: { default: null, ":focus": "var(--corner-lg)" },
    backgroundColor: { default: null, ":focus": colors.surface },
    boxShadow: {
      default: null,
      ":focus": "0 0 0 2px color-mix(in oklab, var(--ring) 25%, transparent)",
    },
  },
  main: {
    display: "flex",
    minHeight: 0,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "0%",
    flexDirection: "column",
    overflowY: "auto",
    // The page scrolls here, below the command bar: `cqb` gives sticky panels this height.
    containerType: "size",
    paddingInline: { default: "1.5rem", ":has([data-shell-bleed])": 0 },
    paddingBlock: { default: "1.5rem", ":has([data-shell-bleed])": 0 },
  },
  commandBar: {
    display: {
      default: "none",
      [media.md]: "flex",
    },
    height: "3.5rem",
    flexShrink: 0,
    alignItems: "center",
    gap: "0.75rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
    paddingInline: "1.25rem",
  },
  identity: {
    display: "flex",
    minWidth: 0,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "0%",
    alignItems: "center",
  },
  commands: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: "0.5rem",
  },
});

export { DesktopSidebar, MobileNav } from "@/shared/presentation/shell/shell-sidebar-nav.tsx";

export function AuthenticatedShell({ children }: { readonly children: ReactNode }) {
  return (
    <WorkspaceSelectionProvider>
      <AuthenticatedShellFrame>{children}</AuthenticatedShellFrame>
    </WorkspaceSelectionProvider>
  );
}

function AuthenticatedShellFrame({ children }: { readonly children: ReactNode }) {
  const { t } = useI18n();
  const selectionState = useWorkspaceSelection();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const workspace = commandBarWorkspace(selectionState.selection, selectionState.selectorModel);
  const workspaceRoleLabel = workspace?.role ? t(workspaceRoleMessageKey(workspace.role)) : null;
  const identityLabel = workspace
    ? commandBarWorkspaceLabel(workspace, workspaceRoleLabel, t("shell.identity.empty"))
    : selectionState.playerIdentityReady
      ? commandBarIdentityLabel(selectionState.playerIdentity, t("shell.identity.empty"))
      : t("shell.identity.loading");
  const commands = commandsFor(
    pathname,
    selectionState.selection,
    selectionState.allowedPermissions,
  );
  const [collapsed, onCollapsedChange] = useShellChromeCollapsed();
  const [addClubOpen, setAddClubOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const paletteReturnFocusRef = useRef<HTMLElement | null>(null);
  function openCommandPalette(trigger?: HTMLElement | null) {
    paletteReturnFocusRef.current =
      trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setPaletteOpen(true);
  }
  const commandActions = useShellCommandActions(commands, {
    onAddClub: () => setAddClubOpen(true),
  });
  const preferences = useActorPreferencesQuery();
  const sidebarLayout = preferences.data?.sidebarLayout ?? DEFAULT_SIDEBAR_LAYOUT;

  return (
    <SidebarProvider
      collapsed={collapsed}
      data-density="dense"
      onCollapsedChange={onCollapsedChange}
    >
      <ShellActionBarProvider>
        <ShellAccountDialogsProvider contextLabel={identityLabel}>
          <a href="#app-main" {...applyStyles(styles.skipLink)}>
            {t("shell.skipToContent")}
          </a>
          <DesktopSidebar
            allowedPermissions={selectionState.allowedPermissions}
            model={selectionState.selectorModel}
            navPending={selectionState.navPending}
            onRequestAddClub={() => setAddClubOpen(true)}
            onSelect={selectionState.select}
            onPrefetchWorkspace={selectionState.prefetchOptionAccess}
            pathname={pathname}
            selection={selectionState.selection}
            sidebarLayout={sidebarLayout}
          />
          <SidebarInset>
            <SidebarRail>
              <MobileNav
                allowedPermissions={selectionState.allowedPermissions}
                model={selectionState.selectorModel}
                navPending={selectionState.navPending}
                onRequestAddClub={() => setAddClubOpen(true)}
                onSelect={selectionState.select}
                onPrefetchWorkspace={selectionState.prefetchOptionAccess}
                pathname={pathname}
                selection={selectionState.selection}
                sidebarLayout={sidebarLayout}
                title={identityLabel}
              />
              <CommandPaletteTrigger onOpen={openCommandPalette} variant="icon" />
            </SidebarRail>
            <CommandBar
              actions={commandActions}
              identity={selectionState.playerIdentity}
              identityReady={selectionState.playerIdentityReady}
              onOpenCommandPalette={openCommandPalette}
              workspace={workspace}
              workspaceRoleLabel={workspaceRoleLabel}
            />
            <EmailVerificationNotice />
            <div id="app-main" {...applyStyles(styles.main)}>
              {children}
            </div>
            <ShellActionBarHost shellActions={commandActions} />
          </SidebarInset>
          <AddClubDialog
            onAssociated={() => {
              selectionState.select(selectionAfterAssociatingClub(selectionState.selection));
              void navigate({ to: "/player/ea-clubs" });
            }}
            onOpenChange={setAddClubOpen}
            open={addClubOpen}
          />
          <ShellCommandPalette
            onOpenChange={setPaletteOpen}
            onRequestAddClub={() => setAddClubOpen(true)}
            open={paletteOpen}
            returnFocusRef={paletteReturnFocusRef}
          />
        </ShellAccountDialogsProvider>
      </ShellActionBarProvider>
    </SidebarProvider>
  );
}

function CommandBar({
  actions,
  identity,
  identityReady,
  onOpenCommandPalette,
  workspace,
  workspaceRoleLabel,
}: {
  readonly actions: readonly ShellBarAction[];
  readonly identity: CommandBarIdentity;
  readonly identityReady: boolean;
  readonly onOpenCommandPalette: (trigger?: HTMLElement | null) => void;
  readonly workspace: CommandBarWorkspace | null;
  readonly workspaceRoleLabel: string | null;
}) {
  const { t } = useI18n();
  const emptyLabel = t("shell.identity.empty");

  return (
    <header {...applyStyles(styles.commandBar)}>
      <div {...applyStyles(styles.identity)}>
        {workspace ? (
          <CommandBarWorkspaceMark
            emptyLabel={emptyLabel}
            roleLabel={workspaceRoleLabel}
            workspace={workspace}
          />
        ) : (
          <CommandBarIdentityMark
            emptyLabel={emptyLabel}
            identity={identity}
            loadingLabel={t("shell.identity.loading")}
            ready={identityReady}
          />
        )}
      </div>
      <div {...applyStyles(styles.commands)}>
        <CommandPaletteTrigger onOpen={onOpenCommandPalette} variant="bar" />
        {actions.length > 0 ? <ShellCommandButtons actions={actions} /> : null}
      </div>
    </header>
  );
}
