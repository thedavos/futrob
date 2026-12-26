import { compareTime } from "@futrob/shared-kernel";
import type {
  AccessibleCompetitionDto,
  NextEncounterDto,
  PlayerGameProfileDto,
  PlayerRecentProviderMatchDto,
} from "@futrob/api-contracts";

import { playsOnlyManualCompetitions } from "@/modules/competitions/presentation/competition-result-source.ts";

export type PlayerHomeClub =
  | { readonly kind: "none" }
  | {
      readonly kind: "selected";
      readonly id: string;
      readonly name: string;
      readonly imageUrl: string | null;
    };

export type PlayerHomeEa =
  | { readonly kind: "unlinked" }
  | { readonly kind: "linked"; readonly gamertag: string };

export type PlayerHomeMatches =
  | { readonly kind: "unavailable" }
  | { readonly kind: "none" }
  | { readonly kind: "some"; readonly last: PlayerRecentProviderMatchDto };

export type PlayerHomeFacts = {
  readonly club: PlayerHomeClub;
  readonly ea: PlayerHomeEa;
  readonly matches: PlayerHomeMatches;
  readonly competitions: readonly AccessibleCompetitionDto[];
  readonly nextEncounter: NextEncounterDto | null;
  readonly pendingInvitations: number;
  readonly gameProfile: PlayerGameProfileDto | null;
};

export type PlayerHomeHeroSlot =
  | { readonly kind: "next-encounter"; readonly encounter: NextEncounterDto }
  | { readonly kind: "no-upcoming"; readonly competitionId: string | null }
  | { readonly kind: "no-competitions" }
  | { readonly kind: "select-club" }
  | { readonly kind: "onboarding" };

export type PlayerHomeInvitationsSlot =
  | { readonly kind: "pending"; readonly count: number }
  | { readonly kind: "empty" }
  | { readonly kind: "onboarding" };

export type PlayerHomeEaSlot =
  | { readonly kind: "linked"; readonly gamertag: string }
  | { readonly kind: "unlinked" }
  /** Every active competition types its results in, so EA is not asked for. */
  | { readonly kind: "not-needed" };

export type PlayerHomePerformanceSlot =
  | { readonly kind: "stats"; readonly profile: PlayerGameProfileDto | null }
  | { readonly kind: "empty-matches" }
  | { readonly kind: "locked" }
  | { readonly kind: "onboarding" };

export type PlayerHomeLastMatchSlot =
  | { readonly kind: "last-match"; readonly last: PlayerRecentProviderMatchDto }
  | { readonly kind: "empty-matches" }
  | { readonly kind: "locked" }
  | { readonly kind: "onboarding" };

export type PlayerHomeCompetitionsSlot =
  | { readonly kind: "list"; readonly competitions: readonly AccessibleCompetitionDto[] }
  | { readonly kind: "empty" }
  | { readonly kind: "onboarding" };

export type PlayerHomeLayout = {
  readonly kind: "onboarding" | "select-club" | "dashboard";
  readonly hero: PlayerHomeHeroSlot;
  readonly invitations: PlayerHomeInvitationsSlot;
  readonly eaCard: PlayerHomeEaSlot;
  readonly performance: PlayerHomePerformanceSlot;
  readonly lastMatch: PlayerHomeLastMatchSlot;
  readonly competitions: PlayerHomeCompetitionsSlot;
};

export function resolvePlayerHome(facts: PlayerHomeFacts): PlayerHomeLayout {
  const incomplete = facts.club.kind === "none" || facts.ea.kind === "unlinked";
  if (incomplete && playsOnlyManualCompetitions(facts.competitions)) {
    return {
      kind: "dashboard",
      hero: heroSlot(facts),
      invitations: invitationsSlot(facts.pendingInvitations),
      eaCard: { kind: "not-needed" },
      performance: { kind: "locked" },
      lastMatch: { kind: "locked" },
      competitions: competitionsSlot(facts.competitions),
    };
  }

  const eaCard = eaSlot(facts.ea);

  if (facts.club.kind === "none" && facts.ea.kind === "unlinked") {
    return {
      kind: "onboarding",
      hero: { kind: "onboarding" },
      invitations: { kind: "onboarding" },
      eaCard,
      performance: { kind: "onboarding" },
      lastMatch: { kind: "onboarding" },
      competitions: { kind: "onboarding" },
    };
  }

  if (facts.club.kind === "none") {
    return {
      kind: "select-club",
      hero: { kind: "select-club" },
      invitations: invitationsSlot(facts.pendingInvitations),
      eaCard,
      performance: { kind: "onboarding" },
      lastMatch: { kind: "onboarding" },
      competitions: competitionsSlot(facts.competitions),
    };
  }

  return {
    kind: "dashboard",
    hero: heroSlot(facts),
    invitations: invitationsSlot(facts.pendingInvitations),
    eaCard,
    performance: performanceSlot(facts),
    lastMatch: lastMatchSlot(facts),
    competitions: competitionsSlot(facts.competitions),
  };
}

