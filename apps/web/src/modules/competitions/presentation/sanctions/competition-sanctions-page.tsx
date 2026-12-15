"use client";

import type {
  CompetitionSanctionDto,
  ImposeSanctionRequest,
  ListCompetitionSanctionsResponse,
} from "@futrob/api-contracts";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { RESULT_PERMISSION } from "@futrob/results";
import {
  applyStyles,
  Button,
  EmptyState,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  Skeleton,
} from "@futrob/ui";
import { Link } from "@tanstack/react-router";
import rulesUrl from "@/assets/illustration-rules.webp";
import { AccessDeniedState } from "@/shared/presentation/access-denied-state.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PageScaffold } from "@/shared/presentation/page-scaffold.tsx";
import { useCan, useCapabilities } from "@/shared/presentation/permissions/use-can.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { RevokeSanctionDialog } from "./revoke-sanction-dialog.tsx";
import { ImposeSanctionDialog } from "./impose-sanction-dialog.tsx";
import {
  sanctionRefusal,
  useCompetitionSanctionsQuery,
  useSanctionCommands,
} from "./sanction-queries.ts";
import { SanctionTable, SanctionTableSkeleton } from "./sanction-table.tsx";
import { sanctionPlayerName, sanctionTeamName, sanctionTypeLabel } from "./sanction-view.ts";
import { styles } from "./sanctions.styles.ts";

export type CompetitionSanctionsState =
  | { readonly kind: "loading" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "not_found"; readonly canOpenOrganization: boolean }
  | { readonly kind: "error"; readonly retry: () => void }
  | { readonly kind: "ready"; readonly data: ListCompetitionSanctionsResponse };

const ORGANIZATION_HOME = {
  profile: ORGANIZATION_PERMISSION.read,
  competitions: COMPETITION_PERMISSION.read,
} as const;

type Scope = { readonly organizationId: string; readonly competitionId: string };

/** Commands the operator view offers; absent when the actor can only read. */
export type SanctionCommands = {
  readonly impose: (input: ImposeSanctionRequest) => Promise<void>;
  readonly revoke: (sanctionId: string, reason: string) => Promise<void>;
};

/**
 * Organizer and staff page (ADR-0028). Reading needs `competitions.sanctions.read`;
 * the impose and revoke controls appear only with `competitions.sanctions.manage`, and
 * the API still refuses with 403 whoever lacks it.
 */
export function CompetitionSanctionsRoute(scope: Scope) {
  const query = useCompetitionSanctionsQuery(scope.organizationId, scope.competitionId);
  const manage = useCan(scope, COMPETITION_PERMISSION.sanctionsManage);
  const officialize = useCan(scope, RESULT_PERMISSION.resultApprove);
  const { impose, revoke } = useSanctionCommands(scope.organizationId, scope.competitionId);
  const refusal = sanctionRefusal(query.error);
  const home = useCapabilities({ organizationId: scope.organizationId }, ORGANIZATION_HOME, {
    enabled: refusal === "not_found",
  });
  const state: CompetitionSanctionsState = (() => {
    if (!query.isFetchedAfterMount) return { kind: "loading" };
    if (refusal === "not_found") {
      return { kind: refusal, canOpenOrganization: home.profile && home.competitions };
    }
    if (refusal) return { kind: refusal };
    if (query.isError) {
      return { kind: "error", retry: () => void query.refetch() };
    }
    if (query.data) return { kind: "ready", data: query.data };
    return { kind: "loading" };
  })();
  const commands: SanctionCommands | null = manage.allowed
    ? {
        impose: async (input) => {
          await impose.mutateAsync(input);
        },
        revoke: async (sanctionId, reason) => {
          await revoke.mutateAsync({ sanctionId, reason });
        },
      }
    : null;
  return (
    <CompetitionSanctionsPageView
      {...scope}
      canOfficialize={officialize.allowed}
      commands={commands}
      state={state}
    />
  );
}

/** An active administrative defeat on an Encounter, which a result approver can carry out. */
function officializable(sanction: CompetitionSanctionDto): sanction is CompetitionSanctionDto & {
  readonly encounterId: string;
} {
  return (
    sanction.type === "administrative_defeat" &&
    sanction.revocation === null &&
    sanction.encounterId !== null
  );
}

