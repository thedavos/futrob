"use client";

import { useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogContent,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  AdaptiveDialogDescription,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { BuildingsIcon, CaretRightIcon } from "@phosphor-icons/react";
import { OrganizationAvatar } from "@/modules/organizations/presentation/organization-avatar.tsx";
import { ShellPitch } from "./shell-pitch.tsx";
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

import { workspaceRoleMessageKey } from "./workspace-role-icons.ts";

const styles = stylex.create({
  content: {
    maxWidth: { default: "none", [media.md]: "27.5rem" },
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  header: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    paddingBlock: "1rem",
    paddingInlineStart: "1.25rem",
    gap: "0.375rem",
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
  },
  title: { display: "flex", gap: "0.5rem", alignItems: "center" },
  accent: { color: colors.primary, flexShrink: 0 },
  pitch: {
    position: "absolute",
    top: "50%",
    right: "-2.5rem",
    width: "13rem",
    transform: "translateY(-50%) rotate(-24deg)",
    opacity: 0.44,
    pointerEvents: "none",
    zIndex: -1,
  },
  body: { padding: "1rem 1.25rem" },
  orgList: { display: "grid", gap: "0.25rem", listStyle: "none", padding: 0, margin: 0 },
  orgButton: {
    width: "100%",
    minWidth: 0,
    justifyContent: "start",
    paddingBlock: "0.625rem",
    paddingInline: "0.5rem",
    gap: "0.75rem",
  },
  identity: {
    display: "grid",
    textAlign: "start",
    minWidth: 0,
    flex: 1,
    whiteSpace: "normal",
    overflowWrap: "anywhere",
  },
  role: { color: colors.mutedForeground, fontSize: "var(--text-xs)", fontWeight: 450 },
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
  const picking = dialog.kind === "pick-organization";
  function startDraft(orgId: string) {
    onClose();
    void navigate({ to: "/orgs/$orgId/competitions/new", params: { orgId } });
  }

  return (
    <AdaptiveDialog
      open={dialog.kind !== "closed"}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AdaptiveDialogContent
        className={styles.content}
        closeLabel={t("common.close")}
        showNestedBackdrop
      >
        <AdaptiveDialogHeader className={styles.header}>
          <ShellPitch {...applyStyles(styles.pitch)} />
          <AdaptiveDialogTitle className={styles.title}>
            <BuildingsIcon size={20} aria-hidden {...applyStyles(styles.accent)} />
            {t(
              picking
                ? "shell.workspace.pickOrganization.title"
                : "shell.workspace.createOrganizationForCompetition.title",
            )}
          </AdaptiveDialogTitle>
          <AdaptiveDialogDescription>
            {t(
              picking
                ? "shell.workspace.pickOrganization.description"
                : "shell.workspace.createOrganizationForCompetition.description",
            )}
          </AdaptiveDialogDescription>
        </AdaptiveDialogHeader>
        <AdaptiveDialogBody className={styles.body}>
          {picking ? (
            <ul {...applyStyles(styles.orgList)}>
              {dialog.organizations.map((organization) => {
                const roleLabel = t(workspaceRoleMessageKey(organization.role));
                return (
                  <li key={organization.organizationId}>
                    <Button
                      aria-label={organization.name + ", " + roleLabel}
                      className={styles.orgButton}
                      onClick={() => startDraft(organization.organizationId)}
                      variant="ghost"
                    >
                      <OrganizationAvatar
                        name={organization.name}
                        logo={organization.logo}
                        size="row"
                      />
                      <span {...applyStyles(styles.identity)}>
                        {organization.name}
                        <span {...applyStyles(styles.role)}>{roleLabel}</span>
                      </span>
                      <CaretRightIcon aria-hidden />
                    </Button>
                  </li>
                );
              })}
            </ul>
          ) : dialog.kind === "create-organization-for-competition" ? (
            <CreateOrganizationForm
              dense
              onCreated={(created) => startDraft(created.organizationId)}
            />
          ) : null}
        </AdaptiveDialogBody>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}
