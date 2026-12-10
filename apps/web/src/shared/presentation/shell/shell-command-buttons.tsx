import { useNavigate } from "@tanstack/react-router";
import { Button } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { ShellBarAction } from "@/shared/presentation/shell/shell-bar-actions.ts";
import type { ShellCommand } from "@/shared/presentation/shell/shell-commands.ts";

/**
 * Resolves the route's shell commands into copy and handlers once, so the desktop command
 * bar and the mobile action bar run the same model with the same permissions.
 */
export function useShellCommandActions(
  commands: readonly ShellCommand[],
  { onAddClub }: { readonly onAddClub: () => void },
): readonly ShellBarAction[] {
  const navigate = useNavigate();
  const { t } = useI18n();
  return commands.map((command, index) => ({
    id: command.id,
    label: t(command.labelKey),
    disabled: command.disabled,
    variant: command.variant ?? (index === 0 ? "default" : "outline"),
    onSelect: () => {
      if (command.disabled) return;
      switch (command.id) {
        case "accept-invite":
          void navigate({ to: "/invitations/accept" });
          return;
        case "associate-club":
          onAddClub();
          return;
      }
    },
  }));
}

/** The desktop command bar's buttons. */
export function ShellCommandButtons({ actions }: { readonly actions: readonly ShellBarAction[] }) {
  return actions.map((action) => (
    <Button
      dense
      disabled={action.disabled}
      key={action.id}
      onClick={action.onSelect}
      type="button"
      variant={action.variant}
    >
      {action.label}
    </Button>
  ));
}
