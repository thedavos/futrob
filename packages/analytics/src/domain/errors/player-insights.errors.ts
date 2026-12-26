import { TaggedError } from "@futrob/shared-kernel";

/** The actor has neither a personal Player Plus nor an active organizer benefit. */
export class PlayerInsightsNotInPlan extends TaggedError("PlayerInsightsNotInPlan")<{
  code: "analytics.player_insights_not_in_plan";
  message: string;
}> {}

/** The requested club is not associated with the actor's own player profile. */
export class PlayerInsightsClubForbidden extends TaggedError("PlayerInsightsClubForbidden")<{
  code: "analytics.player_club_forbidden";
  message: string;
}> {}
