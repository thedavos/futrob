import {
  compareByTime,
  compareTime,
  type ClockPort,
  TIME_SORT_DIRECTION,
  type ActorId,
} from "@futrob/shared-kernel";
import {
  ROSTER_INVITATION_STATUS,
  type RosterInvitation,
} from "../../domain/entities/roster-invitation.ts";
import type { RosterInvitationRepository } from "../../domain/ports/roster-invitation.repository.ts";

export interface ListMyRosterInvitationsInput {
  readonly actorId: ActorId;
}

export class ListMyRosterInvitationsUseCase {
  constructor(
    private readonly deps: {
      readonly invitations: RosterInvitationRepository;
      readonly clock: ClockPort;
    },
  ) {}

  async execute(input: ListMyRosterInvitationsInput): Promise<RosterInvitation[]> {
    const invitations = await this.deps.invitations.listByInvitee(input.actorId);
    const now = this.deps.clock.now();
    return invitations
      .map((item) =>
        item.status === ROSTER_INVITATION_STATUS.pending && compareTime(item.expiresAt, now) <= 0
          ? { ...item, status: ROSTER_INVITATION_STATUS.expired }
          : item,
      )
      .sort(compareByTime((item) => item.createdAt, TIME_SORT_DIRECTION.desc));
  }
}
