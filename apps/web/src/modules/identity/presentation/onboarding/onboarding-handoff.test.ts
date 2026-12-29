import { defaultParseSearch, isRedirect } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vite-plus/test";
import type { ExternalClubDto, OnboardingStatusDto } from "@futrob/api-contracts";
import { createEmptyDraft } from "./onboarding-draft.ts";
import { finishOnboardingPath } from "./onboarding-finish.ts";
import { createFakeOnboardingGateway } from "./onboarding-story-router.tsx";
import {
  handOffInvitationToOnboarding,
  onboardingHandoffFromSearch,
  onboardingHandoffHref,
  onboardingHandoffSearchSchema,
  onboardingStateForHandoff,
  resolveOnboardingHandoff,
  type OnboardingHandoff,
} from "./onboarding-handoff.ts";

const status = (completed: boolean): OnboardingStatusDto => ({
  completed,
  completedAt: completed ? "2026-11-01T00:00:00.000Z" : null,
  version: completed ? 3 : null,
  path: completed ? "player" : null,
  currentStep: completed ? null : "intention",
});

const clubHandoff = {
  kind: "club",
  locator: {
    providerKey: "ea-clubs",
    externalClubId: "10754",
    platform: "common-gen5",
    gameEdition: "fc27",
  },
} as const satisfies OnboardingHandoff;

const fera: ExternalClubDto = {
  providerKey: "ea-clubs",
  externalClubId: "10754",
  name: "Fera Enjaulada",
  platform: "common-gen5",
  gameEdition: "fc27",
  imageUrl: null,
};

const competitionHandoff = {
  kind: "competition",
  competitionId: "c-open",
  club: clubHandoff.locator,
} as const satisfies OnboardingHandoff;

const fromUrlSearch = (search: string) =>
  onboardingHandoffFromSearch(onboardingHandoffSearchSchema.parse(defaultParseSearch(search)));
const fromSearch = (search: unknown) =>
  onboardingHandoffFromSearch(onboardingHandoffSearchSchema.parse(search));

describe("onboarding handoff links", () => {
  it("takes a new player from pricing through review to Player Plus billing", async () => {
    const handoff = fromUrlSearch("?intent=player-plus");
    expect(handoff).toEqual({ kind: "player-plus" });
    if (!handoff) throw new Error("Expected Player Plus handoff");
    expect(onboardingHandoffHref(handoff)).toBe("/onboarding/review?intent=player-plus");
    const resolved = await resolveOnboardingHandoff(handoff, vi.fn());
    const state = onboardingStateForHandoff(resolved, null);
    expect(state).toMatchObject({ path: "player", step: "review" });
    await expect(
      finishOnboardingPath.player(createFakeOnboardingGateway(), state.draft),
    ).resolves.toMatchObject({
      destination: { to: "/player/statistics", search: { plus: "manage" } },
    });
  });

  it("reads back the club a landing link carries, numeric id included", () => {
    const href = onboardingHandoffHref(clubHandoff);
    const url = new URL(href, "https://futrob.test");

    expect(url.pathname).toBe("/onboarding/club");
    expect(url.searchParams.has("edition")).toBe(false);
    expect(fromUrlSearch(url.search)).toEqual(clubHandoff);
  });

  it("keeps a legacy club locator through lookup and confirmation", async () => {
    const locator = { ...clubHandoff.locator, gameEdition: "fc26" };
    const handoff = fromUrlSearch("?club=10754&platform=common-gen5&edition=fc26");
    if (!handoff) throw new Error("Expected a club handoff");
    const lookup = vi.fn(async () => ({ ...fera, ...locator }));
    const resolved = await resolveOnboardingHandoff(handoff, lookup);
    expect(lookup).toHaveBeenCalledWith(locator);
    const { draft } = onboardingStateForHandoff(resolved, null);
    const gateway = createFakeOnboardingGateway();
    const complete = vi.spyOn(gateway, "completePlayer");
    await finishOnboardingPath.player(gateway, draft);
    expect(complete).toHaveBeenCalledWith({ gameAccount: null, externalClub: locator });
  });

  it("prefers an invitation and ignores an incomplete or malformed club", () => {
    expect(fromSearch({ invitation: " code ", club: "10754" })).toEqual({
      kind: "invitation",
      code: "code",
    });
    expect(fromSearch({ club: "10754" })).toBeNull();
    expect(fromSearch({ club: { id: 1 }, platform: "common-gen5", edition: "fc27" })).toBeNull();
    expect(fromSearch({ invitation: "" })).toBeNull();
  });

  it("reads back the intent to organize, ignoring any other intent", () => {
    const href = onboardingHandoffHref({ kind: "organizer" });
    const url = new URL(href, "https://futrob.test");

    expect(url.pathname).toBe("/onboarding/organization");
    expect(fromUrlSearch(url.search)).toEqual({ kind: "organizer" });
    expect(fromSearch({ intent: "admin" })).toBeNull();
    expect(fromSearch({ invitation: "code", intent: "organizer" })).toEqual({
      kind: "invitation",
      code: "code",
    });
  });
});

