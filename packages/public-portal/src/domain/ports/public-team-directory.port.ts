import type { TeamId } from "@futrob/shared-kernel";
import type { PublicCompetitionScope } from "./published-competition-reader.port.ts";

/**
 * How the portal names a team: its display name and an opaque reference scoped to the
 * competition. Only the adapter knows how the reference relates to the team id.
 */
export interface PublicTeamIdentity {
  readonly name: string;
  readonly ref: string;
  readonly crestUrl?: string | null;
}

export interface PublicTeamDirectoryPort {
  /** Teams taking part in the competition. Unknown ids are absent. */
  identitiesOf(
    scope: PublicCompetitionScope,
    teamIds: readonly TeamId[],
    options?: { readonly crests: boolean },
  ): Promise<ReadonlyMap<TeamId, PublicTeamIdentity>>;
  /** The competition's approved participants, in no particular order. */
  listParticipants(scope: PublicCompetitionScope): Promise<readonly PublicTeamIdentity[]>;
  /**
   * The team behind a reference, among those the portal already names: approved participants
   * and teams of the active fixture. Null for anything else.
   */
  findByRef(scope: PublicCompetitionScope, ref: string): Promise<PublicTeamProfileSource | null>;
}

/** A team of the competition as its public page needs it. */
export interface PublicTeamProfileSource extends PublicTeamIdentity {
  readonly teamId: TeamId;
  /**
   * The crest of the club the team is connected to, only when the server read it from the
   * provider itself (EA `/clubs/info`); null otherwise. Never a URL a member declared (ADR-0024).
   */
  readonly crestUrl: string | null;
}
