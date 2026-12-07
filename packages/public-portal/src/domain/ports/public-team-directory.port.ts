import type { TeamId } from "@futrob/shared-kernel";
import type { PublicCompetitionScope } from "./published-competition-reader.port.ts";

/**
 * How the portal names a team: its display name and an opaque reference scoped to the
 * competition. Only the adapter knows how the reference relates to the team id.
 */
export interface PublicTeamIdentity {
  readonly name: string;
  readonly ref: string;
}

export interface PublicTeamDirectoryPort {
  /** Teams taking part in the competition. Unknown ids are absent. */
  identitiesOf(
    scope: PublicCompetitionScope,
    teamIds: readonly TeamId[],
  ): Promise<ReadonlyMap<TeamId, PublicTeamIdentity>>;
  /** The competition's approved participants, in no particular order. */
  listParticipants(scope: PublicCompetitionScope): Promise<readonly PublicTeamIdentity[]>;
  /**
   * The team behind a reference, among those the portal already names: approved participants
   * and teams of the active fixture. Null for anything else.
   */
  findByRef(
    scope: PublicCompetitionScope,
    ref: string,
  ): Promise<(PublicTeamIdentity & { readonly teamId: TeamId }) | null>;
  /** Crest of the team's provider club, when a roster player's club link resolved one. */
  crestUrlOf(scope: PublicCompetitionScope, teamId: TeamId): Promise<string | null>;
}
