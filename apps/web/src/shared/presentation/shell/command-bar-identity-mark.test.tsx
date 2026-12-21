// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { CommandBarIdentityMark } from "./command-bar-identity-mark.tsx";

describe("CommandBarIdentityMark", () => {
  afterEach(() => {
    cleanup();
  });

  it("moves the club crest into the top bar when the selector is hidden", () => {
    const identity = { gamertag: "davos282", clubName: "Fera Enjaulada", imageUrl: null };
    const view = (showClubCrest: boolean) => (
      <CommandBarIdentityMark
        emptyLabel="Sin organización"
        identity={identity}
        showClubCrest={showClubCrest}
      />
    );
    const { container, rerender, getByText } = render(view(false));
    expect(container.querySelector("[data-ea-logo]")).toBeTruthy();
    expect(container.querySelector("[data-slot='club-crest-avatar']")).toBeNull();
    rerender(view(true));
    expect(getByText("davos282")).toBeVisible();
    expect(getByText("Fera Enjaulada")).toBeVisible();
    expect(container.querySelector("[data-ea-logo]")).toBeNull();
    expect(container.querySelector("[data-slot='club-crest-avatar']")).toBeTruthy();
  });

  it("keeps the game identity when there is no club to show", () => {
    const { container, getByText } = render(
      <CommandBarIdentityMark
        emptyLabel="Sin organización"
        showClubCrest
        identity={{ gamertag: "Solo_Gol", clubName: null, imageUrl: null }}
      />,
    );
    expect(getByText("Solo_Gol")).toBeVisible();
    expect(container.querySelector("[data-ea-logo]")).toBeTruthy();
  });

  it("renders the loading caption while the profile is loading", () => {
    const { container } = render(
      <CommandBarIdentityMark
        emptyLabel="Sin organización"
        identity={{ gamertag: "davos282", clubName: "Fera Enjaulada", imageUrl: null }}
        loadingLabel="Cargando tu espacio…"
        ready={false}
      />,
    );
    expect(container.textContent).toBe("Cargando tu espacio…");
  });
});
