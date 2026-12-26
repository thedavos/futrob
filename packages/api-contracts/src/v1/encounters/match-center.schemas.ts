import { z } from "zod";
import { competitionResultSourceSchema } from "../competitions/schemas.ts";
import { officialSelectionViewSchema } from "../results/schemas.ts";
import { encounterProviderSyncSchema } from "./provider-sync.ts";
import { listScheduleChangeRequestsResponseSchema } from "./schedule-change-requests.ts";
import {
  encounterViewReadSchema,
  encounterViewSchema,
  listEncounterCandidatesReadSchema,
  listEncounterCandidatesResponseSchema,
} from "./schemas.ts";

export const matchCenterCandidatesSectionSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ready"),
    data: listEncounterCandidatesResponseSchema,
  }),
  z.object({ status: z.literal("forbidden") }),
  z.object({ status: z.literal("unavailable") }),
]);
export type MatchCenterCandidatesSectionDto = z.infer<typeof matchCenterCandidatesSectionSchema>;

export const matchCenterScheduleChangesSectionSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ready"),
    data: listScheduleChangeRequestsResponseSchema,
  }),
  z.object({ status: z.literal("forbidden") }),
]);
export type MatchCenterScheduleChangesSectionDto = z.infer<
  typeof matchCenterScheduleChangesSectionSchema
>;

export const matchCenterSelectionSectionSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ready"),
    data: officialSelectionViewSchema,
  }),
  z.object({ status: z.literal("forbidden") }),
  z.object({ status: z.literal("not_applicable") }),
]);
export type MatchCenterSelectionSectionDto = z.infer<typeof matchCenterSelectionSectionSchema>;

export const matchCenterAccessSchema = z.object({
  homeCanPropose: z.boolean(),
  awayCanPropose: z.boolean(),
  canApproveResults: z.boolean(),
});
export type MatchCenterAccessDto = z.infer<typeof matchCenterAccessSchema>;

export const getMatchCenterResponseSchema = z.object({
  encounter: encounterViewSchema,
  candidates: matchCenterCandidatesSectionSchema,
  scheduleChanges: matchCenterScheduleChangesSectionSchema,
  providerSync: encounterProviderSyncSchema.nullable(),
  access: matchCenterAccessSchema,
  /**
   * How the competition gets its results (ADR-0035). `manual` ones never sync with EA and take
   * candidates from `/manual-candidates`. Absent from an API that predates it: read `ea-clubs`.
   */
  resultSource: competitionResultSourceSchema.optional(),
  /** Whether a manual capture may include goals, assists and cards per player. */
  manualPlayerStatsEnabled: z.boolean().optional(),
  teamSelections: z.object({
    home: matchCenterSelectionSectionSchema,
    away: matchCenterSelectionSectionSchema,
  }),
  operatorSelection: matchCenterSelectionSectionSchema,
});

export const getMatchCenterReadSchema = getMatchCenterResponseSchema.extend({
  encounter: encounterViewReadSchema,
  candidates: z.discriminatedUnion("status", [
    z.object({
      status: z.literal("ready"),
      data: listEncounterCandidatesReadSchema,
    }),
    z.object({ status: z.literal("forbidden") }),
    z.object({ status: z.literal("unavailable") }),
  ]),
});

export type GetMatchCenterResponse = z.output<typeof getMatchCenterReadSchema>;
