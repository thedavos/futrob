"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { GetOrganizationPlanResponse } from "@futrob/api-contracts";
import { BILLING_PERMISSION } from "@futrob/billing";
import { applyStyles } from "@futrob/ui";
import { AccessDeniedState } from "@/shared/presentation/access-denied-state.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PageScaffold } from "@/shared/presentation/page-scaffold.tsx";
import { useCapabilities } from "@/shared/presentation/permissions/index.ts";
import { invalidateEffectiveAccessQueries } from "@/shared/presentation/query/invalidate-effective-access.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import {
  useCancelPlanRequestMutation,
  useOrganizationPlanQuery,
  useRequestPlanMutation,
} from "./billing-queries.ts";
import {
  PlanChangesCard,
  PlanFeaturesCard,
  PlanSummaryCard,
  PlanUsageCard,
  type PlanRequestControls,
} from "./organization-plan-sections.tsx";
import { PaymentControls } from "./payment-controls.tsx";
import { OrganizationPlanSkeleton } from "./organization-plan-skeleton.tsx";
import { styles } from "./organization-plan.styles.ts";

export type OrganizationPlanState =
  | { readonly kind: "loading" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "error"; readonly cause: "access" | "load"; readonly retry: () => void }
  | {
      readonly kind: "ready";
      readonly plan: GetOrganizationPlanResponse;
      readonly request?: PlanRequestControls;
      readonly showPayments?: boolean;
      /** A background refresh failed; the last plan stays on screen. */
      readonly refreshRetry?: () => void;
    };

const PLAN_CAPABILITIES = {
  read: BILLING_PERMISSION.read,
  request: BILLING_PERMISSION.plansRequest,
} as const;

export function OrganizationPlanRoute({ organizationId }: { readonly organizationId: string }) {
  const queryClient = useQueryClient();
  const caps = useCapabilities({ organizationId }, PLAN_CAPABILITIES);
  const query = useOrganizationPlanQuery(organizationId, caps.read);
  const requestPlan = useRequestPlanMutation(organizationId);
  const cancelRequest = useCancelPlanRequestMutation(organizationId);
  const request: PlanRequestControls = {
    canRequest: caps.request,
    busy: requestPlan.isPending || cancelRequest.isPending,
    failure: requestPlan.isError ? "request" : cancelRequest.isError ? "cancel" : null,
    onRequest: (planKey) => {
      cancelRequest.reset();
      requestPlan.mutate({ planKey });
    },
    onCancel: () => {
      requestPlan.reset();
      cancelRequest.mutate();
    },
  };

  const state: OrganizationPlanState = (() => {
    // Access is decided first, so a revoked role never sees a cached plan.
    if (caps.loading) return { kind: "loading" };
    if (caps.unavailable) {
      return {
        kind: "error",
        cause: "access",
        retry: () => void invalidateEffectiveAccessQueries(queryClient),
      };
    }
    if (!caps.read) return { kind: "forbidden" };
    const read = query.data;
    if (read?.outcome === "refused") {
      return read.status === 401
        ? { kind: "error", cause: "load", retry: () => void query.refetch() }
        : { kind: "forbidden" };
    }
    if (read) {
      return {
        kind: "ready",
        plan: read.value,
        showPayments: caps.request,
        request,
        refreshRetry: query.isRefetchError ? () => void query.refetch() : undefined,
      };
    }
    if (query.isError) return { kind: "error", cause: "load", retry: () => void query.refetch() };
    return { kind: "loading" };
  })();

  return <OrganizationPlanPageView organizationId={organizationId} state={state} />;
}

export function OrganizationPlanPageView({
  organizationId,
  state,
}: {
  readonly organizationId: string;
  readonly state: OrganizationPlanState;
}) {
  const { t } = useI18n();
  return (
    <PageScaffold
      loading={state.kind === "loading" ? t("billing.loading") : null}
      page="organization.plan"
    >
      {(() => {
        switch (state.kind) {
          case "loading":
            return <OrganizationPlanSkeleton />;
          case "error":
            return (
              <RetryAlert
                message={t(state.cause === "access" ? "billing.accessError" : "billing.error")}
                retry={state.retry}
                t={t}
              />
            );
          case "forbidden":
            return (
              <AccessDeniedState
                description={t("billing.forbidden.description")}
                exit={{
                  label: t("common.backToOrganization"),
                  link: <Link params={{ orgId: organizationId }} to="/orgs/$orgId" />,
                }}
                title={t("billing.forbidden.title")}
              />
            );
          case "ready":
            return (
              <>
                {state.refreshRetry ? (
                  <RetryAlert
                    message={t("billing.error")}
                    retry={state.refreshRetry}
                    t={t}
                    variant="warning"
                  />
                ) : null}
                <div {...applyStyles(styles.grid)}>
                  <PlanUsageCard plan={state.plan} />
                  <PlanSummaryCard
                    plan={state.plan}
                    request={state.request}
                    payments={
                      state.showPayments
                        ? (manual) => (
                            <PaymentControls
                              key={organizationId}
                              organizationId={organizationId}
                              manual={manual}
                            />
                          )
                        : undefined
                    }
                  />
                  <PlanFeaturesCard plan={state.plan} />
                  <PlanChangesCard changes={state.plan.recentChanges} />
                </div>
              </>
            );
        }
      })()}
    </PageScaffold>
  );
}
