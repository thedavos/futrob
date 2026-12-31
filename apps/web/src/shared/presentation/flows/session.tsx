import { createContext, useContext } from "react";
import { useRouter } from "@tanstack/react-router";
import type {
  GetCurrentCompetitionFixtureResponse,
  CompetitionFormatDto,
  UpdateCompetitionDraftRequest,
} from "@futrob/api-contracts";
import type { CreateInvitationInput } from "@/modules/teams/presentation/competition-team-actions.tsx";
import { regularRules } from "@/modules/competitions/presentation/competition-rules-fixtures.ts";
import { publicCompetitionFixture } from "@/modules/public-portal/presentation/public-portal.fixtures.ts";

export type Profile = "Organizer" | "Captain" | "Player" | "Admin" | "Spectator";
export const profiles = {
  Organizer: { label: "Organizador", home: "/orgs/org-story" },
  Captain: { label: "Capitán", home: "/captain" },
  Player: { label: "Jugador", home: "/player" },
  Admin: { label: "Administrador", home: "/admin" },
  Spectator: { label: "Espectador", home: "/liga-norte" },
} as const;
export const portal = "/liga-norte/cmp_apertura";
export const setup = "/orgs/org-story/competitions/competition-created/setup";
export const create = "/orgs/org-story/competitions/new";
export type Scoreline = { homeGoals: number; awayGoals: number };
export function displayScore(score: Scoreline) {
  return score.homeGoals + " – " + score.awayGoals;
}

// Offsets keep the example EA matches aligned when a captain reschedules the fixture.
export const eaCandidates = [
  { offset: 4, minutes: 14, score: { homeGoals: 2, awayGoals: 1 } },
  { offset: 26, minutes: 15, score: { homeGoals: 1, awayGoals: 0 } },
  { offset: 51, minutes: 13, score: { homeGoals: 0, awayGoals: 2 } },
];
export type Candidate = (typeof eaCandidates)[number];
export type Seed =
  | "single"
  | "two-legs"
  | "new"
  | "ready"
  | "manual"
  | "official"
  | "dispute"
  | "denied"
  | "vice"
  | "error";
export type League = {
  activeProfile?: Profile;
  swiss?: GetCurrentCompetitionFixtureResponse["fixture"];
  phone: boolean;
  organization: string;
  name: string;
  format: CompetitionFormatDto;
  stage: "new" | "draft" | "registration" | "published" | "paused" | "finished" | "archived";
  source: "manual" | "ea-clubs";
  home: string;
  away: string;
  kickoff: string;
  requested: string;
  games: number;
  rules: UpdateCompetitionDraftRequest["rules"] | null;
  accepted: string[];
  candidates: Candidate[];
  proposal: Scoreline[];
  decision: "open" | "pending" | "dispute" | "official";
  sanction: number;
  invitation: CreateInvitationInput | null;
  inviteStatus: "open" | "accepted" | "revoked" | "declined";
  member: string;
  vice: boolean;
  staff: string;
  access: boolean;
  log: string[];
  failure: boolean;
  email: boolean;
  deletion: boolean;
  denied: boolean;
  player: string;
  club: string;
};
export function seedLeague(seed: Seed): League {
  const fresh = seed === "new";
  const twoLegs = seed === "two-legs";
  const published = seed === "official";
  const result = [{ homeGoals: 2, awayGoals: 1 }];
  return {
    phone: true,
    name: fresh ? "" : publicCompetitionFixture.name,
    organization: "Liga Norte",
    format: publicCompetitionFixture.format,
    stage: fresh ? "new" : "published",
    home: "Atlético Norte",
    away: "Real Sur",
    source: seed === "manual" ? "manual" : "ea-clubs",
    kickoff: fresh ? "" : "2026-11-02T20:00",
    requested: "",
    games: twoLegs ? 2 : 1,
    rules: twoLegs
      ? {
          regularStage: {
            ...regularRules,
            officialMatchesPerEncounter: 2,
            resolutionMode: "aggregate_score",
          },
          knockoutStage: regularRules,
          maxRosterSize: 11,
        }
      : null,
    accepted: [],
    candidates: seed === "single" || twoLegs ? eaCandidates : [],
    proposal: published || seed === "dispute" ? result : [],
    decision: published ? "official" : seed === "dispute" ? "dispute" : "open",
    sanction: 0,
    invitation: null,
    inviteStatus: "open",
    member: "",
    vice: seed === "vice",
    staff: "",
    access: false,
    log: fresh ? [] : ["Competición publicada", "Calendario generado"],
    failure: seed === "error",
    email: true,
    deletion: false,
    denied: seed === "denied",
    player: "davos282",
    club: "Fera Night Owls",
  };
}

export type Session = {
  profile: Profile;
  league: League;
  update: (patch: Partial<League>, event?: string) => void;
  restart: () => void;
};
export const FlowContext = createContext<Session | null>(null);
export function useFlow() {
  const context = useContext(FlowContext);
  const router = useRouter();
  if (!context) throw new Error("Missing Storybook flow");
  function go(path: string, patch?: Partial<League>, event?: string) {
    if (patch) context?.update(patch, event);
    router.history.push(path);
  }
  return { ...context, go };
}
