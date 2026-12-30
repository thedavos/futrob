import { TaggedError } from "@futrob/shared-kernel";
import type {
  AddToRosterUncheckedError,
  RosterCompetitionConflict,
  RosterEntryInactive,
  RosterFull,
  RosterLocked,
  TeamNotFound,
  TeamAuthorizationForbidden,
} from "./team.errors.ts";

export type { RosterCompetitionConflict, RosterFull, RosterLocked, TeamNotFound };

export class RosterInvitationNotFound extends TaggedError("RosterInvitationNotFound")<{
  code: "teams.roster_invitation_not_found";
  message: string;
}> {}

export class RosterInvitationInvalid extends TaggedError("RosterInvitationInvalid")<{
  code: "teams.roster_invitation_invalid";
  message: string;
}> {}

export class RosterInvitationExpired extends TaggedError("RosterInvitationExpired")<{
  code: "teams.roster_invitation_expired";
  message: string;
}> {}

export class RosterInvitationRevoked extends TaggedError("RosterInvitationRevoked")<{
  code: "teams.roster_invitation_revoked";
  message: string;
}> {}

export class InvalidRosterInvitationRole extends TaggedError("InvalidRosterInvitationRole")<{
  code: "teams.invalid_roster_role";
  message: string;
  role: string;
}> {}

export class RosterInvitationForbidden extends TaggedError("RosterInvitationForbidden")<{
  code: "teams.roster_invitation_forbidden";
  message: string;
}> {}

export class RosterInviteeNotFound extends TaggedError("RosterInviteeNotFound")<{
  code: "teams.invitee_not_found";
  message: string;
  identifier: string;
}> {}

/** Several players declared the identifier, so it does not say who the invitation is for. */
export class RosterInviteeAmbiguous extends TaggedError("RosterInviteeAmbiguous")<{
  code: "teams.invitee_identifier_conflict";
  message: string;
  identifier: string;
}> {}

export type CreateRosterInvitationError =
  | InvalidRosterInvitationRole
  | TeamNotFound
  | TeamAuthorizationForbidden
  | RosterEntryInactive
  | RosterInviteeNotFound
  | RosterInviteeAmbiguous;

export type AcceptRosterInvitationError =
  | RosterInvitationNotFound
  | RosterInvitationForbidden
  | RosterInvitationInvalid
  | RosterInvitationExpired
  | RosterInvitationRevoked
  | AddToRosterUncheckedError;

export type RespondToRosterInvitationError =
  | RosterInvitationNotFound
  | RosterInvitationForbidden
  | RosterInvitationInvalid
  | RosterInvitationExpired
  | RosterInvitationRevoked
  | AddToRosterUncheckedError;
