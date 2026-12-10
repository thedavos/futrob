import type { Permission } from "@futrob/shared-kernel";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { WORKSPACE_SELECTION_KIND, type WorkspaceSelection } from "./workspace-selection.ts";

export type ShellCommandId = "accept-invite" | "associate-club";

export type ShellCommand = {
  readonly id: ShellCommandId;
  readonly labelKey: ParameterlessMessageKey;
  readonly disabled?: boolean;
  readonly variant?: "default" | "outline" | "link";
  readonly requiredPermission?: Permission;
};

/**
 * The route's contextual commands. Desktop shows them in the command bar; below `md` they
 * join the shell action bar. One list serves both, filtered by the actor's permissions.
 */
export function commandsFor(
  pathname: string,
  selection: WorkspaceSelection,
  allowedPermissions?: ReadonlySet<string>,
): readonly ShellCommand[] {
  let commands: readonly ShellCommand[];
  if (
    selection.kind === WORKSPACE_SELECTION_KIND.competition ||
    selection.kind === WORKSPACE_SELECTION_KIND.organization
  ) {
    commands = [];
  } else if (pathname.startsWith("/player/competitions")) {
    commands = [
      {
        id: "accept-invite",
        labelKey: "shell.commands.acceptInvite",
        disabled: false,
        variant: "link",
      },
    ];
  } else if (pathname.startsWith("/player/ea-clubs")) {
    commands = [{ id: "associate-club", labelKey: "shell.workspace.addClub", disabled: false }];
  } else {
    commands = [];
  }
  const visible = allowedPermissions
    ? commands.filter(
        (command) =>
          !command.requiredPermission || allowedPermissions.has(command.requiredPermission),
      )
    : commands;
  return visible.map(({ requiredPermission: _requiredPermission, ...command }) => command);
}
