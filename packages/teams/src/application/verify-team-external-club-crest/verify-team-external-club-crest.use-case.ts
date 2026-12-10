import type { ClockPort, TeamId } from "@futrob/shared-kernel";
import type { ExternalClubIdentity } from "../../domain/entities/external-club-connection.ts";
import type { ExternalClubConnectionRepository } from "../../domain/ports/external-club-connection.repository.ts";
import type {
  ExternalClubCrestAnswer,
  ExternalClubCrestRepository,
  ExternalClubCrestSourcePort,
} from "../../domain/ports/external-club-crest.port.ts";

/** A connection without a crest is asked again after this long, whatever the last answer. */
export const EXTERNAL_CLUB_CREST_RECHECK_MS = 60 * 60 * 1000;

/** Connections looked up per `verifyDue` call, so a backlog never holds one run for long. */
export const EXTERNAL_CLUB_CREST_BATCH_SIZE = 5;

export type ExternalClubCrestCheckOutcome =
  /** The provider named a crest and it was stored. */
  | "verified"
  /** The provider answered without a crest; the team shows its initials. */
  | "without_crest"
  /** The provider failed; the connection stays as it was and is asked again later. */
  | "unavailable"
  /** The team switched club while the provider answered; nothing was written. */
  | "discarded";

export interface ExternalClubCrestCheckSummary {
  readonly checked: number;
  readonly verified: number;
  readonly withoutCrest: number;
  readonly unavailable: number;
  readonly discarded: number;
}

/**
 * Stores the crest the provider itself names for a team's connected club (EA `/clubs/info`),
 * so the public portal can show it with provider provenance. The lookup never blocks or undoes
 * a connection: a failure leaves the crest null and the connection due for another lookup.
 */
export class VerifyTeamExternalClubCrestUseCase {
  constructor(
    private readonly deps: {
      readonly connections: Pick<ExternalClubConnectionRepository, "findByTeam">;
      readonly crests: ExternalClubCrestRepository;
      readonly source: ExternalClubCrestSourcePort;
      readonly clock: ClockPort;
    },
  ) {}

  /** Looks up the crest of the club `teamId` is connected to now; null without a connection. */
  async verifyTeam(teamId: TeamId): Promise<ExternalClubCrestCheckOutcome | null> {
    const connection = await this.deps.connections.findByTeam(teamId);
    if (!connection || !this.deps.source.providerKeys.includes(connection.providerKey)) {
      return null;
    }
    return this.check(connection);
  }

  /** Connections still without a crest whose last lookup is due, never-checked first. */
  async verifyDue(
    limit: number = EXTERNAL_CLUB_CREST_BATCH_SIZE,
  ): Promise<ExternalClubCrestCheckSummary> {
    const due = await this.deps.crests.listDueForCrestCheck({
      providerKeys: this.deps.source.providerKeys,
      checkedBefore: new Date(this.deps.clock.now().getTime() - EXTERNAL_CLUB_CREST_RECHECK_MS),
      limit,
    });
    const outcomes: ExternalClubCrestCheckOutcome[] = [];
    // One at a time: the provider is rate limited and the batch is small.
    for (const club of due) outcomes.push(await this.check(club));
    return {
      checked: outcomes.length,
      verified: outcomes.filter((outcome) => outcome === "verified").length,
      withoutCrest: outcomes.filter((outcome) => outcome === "without_crest").length,
      unavailable: outcomes.filter((outcome) => outcome === "unavailable").length,
      discarded: outcomes.filter((outcome) => outcome === "discarded").length,
    };
  }

  private async check(club: ExternalClubIdentity): Promise<ExternalClubCrestCheckOutcome> {
    const identity: ExternalClubIdentity = {
      teamId: club.teamId,
      providerKey: club.providerKey,
      externalClubId: club.externalClubId,
      gameEdition: club.gameEdition,
      platform: club.platform,
    };
    const looked = await this.deps.source.crestAssetIdOf(identity);
    const answer: ExternalClubCrestAnswer = looked.isOk()
      ? { kind: "answered", crestAssetId: looked.value }
      : { kind: "unavailable" };
    const recorded = await this.deps.crests.recordCrestCheck({
      club: identity,
      answer,
      checkedAt: this.deps.clock.now(),
    });
    if (answer.kind === "unavailable") return "unavailable";
    if (!recorded) return "discarded";
    return answer.crestAssetId === null ? "without_crest" : "verified";
  }
}
