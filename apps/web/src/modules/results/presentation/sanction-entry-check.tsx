import { useContext, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { EncounterViewDto } from "@futrob/api-contracts";
import { Alert, AlertDescription, applyStyles, Button, Text } from "@futrob/ui";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { SessionActorContext } from "@/shared/presentation/query/session-actor.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import type { AdministrativeEntry } from "./administrative-entry.ts";
import { isRefusal } from "./encounter-queries.ts";
import { styles } from "./encounter-page.styles.ts";

// The shortcut replaces a dialog. Bring its fallback into view below the score on narrow screens.
function focusMessage(node: HTMLDivElement | null) {
  node?.focus();
}

/** Check the linked sanction on arrival. Only cache the verdict, never the list or its reasons. */
export function SanctionEntryCheck({
  encounter,
  entry,
  t,
  children,
}: {
  readonly encounter: EncounterViewDto;
  readonly entry: AdministrativeEntry;
  readonly t: Translator;
  readonly children: (entry: AdministrativeEntry | null) => ReactNode;
}) {
  const actorId = useContext(SessionActorContext);
  const {
    competition: { organizationId, id: competitionId },
    encounterId,
  } = encounter;
  const sanctionId = entry.origin?.type === "sanction" ? entry.origin.id : null;
  const loser = entry.loserTeamId;
  const validLink =
    !!actorId &&
    entry.kind === "administrative_defeat" &&
    !!sanctionId &&
    !entry.winnerTeamId &&
    (loser === encounter.home.teamId || loser === encounter.away.teamId);
  const query = useQuery({
    queryKey: [
      ...queryKeys.competitions.sanctions(organizationId, competitionId),
      "defeat",
      actorId,
      encounterId,
      sanctionId,
      loser,
    ],
    enabled: validLink,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: async ({ signal }) => {
      const { sanctions } = await browserSdkClient().sanctions.list(organizationId, competitionId, {
        signal,
      });
      return sanctions.some(
        (sanction) =>
          sanction.id === sanctionId &&
          sanction.competitionId === competitionId &&
          sanction.type === "administrative_defeat" &&
          sanction.revocation === null &&
          sanction.targetType === "team" &&
          sanction.teamId === loser &&
          sanction.encounterId === encounterId,
      );
    },
  });
  if (validLink && (query.fetchStatus !== "idle" || query.isPending)) {
    return (
      <Text as="p" role="status">
        {t("encounter.administrative.checkSanction")}
      </Text>
    );
  }
  const refusal = isRefusal(query.error);
  if (validLink && query.isError && !refusal) {
    return (
      <div ref={focusMessage} tabIndex={-1}>
        <RetryAlert message={t("sanctions.list.error")} retry={() => void query.refetch()} t={t} />
      </div>
    );
  }
  if (validLink && query.isSuccess && query.data) return children(entry);
  const message =
    refusal === "forbidden"
      ? t("sanctions.list.forbidden.description")
      : refusal === "not_found"
        ? t("sanctions.list.notFound.description")
        : t("encounter.administrative.invalidSanction");
  return (
    <>
      <Alert ref={focusMessage} tabIndex={-1} variant="warning">
        <AlertDescription>
          <div {...applyStyles(styles.alertRow)}>
            <span>{message}</span>
            {validLink && query.isSuccess ? (
              <Button
                variant="outline"
                role="link"
                render={
                  <Link
                    to="/orgs/$orgId/competitions/$competitionId/sanctions"
                    params={{ orgId: organizationId, competitionId }}
                  />
                }
              >
                {t("encounter.administrative.reviewSanctions")}
              </Button>
            ) : null}
          </div>
        </AlertDescription>
      </Alert>
      {children(null)}
    </>
  );
}
