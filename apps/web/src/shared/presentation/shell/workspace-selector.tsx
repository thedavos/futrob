"use client";

import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  TooltipProvider,
} from "@futrob/ui";
import { BuildingsIcon, CaretDownIcon, TrophyIcon } from "@phosphor-icons/react";
import { OrganizationAvatar } from "@/modules/organizations/presentation/organization-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { WORKSPACE_SELECTION_KIND, type WorkspaceSelection } from "./workspace-selection.ts";
import type { WorkspaceSelectorModel } from "./workspace-selector-model.ts";
import {
  AssociatedClubMenuItem,
  RoleAwareMenuItem,
  SectionHeaderAction,
  SelectorTriggerIcon,
  selectorTriggerLabel,
} from "./workspace-selector-items.tsx";
import { useWorkspaceActions, WorkspaceHostDialogs } from "./use-workspace-actions.tsx";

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
});

export {
  AssociatedClubMenuItem,
  RoleAwareMenuItem,
  RoleIcon,
  SectionHeaderAction,
  SelectorTriggerIcon,
  selectorTriggerLabel,
} from "./workspace-selector-items.tsx";

export function WorkspaceSelector({
  selection,
  model,
  onSelect,
  onRequestAddClub,
  onPrefetchOption,
  borderless = false,
}: {
  readonly selection: WorkspaceSelection;
  readonly model: WorkspaceSelectorModel;
  readonly onSelect: (selection: WorkspaceSelection) => void;
  readonly onRequestAddClub: () => void;
  /** Fired on hover or focus of a single workspace option to prefetch only its access. */
  readonly onPrefetchOption?: (selection: WorkspaceSelection) => void;
  readonly borderless?: boolean;
}) {
  const { t } = useI18n();
  const {
    dialog,
    setDialog,
    chooseWorkspace,
    chooseClub,
    startCreateCompetition,
    startCreateOrganization,
  } = useWorkspaceActions({ onSelect });

  const trigger = applyStyles(styles.trigger);
  const menu = applyStyles(styles.menu);
  const selectedClub =
    selection.kind === WORKSPACE_SELECTION_KIND.personal
      ? (model.clubs.find((club) => club.externalClubId === selection.externalClubId) ??
        model.clubs[0])
      : model.clubs[0];
  const personalLabel = selectedClub?.name ?? t("shell.workspace.addClub");

  return (
    <>
      <DropdownMenu>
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
                onAction={() => startCreateCompetition(model.createCompetitionIntent)}
                title={t("shell.workspace.competitions")}
              />
              {model.competitions.length === 0 ? (
                <DropdownMenuItem disabled>{t("shell.workspace.noCompetitions")}</DropdownMenuItem>
              ) : (
                model.competitions.map((competition) => {
                  const option: WorkspaceSelection = {
                    kind: WORKSPACE_SELECTION_KIND.competition,
                    competitionId: competition.competitionId,
                    organizationId: competition.organizationId,
                    label: competition.name,
                  };
                  return (
                    <RoleAwareMenuItem
                      EntityIcon={TrophyIcon}
                      key={competition.competitionId}
                      name={competition.name}
                      onPrefetch={() => onPrefetchOption?.(option)}
                      onSelect={() => chooseWorkspace(option)}
                      role={competition.role}
                    />
                  );
                })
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
                onAction={startCreateOrganization}
                title={t("shell.workspace.organizations")}
              />
              {model.organizations.length === 0 ? (
                <DropdownMenuItem disabled>{t("shell.workspace.noOrganizations")}</DropdownMenuItem>
              ) : (
                model.organizations.map((membership) => {
                  const option: WorkspaceSelection = {
                    kind: WORKSPACE_SELECTION_KIND.organization,
                    organizationId: membership.organizationId,
                    label: membership.name,
                  };
                  return (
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
                      onPrefetch={() => onPrefetchOption?.(option)}
                      onSelect={() => chooseWorkspace(option)}
                      role={membership.role}
                    />
                  );
                })
              )}
            </DropdownMenuGroup>
          </TooltipProvider>
        </DropdownMenuContent>
      </DropdownMenu>

      <WorkspaceHostDialogs dialog={dialog} onClose={() => setDialog({ kind: "closed" })} />
    </>
  );
}
