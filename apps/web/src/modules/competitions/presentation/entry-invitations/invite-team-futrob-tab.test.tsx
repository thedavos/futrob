// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { EntryInviteeCandidateDto } from "@futrob/api-contracts";
import { Dialog, DialogContent } from "@futrob/ui";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import { InviteTeamFutrobTab } from "./invite-team-futrob-tab.tsx";

const candidateA: EntryInviteeCandidateDto = {
  actorId: "act-a",
  gamertag: "condor10",
  platform: "playstation",
  gameEdition: "FC 26",
  club: { name: "Cóndor FC", imageUrl: null, platform: "playstation" },
  inCompetition: false,
  invitationPending: false,
};

const candidateB: EntryInviteeCandidateDto = {
  actorId: "act-b",
  gamertag: "condor10",
  platform: "playstation",
  gameEdition: "FC 26",
  club: { name: "Halcones FC", imageUrl: null, platform: "playstation" },
  inCompetition: true,
  invitationPending: false,
};

afterEach(() => {
  cleanup();
});

describe("InviteTeamFutrobTab", () => {
  it("scopes candidate search cache keys by organization and competition", async () => {
    const user = userEvent.setup();
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
    });
    const searchA = vi.fn(async () => [candidateA]);
    const searchB = vi.fn(async () => [candidateB]);

    const view = render(
      <PresentationTestProvider initialLocale="es">
        <QueryClientProvider client={queryClient}>
          <Dialog open>
            <DialogContent>
              <InviteTeamFutrobTab
                competitionId="cmp-1"
                onInvite={vi.fn(async () => {})}
                organizationId="org-1"
                platformLabel={() => "PlayStation"}
                searchPlayers={searchA}
              />
            </DialogContent>
          </Dialog>
        </QueryClientProvider>
      </PresentationTestProvider>,
    );

    await user.type(screen.getByRole("searchbox", { name: "Buscar capitán" }), "con");
    expect(await screen.findByText("Cóndor FC")).toBeTruthy();
    expect(searchA).toHaveBeenCalledTimes(1);

    view.rerender(
      <PresentationTestProvider initialLocale="es">
        <QueryClientProvider client={queryClient}>
          <Dialog open>
            <DialogContent>
              <InviteTeamFutrobTab
                competitionId="cmp-2"
                onInvite={vi.fn(async () => {})}
                organizationId="org-1"
                platformLabel={() => "PlayStation"}
                searchPlayers={searchB}
              />
            </DialogContent>
          </Dialog>
        </QueryClientProvider>
      </PresentationTestProvider>,
    );

    expect(await screen.findByText("Halcones FC")).toBeTruthy();
    expect(searchB).toHaveBeenCalledTimes(1);
  });

  it("debounces interactive typing and forwards TanStack Query AbortSignal to searchPlayers", async () => {
    const user = userEvent.setup();
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 0 } },
    });
    const receivedSignals: Array<{ query: string; signal?: AbortSignal }> = [];
    const searchPlayers = vi.fn((query: string, options?: { readonly signal?: AbortSignal }) => {
      receivedSignals.push({ query, signal: options?.signal });
      return new Promise<readonly EntryInviteeCandidateDto[]>((resolve) => {
        if (query === "condor") resolve([candidateA]);
      });
    });

    render(
      <PresentationTestProvider initialLocale="es">
        <QueryClientProvider client={queryClient}>
          <Dialog open>
            <DialogContent>
              <InviteTeamFutrobTab
                competitionId="cmp-1"
                onInvite={vi.fn(async () => {})}
                organizationId="org-1"
                platformLabel={() => "PlayStation"}
                searchPlayers={searchPlayers}
              />
            </DialogContent>
          </Dialog>
        </QueryClientProvider>
      </PresentationTestProvider>,
    );

    const input = screen.getByRole("searchbox", { name: "Buscar capitán" });
    await user.type(input, "con");
    await waitFor(() => expect(receivedSignals).toHaveLength(1));
    expect(receivedSignals[0]?.query).toBe("con");
    expect(receivedSignals[0]?.signal).toBeInstanceOf(AbortSignal);
    expect(receivedSignals[0]?.signal?.aborted).toBe(false);

    await user.type(input, "dor");
    expect(await screen.findByText("Cóndor FC")).toBeTruthy();
    expect(receivedSignals[0]?.signal?.aborted).toBe(true);
    expect(receivedSignals.at(-1)?.query).toBe("condor");
    expect(receivedSignals.at(-1)?.signal).toBeInstanceOf(AbortSignal);
  });
});