export function CompetitionSanctionsPageView({
  canOfficialize = false,
  commands,
  competitionId,
  organizationId,
  state,
}: Scope & {
  /** The actor approves results: an administrative defeat links to its official result (#356). */
  readonly canOfficialize?: boolean;
  readonly commands: SanctionCommands | null;
  readonly state: CompetitionSanctionsState;
}) {
  const { t } = useI18n();
  const isLoading = state.kind === "loading";
  const canImpose = commands !== null && state.kind === "ready";
  const loadingLabel = t("sanctions.list.loading");
  return (
    <PageScaffold
      actions={
        isLoading && commands !== null ? (
          <Skeleton {...applyStyles(styles.imposeSkeleton)} />
        ) : canImpose ? (
          <ImposeSanctionDialog
            competitionId={competitionId}
            onImpose={commands.impose}
            organizationId={organizationId}
          />
        ) : null
      }
      loading={isLoading ? loadingLabel : null}
      page="competition.sanctions"
      width="wide"
    >
      {(() => {
        switch (state.kind) {
          case "loading":
            return (
              <section aria-busy="true" aria-label={loadingLabel} {...applyStyles(styles.section)}>
                <SanctionTableSkeleton showActions={commands !== null} />
              </section>
            );
          case "error":
            return <RetryAlert message={t("sanctions.list.error")} retry={state.retry} t={t} />;
          case "forbidden":
            return (
              <AccessDeniedState
                description={t("sanctions.list.forbidden.description")}
                exit={{
                  label: t("common.backToCompetition"),
                  link: (
                    <Link
                      params={{ orgId: organizationId, competitionId }}
                      to="/orgs/$orgId/competitions/$competitionId"
                    />
                  ),
                }}
                title={t("sanctions.list.forbidden.title")}
              />
            );
          case "not_found":
            return (
              <AccessDeniedState
                additionalExit={
                  state.canOpenOrganization
                    ? {
                        label: t("common.backToOrganization"),
                        link: <Link params={{ orgId: organizationId }} to="/orgs/$orgId" />,
                      }
                    : undefined
                }
                description={t("sanctions.list.notFound.description")}
                exit={{ label: t("player.backToWorkspace"), link: <Link to="/player" /> }}
                title={t("sanctions.list.notFound.title")}
              />
            );
          case "ready":
            return state.data.sanctions.length === 0 ? (
              <EmptyState>
                <EmptyStateIcon>
                  <img alt="" data-outline="none" decoding="async" loading="lazy" src={rulesUrl} />
                </EmptyStateIcon>
                <EmptyStateCopy>
                  <EmptyStateTitle>{t("sanctions.list.empty.title")}</EmptyStateTitle>
                  <EmptyStateDescription>
                    {t("sanctions.list.empty.description")}
                  </EmptyStateDescription>
                </EmptyStateCopy>
              </EmptyState>
            ) : (
              <section aria-label={t("sanctions.list.label")} {...applyStyles(styles.section)}>
                <SanctionTable
                  action={
                    commands || canOfficialize
                      ? (sanction) => (
                          <div {...applyStyles(styles.rowActions)}>
                            {canOfficialize && officializable(sanction) ? (
                              <OfficializeDefeatLink
                                competitionId={competitionId}
                                organizationId={organizationId}
                                sanction={sanction}
                              />
                            ) : null}
                            {commands && !sanction.revocation ? (
                              <RevokeSanctionControl revoke={commands.revoke} sanction={sanction} />
                            ) : null}
                          </div>
                        )
                      : undefined
                  }
                  label={t("sanctions.list.label")}
                  sanctions={state.data.sanctions}
                />
              </section>
            );
          default: {
            const exhaustive: never = state;
            return exhaustive;
          }
        }
      })()}
    </PageScaffold>
  );
}

/**
 * Opens the Match Center on the administrative result, already filled in with the sanction
 * as its origin (#356). The API checks again that the sanction still backs the decision.
 */
function OfficializeDefeatLink({
  competitionId,
  organizationId,
  sanction,
}: Scope & { readonly sanction: CompetitionSanctionDto & { readonly encounterId: string } }) {
  const { t } = useI18n();
  return (
    <Button
      render={
        <Link
          params={{ orgId: organizationId, competitionId, encounterId: sanction.encounterId }}
          search={{
            administrative: "administrative_defeat",
            loser: sanction.teamId,
            originType: "sanction",
            originId: sanction.id,
          }}
          to="/orgs/$orgId/competitions/$competitionId/encounters/$encounterId"
        />
      }
      role="link"
      variant="outline"
    >
      {t("sanctions.officialize.trigger")}
    </Button>
  );
}

function RevokeSanctionControl({
  revoke,
  sanction,
}: {
  readonly revoke: SanctionCommands["revoke"];
  readonly sanction: CompetitionSanctionDto;
}) {
  const { t } = useI18n();
  const target =
    sanction.targetType === "player"
      ? sanctionPlayerName(sanction, t)
      : sanctionTeamName(sanction, t);
  return (
    <RevokeSanctionDialog
      description={t("sanctions.revoke.description", {
        type: sanctionTypeLabel(sanction.type, t),
        target,
      })}
      onRevoke={(reason) => revoke(sanction.id, reason)}
    />
  );
}
