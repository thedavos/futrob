// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DirtyFormGuard } from "@/shared/presentation/forms/dirty-form-guard.tsx";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { WorkspaceSelector } from "./workspace-selector.tsx";
import { WORKSPACE_SELECTION_KIND, type WorkspaceSelection } from "./workspace-selection.ts";
import { buildWorkspaceSelectorModel } from "./workspace-selector-model.ts";

const routerMocks = vi.hoisted(() => ({
  navigate:
    vi.fn<
      (options: { search?: (previous: Record<string, string>) => Record<string, string> }) => void
    >(),
  pathname: "/player/matches",
  club: undefined as string | undefined,
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => routerMocks.navigate,
  // No router: the dirty-form guard falls back to the exits that never change route.
  useRouter: () => undefined,
  useBlocker: () => ({ status: "idle" }),
  useRouterState: ({
    select,
  }: {
    select: (state: { location: { pathname: string; search: { club?: string } } }) => string;
  }) =>
    select({ location: { pathname: routerMocks.pathname, search: { club: routerMocks.club } } }),
}));

afterEach(() => {
  cleanup();
  routerMocks.navigate.mockClear();
  routerMocks.pathname = "/player/matches";
  routerMocks.club = undefined;
});

function renderSelector(
  model = buildWorkspaceSelectorModel({
    memberships: [
      { organizationId: "org-1", name: "Acme", role: "organizer" },
      { organizationId: "org-2", name: "Beta", role: "staff" },
    ],
    competitions: [
      {
        competitionId: "cmp-1",
        organizationId: "org-1",
        name: "Liga Norte",
        accessRole: "player",
      },
    ],
    associatedClubs: [],
  }),
  options: {
    readonly onSelect?: (selection: WorkspaceSelection) => void;
    readonly selection?: WorkspaceSelection;
    /** Renders an unsaved form next to the selector. */
    readonly dirtyForm?: { readonly onDiscard: () => void };
  } = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <WorkspaceSelector
          model={model}
          onRequestAddClub={vi.fn<() => void>()}
          onSelect={options.onSelect ?? vi.fn<() => void>()}
          selection={options.selection ?? { kind: WORKSPACE_SELECTION_KIND.personal }}
        />
        {options.dirtyForm ? (
          <DirtyFormGuard dirty onDiscard={options.dirtyForm.onDiscard} />
        ) : null}
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("WorkspaceSelector", () => {
  it("shows create actions and role-aware option names", async () => {
    renderSelector();

    const trigger = screen.getByRole("button");
    trigger.click();

    expect(await screen.findByRole("menuitem", { name: "Crear competición" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Añadir club" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Crear organización" })).toBeTruthy();
    expect(screen.getByLabelText("Liga Norte, Organizador")).toBeTruthy();
    expect(screen.getByLabelText("Acme, Organizador")).toBeTruthy();
    expect(screen.getByLabelText("Beta, Staff")).toBeTruthy();
  });

  it("paints an uploaded organization logo without the avatar disc", async () => {
    renderSelector(
      buildWorkspaceSelectorModel({
        memberships: [
          {
            organizationId: "org-1",
            name: "Cuervos Org",
            role: "organizer",
            logo: { kind: "upload", key: "organization-logos/org-1/crest.png" },
          },
        ],
        competitions: [],
        associatedClubs: [],
      }),
      {
        selection: {
          kind: WORKSPACE_SELECTION_KIND.organization,
          organizationId: "org-1",
          label: "Cuervos Org",
        },
      },
    );

    const trigger = screen.getByRole("button");
    const triggerLogo = trigger.querySelector("img");
    expect(triggerLogo?.getAttribute("src")).toBe("/media/organization-logos/org-1/crest.png");
    expect(triggerLogo?.getAttribute("data-outline")).toBe("none");
    expect(trigger.querySelector("[data-slot='avatar']")).toBeNull();

    trigger.click();
    const menuItem = await screen.findByLabelText("Cuervos Org, Organizador");
    const menuLogo = menuItem.querySelector("img");
    expect(menuLogo?.getAttribute("data-outline")).toBe("none");
    expect(menuItem.querySelector("[data-slot='avatar']")).toBeNull();
  });

  it("shows each organization's monogram next to its name", async () => {
    renderSelector(
      buildWorkspaceSelectorModel({
        memberships: [
          { organizationId: "org-1", name: "Liga Norte", role: "organizer" },
          { organizationId: "org-2", name: "Beta", role: "staff" },
        ],
        competitions: [],
        associatedClubs: [],
      }),
    );

    screen.getByRole("button").click();

    const norte = await screen.findByLabelText("Liga Norte, Organizador");
    const beta = screen.getByLabelText("Beta, Staff");
    expect(norte.textContent).toContain("LN");
    expect(beta.textContent).toContain("BE");
  });

  it("lists associated clubs in the EA Clubs section", async () => {
    const model = buildWorkspaceSelectorModel({
      memberships: [],
      competitions: [],
      associatedClubs: [
        {
          name: "Fera",
          imageUrl: null,
          externalClubId: "club-1",
        },
        {
          name: "Night Owls",
          imageUrl: null,
          externalClubId: "club-2",
        },
      ],
    });

    renderSelector(model);

    screen.getByRole("button").click();
    expect(await screen.findByLabelText("Fera, Jugador")).toBeTruthy();
    expect(screen.getByLabelText("Night Owls, Jugador")).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Añadir club" })).toBeTruthy();
  });

  it.each([
    ["/player/matches", undefined, undefined],
    ["/player/matches", "club-1", "/player/matches"],
    ["/player/matches/ea-clubs/123", "club-1", "/player/matches"],
    ["/player/statistics", "club-1", "/player/statistics"],
  ])("updates the club on %s with route club %s", async (pathname, club, destination) => {
    routerMocks.pathname = pathname;
    routerMocks.club = club;
    const onSelect = vi.fn<(selection: WorkspaceSelection) => void>();
    const model = buildWorkspaceSelectorModel({
      memberships: [],
      competitions: [],
      associatedClubs: [
        {
          name: "Fera",
          imageUrl: null,
          externalClubId: "club-1",
        },
        {
          name: "Night Owls",
          imageUrl: null,
          externalClubId: "club-2",
        },
      ],
    });

    renderSelector(model, {
      onSelect,
      selection: { kind: WORKSPACE_SELECTION_KIND.personal, externalClubId: "club-1" },
    });

    screen.getByRole("button").click();
    const selected = await screen.findByLabelText("Fera, Jugador");
    expect(selected.getAttribute("aria-current")).toBe("true");

    screen.getByLabelText("Night Owls, Jugador").click();
    expect(onSelect).toHaveBeenCalledWith({
      kind: WORKSPACE_SELECTION_KIND.personal,
      externalClubId: "club-2",
    });
    if (!destination) {
      expect(routerMocks.navigate).not.toHaveBeenCalled();
      return;
    }
    expect(routerMocks.navigate).toHaveBeenCalledWith(
      expect.objectContaining({
        to: destination,
        replace: true,
        ignoreBlocker: true,
        search: expect.any(Function),
      }),
    );
    const navigation = routerMocks.navigate.mock.calls[0]?.[0];
    const previous = {
      club: "club-1",
      from: "2026-08-13",
      to: "2026-08-14",
      sort: "oldest",
      view: "league",
    };
    expect(navigation?.search?.(previous)).toEqual({ ...previous, club: "club-2" });
  });

  it("shows empty copy in each section when lists are empty", async () => {
    const model = buildWorkspaceSelectorModel({
      memberships: [],
      competitions: [],
      associatedClubs: [],
    });

    renderSelector(model);

    screen.getByRole("button").click();
    expect(await screen.findByText("Sin competiciones todavía")).toBeTruthy();
    expect(screen.getByText("Sin clubes todavía")).toBeTruthy();
    expect(screen.getByText("Sin organizaciones todavía")).toBeTruthy();
  });

  describe("with unsaved edits on screen", () => {
    const clubs = buildWorkspaceSelectorModel({
      memberships: [{ organizationId: "org-1", name: "Acme", role: "organizer" }],
      competitions: [],
      associatedClubs: [
        { name: "Fera", imageUrl: null, externalClubId: "club-1" },
        { name: "Night Owls", imageUrl: null, externalClubId: "club-2" },
      ],
    });

    it("asks before switching club on /player, which changes context without navigating", async () => {
      routerMocks.pathname = "/player/profile";
      const onSelect = vi.fn<(selection: WorkspaceSelection) => void>();
      const onDiscard = vi.fn<() => void>();
      renderSelector(clubs, {
        onSelect,
        selection: { kind: WORKSPACE_SELECTION_KIND.personal, externalClubId: "club-1" },
        dirtyForm: { onDiscard },
      });

      screen.getAllByRole("button")[0]!.click();
      (await screen.findByLabelText("Night Owls, Jugador")).click();

      const prompt = await screen.findByRole("alertdialog", {
        name: "¿Descartar los cambios sin guardar?",
      });
      expect(onSelect).not.toHaveBeenCalled();

      fireEvent.click(within(prompt).getByRole("button", { name: "Descartar cambios" }));

      await waitFor(() =>
        expect(onSelect).toHaveBeenCalledWith({
          kind: WORKSPACE_SELECTION_KIND.personal,
          externalClubId: "club-2",
        }),
      );
      expect(onDiscard).toHaveBeenCalledOnce();
      expect(routerMocks.navigate).not.toHaveBeenCalled();
    });

    it("keeps the current workspace and the edits when the user keeps editing", async () => {
      const onSelect = vi.fn<(selection: WorkspaceSelection) => void>();
      const onDiscard = vi.fn<() => void>();
      renderSelector(clubs, { onSelect, dirtyForm: { onDiscard } });

      screen.getAllByRole("button")[0]!.click();
      (await screen.findByLabelText("Acme, Organizador")).click();
      const prompt = await screen.findByRole("alertdialog");
      fireEvent.click(within(prompt).getByRole("button", { name: "Seguir editando" }));

      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      expect(onSelect).not.toHaveBeenCalled();
      expect(onDiscard).not.toHaveBeenCalled();
      expect(routerMocks.navigate).not.toHaveBeenCalled();
    });

    it("navigates past the route blocker once the user discards, so it asks only once", async () => {
      const onSelect = vi.fn<(selection: WorkspaceSelection) => void>();
      renderSelector(clubs, { onSelect, dirtyForm: { onDiscard: vi.fn<() => void>() } });

      screen.getAllByRole("button")[0]!.click();
      (await screen.findByLabelText("Acme, Organizador")).click();
      fireEvent.click(
        within(await screen.findByRole("alertdialog")).getByRole("button", {
          name: "Descartar cambios",
        }),
      );

      await waitFor(() => expect(routerMocks.navigate).toHaveBeenCalledOnce());
      expect(routerMocks.navigate).toHaveBeenCalledWith({
        to: "/orgs/org-1",
        ignoreBlocker: true,
      });
      expect(onSelect).toHaveBeenCalledOnce();
    });
  });
});