function heroSlot(facts: PlayerHomeFacts): PlayerHomeHeroSlot {
  if (facts.competitions.length === 0) return { kind: "no-competitions" };
  if (facts.nextEncounter) return { kind: "next-encounter", encounter: facts.nextEncounter };
  return {
    kind: "no-upcoming",
    competitionId: facts.competitions.length === 1 ? facts.competitions[0].competition.id : null,
  };
}

function invitationsSlot(pendingInvitations: number): PlayerHomeInvitationsSlot {
  return pendingInvitations > 0
    ? { kind: "pending", count: pendingInvitations }
    : { kind: "empty" };
}

function eaSlot(ea: PlayerHomeEa): PlayerHomeEaSlot {
  return ea.kind === "linked" ? { kind: "linked", gamertag: ea.gamertag } : { kind: "unlinked" };
}

function performanceSlot(facts: PlayerHomeFacts): PlayerHomePerformanceSlot {
  if (facts.ea.kind === "unlinked") return { kind: "locked" };
  return facts.matches.kind === "some"
    ? { kind: "stats", profile: facts.gameProfile }
    : { kind: "empty-matches" };
}

function lastMatchSlot(facts: PlayerHomeFacts): PlayerHomeLastMatchSlot {
  if (facts.ea.kind === "unlinked") return { kind: "locked" };
  return facts.matches.kind === "some"
    ? { kind: "last-match", last: facts.matches.last }
    : { kind: "empty-matches" };
}

function competitionsSlot(
  competitions: readonly AccessibleCompetitionDto[],
): PlayerHomeCompetitionsSlot {
  return competitions.length > 0 ? { kind: "list", competitions } : { kind: "empty" };
}

// The default upcoming-match reminder starts two hours before kickoff. This
// only changes the presentation; it does not infer whether a reminder was sent.
const MATCHDAY_WINDOW_MS = 120 * 60_000;

export function homeLead(layout: PlayerHomeLayout, now: Date) {
  if (layout.kind !== "dashboard") return "setup";
  if (layout.lastMatch.kind === "empty-matches" && layout.hero.kind !== "next-encounter")
    return "player";
  if (layout.lastMatch.kind !== "last-match" || layout.lastMatch.last.kind !== "played")
    return "matchday";
  if (layout.hero.kind === "next-encounter") {
    const until = compareTime(new Date(layout.hero.encounter.scheduledStartAt), now);
    if (until >= 0 && until <= MATCHDAY_WINDOW_MS) return "matchday";
  }
  return "player";
}

export function nextLeadChange(layout: PlayerHomeLayout, now: Date) {
  if (
    layout.hero.kind !== "next-encounter" ||
    layout.lastMatch.kind !== "last-match" ||
    layout.lastMatch.last.kind !== "played"
  )
    return null;
  const until = compareTime(new Date(layout.hero.encounter.scheduledStartAt), now);
  if (until < 0) return null;
  return until > MATCHDAY_WINDOW_MS ? until - MATCHDAY_WINDOW_MS : until + 1;
}

/** The next fixture spans all rosters, whereas the EA recap is scoped to one club. */
export function fixtureLabel(encounter: NextEncounterDto, clubId: string | undefined) {
  const { home, away } = encounter;
  const atHome = clubId && home.externalClub?.externalClubId === clubId;
  const visiting = clubId && away.externalClub?.externalClubId === clubId;
  if (atHome && !visiting) return `vs ${away.name}`;
  if (visiting && !atHome) return `vs ${home.name}`;
  return `${home.name} vs ${away.name}`;
}
