import type {
  AccessGrant,
  ListMemberAccessGrantsUseCase,
  ManageAccessGrantError,
} from "@futrob/organizations";
import { asEncounterId, ok, type EncounterId, type Result } from "@futrob/shared-kernel";
import type { EncounterScheduleSnapshot } from "@futrob/scheduling";

export interface MemberGrant extends AccessGrant {
  /** The competition the grant applies within: its own scope, or its encounter's competition. */
  readonly competitionId: string | null;
}

/**
 * A member's grants with the competition each one sits in, which revoking an encounter grant
 * needs and the grant does not store (ADR-0017).
 */
export class ListMemberGrantsQuery {
  constructor(
    private readonly deps: {
      readonly grants: Pick<ListMemberAccessGrantsUseCase, "execute">;
      readonly encounters: {
        findByIds(ids: readonly EncounterId[]): Promise<readonly EncounterScheduleSnapshot[]>;
      };
    },
  ) {}

  async execute(
    input: Parameters<ListMemberAccessGrantsUseCase["execute"]>[0],
  ): Promise<Result<readonly MemberGrant[], ManageAccessGrantError>> {
    const listed = await this.deps.grants.execute(input);
    if (!listed.isOk()) return listed;
    const encounterIds = listed.value
      .filter((grant) => grant.scopeType === "encounter")
      .map((grant) => asEncounterId(grant.scopeId));
    const encounters =
      encounterIds.length === 0 ? [] : await this.deps.encounters.findByIds(encounterIds);
    const competitionOf = new Map(
      encounters
        .filter((encounter) => encounter.organizationId === input.organizationId)
        .map((encounter) => [String(encounter.encounterId), String(encounter.competitionId)]),
    );
    return ok(
      listed.value.map((grant) => ({
        ...grant,
        competitionId:
          grant.scopeType === "competition"
            ? grant.scopeId
            : grant.scopeType === "encounter"
              ? (competitionOf.get(grant.scopeId) ?? null)
              : null,
      })),
    );
  }
}
