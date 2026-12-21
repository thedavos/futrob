import { ClubAssociationFeedback } from "@/modules/teams/presentation/club-association-feedback.tsx";
import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import {
  animatePageEntry,
  applyStyles,
  SidebarInset,
  SidebarProvider,
  SidebarRail,
  useExternalSync,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { type ReactNode, useRef, useState } from "react";
import {
  CommandPaletteTrigger,
  ShellCommandPalette,
} from "@/shared/presentation/shell/command-palette.tsx";
import {
  ShellActionBarHost,
  useCompactActionBar,
  MobilePageMenu,
  ShellActionBarProvider,
} from "@/shared/presentation/shell/shell-action-bar.tsx";
import { ShellAccountDialogsProvider } from "@/shared/presentation/shell/shell-account-dialogs.tsx";
import { useShellChromeCollapsed } from "@/shared/presentation/shell/shell-chrome-store.ts";
import { commandsFor } from "@/shared/presentation/shell/shell-commands.ts";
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
import { WorkspaceSelector } from "./workspace-selector.tsx";
import { AccountMenu } from "./shell-account-menu.tsx";
import { ConnectionScope } from "../connection/connection-scope.tsx";
import { MobileNav } from "./mobile-navigation.tsx";
import { DesktopSidebar } from "@/shared/presentation/shell/shell-sidebar-nav.tsx";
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
    outlineOffset: 2,
  },
  main: {
    display: "flex",
    minHeight: 0,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "0%",
    flexDirection: "column",
    outlineOffset: -2,
    overflowY: "auto",
    // The page scrolls here, below the command bar: `cqb` gives sticky panels this height.
    containerType: "size",
    paddingInline: { default: "1.5rem", ":has([data-shell-bleed])": 0 },
    paddingBlock: { default: "1.5rem", ":has([data-shell-bleed])": 0 },
  },
  mobileBar: {
    backgroundColor: colors.sidebar,
    paddingInline: "0.375rem",
    gap: "0.125rem",
    "--control-height-dense": "var(--control-height-touch)",
  },
  commandBar: {
    backgroundColor: colors.sidebar,
    containerType: "inline-size",
    "--control-height-dense": {
      default: null,
      "@media (any-pointer: coarse)": "var(--control-height-touch)",
    },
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
    paddingInline: "1.5rem",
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

export { MobileNav } from "./mobile-navigation.tsx";
export { DesktopSidebar } from "@/shared/presentation/shell/shell-sidebar-nav.tsx";

export function AuthenticatedShell({ children }: { readonly children: ReactNode }) {
  return (
    <WorkspaceSelectionProvider>
      <ClubAssociationFeedback>
        <AuthenticatedShellFrame>{children}</AuthenticatedShellFrame>
      </ClubAssociationFeedback>
    </WorkspaceSelectionProvider>
  );
}

function AuthenticatedShellFrame({ children }: { readonly children: ReactNode }) {
  const { t } = useI18n();
  const selectionState = useWorkspaceSelection();
  const navigate = useNavigate();
  const router = useRouter();
  const content = useRef<HTMLDivElement>(null);
  useExternalSync(() => {
    let entry: Animation | undefined;
    const unsubscribe = router.subscribe("onRendered", ({ pathChanged, fromLocation }) => {
      if (!pathChanged || !fromLocation || !content.current) return;
      entry?.cancel();
      entry = animatePageEntry(content.current);
    });
    return () => {
      unsubscribe();
      entry?.cancel();
    };
  }, [router]);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // During navigation the URL can change before the previous page unmounts.
  const homeShowsVerification = useRouterState({
    select: (state) => state.matches.some((match) => match.routeId === "/_app/player"),
  });
  const workspace = commandBarWorkspace(selectionState.selection, selectionState.selectorModel);
  const workspaceRoleLabel = workspace?.role ? t(workspaceRoleMessageKey(workspace.role)) : null;
  const emptyLabel = t("shell.identity.empty");
  const identityLabel = workspace
    ? commandBarWorkspaceLabel(workspace, workspaceRoleLabel, emptyLabel)
    : selectionState.playerIdentityReady
      ? commandBarIdentityLabel(selectionState.playerIdentity, emptyLabel)
      : t("shell.identity.loading");
  function renderIdentity(showClubCrest: boolean) {
    return workspace ? (
      <CommandBarWorkspaceMark
        emptyLabel={emptyLabel}
        workspace={workspace}
        roleLabel={workspaceRoleLabel}
      />
    ) : (
      <CommandBarIdentityMark
        emptyLabel={emptyLabel}
        identity={selectionState.playerIdentity}
        loadingLabel={t("shell.identity.loading")}
        ready={selectionState.playerIdentityReady}
        showClubCrest={showClubCrest}
      />
    );
  }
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
  const commandActions = useShellCommandActions(commands);
  const preferences = useActorPreferencesQuery();
  const sidebarLayout = preferences.data?.sidebarLayout ?? DEFAULT_SIDEBAR_LAYOUT;
  const compactViewport = useCompactActionBar();
  const [mobileSpacesOpen, setMobileSpacesOpen] = useState(false);
  const mobileProps = {
    allowedPermissions: selectionState.allowedPermissions,
    navPending: selectionState.navPending,
    selection: selectionState.selection,
    pathname,
    sidebarLayout,
    onSwitch: () => setMobileSpacesOpen(true),
    onSearch: openCommandPalette,
  };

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
            <SidebarRail className={styles.mobileBar}>
              {compactViewport ? (
                <MobilePageMenu>
                  <MobileNav {...mobileProps} menuOnly />
                </MobilePageMenu>
              ) : null}
              <div {...applyStyles(styles.identity)}>
                {compactViewport ? (
                  <WorkspaceSelector
                    borderless
                    model={selectionState.selectorModel}
                    onRequestAddClub={() => setAddClubOpen(true)}
                    onSelect={selectionState.select}
                    onPrefetchOption={selectionState.prefetchOptionAccess}
                    selection={selectionState.selection}
                    control={{ open: mobileSpacesOpen, onOpenChange: setMobileSpacesOpen }}
                    triggerContent={renderIdentity(true)}
                  />
                ) : (
                  renderIdentity(true)
                )}
              </div>
              <CommandPaletteTrigger onOpen={openCommandPalette} variant="icon" />
              {compactViewport ? <AccountMenu compact surface="rail" /> : null}
            </SidebarRail>
            <header {...applyStyles(styles.commandBar)}>
              <div {...applyStyles(styles.identity)}>{renderIdentity(collapsed)}</div>
              <div {...applyStyles(styles.commands)}>
                <CommandPaletteTrigger onOpen={openCommandPalette} variant="bar" />
                <ShellCommandButtons actions={commandActions} />
              </div>
            </header>
            {!homeShowsVerification && <EmailVerificationNotice />}
            <div ref={content} id="app-main" tabIndex={0} {...applyStyles(styles.main)}>
              <ConnectionScope>{children}</ConnectionScope>
            </div>
            <ShellActionBarHost
              shellActions={commandActions}
              mobileNavigation={
                compactViewport ? (
                  <MobileNav {...mobileProps} menuOnly={commandActions.length > 0} />
                ) : null
              }
            />
          </SidebarInset>
          <AddClubDialog
            onAssociated={() => {
              void navigate({ to: "/player/game-accounts" });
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
