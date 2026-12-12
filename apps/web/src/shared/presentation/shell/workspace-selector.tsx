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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  TooltipProvider,
} from "@futrob/ui";
import { BuildingsIcon, CaretDownIcon, TrophyIcon } from "@phosphor-icons/react";
import { CreateOrganizationForm } from "@/modules/organizations/presentation/create-organization-form.tsx";
import { OrganizationAvatar } from "@/modules/organizations/presentation/organization-avatar.tsx";
import { useAfterDiscard } from "@/shared/presentation/forms/dirty-form-guard.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  WORKSPACE_SELECTION_KIND,
  type WorkspaceSelection,
  pathForWorkspaceSelection,
  personalWorkspaceSelection,
  playerClubRoute,
} from "./workspace-selection.ts";
import type {
  WorkspaceSelectorModel,
  WorkspaceSelectorOrgOption,
} from "./workspace-selector-model.ts";
import {
  AssociatedClubMenuItem,
  RoleAwareMenuItem,
  RoleIcon,
  SectionHeaderAction,
  SelectorTriggerIcon,
  selectorTriggerLabel,
} from "./workspace-selector-items.tsx";
import { workspaceRoleMessageKey } from "./workspace-role-icons.ts";

const styles = stylex.create({
  trigger: {
    width: "fit-content",
    maxWidth: "100%",
    alignSelf: "flex-start",
    justifyContent: "flex-start",
    fontWeight: 500,
  },
  triggerLabel: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: "0.5rem",
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  caret: {
    width: "1rem",
    height: "1rem",
    flexShrink: 0,
    transitionProperty: "transform",
    transitionDuration: "var(--duration-normal)",
    transitionTimingFunction: "var(--ease-emphasized)",
  },
  menu: {
    minWidth: "14rem",
    scrollbarWidth: "thin",
  },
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
});

export {
  AssociatedClubMenuItem,
  RoleAwareMenuItem,
  RoleIcon,
  SectionHeaderAction,
  SelectorTriggerIcon,
  selectorTriggerLabel,
} from "./workspace-selector-items.tsx";

type CompetitionHostDialog =
  | { readonly kind: "closed" }
  | { readonly kind: "create-organization-for-competition" }
  | {
      readonly kind: "pick-organization";
      readonly organizations: readonly WorkspaceSelectorOrgOption[];
    };

