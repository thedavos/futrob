import type {
  FixtureParticipantSlot,
  FixturePlan,
  FixturePlanNotFound,
  GenerateCompetitionFixtureError,
  GenerateCompetitionFixtureInput,
  GenerateCompetitionFixtureUseCase,
  GetCurrentCompetitionFixtureUseCase,
} from "@futrob/scheduling";
import {
  err,
  ok,
  type ActorId,
  type CompetitionId,
  type OrganizationId,
  type Result,
  type TeamId,
} from "@futrob/shared-kernel";
import type { Team } from "@futrob/teams";

type NamedTeams = readonly { readonly teamId: TeamId; readonly name: string }[];

export type CompetitionFixtureView = {
  readonly fixture: FixturePlan | null;
  readonly teams: NamedTeams;
};

type TeamNames = {
  findByIds(organizationId: OrganizationId, teamIds: readonly TeamId[]): Promise<readonly Team[]>;
};

/**
 * The current fixture with the names of the Teams it places, so a reader can list it
 * without asking for each Team. Teams that no longer resolve are left out.
 */
export class GetCurrentCompetitionFixtureViewUseCase {
  constructor(
    private readonly deps: {
      readonly currentFixture: Pick<GetCurrentCompetitionFixtureUseCase, "execute">;
      readonly teams: TeamNames;
    },
  ) {}

  async execute(input: {
    readonly actorId: ActorId;
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
  }): Promise<Result<CompetitionFixtureView, FixturePlanNotFound>> {
    const current = await this.deps.currentFixture.execute(input);
    if (current.isErr()) return err(current.error);
    const fixture = current.value;
    if (!fixture) return ok({ fixture: null, teams: [] });
    return ok({ fixture, teams: await namesOf(this.deps.teams, input.organizationId, fixture) });
  }
}

/** The fixture a generation would save, named like the current one, before confirming it. */
export class PreviewCompetitionFixtureViewUseCase {
  constructor(
    private readonly deps: {
      readonly generate: Pick<GenerateCompetitionFixtureUseCase, "preview">;
      readonly teams: TeamNames;
    },
  ) {}

  async execute(
    input: GenerateCompetitionFixtureInput,
  ): Promise<
    Result<
      { readonly fixture: FixturePlan; readonly teams: NamedTeams },
      GenerateCompetitionFixtureError
    >
  > {
    const preview = await this.deps.generate.preview(input);
    if (preview.isErr()) return err(preview.error);
    return ok({
      fixture: preview.value,
      teams: await namesOf(this.deps.teams, input.organizationId, preview.value),
    });
  }
}

async function namesOf(
  teams: TeamNames,
  organizationId: OrganizationId,
  fixture: FixturePlan,
): Promise<NamedTeams> {
  const ids = placedTeamIds(fixture);
  if (ids.length === 0) return [];
  const found = await teams.findByIds(organizationId, ids);
  const byId = new Map(found.map((team) => [team.id, team.name]));
  return ids.flatMap((teamId) => {
    const name = byId.get(teamId);
    return name !== undefined ? [{ teamId, name }] : [];
  });
}

function placedTeamIds(fixture: FixturePlan): TeamId[] {
  const teamOf = (slot: FixtureParticipantSlot) => (slot.kind === "team" ? [slot.teamId] : []);
  const placed = fixture.stages.flatMap((stage) =>
    stage.rounds.flatMap((round) =>
      round.encounters.flatMap((encounter) => [
        ...teamOf(encounter.home),
        ...teamOf(encounter.away),
      ]),
    ),
  );
  return [...new Set([...fixture.seed, ...placed])];
}
