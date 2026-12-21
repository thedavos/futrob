"use client";

import { ShieldCheckIcon } from "@phosphor-icons/react";
import type { ListCompetitionSanctionsResponse } from "@futrob/api-contracts";
import { applyStyles, Caption, Heading, typography, SectionTitle, vis } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { sanctionRefusal, useTeamSanctionsQuery } from "./sanction-queries.ts";
import { SanctionTable, SanctionTableSkeleton } from "./sanction-table.tsx";
import { styles } from "./sanctions.styles.ts";

export type TeamSanctionsState =
  | { readonly kind: "loading" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "error"; readonly retry: () => void }
  | { readonly kind: "ready"; readonly data: ListCompetitionSanctionsResponse };

type TeamScope = {
  readonly organizationId: string;
  readonly competitionId: string;
  readonly teamId: string;
  readonly compact?: boolean;
};

/** The affected Team reads its own sanctions, revoked ones included (ADR-0028). */
export function TeamSanctionsSection(scope: TeamScope) {
  const query = useTeamSanctionsQuery(scope.organizationId, scope.competitionId, scope.teamId);
  const state: TeamSanctionsState = (() => {
    if (sanctionRefusal(query.error)) return { kind: "forbidden" };
    if (query.data) return { kind: "ready", data: query.data };
    if (query.isError) {
      return { kind: "error", retry: () => void query.refetch() };
    }
    return { kind: "loading" };
  })();
  return <TeamSanctionsSectionView compact={scope.compact} state={state} />;
}

export function TeamSanctionsSectionView({
  state,
  compact,
}: {
  readonly state: TeamSanctionsState;
  readonly compact?: boolean;
}) {
  const { t } = useI18n();
  if (compact && state.kind === "ready" && state.data.sanctions.length === 0) {
    return (
      <section aria-label={t("sanctions.team.label")} {...applyStyles(styles.emptyTeam)}>
        <ShieldCheckIcon size={20} aria-hidden="true" />
        <Heading as="h2" className={typography.label}>
          {t("sanctions.team.title")}
        </Heading>
        <Caption className={styles.emptyMessage}>{t("sanctions.team.empty")}</Caption>
      </section>
    );
  }
  const isLoading = state.kind === "loading";
  const loadingLabel = t("sanctions.team.loading");
  return (
    <section aria-label={t("sanctions.team.label")} {...applyStyles(styles.section)}>
      <div {...applyStyles(styles.sectionHeader)}>
        <SectionTitle>{t("sanctions.team.title")}</SectionTitle>
      </div>
      <span
        aria-label={isLoading ? loadingLabel : undefined}
        role="status"
        {...applyStyles(vis.srOnly)}
      >
        {isLoading ? loadingLabel : null}
      </span>
      {(() => {
        switch (state.kind) {
          case "loading":
            return (
              <div aria-busy="true" {...applyStyles(styles.loadingRegion)}>
                <SanctionTableSkeleton />
              </div>
            );
          case "forbidden":
            return <Caption as="p">{t("sanctions.team.forbidden")}</Caption>;
          case "error":
            return <RetryAlert message={t("sanctions.team.error")} retry={state.retry} t={t} />;
          case "ready":
            return state.data.sanctions.length === 0 ? (
              <Caption as="p">{t("sanctions.team.empty")}</Caption>
            ) : (
              <SanctionTable label={t("sanctions.team.label")} sanctions={state.data.sanctions} />
            );
          default: {
            const exhaustive: never = state;
            return exhaustive;
          }
        }
      })()}
    </section>
  );
}
