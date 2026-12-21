import { useId, useState } from "react";
import {
  ArrowRightIcon,
  CrownSimpleIcon,
  ShieldCheckIcon,
  ShieldStarIcon,
} from "@phosphor-icons/react";
import type { GetOrganizationPlanResponse, RequestablePlanKey } from "@futrob/api-contracts";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  Caption,
  Card,
  Heading,
  typography,
} from "@futrob/ui";
import { ShellPitch } from "@/shared/presentation/shell/shell-pitch.tsx";
import { PlanUsage } from "./organization-plan-usage.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  PlanCompareDialog,
  type PublicPlanCatalogState,
} from "./organization-plan-compare-dialog.tsx";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { planStatus, requestablePlans } from "./organization-plan-model.ts";
import { styles } from "./organization-plan.styles.ts";
import { formatPlanDate, planNameKey } from "./plan-copy.ts";

export { PlanChangesCard, PlanFeaturesCard } from "./organization-plan-details-cards.tsx";
export type { PublicPlanCatalogState } from "./organization-plan-compare-dialog.tsx";

type Plan = GetOrganizationPlanResponse;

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
  manual,
}: {
  readonly manual: boolean;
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

  const Icon = { free: ShieldCheckIcon, pro: ShieldStarIcon, league: CrownSimpleIcon }[
    plan.plan.key
  ];
  const canAsk = manual && !pending && options.length > 0 && request?.canRequest;
  return (
    <div {...applyStyles(styles.summary)}>
      <Card aria-labelledby={headingId} {...applyStyles(styles.band)}>
        <div {...applyStyles(styles.header)}>
          <ShellPitch {...applyStyles(styles.pitch)} />
          <Icon aria-hidden size={42} {...applyStyles(styles.included)} />
          <div {...applyStyles(styles.identity)}>
            <Heading className={[typography.caption, styles.muted]} id={headingId}>
              {t("billing.plan.current")}
            </Heading>
            <div {...applyStyles(styles.planLine)}>
              <span {...applyStyles(typography.heading)}>{t(planNameKey(plan.plan.key))}</span>
              <StatusBadge domain="plan" label={statusText} status={status.kind} />
            </div>
          </div>
          <Button
            type="button"
            dense
            className={styles.compare}
            variant={canAsk ? "default" : "outline"}
            disabled={canAsk && request.busy}
            onClick={() => setCompareOpen(true)}
          >
            {t(canAsk ? "billing.compare.open" : "billing.compare.viewPlans")}
            <ArrowRightIcon size={16} aria-hidden />
          </Button>
        </div>
        <PlanUsage plan={plan} catalog={catalog} />
      </Card>
      {pending ? (
        <div {...applyStyles(styles.pending)}>
          <Alert variant="info">
            <AlertDescription>
              {t("billing.request.pending", {
                plan: t(planNameKey(pending.planKey)),
                date: formatPlanDate(pending.requestedAt, locale),
                current: t(planNameKey(plan.plan.key)),
              })}
            </AlertDescription>
          </Alert>
          {request?.canRequest ? (
            <Button
              dense
              disabled={request.busy}
              onClick={() => request.onCancel()}
              type="button"
              variant="outline"
            >
              {t("billing.request.cancel")}
            </Button>
          ) : null}
        </div>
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
      {!request?.canRequest && (pending || options.length > 0) ? (
        <Caption>{t("billing.request.staffOnly")}</Caption>
      ) : null}
      {manual && options.length === 0 ? <Caption>{t("billing.plan.topPlan")}</Caption> : null}
      <PlanCompareDialog
        catalog={catalog}
        onOpenChange={setCompareOpen}
        open={compareOpen}
        plan={plan}
        request={manual || pending ? request : undefined}
      />
    </div>
  );
}
