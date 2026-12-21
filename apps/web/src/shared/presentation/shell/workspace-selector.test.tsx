// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DirtyFormGuard } from "@/shared/presentation/forms/dirty-form-guard.tsx";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { WorkspaceSelector } from "./workspace-selector.tsx";
import { WorkspaceSelectionProvider, useWorkspaceSelection } from "./use-workspace-selection.tsx";
import { WORKSPACE_SELECTION_KIND, type WorkspaceSelection } from "./workspace-selection.ts";
import { buildWorkspaceSelectorModel } from "./workspace-selector-model.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { createAppQueryClient } from "@/shared/presentation/query/create-query-client.ts";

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
    readonly onPrefetchOption?: (selection: WorkspaceSelection) => void;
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
          onPrefetchOption={options.onPrefetchOption}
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

    const add = await screen.findByRole("button", { name: "Añadir o crear" });
    expect(screen.getByLabelText("Liga Norte, Organizador")).toBeTruthy();
    expect(screen.getByLabelText("Acme, Organizador")).toBeTruthy();
    expect(screen.getByLabelText("Beta, Staff")).toBeTruthy();
    fireEvent.click(add);
    for (const name of ["Crear competición", "Añadir club", "Crear organización"]) {
      expect(screen.getByRole("button", { name })).toBeVisible();
    }
    fireEvent.click(screen.getByRole("button", { name: "Volver" }));
    expect(screen.getByRole("button", { name: "Acme, Organizador" })).toBeVisible();
  });

  it("uses the organization logo in both places and recovers the monogram on error", async () => {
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
    fireEvent.error(triggerLogo!);
    expect(within(trigger).getByText("CO")).toBeVisible();

    trigger.click();
    const menuItem = await screen.findByLabelText("Cuervos Org, Organizador");
    const menuLogo = menuItem.querySelector("img");
    expect(menuLogo?.getAttribute("src")).toBe("/media/organization-logos/org-1/crest.png");
    fireEvent.error(menuLogo!);
    expect(within(menuItem).getByText("CO")).toBeVisible();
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
    expect(screen.queryByRole("button", { name: "Fera, Jugador" })).toBeNull();
    expect(screen.getByRole("button", { name: "Añadir o crear" })).toBeVisible();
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

  it("offers direct actions instead of empty sections without a workspace", async () => {
    const model = buildWorkspaceSelectorModel({
      memberships: [],
      competitions: [],
      associatedClubs: [],
    });

    renderSelector(model);

    screen.getByRole("button").click();
    const dialog = await screen.findByRole("dialog", { name: "Cambiar de espacio" });
    for (const name of ["Añadir club", "Crear competición", "Crear organización"]) {
      expect(within(dialog).getByRole("button", { name })).toBeVisible();
    }
    expect(within(dialog).queryByRole("searchbox")).toBeNull();
  });

  function portfolio(size: number) {
    return buildWorkspaceSelectorModel({
      memberships: [{ organizationId: "org-1", name: "Acme", role: "organizer" }],
      competitions: [
        {
          competitionId: "cmp-1",
          organizationId: "org-1",
          name: "Copa del Pacífico",
          accessRole: "player",
        },
      ],
      associatedClubs: Array.from({ length: size - 2 }, (_, i) => ({
        externalClubId: String(i),
        name: "Club " + i,
        imageUrl: null,
      })),
    });
  }

  it("keeps the selector compact below six spaces, regardless of creation actions", async () => {
    renderSelector(portfolio(5));
    screen.getByRole("button").click();
    expect(await screen.findByText("Espacio actual")).toBeVisible();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.getByLabelText("Club 0, Jugador")).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "Club 1, Jugador" })).toBeVisible();
  });

  it("counts the current space at six, filters by name and opens a match by keyboard", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderSelector(portfolio(6), { onSelect });
    await user.click(screen.getByRole("button"));
    const search = await screen.findByRole("searchbox", { name: "Buscar un espacio" });
    await user.type(search, "nada{Enter}");
    expect(onSelect).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Ver todos los espacios" }));
    expect(search).toHaveFocus();
    expect(search).toHaveValue("");
    await user.type(search, "pacifico");
    expect(screen.queryByText("Clubes EA")).toBeNull();
    expect(screen.getByRole("button", { name: "Copa del Pacífico, Organizador" })).toBeVisible();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ competitionId: "cmp-1" }));
  });

  it("keeps the query on return from actions and resets it after closing", async () => {
    const user = userEvent.setup();
    renderSelector(portfolio(6));
    const trigger = screen.getByRole("button");
    await user.click(trigger);
    await user.type(await screen.findByRole("searchbox"), "acme");
    await user.click(screen.getByRole("button", { name: "Añadir o crear" }));
    await user.click(screen.getByRole("button", { name: "Volver" }));
    expect(screen.getByRole("searchbox")).toHaveValue("acme");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    await user.click(trigger);
    expect(await screen.findByRole("searchbox")).toHaveValue("");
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

  describe("hover and focus prefetch", () => {
    it("prefetches only the hovered or focused workspace option instead of firing on menu open", async () => {
      const onPrefetchOption = vi.fn<(selection: WorkspaceSelection) => void>();
      renderSelector(undefined, { onPrefetchOption });

      screen.getByRole("button").click();
      const competition = await screen.findByLabelText("Liga Norte, Organizador");
      const org = screen.getByLabelText("Acme, Organizador");
      expect(onPrefetchOption).not.toHaveBeenCalled();

      fireEvent.mouseEnter(competition);
      expect(onPrefetchOption).toHaveBeenCalled();
      expect(
        onPrefetchOption.mock.calls.every(
          ([arg]) =>
            arg.kind === WORKSPACE_SELECTION_KIND.competition && arg.competitionId === "cmp-1",
        ),
      ).toBe(true);

      onPrefetchOption.mockClear();
      fireEvent.focus(org);
      expect(onPrefetchOption).toHaveBeenCalled();
      expect(
        onPrefetchOption.mock.calls.every(
          ([arg]) =>
            arg.kind === WORKSPACE_SELECTION_KIND.organization && arg.organizationId === "org-1",
        ),
      ).toBe(true);
    });

    it("warms only the hovered option via WorkspaceSelectionProvider and reuses it on select without duplicating", async () => {
      const accessRequests: string[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL) => {
          const url = new URL(String(input), "https://web.test");
          if (url.pathname === "/api/v1/authorization/effective-access") {
            accessRequests.push(url.search);
            return Response.json({
              actorId: "actor-1",
              scope: {
                organizationId: url.searchParams.get("organizationId") ?? undefined,
                competitionId: url.searchParams.get("competitionId") ?? undefined,
              },
              roles: [],
              permissions: [],
            });
          }
          return Response.json({ code: "api.not_found" }, { status: 404 });
        }),
      );

      const client = createAppQueryClient();
      client.setQueryData(queryKeys.identity.onboardingStatus(), {
        completed: true,
        completedAt: "2026-09-01T00:00:00.000Z",
        version: 1,
        path: "player",
        currentStep: null,
      });
      client.setQueryData(queryKeys.organizations.mine(), {
        memberships: [
          {
            organizationId: "org-1",
            organizationName: "Acme",
            organizationLogo: null,
            role: "organizer",
            joinedAt: "2026-09-01T00:00:00.000Z",
          },
          {
            organizationId: "org-2",
            organizationName: "Beta",
            organizationLogo: null,
            role: "staff",
            joinedAt: "2026-09-01T00:00:00.000Z",
          },
        ],
      });
      client.setQueryData(queryKeys.competitions.mine(), { competitions: [] });
      client.setQueryData(queryKeys.competitions.byOrganizationSelector("org-1"), {
        competitions: [],
      });
      client.setQueryData(queryKeys.competitions.byOrganizationSelector("org-2"), {
        competitions: [],
      });
      client.setQueryData(queryKeys.players.me(), {
        profile: null,
        gameAccounts: [],
        externalClubs: [],
      });
      client.setQueryData(queryKeys.players.meTeams(), {
        activeRosterMembershipId: null,
        teams: [],
      });

      function ConnectedSelector() {
        const state = useWorkspaceSelection();
        return (
          <WorkspaceSelector
            model={state.selectorModel}
            onPrefetchOption={state.prefetchOptionAccess}
            onRequestAddClub={() => undefined}
            onSelect={state.select}
            selection={state.selection}
          />
        );
      }

      render(
        <QueryClientProvider client={client}>
          <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
            <WorkspaceSelectionProvider>
              <ConnectedSelector />
            </WorkspaceSelectionProvider>
          </I18nProvider>
        </QueryClientProvider>,
      );

      screen.getByRole("button").click();
      const acme = await screen.findByLabelText("Acme, Organizador");
      expect(accessRequests).toHaveLength(0);

      fireEvent.mouseEnter(acme);
      await waitFor(() => expect(accessRequests).toHaveLength(1));
      expect(accessRequests[0]).toContain("organizationId=org-1");
      expect(accessRequests[0]).not.toContain("organizationId=org-2");

      fireEvent.click(acme);
      await waitFor(() =>
        expect(routerMocks.navigate).toHaveBeenCalledWith({
          to: "/orgs/org-1",
          ignoreBlocker: true,
        }),
      );
      expect(accessRequests).toHaveLength(1);
      vi.unstubAllGlobals();
    });
  });
});
