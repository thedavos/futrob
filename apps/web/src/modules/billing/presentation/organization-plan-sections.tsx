import { useId, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { WarningIcon } from "@phosphor-icons/react";
import type { GetOrganizationPlanResponse, RequestablePlanKey } from "@futrob/api-contracts";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Badge,
  Body,
  Button,
  Caption,
  Card,
  CardContent,
  CardHeader,
  Heading,
  Progress,
  ProgressIndicator,
  ProgressTrack,
  TextLink,
  typography,
} from "@futrob/ui";
import type { ParameterlessMessageKey as MessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  PlanCompareDialog,
  type PublicPlanCatalogState,
} from "./organization-plan-compare-dialog.tsx";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import {
  planStatus,
  requestablePlans,
  usageRows,
  type UsageRow,
} from "./organization-plan-model.ts";
import { styles } from "./organization-plan.styles.ts";
import { formatPlanDate, planNameKey } from "./plan-copy.ts";

export { PlanChangesCard, PlanFeaturesCard } from "./organization-plan-details-cards.tsx";
export type { PublicPlanCatalogState } from "./organization-plan-compare-dialog.tsx";

type Plan = GetOrganizationPlanResponse;

const USAGE_LABEL = {
  activeCompetitions: "billing.usage.activeCompetitions",
  staffMembers: "billing.usage.staffMembers",
  providerSyncJobs: "billing.usage.providerSyncJobs",
} as const satisfies Record<UsageRow["id"], MessageKey>;

const USAGE_REACHED = {
  activeCompetitions: "billing.usage.reached.activeCompetitions",
  staffMembers: "billing.usage.reached.staffMembers",
  providerSyncJobs: "billing.usage.reached.providerSyncJobs",
} as const satisfies Record<UsageRow["id"], MessageKey>;

export interface PlanRequestCallbacks {
  readonly onSuccess?: () => void;
}

/** What the plan card needs to start or withdraw a manual plan request. */
export interface PlanRequestControls {
  /** The organizer bundle carries the capability; staff only read. */
  readonly canRequest: boolean;
  readonly busy: boolean;
  /** The last write that failed, so the card says which one. */
  readonly failure: "request" | "cancel" | null;
  readonly onRequest: (planKey: RequestablePlanKey, callbacks?: PlanRequestCallbacks) => void;
  readonly onCancel: (callbacks?: PlanRequestCallbacks) => void;
}

export function PlanSummaryCard({
  plan,
  catalog,
  request,
  payments,
}: {
  readonly payments?: (manual: ReactNode, comparison: ReactNode) => ReactNode;
  readonly plan: Plan;
  readonly catalog?: PublicPlanCatalogState;
  readonly request?: PlanRequestControls;
}) {
  const { t, locale } = useI18n();
  const headingId = useId();
  const [compareOpen, setCompareOpen] = useState(false);
  const status = planStatus(plan);
  const options = requestablePlans(plan.plan.key);
  const pending = plan.pendingRequest;
  const statusText = (() => {
    switch (status.kind) {
      case "default":
        return t("billing.plan.status.default");
      case "active":
        return t("billing.plan.status.active");
      case "trialing":
        return t("billing.plan.status.trialing", { date: formatPlanDate(status.until, locale) });
      case "past_due":
        return t("billing.plan.status.past_due");
      case "lapsed":
        return t("billing.plan.status.lapsed", { plan: t(planNameKey(status.planKey)) });
    }
  })();

  const actions = (allowManual: boolean) => (
    <>
      <div {...applyStyles(styles.actions)}>
        {pending && request?.canRequest ? (
          <Button
            disabled={request.busy}
            onClick={() => request.onCancel()}
            type="button"
            variant="outline"
          >
            {t("billing.request.cancel")}
          </Button>
        ) : null}
        {allowManual && !pending && options.length > 0 && request?.canRequest ? (
          <Button disabled={request.busy} onClick={() => setCompareOpen(true)} type="button">
            {t("billing.compare.open")}
          </Button>
        ) : (
          <Button onClick={() => setCompareOpen(true)} type="button" variant="outline">
            {t("billing.compare.viewPlans")}
          </Button>
        )}
      </div>
      {!request?.canRequest && (pending || options.length > 0) ? (
        <Caption>{t("billing.request.staffOnly")}</Caption>
      ) : null}
      {!allowManual ? null : options.length === 0 ? (
        <Caption>
          {t("billing.plan.topPlan")}{" "}
          <TextLink render={<Link to="/pricing" />}>{t("billing.plan.compare")}</TextLink>
        </Caption>
      ) : (
        <Caption>
          {t("billing.request.hint")}{" "}
          <TextLink render={<Link to="/pricing" />}>{t("billing.plan.compare")}</TextLink>
        </Caption>
      )}
      <PlanCompareDialog
        catalog={catalog}
        onOpenChange={setCompareOpen}
        open={compareOpen}
        plan={plan}
        request={allowManual ? request : undefined}
      />
    </>
  );
  return (
    <Card aria-labelledby={headingId} {...applyStyles(styles.panel)}>
      <CardHeader className={styles.header}>
        <Heading className={typography.title} id={headingId}>
          {t("billing.plan.current")}
        </Heading>
      </CardHeader>
      <CardContent className={styles.content}>
        <div {...applyStyles(styles.planLine)}>
          <span {...applyStyles(styles.planName)}>{t(planNameKey(plan.plan.key))}</span>
          <StatusBadge domain="plan" label={statusText} status={status.kind} />
        </div>
        {/* An open request stays visible and withdrawable whatever the plan; only starting a new one needs a higher plan to ask for. */}
        {pending ? (
          <Alert variant="info">
            <AlertDescription>
              {t("billing.request.pending", {
                plan: t(planNameKey(pending.planKey)),
                date: formatPlanDate(pending.requestedAt, locale),
                current: t(planNameKey(plan.plan.key)),
              })}
            </AlertDescription>
          </Alert>
        ) : null}
        {request?.failure ? (
          <Alert variant="destructive">
            <AlertDescription>
              {t(
                request.failure === "request"
                  ? "billing.request.error"
                  : "billing.request.cancelError",
              )}
            </AlertDescription>
          </Alert>
        ) : null}
        {payments
          ? payments(pending ? null : actions(true), pending ? null : actions(false))
          : null}
        {!payments || pending ? actions(true) : null}
      </CardContent>
    </Card>
  );
}

