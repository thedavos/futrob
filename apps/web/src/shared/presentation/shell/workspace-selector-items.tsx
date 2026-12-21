"use client";

import * as stylex from "@stylexjs/stylex";
import { applyStyles, Tooltip, TooltipContent, TooltipTrigger } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { BuildingsIcon, PlusIcon, TrophyIcon } from "@phosphor-icons/react";
import { OrganizationAvatar } from "@/modules/organizations/presentation/organization-avatar.tsx";
import { ClubCrestAvatar, WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { WORKSPACE_SELECTION_KIND, type WorkspaceSelection } from "./workspace-selection.ts";
import {
  type WorkspaceDisplayRole,
  type WorkspaceSelectorClubOption,
  type WorkspaceSelectorOrgOption,
} from "./workspace-selector-model.ts";
import { WORKSPACE_ROLE_ICONS, workspaceRoleMessageKey } from "./workspace-role-icons.ts";

const styles = stylex.create({
  icon: {
    width: "1rem",
    height: "1rem",
  },
  prominentIcon: { width: "1.375rem", height: "1.375rem", color: "inherit" },
  iconMuted: {
    width: "1rem",
    height: "1rem",
    flexShrink: 0,
    color: colors.mutedForeground,
  },
  roleTrigger: {
    marginLeft: "auto",
    display: "inline-flex",
    flexShrink: 0,
    color: colors.mutedForeground,
  },
});

export function RoleIcon({ role }: { readonly role: WorkspaceDisplayRole }) {
  const { t } = useI18n();
  const Icon = WORKSPACE_ROLE_ICONS[role];
  const label = t(workspaceRoleMessageKey(role));
  const trigger = applyStyles(styles.roleTrigger);
  const icon = applyStyles(styles.icon);
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span className={trigger.className} style={trigger.style} tabIndex={-1} />}
      >
        <Icon aria-hidden="true" className={icon.className} style={icon.style} />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function SelectorTriggerIcon({
  selection,
  clubs,
  organizations = [],
  prominent = false,
}: {
  readonly prominent?: boolean;
  readonly selection: WorkspaceSelection;
  readonly clubs: readonly WorkspaceSelectorClubOption[];
  readonly organizations?: readonly WorkspaceSelectorOrgOption[];
}) {
  const icon = applyStyles(styles.iconMuted, prominent && styles.prominentIcon);
  switch (selection.kind) {
    case WORKSPACE_SELECTION_KIND.personal: {
      const club =
        clubs.find((item) => item.externalClubId === selection.externalClubId) ?? clubs[0];
      const Crest = prominent ? WorkspaceClubCrest : ClubCrestAvatar;
      return club ? (
        <Crest imageUrl={club.imageUrl} name={club.name} />
      ) : (
        <PlusIcon aria-hidden="true" className={icon.className} style={icon.style} />
      );
    }
    case WORKSPACE_SELECTION_KIND.organization: {
      const organization = organizations.find(
        (item) => item.organizationId === selection.organizationId,
      );
      return organization ? (
        <OrganizationAvatar
          logo={organization.logo}
          name={organization.name}
          size={prominent ? "row" : "sm"}
        />
      ) : (
        <BuildingsIcon aria-hidden="true" className={icon.className} style={icon.style} />
      );
    }
    case WORKSPACE_SELECTION_KIND.competition:
      return <TrophyIcon aria-hidden="true" className={icon.className} style={icon.style} />;
    default: {
      const _exhaustive: never = selection;
      return _exhaustive;
    }
  }
}

export function selectorTriggerLabel(
  selection: WorkspaceSelection,
  personalLabel: string,
  organizationFallback: string,
  competitionFallback: string,
): string {
  switch (selection.kind) {
    case WORKSPACE_SELECTION_KIND.personal:
      return personalLabel;
    case WORKSPACE_SELECTION_KIND.organization:
      return selection.label ?? organizationFallback;
    case WORKSPACE_SELECTION_KIND.competition:
      return selection.label ?? competitionFallback;
    default: {
      const _exhaustive: never = selection;
      return _exhaustive;
    }
  }
}
