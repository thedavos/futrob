/** A contextual command resolved for display: copy, handler and emphasis. */
export type ShellBarAction = {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly variant?: "default" | "outline" | "link";
  readonly onSelect: () => void;
};

/** The shell commands the bottom bar shows directly, and those it keeps behind `⋯`. */
export type ShellBarActionSplit = {
  readonly primary: ShellBarAction | null;
  readonly secondary: readonly ShellBarAction[];
};

/**
 * Page actions take the bar's primary place, so every shell command becomes secondary while
 * a page registers actions; otherwise only the first command stays visible.
 */
export function splitShellBarActions(
  actions: readonly ShellBarAction[],
  hasPageActions: boolean,
): ShellBarActionSplit {
  if (hasPageActions) return { primary: null, secondary: actions };
  const [primary = null, ...secondary] = actions;
  return { primary, secondary };
}
