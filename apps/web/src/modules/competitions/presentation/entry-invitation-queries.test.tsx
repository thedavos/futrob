// @vitest-environment jsdom

import type { PropsWithChildren } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  EntryInvitationLinkResponse,
  ListSentEntryInvitationsResponse,
  SentEntryInvitationDto,
} from "@futrob/api-contracts";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CompetitionsClientError } from "./competitions-browser-client.ts";
import { useCompetitionEntryInvitations } from "./entry-invitations/use-competition-entry-invitations.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  useEntryInvitationCommands,
  useRespondToEntryInvitation,
} from "./entry-invitation-queries.ts";

const getEntryInvitationLink = vi.fn<() => Promise<EntryInvitationLinkResponse>>();
const revokeEntryInvitation = vi.fn<() => Promise<void>>();
const listSentEntryInvitations = vi.fn<() => Promise<ListSentEntryInvitationsResponse>>();

vi.mock("./entry-invitations-browser-client.ts", () => ({
  getEntryInvitationLink: () => getEntryInvitationLink(),
  declineEntryInvitation: async () => undefined,
  revokeEntryInvitation: () => revokeEntryInvitation(),
  listSentEntryInvitations: () => listSentEntryInvitations(),
}));

const sentKey = queryKeys.competitions.entryInvitations("org-1", "competition-1");

function invitation(id: string): SentEntryInvitationDto {
  return {
    id,
    inviteeActorId: `actor-${id}`,
    inviteeLabel: `Capitán ${id}`,
    message: null,
    status: "pending",
    createdAt: "2026-10-20T00:00:00.000Z",
    expiresAt: null,
    respondedAt: null,
    acceptedEntryId: null,
  };
}

function renderCommands() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  queryClient.setQueryData<ListSentEntryInvitationsResponse>(sentKey, {
    invitations: [invitation("a"), invitation("b")],
  });
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useEntryInvitationCommands("org-1", "competition-1"), {
    wrapper,
  });
  const statuses = () =>
    queryClient
      .getQueryData<ListSentEntryInvitationsResponse>(sentKey)
      ?.invitations.map((sent) => [sent.id, sent.status]);
  return { result, statuses };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("revoking a sent entry invitation", () => {
  it("shows only that invitation as revoked before the server answers", async () => {
    revokeEntryInvitation.mockReturnValue(new Promise(() => undefined));
    const { result, statuses } = renderCommands();

    act(() => result.current.revoke.mutate("a"));

    await waitFor(() =>
      expect(statuses()).toEqual([
        ["a", "revoked"],
        ["b", "pending"],
      ]),
    );
  });

  it("shows the invitation pending again when revoking fails", async () => {
    revokeEntryInvitation.mockRejectedValue(new Error("already decided"));
    listSentEntryInvitations.mockReturnValue(new Promise(() => undefined));
    const { result, statuses } = renderCommands();

    await act(() => result.current.revoke.mutateAsync("a").catch(() => undefined));

    expect(statuses()).toEqual([
      ["a", "pending"],
      ["b", "pending"],
    ]);
    await waitFor(() => expect(result.current.revoke.isError).toBe(true));
  });
});

function InviteTeam() {
  const { invite, dialog } = useCompetitionEntryInvitations({
    organizationId: "org-1",
    competitionId: "competition-1",
    competition: { name: "Liga", gameEdition: "FC 26", platform: "playstation" },
    canInvite: true,
    participantsLocked: false,
  });
  return (
    <>
      <button type="button" onClick={invite?.onOpen}>
        Invitar equipo
      </button>
      {dialog}
    </>
  );
}

it("retries the invitation link query after showing the competition error", async () => {
  const user = userEvent.setup();
  listSentEntryInvitations.mockResolvedValue({ invitations: [] });
  getEntryInvitationLink
    .mockRejectedValueOnce(new CompetitionsClientError(409, "competitions.not_editable"))
    .mockResolvedValueOnce({
      link: { id: "link-1", code: "share-1", createdAt: "2026-10-20T00:00:00.000Z" },
    });
  render(
    <I18nProvider initialLocale="es">
      <QueryTestProvider>
        <InviteTeam />
      </QueryTestProvider>
    </I18nProvider>,
  );

  await user.click(screen.getByRole("button", { name: "Invitar equipo" }));
  await user.click(await screen.findByRole("tab", { name: "Por enlace" }));
  const alert = await screen.findByText("La competición ya no admite equipos nuevos.");
  expect(alert).toBeVisible();
  expect(getEntryInvitationLink).toHaveBeenCalledOnce();
  await user.click(screen.getByRole("button", { name: "Reintentar" }));

  expect(await screen.findByRole("textbox", { name: "Enlace de invitación" })).toHaveValue(
    `${window.location.origin}/entry-invitations/link/share-1`,
  );
  expect(getEntryInvitationLink).toHaveBeenCalledTimes(2);
});

it("invalidates personal pending and paged activity after an invitation response", async () => {
  const client = new QueryClient();
  const filters = { status: "open", requiresAction: true } as const;
  const keys = [
    queryKeys.activities.mine({ ...filters, limit: 50 }),
    queryKeys.activities.mineFeed(filters),
    queryKeys.activities.mineFeed(),
  ];
  for (const key of keys) client.setQueryData(key, {});
  const { result } = renderHook(() => useRespondToEntryInvitation({ invitationId: "inv-1" }), {
    wrapper: ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  await act(async () => {
    await result.current.decline.mutateAsync("inv-1");
  });
  for (const key of keys) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
});
