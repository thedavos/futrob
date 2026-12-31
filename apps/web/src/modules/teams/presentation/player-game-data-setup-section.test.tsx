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

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("saves the corrected identifier when the club failed after the account was stored", async () => {
  const user = userEvent.setup();
  const { profile } = playerProfileFixture();
  const saved = playerGameAccountFixture({ identifier: "davso282", platform: "playstation" });
  client.addMyGameAccount.mockResolvedValue({ profile, gameAccount: saved });
  client.updateMyGameAccount.mockImplementation(async (_id, input) => ({
    profile,
    gameAccount: { ...saved, ...input },
  }));
  client.associateMyExternalClub
    .mockRejectedValueOnce(new Error("offline"))
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue({ profile, externalClub: playerExternalClubFixture() });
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
  const identifier = screen.getByRole("textbox");
  const submit = () =>
    user.click(screen.getByRole("button", { name: "Registra tu identificador" }));
  await user.type(identifier, "davso282");
  await submit();
  await screen.findByRole("alert");

  await user.clear(identifier);
  await user.type(identifier, "davos282");
  await submit();
  await waitFor(() => expect(client.associateMyExternalClub).toHaveBeenCalledTimes(2));
  await screen.findByRole("alert");
  await submit();

  expect(await screen.findByRole("button", { name: "Empezar registro" })).toBeVisible();
  expect(client.addMyGameAccount).toHaveBeenCalledOnce();
  expect(client.updateMyGameAccount.mock.calls).toEqual([
    [saved.id, expect.objectContaining({ identifier: "davos282", platform: "playstation" })],
  ]);
});
