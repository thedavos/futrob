import { z } from "zod";
import { effectiveAccessSchema, permissionSchema } from "../authorization/schemas.ts";
import { accessibleCompetitionSchema, competitionSchema } from "../competitions/schemas.ts";
import { membershipSummarySchema, postAuthDestinationSchema } from "../organizations/schemas.ts";
import { getMyPlayerProfileResponseSchema, getMyTeamsResponseSchema } from "../teams/schemas.ts";
import { accountDeletionStatusSchema } from "./account-deletion.ts";
import { actorPreferencesSchema, onboardingStatusSchema } from "./schemas.ts";

export const getMeBootstrapQuerySchema = z.object({
  organizationId: z.string().min(1).optional(),
  competitionId: z.string().min(1).optional(),
  teamId: z.string().min(1).optional(),
  permissions: z
    .string()
    .transform((value) => value.split(",").map((permission) => permission.trim()))
    .pipe(z.array(permissionSchema).min(1).max(200))
    .optional(),
});
export type GetMeBootstrapQuery = z.infer<typeof getMeBootstrapQuerySchema>;

export const organizationCompetitionsGroupSchema = z.object({
  organizationId: z.string().min(1),
  competitions: z.array(competitionSchema),
});
export type OrganizationCompetitionsGroupDto = z.infer<typeof organizationCompetitionsGroupSchema>;

export const getMeBootstrapResponseSchema = z.object({
  deletion: accountDeletionStatusSchema,
  onboarding: onboardingStatusSchema,
  preferences: actorPreferencesSchema,
  postAuthDestination: postAuthDestinationSchema,
  memberships: z.array(membershipSummarySchema),
  accessibleCompetitions: z.array(accessibleCompetitionSchema),
  organizationCompetitions: z.array(organizationCompetitionsGroupSchema),
  player: getMyPlayerProfileResponseSchema,
  teams: getMyTeamsResponseSchema,
  /** Present when an initial scope query (`organizationId` / `competitionId` / `teamId`) was passed. */
  initialAccess: effectiveAccessSchema.nullable().optional(),
});
export type GetMeBootstrapResponse = z.infer<typeof getMeBootstrapResponseSchema>;
