import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { ListPlanRequestsResponse } from "@futrob/api-contracts";
import {
  BuildingsIcon,
  UserCircleIcon,
  ReceiptIcon,
  ArrowUpRightIcon,
} from "@phosphor-icons/react";
import {
  applyStyles,
  Tabs,
  TabsContent,
  TabsCount,
  TabsList,
  TabsTrigger,
  PageHeaderTitle,
  TextLink,
  vis,
} from "@futrob/ui";
import { PlayerPlusAdmin } from "./player-plus-admin.tsx";
import { PlanRequestsList, type PlanAdminSearch } from "./plan-requests-list.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { AdminAccessDenied } from "@/shared/presentation/admin/superuser-gate.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { usePlanRequestsQuery } from "./billing-queries.ts";
import { PlanAdminSkeleton } from "./plan-admin-skeleton.tsx";
import { styles } from "./plan-admin.styles.ts";

type Navigation = {
  readonly search?: PlanAdminSearch;
  readonly onChange?: (next: PlanAdminSearch) => void;
};
type PlanRequests = ListPlanRequestsResponse["requests"];

export type PlanAdminState =
  | { readonly kind: "denied" }
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly retry: () => void }
  | {
      readonly kind: "ready";
      readonly requests: PlanRequests;
      /** A background refresh failed; the last queue stays on screen. */
      readonly refreshRetry?: () => void;
    };

/**
 * Superuser panel: the queue of plan requests and the manual plan assignment. The `/admin`
 * layout mounts it only for a superuser; `denied` covers access revoked since that check.
 */
export function PlanAdminRoute(navigation: Navigation) {
  const query = usePlanRequestsQuery();

  const state: PlanAdminState = (() => {
    const read = query.data;
    if (read?.outcome === "refused") {
      return read.status === 401
        ? { kind: "error", retry: () => void query.refetch() }
        : { kind: "denied" };
    }
    if (read) {
      return {
        kind: "ready",
        requests: read.value.requests,
        refreshRetry: query.isRefetchError ? () => void query.refetch() : undefined,
      };
    }
    if (query.isError) return { kind: "error", retry: () => void query.refetch() };
    return { kind: "loading" };
  })();

  return <PlanAdminPageView {...navigation} state={state} />;
}

export function PlanAdminPageView({
  state,
  search,
  onChange,
}: Navigation & { readonly state: PlanAdminState }) {
  const { t } = useI18n();
  const [local, setLocal] = useState<PlanAdminSearch>({});
  const filters = search ?? local;
  const update = onChange ?? setLocal;
  const pending = state.kind === "loading";
  const statusMessage = pending ? t("billing.admin.loading") : "";
  let body: ReactNode;
  switch (state.kind) {
    case "loading":
      body = <PlanAdminSkeleton />;
      break;
    case "denied":
      body = <AdminAccessDenied />;
      break;
    case "error":
      body = <RetryAlert message={t("billing.admin.error")} retry={state.retry} t={t} />;
      break;
    case "ready":
      body = (
        <>
          {state.refreshRetry && (
            <RetryAlert
              message={t("billing.admin.error")}
              retry={state.refreshRetry}
              t={t}
              variant="warning"
            />
          )}
          <Tabs
            variant="pills"
            value={filters.tab ?? "organizations"}
            onValueChange={(value) =>
              update({ ...filters, tab: value === "player-plus" ? "player-plus" : undefined })
            }
          >
            <TabsList moreLabel={t("common.more")} aria-label={t("pages.admin.billing.title")}>
              <TabsTrigger value="organizations">
                <BuildingsIcon aria-hidden size={16} />
                {t("shell.workspace.organizations")}
                <TabsCount>{state.requests.length}</TabsCount>
              </TabsTrigger>
              <TabsTrigger value="player-plus">
                <UserCircleIcon aria-hidden size={16} />
                {t("plus.title")}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="organizations" className={styles.tab}>
              <PlanRequestsList requests={state.requests} search={filters} onChange={update} />
            </TabsContent>
            <TabsContent value="player-plus" className={styles.tab}>
              <PlayerPlusAdmin />
            </TabsContent>
          </Tabs>
        </>
      );
      break;
    default: {
      const _exhaustive: never = state;
      body = _exhaustive;
    }
  }
  return (
    <main {...applyStyles(styles.root)}>
      <header {...applyStyles(styles.pageHeader)}>
        <PageHeaderTitle>{t("pages.admin.billing.title")}</PageHeaderTitle>
        {state.kind === "ready" && (
          <TextLink
            text="caption"
            className={styles.disputes}
            render={<Link to="/admin/billing/disputes" />}
          >
            <ReceiptIcon size={16} aria-hidden />
            {t("billing.disputes.title")}
            <ArrowUpRightIcon size={14} aria-hidden />
          </TextLink>
        )}
      </header>
      <span role="status" {...applyStyles(vis.srOnly)}>
        {statusMessage}
      </span>
      <div aria-busy={pending || undefined}>{body}</div>
    </main>
  );
}