export function PlanUsageCard({ plan }: { readonly plan: Plan }) {
  const { t, locale } = useI18n();
  const headingId = useId();
  const rows = usageRows(plan);
  const sync = plan.quotas.find((quota) => quota.quota === "provider_sync_jobs");
  return (
    <Card aria-labelledby={headingId} {...applyStyles(styles.panel)}>
      <CardHeader className={styles.header}>
        <Heading className={typography.title} id={headingId}>
          {t("billing.usage.title")}
        </Heading>
        <Caption>{t("billing.usage.description")}</Caption>
      </CardHeader>
      <CardContent className={styles.content}>
        <ul {...applyStyles(styles.usageList)}>
          {rows.map((row) => {
            const tone =
              row.level === "reached" ? "danger" : row.level === "near" ? "warning" : "default";
            return (
              <li key={row.id} {...applyStyles(styles.usageItem)}>
                <div {...applyStyles(styles.usageLine)}>
                  <Body as="span">{t(USAGE_LABEL[row.id])}</Body>
                  <span {...applyStyles(styles.usageValueGroup)}>
                    {row.level === "near" && row.remaining !== null ? (
                      <Badge variant="warning">
                        <WarningIcon
                          aria-hidden="true"
                          weight="regular"
                          {...applyStyles(styles.nearBadgeIcon)}
                        />
                        {t("billing.usage.remaining", { count: row.remaining })}
                      </Badge>
                    ) : null}
                    <Body as="span" {...applyStyles(styles.usageValue)}>
                      {row.limit === null
                        ? t("billing.usage.unlimited", { used: row.used })
                        : t("billing.usage.value", { used: row.used, limit: row.limit })}
                    </Body>
                  </span>
                </div>
                {row.percent === null ? null : (
                  <Progress aria-label={t(USAGE_LABEL[row.id])} value={row.percent}>
                    <ProgressTrack>
                      <ProgressIndicator tone={tone} />
                    </ProgressTrack>
                  </Progress>
                )}
                {row.id === "providerSyncJobs" && sync ? (
                  <Caption>
                    {t("billing.usage.resets", { date: formatPlanDate(sync.resetsAt, locale) })}
                    {sync.fairUse ? ` · ${t("billing.usage.fairUse")}` : null}
                  </Caption>
                ) : null}
                {row.level === "reached" ? (
                  <Alert variant="warning">
                    <AlertDescription>{t(USAGE_REACHED[row.id])}</AlertDescription>
                  </Alert>
                ) : null}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
