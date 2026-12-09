import type { AuthorizationBatchPort, AuthorizationPort, ClockPort } from "@futrob/shared-kernel";
import type { EncounterSummaryDependencies } from "@/application/scheduling/encounter-summary.ts";
import {
  GetCurrentCompetitionFixtureViewUseCase,
  PreviewCompetitionFixtureViewUseCase,
} from "@/application/scheduling/get-current-competition-fixture-view.use-case.ts";
import { GetEncounterViewUseCase } from "@/application/scheduling/get-encounter-view.use-case.ts";
import { GetMyNextEncounterUseCase } from "@/application/scheduling/get-my-next-encounter.use-case.ts";
import { ListCompetitionEncountersUseCase } from "@/application/scheduling/list-competition-encounters.use-case.ts";
import type { CompetitionsModule } from "./competitions.module.ts";
import type { ResultsModule } from "./results.module.ts";
import type { SchedulingModule } from "./scheduling.module.ts";
import type { TeamsModule } from "./teams.module.ts";

export function createEncounterReads(input: {
  readonly authorization: AuthorizationPort & AuthorizationBatchPort;
  readonly clock: ClockPort;
  readonly competitions: CompetitionsModule;
  readonly teams: TeamsModule;
  readonly readCachedExternalClub: EncounterSummaryDependencies["readCachedExternalClub"];
  readonly scheduling: SchedulingModule;
  readonly results: ResultsModule;
}) {
  const { clock, competitions, teams, scheduling } = input;
  const teamNames = {
    findByIds: teams.repositories.teams.findByIds.bind(teams.repositories.teams),
  };
  const encounterSummaryDeps: EncounterSummaryDependencies = {
    competitions: competitions.repository,
    teams: teamNames,
    connections: teams.repositories.connections,
    readCachedExternalClub: input.readCachedExternalClub,
    fixturePlans: scheduling.fixturePlans,
  };
  return {
    getMyNextEncounter: new GetMyNextEncounterUseCase({
      ...encounterSummaryDeps,
      clock,
      profiles: teams.repositories.profiles,
      rosters: teams.repositories.rosters,
      encounters: scheduling.encounters,
    }),
    getEncounterView: new GetEncounterViewUseCase({
      ...encounterSummaryDeps,
      officialMatches: scheduling.officialMatches,
      officialState: input.results.officialStateReader,
    }),
    listCompetitionEncounters: new ListCompetitionEncountersUseCase({
      authorization: input.authorization,
      clock,
      competitions: competitions.repository,
      fixturePlans: scheduling.fixturePlans,
      teams: teamNames,
      officialResults: input.results.officialResultReader,
    }),
    getCurrentCompetitionFixture: new GetCurrentCompetitionFixtureViewUseCase({
      currentFixture: scheduling.getCurrentFixture,
      teams: teamNames,
    }),
    previewCompetitionFixture: new PreviewCompetitionFixtureViewUseCase({
      generate: scheduling.generateFixture,
      teams: teamNames,
    }),
  };
}
