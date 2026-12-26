import { describe, expect, it } from "vite-plus/test";

import { splitShellBarActions, type ShellBarAction } from "./shell-bar-actions.ts";
import { commandsFor } from "./shell-commands.ts";
import { WORKSPACE_SELECTION_KIND } from "./workspace-selection.ts";

describe("commandsFor", () => {
  it("returns a link-styled accept-invite command for player competitions", () => {
    expect(
      commandsFor("/player/competitions", { kind: WORKSPACE_SELECTION_KIND.personal }),
    ).toEqual([
      {
        id: "accept-invite",
        labelKey: "shell.commands.acceptInvite",
        disabled: false,
        variant: "link",
      },
    ]);
  });

  it("returns empty for plain personal home", () => {
    expect(commandsFor("/player", { kind: WORKSPACE_SELECTION_KIND.personal })).toEqual([]);
  });
});

describe("splitShellBarActions", () => {
  const action = (id: string): ShellBarAction => ({ id, label: id, onSelect: () => undefined });

  it("keeps the first shell command visible and offers ⋯ only for the rest", () => {
    expect(splitShellBarActions([action("a")], false)).toEqual({
      primary: expect.objectContaining({ id: "a" }),
      secondary: [],
    });
    const split = splitShellBarActions([action("a"), action("b")], false);
    expect(split.primary?.id).toBe("a");
    expect(split.secondary.map((item) => item.id)).toEqual(["b"]);
  });

  it("moves every shell command into ⋯ while the page registers its own actions", () => {
    const split = splitShellBarActions([action("a"), action("b")], true);
    expect(split.primary).toBeNull();
    expect(split.secondary.map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("has neither a primary nor ⋯ without shell commands", () => {
    expect(splitShellBarActions([], true)).toEqual({ primary: null, secondary: [] });
    expect(splitShellBarActions([], false)).toEqual({ primary: null, secondary: [] });
  });
});
