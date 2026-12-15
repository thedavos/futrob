import { useContext } from "react";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { SessionActorContext } from "@/shared/presentation/query/session-actor.ts";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type {
  CloseSwissRoundRequest,
  EditFixtureEncounterRequest,
  GenerateCompetitionFixtureRequest,
  ResolveFixtureTieRequest,
  WithdrawSwissTeamRequest,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { shouldRetryQuery } from "@/shared/presentation/query/create-query-client.ts";
import {
  hasAuthorizedCompetitionPreloadScope,
  settledPreloadActorId,
} from "@/shared/presentation/query/preload-guard.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { scheduleChangeBrowserClient } from "./schedule-change-browser-client.ts";
import type { FixtureTieCommands } from "./fixture-tie-commands.ts";
import type { FixtureCommands } from "./swiss-fixture-commands.ts";

/** Shared by `CompetitionFixtureRoute` and the route loader so preloads hit the same entry. */
export function currentCompetitionFixtureQueryOptions(
  organizationId: string,
  competitionId: string,
  actorId: string | null,
) {
  return queryOptions({
    queryKey: queryKeys.scheduling.currentFixtureForActor(organizationId, competitionId, actorId),
    queryFn: ({ signal }) =>
      browserSdkClient().encounters.getCurrentFixture(organizationId, competitionId, { signal }),
    retry: shouldRetryQuery,
  });
}

/** Non-blocking route preload guarded by settled session, `_app` gates, and cached scope access. */
export function preloadCompetitionFixture(
  client: QueryClient,
  params: { readonly orgId: string; readonly competitionId: string },
): void {
  const actorId = settledPreloadActorId(client);
  if (!actorId) return;
  if (
    !hasAuthorizedCompetitionPreloadScope(client, {
      actorId,
      organizationId: params.orgId,
      competitionId: params.competitionId,
      permission: COMPETITION_PERMISSION.read,
    })
  ) {
    return;
  }
  void client.prefetchQuery(
    currentCompetitionFixtureQueryOptions(params.orgId, params.competitionId, actorId),
  );
}

export function useCurrentCompetitionFixture(organizationId: string, competitionId: string) {
  const actorId = useContext(SessionActorContext);
  return useQuery(currentCompetitionFixtureQueryOptions(organizationId, competitionId, actorId));
}

/**
 * The organizer's calendar commands. A failed command rereads without holding the form back; a
 * successful one rereads first, so the dialog closes on the updated calendar. Standings, the
 * Encounter list and the Match Center change too: a bye or withdrawal moves the table, a pairing
 * adds Encounters and an edit moves one. A preview changes nothing, so it rereads nothing.
 */
export function useFixtureCommands(organizationId: string, competitionId: string): FixtureCommands {
  const client = useQueryClient();
  // Replacing, closing or withdrawing voids open selections, which closes their pending tasks.
  const reread = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: queryKeys.scheduling.all }),
      client.invalidateQueries({ queryKey: queryKeys.activities.all }),
      client.invalidateQueries({ queryKey: queryKeys.encounters.all }),
      client.invalidateQueries({ queryKey: queryKeys.statistics.all }),
      client.invalidateQueries({ queryKey: queryKeys.players.meNextEncounter() }),
    ]);
  const callbacks = {
    onSuccess: async () => {
      await reread();
    },
    onError: () => {
      void reread();
    },
  };
  // A refused seed means the approved Teams changed; the form needs the new count either way.
  const rereadTeams = () =>
    client.invalidateQueries({
      queryKey: queryKeys.competitions.participants(organizationId, competitionId),
    });
  const generate = useMutation({
    mutationFn: (body: GenerateCompetitionFixtureRequest) =>
      scheduleChangeBrowserClient().generateFixture(organizationId, competitionId, body),
    onSuccess: async () => {
      await Promise.all([reread(), rereadTeams()]);
    },
    onError: () => {
      void reread();
      void rereadTeams();
    },
  });
  const withdraw = useMutation({
    mutationFn: ({
      body,
      fixturePlanId,
    }: {
      readonly fixturePlanId: string;
      readonly body: WithdrawSwissTeamRequest;
    }) =>
      scheduleChangeBrowserClient().withdrawSwissTeam(
        organizationId,
        competitionId,
        fixturePlanId,
        body,
      ),
    ...callbacks,
  });
  const closeRound = useMutation({
    mutationFn: ({
      body,
      fixturePlanId,
      roundNumber,
    }: {
      readonly fixturePlanId: string;
      readonly roundNumber: number;
      readonly body: CloseSwissRoundRequest;
    }) =>
      scheduleChangeBrowserClient().closeSwissRound(
        organizationId,
        competitionId,
        fixturePlanId,
        roundNumber,
        body,
      ),
    ...callbacks,
  });
  const editEncounter = useMutation({
    mutationFn: ({
      body,
      encounterId,
      fixturePlanId,
    }: {
      readonly fixturePlanId: string;
      readonly encounterId: string;
      readonly body: EditFixtureEncounterRequest;
    }) =>
      scheduleChangeBrowserClient().editFixtureEncounter(
        organizationId,
        competitionId,
        fixturePlanId,
        encounterId,
        body,
      ),
    ...callbacks,
  });
  return {
    preview: (body) =>
      scheduleChangeBrowserClient().previewFixture(organizationId, competitionId, body),
    generate: async (body) => {
      await generate.mutateAsync(body);
    },
    editEncounter: async (fixturePlanId, encounterId, body) => {
      await editEncounter.mutateAsync({ fixturePlanId, encounterId, body });
    },
    withdraw: async (fixturePlanId, body) => {
      await withdraw.mutateAsync({ fixturePlanId, body });
    },
    closeRound: async (fixturePlanId, roundNumber, body) => {
      await closeRound.mutateAsync({ fixturePlanId, roundNumber, body });
    },
  };
}

/**
 * The organizer's tie decision (#357). Like the Swiss commands it rereads the fixture either way;
 * the Encounter list, standings and a player's next Encounter change once a place is filled.
 */
export function useFixtureTieCommands(
  organizationId: string,
  competitionId: string,
): FixtureTieCommands {
  const client = useQueryClient();
  const reread = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: queryKeys.scheduling.all }),
      client.invalidateQueries({ queryKey: queryKeys.encounters.all }),
      client.invalidateQueries({ queryKey: queryKeys.statistics.all }),
      client.invalidateQueries({ queryKey: queryKeys.players.meNextEncounter() }),
    ]);
  const resolve = useMutation({
    mutationFn: ({
      body,
      encounterId,
      fixturePlanId,
    }: {
      readonly fixturePlanId: string;
      readonly encounterId: string;
      readonly body: ResolveFixtureTieRequest;
    }) =>
      scheduleChangeBrowserClient().resolveFixtureTie(
        organizationId,
        competitionId,
        fixturePlanId,
        encounterId,
        body,
      ),
    onSuccess: async () => {
      await reread();
    },
    onError: () => {
      void reread();
    },
  });
  return {
    resolve: async (fixturePlanId, encounterId, body) => {
      await resolve.mutateAsync({ fixturePlanId, encounterId, body });
    },
  };
}

export function isFixtureRefusal(error: Error | null): boolean {
  return error instanceof FutrobApiError && [401, 403, 404].includes(error.status);
}
