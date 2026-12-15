"use client";

import { useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  TooltipProvider,
} from "@futrob/ui";
import { BuildingsIcon } from "@phosphor-icons/react";
import { CreateOrganizationForm } from "@/modules/organizations/presentation/create-organization-form.tsx";
import { useAfterDiscard } from "@/shared/presentation/forms/dirty-form-guard.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  pathForWorkspaceSelection,
  personalWorkspaceSelection,
  playerClubRoute,
  type WorkspaceSelection,
} from "./workspace-selection.ts";
import {
  resolveCreateCompetitionIntent,
  type CreateCompetitionOrgIntent,
  type WorkspaceSelectorOrgOption,
} from "./workspace-selector-model.ts";
import { RoleIcon } from "./workspace-selector-items.tsx";
import { workspaceRoleMessageKey } from "./workspace-role-icons.ts";

const styles = stylex.create({
  dialogBody: {
    marginTop: "1.25rem",
  },
  orgList: {
    marginTop: "1.25rem",
    display: "grid",
    gap: "0.5rem",
  },
  orgButton: {
    width: "100%",
    justifyContent: "space-between",
  },
  orgIdentity: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: "0.5rem",
  },
  orgIcon: {
    width: "1rem",
    height: "1rem",
    flexShrink: 0,
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});

export type CompetitionHostDialog =
  | { readonly kind: "closed" }
  | { readonly kind: "create-organization-for-competition" }
  | {
      readonly kind: "pick-organization";
      readonly organizations: readonly WorkspaceSelectorOrgOption[];
    };

/**
 * Shared workspace switching, EA club switching and create-competition flow used by both
 * `WorkspaceSelector` and `ShellCommandPalette`, keeping DirtyFormGuard checks consistent.
 */
export function useWorkspaceActions({
  onSelect,
}: {
  readonly onSelect: (selection: WorkspaceSelection) => void;
}) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const pinned = useRouterState({ select: (state) => state.location.search?.club !== undefined });
  const afterDiscard = useAfterDiscard();
  const [dialog, setDialog] = useState<CompetitionHostDialog>({ kind: "closed" });

  // Ask before the selection changes: a club switch on /player changes context without a route
  // change, so the router's blocker alone would never see it. Once confirmed, the navigation
  // skips the blocker so the question is not asked twice.
  function chooseWorkspace(next: WorkspaceSelection) {
    afterDiscard(() => {
      onSelect(next);
      void navigate({ to: pathForWorkspaceSelection(next), ignoreBlocker: true });
    });
  }

  function navigateToHref(href: string, nextSelection?: WorkspaceSelection) {
    afterDiscard(() => {
      if (nextSelection) onSelect(nextSelection);
      void navigate({ to: href, ignoreBlocker: true });
    });
  }

  const route = playerClubRoute(pathname);
  function chooseClub(externalClubId: string) {
    const next = personalWorkspaceSelection(externalClubId);
    afterDiscard(() => {
      onSelect(next);
      if (route && (pinned || pathname !== route)) {
        void navigate({
          from: route,
          to: route,
          search: (prev) => ({ ...prev, club: externalClubId }),
          replace: true,
          ignoreBlocker: true,
        });
      } else if (!pathname.startsWith("/player")) {
        void navigate({ to: pathForWorkspaceSelection(next), ignoreBlocker: true });
      }
    });
  }

  function startCreateCompetition(
    intent: CreateCompetitionOrgIntent,
    permittedHostOrganizations?: readonly WorkspaceSelectorOrgOption[],
  ) {
    const resolved =
      permittedHostOrganizations !== undefined
        ? resolveCreateCompetitionIntent(permittedHostOrganizations)
        : intent;
    switch (resolved.kind) {
      case "create-organization":
        setDialog({ kind: "create-organization-for-competition" });
        return;
      case "navigate":
        afterDiscard(() => {
          void navigate({
            to: "/orgs/$orgId/competitions/new",
            params: { orgId: resolved.organizationId },
            ignoreBlocker: true,
          });
        });
        return;
      case "pick-organization":
        setDialog({ kind: "pick-organization", organizations: resolved.organizations });
        return;
      default: {
        const _exhaustive: never = resolved;
        return _exhaustive;
      }
    }
  }

  function startCreateOrganization() {
    afterDiscard(() => {
      void navigate({ to: "/orgs/new", ignoreBlocker: true });
    });
  }

  return {
    dialog,
    setDialog,
    chooseWorkspace,
    chooseClub,
    navigateToHref,
    startCreateCompetition,
    startCreateOrganization,
  };
}

export function WorkspaceHostDialogs({
  dialog,
  onClose,
}: {
  readonly dialog: CompetitionHostDialog;
  readonly onClose: () => void;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const orgButton = applyStyles(styles.orgButton);

  return (
    <>
      <Dialog
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        open={dialog.kind === "create-organization-for-competition"}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("shell.workspace.createOrganizationForCompetition.title")}</DialogTitle>
            <DialogDescription>
              {t("shell.workspace.createOrganizationForCompetition.description")}
            </DialogDescription>
          </DialogHeader>
          <div {...applyStyles(styles.dialogBody)}>
            <CreateOrganizationForm
              onCreated={(created) => {
                onClose();
                void navigate({
                  to: "/orgs/$orgId/competitions/new",
                  params: { orgId: created.organizationId },
                });
              }}
            />
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        open={dialog.kind === "pick-organization"}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("shell.workspace.pickOrganization.title")}</DialogTitle>
            <DialogDescription>
              {t("shell.workspace.pickOrganization.description")}
            </DialogDescription>
          </DialogHeader>
          <TooltipProvider>
            <ul {...applyStyles(styles.orgList)}>
              {(dialog.kind === "pick-organization" ? dialog.organizations : []).map(
                (organization) => {
                  const roleLabel = t(workspaceRoleMessageKey(organization.role));
                  return (
                    <li key={organization.organizationId}>
                      <Button
                        aria-label={`${organization.name}, ${roleLabel}`}
                        className={orgButton.className}
                        onClick={() => {
                          onClose();
                          void navigate({
                            to: "/orgs/$orgId/competitions/new",
                            params: { orgId: organization.organizationId },
                          });
                        }}
                        style={orgButton.style}
                        variant="outline"
                      >
                        <span {...applyStyles(styles.orgIdentity)}>
                          <BuildingsIcon aria-hidden="true" {...applyStyles(styles.orgIcon)} />
                          <span {...applyStyles(styles.truncate)}>{organization.name}</span>
                        </span>
                        <RoleIcon role={organization.role} />
                      </Button>
                    </li>
                  );
                },
              )}
            </ul>
          </TooltipProvider>
        </DialogContent>
      </Dialog>
    </>
  );
}
