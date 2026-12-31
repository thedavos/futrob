import type { KnownAuditAction } from "@/modules/organizations/presentation/audit/audit-labels.ts";
import { createContext, useContext } from "react";
import { useRouter } from "@tanstack/react-router";
import type {
  GetCurrentCompetitionFixtureResponse,
  CompetitionSanctionDto,
  OfficialSelectionViewDto,
  ScheduleChangeRequestDto,
  ManualCandidateDto,
  CompetitionFormatDto,
  UpdateCompetitionDraftRequest,
} from "@futrob/api-contracts";
import type { CaptainInvitationsPageViewProps } from "@/modules/teams/presentation/captain/captain-invitations-page-view.tsx";
import { captainDetailFixture } from "@/modules/teams/presentation/captain/captain-story-frame.tsx";
import {
  noSelection,
  disputeCase,
  approvedSelection,
} from "@/modules/results/presentation/official-selection.fixtures.ts";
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

export const create = "/orgs/org-story/competitions/new";
export type Scoreline = { homeGoals: number; awayGoals: number };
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
type FlowEvent = { action: KnownAuditAction; reason: string };
export type League = {
  activeProfile?: Profile;
  calendar?: GetCurrentCompetitionFixtureResponse["fixture"];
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
  seed: Seed;
  detail: ReturnType<typeof captainDetailFixture>;
  invitation: CaptainInvitationsPageViewProps["created"];
  selection: OfficialSelectionViewDto;
  scheduleChange?: ScheduleChangeRequestDto;
  captured: ManualCandidateDto[];
  synced: boolean;
  games: number;
  rules: UpdateCompetitionDraftRequest["rules"] | null;
  proposal: Scoreline[];
  decision: "open" | "pending" | "dispute" | "official";
  sanctions: CompetitionSanctionDto[];
  log: FlowEvent[];

  email: boolean;
  sent?: boolean;
  deletion: boolean;
  denied: boolean;
  player: string;
  club: string;
};
export function seedLeague(seed: Seed): League {
  const fresh = seed === "new";
  const twoLegs = seed === "two-legs";
  const published = seed === "official";
  const detail = captainDetailFixture();
  if (seed === "vice" && detail.members[0]) detail.members[0].membership.role = "vice_captain";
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
    kickoff: published ? "2026-11-03T01:00:00.000Z" : "2026-09-15T01:00:00.000Z",
    seed,
    detail,
    invitation: null,
    captured: [],
    synced: seed === "single" || twoLegs || seed === "dispute" || published,
    selection:
      seed === "dispute"
        ? disputeCase()
        : published
          ? approvedSelection()
          : seed === "manual"
            ? noSelection(["record_administrative_result"])
            : noSelection(),
    games: twoLegs || seed === "manual" || seed === "dispute" ? 2 : 1,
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
    proposal: published || seed === "dispute" ? result : [],
    decision: published ? "official" : seed === "dispute" ? "dispute" : "open",
    sanctions: [],
    log: fresh
      ? []
      : [
          { action: "competitions.published", reason: "Competición publicada" },
          { action: "scheduling.fixture_generated", reason: "Calendario generado" },
        ],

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
  update: (patch: Partial<League>, event?: FlowEvent) => void;
  restart: () => void;
};
export const FlowContext = createContext<Session | null>(null);
export function useFlow() {
  const context = useContext(FlowContext);
  const router = useRouter();
  if (!context) throw new Error("Missing Storybook flow");
  function go(path: string, patch?: Partial<League>) {
    if (patch) context?.update(patch);
    router.history.push(path);
  }
  return { ...context, go };
}
