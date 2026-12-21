import { FutrobApiError } from "@futrob/sdk";
import { AdminAccessDenied } from "@/shared/presentation/admin/superuser-gate.tsx";
import { readKeepingRefusal } from "@/shared/presentation/query/stored-refusal.ts";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, PlusIcon } from "@phosphor-icons/react";
import { applyStyles, Button, Caption, PageHeaderTitle, Skeleton, TextLink } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { DisputeList } from "./dispute-list.tsx";
import { ManualEntry } from "./dispute-registration.tsx";
import { styles } from "./plan-admin.styles.ts";

export function DisputeCenter() {
  const { t } = useI18n();
  const [creating, setCreating] = useState(false);
  const [offset, setOffset] = useState(0);
  const query = useQuery({
    queryKey: queryKeys.billing.disputeList(offset),
    meta: { requiresFreshAccess: true },
    gcTime: 0,
    refetchInterval: 60000,
    retry: false,
    queryFn: ({ signal }) =>
      readKeepingRefusal(
        async () => {
          const result = await browserSdkClient().billing.dispute(
            { action: "list", offset },
            { signal },
          );
          if (result.kind !== "list") throw new Error("Expected register");
          return result;
        },
        (error) => (error instanceof FutrobApiError ? error.status : undefined),
      ),
  });
  const data = query.data?.outcome === "value" ? query.data.value : undefined;
  if (query.data?.outcome === "refused" && query.data.status === 403) {
    return (
      <main {...applyStyles(styles.root, styles.stack)}>
        <PageHeaderTitle>{t("billing.disputes.title")}</PageHeaderTitle>
        <AdminAccessDenied />
      </main>
    );
  }
  return (
    <main {...applyStyles(styles.root, styles.stack)}>
      <div>
        <TextLink text="caption" className={styles.disputes} render={<Link to="/admin/billing" />}>
          <ArrowLeftIcon size={16} aria-hidden />
          {t("pages.admin.billing.title")}
        </TextLink>
      </div>
      <header {...applyStyles(styles.footer)}>
        <PageHeaderTitle>{t("billing.disputes.title")}</PageHeaderTitle>
        {!creating && (
          <Button dense onClick={() => setCreating(true)}>
            <PlusIcon size={16} aria-hidden />
            {t("billing.disputes.register")}
          </Button>
        )}
      </header>
      {creating && <ManualEntry close={() => setCreating(false)} />}
      <div hidden={creating}>
        <div {...applyStyles(styles.stack)}>
          {(query.isError || query.data?.outcome === "refused") && (
            <RetryAlert
              t={t}
              message={t("billing.disputes.error")}
              retry={() => void query.refetch()}
            />
          )}
          {query.isPending && (
            <div role="status" {...applyStyles(styles.stack)}>
              <Caption>{t("billing.loading")}</Caption>
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} {...applyStyles(styles.toolsBone)} />
              ))}
            </div>
          )}
          {data && !query.isError && (
            <DisputeList key={offset} rows={data.cases} now={query.dataUpdatedAt} />
          )}
          {(offset > 0 || data?.more) && (
            <div {...applyStyles(styles.footer)}>
              <Button
                dense
                variant="outline"
                disabled={!offset}
                onClick={() => setOffset(offset - 50)}
              >
                {t("billing.disputes.prev")}
              </Button>
              <Caption>{offset / 50 + 1}</Caption>
              <Button
                dense
                variant="outline"
                disabled={!data?.more}
                onClick={() => setOffset(offset + 50)}
              >
                {t("billing.disputes.next")}
              </Button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
