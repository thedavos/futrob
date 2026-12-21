"use client";

import { GavelIcon } from "@phosphor-icons/react";
import { useState } from "react";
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
  EmptyStateTitle,
  Skeleton,
} from "@futrob/ui";
import { Link } from "@tanstack/react-router";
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
import {
  SanctionGroups,
  SanctionGroupsSkeleton,
  type SanctionFiltersProps,
} from "./sanction-groups.tsx";
import type { SanctionSearch } from "./sanction-search.ts";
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
export function CompetitionSanctionsRoute({
  filters,
  ...scope
}: Scope & { readonly filters?: SanctionFiltersProps }) {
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
      filters={filters}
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
  filters,
  canOfficialize = false,
  commands,
  competitionId,
  organizationId,
  state,
}: Scope & {
  readonly filters?: SanctionFiltersProps;
  /** The actor approves results: an administrative defeat links to its official result (#356). */
  readonly canOfficialize?: boolean;
  readonly commands: SanctionCommands | null;
  readonly state: CompetitionSanctionsState;
}) {
  const { t } = useI18n();
  const [listVersion, setListVersion] = useState(0);
  const [localSearch, setLocalSearch] = useState<SanctionSearch>({});
  const { search, onSearchChange } = filters ?? {
    search: localSearch,
    onSearchChange: setLocalSearch,
  };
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
            onImpose={async (input) => {
              await commands.impose(input);
              onSearchChange({});
              setListVersion((version) => version + 1);
            }}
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
                <SanctionGroupsSkeleton />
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
                reason="notFound"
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
              <EmptyState visual={GavelIcon}>
                <EmptyStateCopy>
                  <EmptyStateTitle>{t("sanctions.list.empty.title")}</EmptyStateTitle>
                  <EmptyStateDescription>
                    {t("sanctions.list.empty.description")}
                  </EmptyStateDescription>
                </EmptyStateCopy>
              </EmptyState>
            ) : (
              <SanctionGroups
                key={listVersion}
                search={search}
                onSearchChange={onSearchChange}
                sanctions={state.data.sanctions}
                action={(sanction) => {
                  const link =
                    canOfficialize && officializable(sanction) ? (
                      <OfficializeDefeatLink
                        competitionId={competitionId}
                        organizationId={organizationId}
                        sanction={sanction}
                      />
                    ) : null;
                  if (!commands && !link) return null;
                  return (
                    <div {...applyStyles(styles.rowActions)}>
                      {commands && (
                        <RevokeSanctionControl revoke={commands.revoke} sanction={sanction} />
                      )}
                      {link}
                    </div>
                  );
                }}
              />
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
      dense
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
