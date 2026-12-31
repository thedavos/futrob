// @vitest-environment jsdom

import { cleanup, screen, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type {
  AddMyPlayerGameAccountRequest,
  UpdateMyPlayerGameAccountRequest,
} from "@futrob/api-contracts";
import type { EaClubLinkSelection } from "@/modules/game-data/presentation/ea-club-link-form.tsx";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import { GameDataSetupSection } from "./player-game-data-setup-section.tsx";
import {
  playerExternalClubFixture,
  playerGameAccountFixture,
  playerProfileFixture,
} from "./player-story-fixtures.ts";

const client = vi.hoisted(() => ({
  addMyGameAccount: vi.fn<(input: AddMyPlayerGameAccountRequest) => Promise<unknown>>(),
  updateMyGameAccount:
    vi.fn<(id: string, input: UpdateMyPlayerGameAccountRequest) => Promise<unknown>>(),
  associateMyExternalClub: vi.fn<() => Promise<unknown>>(),
}));
vi.mock("./teams-browser-client.ts", () => ({ teamsBrowserClient: client }));

const club: EaClubLinkSelection = {
  providerKey: "ea-clubs",
  externalClubId: "10754",
  platform: "common-gen5",
  gameEdition: "FC26",
  name: "Night Owls",
  imageUrl: null,
};
vi.mock("@/modules/game-data/presentation/ea-club-link-form.tsx", () => ({
  EaClubLinkForm: ({ onSelect }: { onSelect: (selection: EaClubLinkSelection) => void }) => (
    <button onClick={() => onSelect(club)} type="button">
      Elegir club
    </button>
  ),
}));

const { profile } = playerProfileFixture();
const saved = playerGameAccountFixture({ identifier: "davso282", platform: "playstation" });

/** Opens the flow with a platform and a club chosen, at the identifier step. */
async function openIdentifierStep() {
  const user = userEvent.setup();
  client.addMyGameAccount.mockResolvedValue({ profile, gameAccount: saved });
  client.updateMyGameAccount.mockImplementation(async (_id, input) => ({
    profile,
    gameAccount: { ...saved, ...input },
  }));
  render(
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <QueryTestProvider>
        <GameDataSetupSection />
      </QueryTestProvider>
    </I18nProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Empezar registro" }));
  await user.click(screen.getByRole("radio", { name: "PlayStation" }));
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  await user.click(screen.getByRole("button", { name: "Elegir club" }));
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  return async (identifier: string) => {
    const field = screen.getByRole("textbox");
    await user.clear(field);
    await user.type(field, identifier);
    await user.click(screen.getByRole("button", { name: "Registra tu identificador" }));
  };
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("saves the corrected identifier when the club failed after the account was stored", async () => {
  client.associateMyExternalClub
    .mockRejectedValueOnce(new Error("offline"))
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue({ profile, externalClub: playerExternalClubFixture() });
  const submit = await openIdentifierStep();
  await submit("davso282");
  await screen.findByRole("alert");

  await submit("davos282");
  await waitFor(() => expect(client.associateMyExternalClub).toHaveBeenCalledTimes(2));
  await screen.findByRole("alert");
  await submit("davos282");

  expect(await screen.findByRole("button", { name: "Empezar registro" })).toBeVisible();
  expect(client.addMyGameAccount).toHaveBeenCalledOnce();
  expect(client.updateMyGameAccount.mock.calls).toEqual([
    [saved.id, expect.objectContaining({ identifier: "davos282", platform: "playstation" })],
  ]);
});

it("writes the first identifier again when a later correction got no answer", async () => {
  client.associateMyExternalClub
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue({ profile, externalClub: playerExternalClubFixture() });
  const submit = await openIdentifierStep();
  await submit("davso282");
  await screen.findByRole("alert");

  // The server may have stored this one: only the answer was lost.
  client.updateMyGameAccount.mockRejectedValueOnce(new Error("offline"));
  await submit("davos282");
  await waitFor(() => expect(client.updateMyGameAccount).toHaveBeenCalledOnce());
  await screen.findByRole("alert");
  await submit("davso282");

  expect(await screen.findByRole("button", { name: "Empezar registro" })).toBeVisible();
  expect(client.updateMyGameAccount).toHaveBeenLastCalledWith(
    saved.id,
    expect.objectContaining({ identifier: "davso282" }),
  );
  expect(client.updateMyGameAccount).toHaveBeenCalledTimes(2);
});