describe("competition handoff links", () => {
  it("reads back the competition and the club a landing link carries", () => {
    const url = new URL(onboardingHandoffHref(competitionHandoff), "https://futrob.test");

    expect(url.pathname).toBe("/onboarding/review");
    expect(fromUrlSearch(url.search)).toEqual(competitionHandoff);
  });

  it("joins without a club when the link has none or only part of one", () => {
    const withoutClub = { kind: "competition", competitionId: "c-open", club: null } as const;
    const url = new URL(onboardingHandoffHref(withoutClub), "https://futrob.test");

    expect(fromUrlSearch(url.search)).toEqual(withoutClub);
    expect(fromSearch({ competition: "c-open", club: "10754" })).toEqual(withoutClub);
    expect(fromSearch({ invitation: "code", competition: "c-open" })).toEqual({
      kind: "invitation",
      code: "code",
    });
  });
});

describe("resolveOnboardingHandoff", () => {
  it("selects the club the provider returns, not what the link claims", async () => {
    const resolved = await resolveOnboardingHandoff(clubHandoff, async () => ({
      ...fera,
      imageUrl: "https://example.com/crest.png",
    }));

    expect(resolved).toEqual({
      kind: "club",
      club: { ...fera, imageUrl: "https://example.com/crest.png" },
    });
  });

  it("selects nothing when the lookup fails", async () => {
    await expect(
      resolveOnboardingHandoff(clubHandoff, async () => {
        throw new Error("not found");
      }),
    ).resolves.toEqual({ kind: "club", club: null });
  });
});

describe("resolveOnboardingHandoff for a competition", () => {
  it("looks up the club, and skips the lookup when there is none", async () => {
    await expect(resolveOnboardingHandoff(competitionHandoff, async () => fera)).resolves.toEqual({
      kind: "competition",
      competitionId: "c-open",
      club: fera,
    });
    await expect(
      resolveOnboardingHandoff({ ...competitionHandoff, club: null }, async () => {
        throw new Error("no lookup expected");
      }),
    ).resolves.toEqual({ kind: "competition", competitionId: "c-open", club: null });
    await expect(
      resolveOnboardingHandoff(competitionHandoff, async () => {
        throw new Error("not found");
      }),
    ).resolves.toEqual({ kind: "competition", competitionId: "c-open", club: null });
  });
});

describe("onboardingStateForHandoff", () => {
  it("opens the player review with the club, keeping a player draft", () => {
    const stored = {
      path: "player",
      step: "game-account",
      draft: { ...createEmptyDraft(), gameAccountIdentifier: "fera_10" },
    } as const;

    const state = onboardingStateForHandoff({ kind: "club", club: fera }, stored);

    expect(state).toMatchObject({ path: "player", step: "review" });
    expect(state.draft).toMatchObject({
      gameAccountIdentifier: "fera_10",
      selectedExternalClub: fera,
    });
  });

  it("opens the club step with nothing selected when the club was not found", () => {
    const stored = {
      path: "organization",
      step: "organization",
      draft: { ...createEmptyDraft(), organizationName: "Liga Norte" },
    } as const;

    const state = onboardingStateForHandoff({ kind: "club", club: null }, stored);

    expect(state).toMatchObject({ path: "player", step: "club" });
    expect(state.draft).toMatchObject({ organizationName: "", selectedExternalClub: null });
  });

  it("opens the player review with the competition to join and its club", () => {
    const state = onboardingStateForHandoff(
      { kind: "competition", competitionId: "c-open", club: fera },
      null,
    );

    expect(state).toMatchObject({ path: "player", step: "review" });
    expect(state.draft).toMatchObject({
      selectedExternalClub: fera,
      joiningCompetitionId: "c-open",
    });
  });

  it("forgets an earlier competition when a plain club link opens onboarding", () => {
    const stored = {
      path: "player",
      step: "review",
      draft: { ...createEmptyDraft(), joiningCompetitionId: "c-old" },
    } as const;

    const state = onboardingStateForHandoff({ kind: "club", club: fera }, stored);

    expect(state.draft.joiningCompetitionId).toBeNull();
  });

  it("opens the organization step, keeping an organization draft only", () => {
    const fresh = onboardingStateForHandoff({ kind: "organizer" }, null);
    expect(fresh).toMatchObject({ path: "organization", step: "organization" });

    const organizationDraft = { ...createEmptyDraft(), organizationName: "Liga Norte" };
    expect(
      onboardingStateForHandoff(
        { kind: "organizer" },
        { path: "organization", step: "game-account", draft: organizationDraft },
      ),
    ).toEqual({ path: "organization", step: "organization", draft: organizationDraft });

    const playerDraft = { ...createEmptyDraft(), gameAccountIdentifier: "fera" };
    expect(
      onboardingStateForHandoff(
        { kind: "organizer" },
        { path: "player", step: "club", draft: playerDraft },
      ).draft.gameAccountIdentifier,
    ).toBe("");
  });

  it("opens the invitation step with the code filled in", () => {
    const state = onboardingStateForHandoff({ kind: "invitation", code: "invite-token" }, null);

    expect(state).toMatchObject({
      path: "invitation",
      step: "invitation",
      draft: { invitationToken: "invite-token" },
    });
  });
});