export function WorkspaceSelector({
  selection,
  model,
  onSelect,
  onRequestAddClub,
  onOpen,
  borderless = false,
}: {
  readonly selection: WorkspaceSelection;
  readonly model: WorkspaceSelectorModel;
  readonly onSelect: (selection: WorkspaceSelection) => void;
  readonly onRequestAddClub: () => void;
  /** Fired when the menu opens, so the shell can warm the next workspace's access. */
  readonly onOpen?: () => void;
  readonly borderless?: boolean;
}) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { t } = useI18n();
  const [dialog, setDialog] = useState<CompetitionHostDialog>({ kind: "closed" });
  const afterDiscard = useAfterDiscard();

  const trigger = applyStyles(styles.trigger);
  const menu = applyStyles(styles.menu);
  const orgButton = applyStyles(styles.orgButton);
  const selectedClub =
    selection.kind === WORKSPACE_SELECTION_KIND.personal
      ? (model.clubs.find((club) => club.externalClubId === selection.externalClubId) ??
        model.clubs[0])
      : model.clubs[0];
  const personalLabel = selectedClub?.name ?? t("shell.workspace.addClub");

  // Ask before the selection changes: a club switch on /player changes context without a route
  // change, so the router's blocker alone would never see it. Once confirmed, the navigation
  // skips the blocker so the question is not asked twice.
  function choose(next: WorkspaceSelection) {
    afterDiscard(() => {
      onSelect(next);
      void navigate({ to: pathForWorkspaceSelection(next), ignoreBlocker: true });
    });
  }

  const route = playerClubRoute(pathname);
  const pinned = useRouterState({ select: (state) => state.location.search?.club !== undefined });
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

  function handleCreateCompetition() {
    const intent = model.createCompetitionIntent;
    switch (intent.kind) {
      case "create-organization":
        setDialog({ kind: "create-organization-for-competition" });
        return;
      case "navigate":
        void navigate({
          to: "/orgs/$orgId/competitions/new",
          params: { orgId: intent.organizationId },
        });
        return;
      case "pick-organization":
        setDialog({ kind: "pick-organization", organizations: intent.organizations });
        return;
      default: {
        const _exhaustive: never = intent;
        return _exhaustive;
      }
    }
  }

  return (
    <>
      <DropdownMenu
        onOpenChange={(open) => {
          if (open) onOpen?.();
        }}
      >
        <DropdownMenuTrigger
          render={
            <Button
              className={trigger.className}
              dense
              style={borderless ? { ...trigger.style, paddingInline: "0.625rem" } : trigger.style}
              variant={borderless ? "ghost" : "outline"}
            />
          }
        >
          <span {...applyStyles(styles.triggerLabel)}>
            <SelectorTriggerIcon
              clubs={model.clubs}
              organizations={model.organizations}
              selection={selection}
            />
            <span {...applyStyles(styles.truncate)}>
              {selectorTriggerLabel(
                selection,
                personalLabel,
                t("shell.workspace.organizationFallback"),
                t("shell.workspace.competitionFallback"),
              )}
            </span>
          </span>
          <CaretDownIcon aria-hidden="true" {...applyStyles(styles.caret)} data-caret="expand" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className={menu.className} style={menu.style}>
          <TooltipProvider>
            <DropdownMenuGroup>
              <SectionHeaderAction
                actionLabel={t("shell.workspace.createCompetition")}
                onAction={handleCreateCompetition}
                title={t("shell.workspace.competitions")}
              />
              {model.competitions.length === 0 ? (
                <DropdownMenuItem disabled>{t("shell.workspace.noCompetitions")}</DropdownMenuItem>
              ) : (
                model.competitions.map((competition) => (
                  <RoleAwareMenuItem
                    EntityIcon={TrophyIcon}
                    key={competition.competitionId}
                    name={competition.name}
                    onSelect={() =>
                      choose({
                        kind: WORKSPACE_SELECTION_KIND.competition,
                        competitionId: competition.competitionId,
                        organizationId: competition.organizationId,
                        label: competition.name,
                      })
                    }
                    role={competition.role}
                  />
                ))
              )}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <SectionHeaderAction
                actionLabel={t("shell.workspace.addClub")}
                onAction={onRequestAddClub}
                title={t("shell.workspace.eaClubs")}
              />
              {model.clubs.length === 0 ? (
                <DropdownMenuItem disabled>{t("shell.workspace.noClubs")}</DropdownMenuItem>
              ) : (
                model.clubs.map((club) => (
                  <AssociatedClubMenuItem
                    club={club}
                    key={club.externalClubId}
                    onSelect={() => chooseClub(club.externalClubId)}
                    selected={
                      selection.kind === WORKSPACE_SELECTION_KIND.personal &&
                      selection.externalClubId === club.externalClubId
                    }
                  />
                ))
              )}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <SectionHeaderAction
                actionLabel={t("shell.workspace.createOrganization")}
                onAction={() => {
                  void navigate({ to: "/orgs/new" });
                }}
                title={t("shell.workspace.organizations")}
              />
              {model.organizations.length === 0 ? (
                <DropdownMenuItem disabled>{t("shell.workspace.noOrganizations")}</DropdownMenuItem>
              ) : (
                model.organizations.map((membership) => (
                  <RoleAwareMenuItem
                    EntityIcon={BuildingsIcon}
                    key={membership.organizationId}
                    leading={
                      <OrganizationAvatar
                        bare
                        logo={membership.logo}
                        name={membership.name}
                        size="sm"
                      />
                    }
                    name={membership.name}
                    onSelect={() =>
                      choose({
                        kind: WORKSPACE_SELECTION_KIND.organization,
                        organizationId: membership.organizationId,
                        label: membership.name,
                      })
                    }
                    role={membership.role}
                  />
                ))
              )}
            </DropdownMenuGroup>
          </TooltipProvider>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog
        onOpenChange={(open) => {
          if (!open) setDialog({ kind: "closed" });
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
                setDialog({ kind: "closed" });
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
          if (!open) setDialog({ kind: "closed" });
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
                          setDialog({ kind: "closed" });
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
