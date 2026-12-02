import {
  competitionLifecycleResponseSchema,
  type CompetitionLifecycleResponse,
  type FinishCompetitionRequest,
} from "@futrob/api-contracts";
import type { HttpClient, RequestOptions } from "../http.ts";
import { apiPath } from "../internal/path.ts";

type LifecycleStep = "pause" | "resume" | "finish" | "archive";

/** Organizer lifecycle commands of the competitions resource (issue #355). */
export function createCompetitionLifecycleMethods(http: HttpClient) {
  function step(
    organizationId: string,
    competitionId: string,
    action: LifecycleStep,
    body: FinishCompetitionRequest | undefined,
    options: RequestOptions,
  ): Promise<CompetitionLifecycleResponse> {
    return http.request({
      path: apiPath("organizations", organizationId, "competitions", competitionId, action),
      method: "POST",
      body,
      options,
      parse: (data) => competitionLifecycleResponseSchema.parse(data),
    });
  }

  return {
    /** `published → paused`; the competition keeps its plan slot. */
    pause(
      organizationId: string,
      competitionId: string,
      options: RequestOptions = {},
    ): Promise<CompetitionLifecycleResponse> {
      return step(organizationId, competitionId, "pause", undefined, options);
    },

    /** `paused → published`. */
    resume(
      organizationId: string,
      competitionId: string,
      options: RequestOptions = {},
    ): Promise<CompetitionLifecycleResponse> {
      return step(organizationId, competitionId, "resume", undefined, options);
    },

    /**
     * `published | paused → finished`, freeing the plan slot. Answers 409
     * `competitions.finish_confirmation_required` while Encounters are unofficial and
     * `confirmUnofficialEncounters` is not set.
     */
    finish(
      organizationId: string,
      competitionId: string,
      body: FinishCompetitionRequest = {},
      options: RequestOptions = {},
    ): Promise<CompetitionLifecycleResponse> {
      return step(organizationId, competitionId, "finish", body, options);
    },

    /** `finished → archived`; the public portal stops serving it. */
    archive(
      organizationId: string,
      competitionId: string,
      options: RequestOptions = {},
    ): Promise<CompetitionLifecycleResponse> {
      return step(organizationId, competitionId, "archive", undefined, options);
    },

    /** Deletes a never-published draft and frees its plan slot. */
    deleteDraft(
      organizationId: string,
      competitionId: string,
      options: RequestOptions = {},
    ): Promise<void> {
      return http.request({
        path: apiPath("organizations", organizationId, "competitions", competitionId),
        method: "DELETE",
        options,
        parse: () => undefined,
      });
    },
  };
}