describe("handOffInvitationToOnboarding", () => {
  const competitionPreview = async () => ({
    kind: "competition" as const,
    organizationId: "org-1",
    organizationName: "Liga",
    competitionId: "comp-1",
    competitionName: "Copa",
    competitionRole: "player" as const,
    expiresAt: "2026-12-31T00:00:00.000Z",
  });
  const organizationPreview = async () => ({
    kind: "organization" as const,
    organizationId: "org-1",
    organizationName: "Liga",
    role: "staff" as const,
    expiresAt: "2026-12-31T00:00:00.000Z",
  });

  it("sends an actor who has not finished onboarding to the competition invitation path for competition tokens", async () => {
    const caught = await handOffInvitationToOnboarding(
      "invite-token",
      async () => status(false),
      competitionPreview,
    ).catch((error: unknown) => error);

    expect(isRedirect(caught)).toBe(true);
    expect(caught).toMatchObject({
      options: { to: "/onboarding/invitation", search: { invitation: "invite-token" } },
    });
  });

  it("routes unfinished onboarding on organization links through personal onboarding and resumes acceptance (#565)", async () => {
    const caught = await handOffInvitationToOnboarding(
      "org-staff-token",
      async () => status(false),
      organizationPreview,
    ).catch((error: unknown) => error);

    expect(isRedirect(caught)).toBe(true);
    expect(caught).toMatchObject({
      options: { to: "/onboarding/review", search: { orgInvitation: "org-staff-token" } },
    });

    const handoff = fromUrlSearch("?orgInvitation=org-staff-token");
    expect(handoff).toEqual({ kind: "organization-invitation", code: "org-staff-token" });
    if (!handoff) throw new Error("Expected organization-invitation handoff");
    const resolved = await resolveOnboardingHandoff(handoff, vi.fn());
    const state = onboardingStateForHandoff(resolved, null);
    expect(state).toMatchObject({
      path: "player",
      step: "review",
      draft: { pendingOrganizationInvitationToken: "org-staff-token" },
    });

    await expect(
      finishOnboardingPath.player(createFakeOnboardingGateway(), state.draft),
    ).resolves.toMatchObject({
      path: "player",
      destination: {
        to: "/invitations/accept/$plainToken",
        params: { plainToken: "org-staff-token" },
      },
    });
  });

  it("lets a finished actor continue and fails when the status cannot be read", async () => {
    const preview = vi.fn(organizationPreview);
    await expect(
      handOffInvitationToOnboarding("invite-token", async () => status(true), preview),
    ).resolves.toBeUndefined();
    expect(preview).not.toHaveBeenCalled();
    await expect(
      handOffInvitationToOnboarding(
        "invite-token",
        async () => {
          throw new Error("network");
        },
        preview,
      ),
    ).rejects.toThrow("network");
  });
});

describe("finishing the player path from a competition handoff", () => {
  it("lands on the competition with the application open and the club name as team", async () => {
    const gateway = createFakeOnboardingGateway({ path: "player", currentStep: "review" });
    const joining = { ...createEmptyDraft(), joiningCompetitionId: "c-open" };

    await expect(
      finishOnboardingPath.player(gateway, { ...joining, selectedExternalClub: fera }),
    ).resolves.toMatchObject({
      destination: {
        to: "/player/competitions/$competitionId",
        params: { competitionId: "c-open" },
        search: { apply: true, teamName: "Fera Enjaulada" },
      },
    });
    await expect(finishOnboardingPath.player(gateway, joining)).resolves.toMatchObject({
      destination: { search: { apply: true, teamName: undefined } },
    });
  });

  it("carries a failed club association to the competition so it can warn", async () => {
    const gateway = createFakeOnboardingGateway({
      path: "player",
      currentStep: "review",
      clubAssociation: "failed",
    });
    const joining = {
      ...createEmptyDraft(),
      joiningCompetitionId: "c-open",
      selectedExternalClub: fera,
    };

    await expect(finishOnboardingPath.player(gateway, joining)).resolves.toMatchObject({
      destination: {
        to: "/player/competitions/$competitionId",
        search: { apply: true, teamName: "Fera Enjaulada", clubAssociation: "failed" },
      },
    });
  });
});
