import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { GetOrganizationPlanResponse, OrganizationPlan } from "@futrob/api-contracts";
import { BILLING_PERMISSION } from "@futrob/billing";
import { applyStyles, LoadingIndicator, Caption, PageHeaderTitle, TextLink } from "@futrob/ui";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { AccessDeniedState } from "@/shared/presentation/access-denied-state.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useLiveStatus } from "@/shared/presentation/live-status-region.tsx";
import { ArrowUpRightIcon } from "@phosphor-icons/react";
import { useCapabilities } from "@/shared/presentation/permissions/index.ts";
import { invalidateEffectiveAccessQueries } from "@/shared/presentation/query/invalidate-effective-access.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import {
  useCancelPlanRequestMutation,
  useOrganizationPlanQuery,
  usePublicPlansQuery,
  useRequestPlanMutation,
} from "./billing-queries.ts";
import {
  PlanChangesCard,
  PlanFeaturesCard,
  PlanSummaryCard,
  type PlanRequestControls,
  type PublicPlanCatalogState,
} from "./organization-plan-sections.tsx";
import { PaymentControls } from "./payment-controls.tsx";
import { OrganizationPlanSkeleton } from "./organization-plan-skeleton.tsx";
import { purchasablePlans } from "./organization-plan-model.ts";
import { styles } from "./organization-plan.styles.ts";

export type OrganizationPlanState =
  | { readonly kind: "loading" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "error"; readonly cause: "access" | "load"; readonly retry: () => void }
  | {
      readonly kind: "ready";
      readonly plan: GetOrganizationPlanResponse;
      readonly catalog?: PublicPlanCatalogState;
      readonly request?: PlanRequestControls;
      readonly showPayments?: boolean;
      /** A background refresh failed; the last plan stays on screen. */
      readonly refreshRetry?: () => void;
    };

const PLAN_CAPABILITIES = {
  read: BILLING_PERMISSION.read,
  request: BILLING_PERMISSION.plansRequest,
} as const;

async function fetchPublicPlanCatalog(): Promise<readonly OrganizationPlan[]> {
  const response = await browserSdkClient().billing.listPublicPlans();
  return response.plans;
}

export function OrganizationPlanRoute({
  organizationId,
  name,
}: {
  readonly organizationId: string;
  readonly name?: string;
}) {
  const queryClient = useQueryClient();
  const caps = useCapabilities({ organizationId }, PLAN_CAPABILITIES);
  const query = useOrganizationPlanQuery(organizationId, caps.read);
  const publicPlans = usePublicPlansQuery(fetchPublicPlanCatalog, caps.read);
  const requestPlan = useRequestPlanMutation(organizationId);
  const cancelRequest = useCancelPlanRequestMutation(organizationId);
  const request: PlanRequestControls = {
    canRequest: caps.request,
    busy: requestPlan.isPending || cancelRequest.isPending,
    failure: requestPlan.isError ? "request" : cancelRequest.isError ? "cancel" : null,
    onRequest: (planKey, callbacks) => {
      cancelRequest.reset();
      requestPlan.mutate({ planKey }, { onSuccess: () => callbacks?.onSuccess?.() });
    },
    onCancel: (callbacks) => {
      requestPlan.reset();
      cancelRequest.mutate(undefined, { onSuccess: () => callbacks?.onSuccess?.() });
    },
  };

  const catalog: PublicPlanCatalogState = (() => {
    if (publicPlans.data) return { kind: "ready", plans: publicPlans.data };
    if (publicPlans.isError) return { kind: "error", retry: () => void publicPlans.refetch() };
    return { kind: "loading" };
  })();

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
        catalog,
        showPayments: caps.request,
        request,
        refreshRetry: query.isRefetchError ? () => void query.refetch() : undefined,
      };
    }
    if (query.isError) return { kind: "error", cause: "load", retry: () => void query.refetch() };
    return { kind: "loading" };
  })();

  return (
    <OrganizationPlanPageView
      key={organizationId}
      name={name}
      organizationId={organizationId}
      state={state}
    />
  );
}

export function OrganizationPlanPageView({
  organizationId,
  name,
  state,
}: {
  readonly organizationId: string;
  readonly state: OrganizationPlanState;
  readonly name?: string;
}) {
  const { t } = useI18n();
  useLiveStatus(state.kind === "loading" ? t("billing.loading") : "");
  return (
    <main {...applyStyles(styles.page)}>
      <PageHeaderTitle>{t("pages.organization.plan.title")}</PageHeaderTitle>
      {name && state.kind !== "forbidden" ? <Caption as="p">{name}</Caption> : null}
      {state.kind === "loading" ? (
        <LoadingIndicator decorative label={t("billing.loading")} />
      ) : null}
      <div {...applyStyles(styles.grid)}>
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
            case "ready": {
              const summary = (manual: boolean) => (
                <PlanSummaryCard
                  plan={state.plan}
                  catalog={state.catalog}
                  request={state.request}
                  manual={manual}
                />
              );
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
                  {state.showPayments ? (
                    <PaymentControls
                      organizationId={organizationId}
                      manual={summary(true)}
                      comparison={summary(false)}
                      purchasable={purchasablePlans(state.plan)}
                    />
                  ) : (
                    summary(true)
                  )}
                  <PlanFeaturesCard plan={state.plan} />
                  <PlanChangesCard changes={state.plan.recentChanges} />
                  {state.plan.plan.key !== "free" ? (
                    <div {...applyStyles(styles.personal)}>
                      <Caption>{t("billing.plan.personal")}</Caption>
                      <TextLink
                        text="caption"
                        render={<Link to="/player/statistics" search={{ plus: "manage" }} />}
                      >
                        {t("plus.request")} <ArrowUpRightIcon size={14} aria-hidden />
                      </TextLink>
                    </div>
                  ) : null}
                </>
              );
            }
          }
        })()}
      </div>
    </main>
  );
}
