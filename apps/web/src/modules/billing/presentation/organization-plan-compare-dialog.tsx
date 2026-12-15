"use client";

import { Link } from "@tanstack/react-router";
import { CheckCircleIcon } from "@phosphor-icons/react";
import type {
  GetOrganizationPlanResponse,
  OrganizationPlan,
  OrganizationPlanKey,
  RequestablePlanKey,
} from "@futrob/api-contracts";
import {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogClose,
  AdaptiveDialogContent,
  AdaptiveDialogDescription,
  AdaptiveDialogFooter,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  Alert,
  AlertDescription,
  applyStyles,
  Badge,
  Body,
  Button,
  Caption,
  Heading,
  MetaItem,
  MetaList,
  MetaTerm,
  MetaValue,
  Separator,
  Skeleton,
  TextLink,
  typography,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { styles } from "./organization-plan-compare-dialog.styles.ts";
import { requestablePlans } from "./organization-plan-model.ts";
import type { PlanRequestControls } from "./organization-plan-sections.tsx";
import { formatPlanDate, planNameKey } from "./plan-copy.ts";
import { planPrice } from "./pricing-model.ts";

export type PublicPlanCatalogState =
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly retry: () => void }
  | { readonly kind: "ready"; readonly plans: readonly OrganizationPlan[] };

const PLAN_ORDER: readonly OrganizationPlanKey[] = ["free", "pro", "league"];

function formatQuotaLimit(
  value: number | null,
  numberFormat: Intl.NumberFormat,
  t: Translator,
): string {
  return value === null ? t("billing.compare.unlimited") : numberFormat.format(value);
}

function formatSyncQuota(
  plan: OrganizationPlan,
  numberFormat: Intl.NumberFormat,
  t: Translator,
): string {
  const sync = plan.entitlements.quotas.provider_sync_jobs;
  if (sync.amount === null) return t("billing.usage.fairUse");
  const formatted = numberFormat.format(sync.amount);
  return sync.fairUse ? `${formatted} · ${t("billing.usage.fairUse")}` : formatted;
}

function isRequestable(
  key: OrganizationPlanKey,
  options: readonly RequestablePlanKey[],
): key is RequestablePlanKey {
  return options.some((option) => option === key);
}

export function PlanCompareDialog({
  open,
  onOpenChange,
  plan,
  catalog = { kind: "loading" },
  request,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly plan: GetOrganizationPlanResponse;
  readonly catalog?: PublicPlanCatalogState;
  readonly request?: PlanRequestControls;
}) {
  const { locale, t } = useI18n();
  const numberFormat = getNumberFormat(locale);
  const options = requestablePlans(plan.plan.key);
  const pending = plan.pendingRequest;
  const orderedPlans =
    catalog.kind === "ready"
      ? PLAN_ORDER.map((key) => catalog.plans.find((entry) => entry.key === key)).filter(
          (entry): entry is OrganizationPlan => entry !== undefined,
        )
      : [];

  return (
    <AdaptiveDialog onOpenChange={onOpenChange} open={open}>
      <AdaptiveDialogContent className={styles.dialog} closeLabel={t("billing.compare.close")}>
        <AdaptiveDialogHeader>
          <AdaptiveDialogTitle>{t("billing.compare.title")}</AdaptiveDialogTitle>
          <AdaptiveDialogDescription>{t("billing.compare.description")}</AdaptiveDialogDescription>
        </AdaptiveDialogHeader>

        <AdaptiveDialogBody>
          <div {...applyStyles(styles.body)}>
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

            {catalog.kind === "loading" ? (
              <div {...applyStyles(styles.body)}>
                <Body role="status" tone="muted">
                  {t("billing.compare.loading")}
                </Body>
                <div aria-busy="true" aria-hidden="true" {...applyStyles(styles.grid)}>
                  {PLAN_ORDER.map((planKey) => (
                    <div key={planKey} {...applyStyles(styles.planColumn)}>
                      <Skeleton className={styles.skeletonTitle} />
                      <Skeleton className={styles.skeletonPrice} />
                      <Separator />
                      <Skeleton className={styles.skeletonRow} />
                      <Skeleton className={styles.skeletonRow} />
                      <Skeleton className={styles.skeletonRow} />
                      <div {...applyStyles(styles.columnFooter)}>
                        <Skeleton className={styles.skeletonAction} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : catalog.kind === "error" || orderedPlans.length === 0 ? (
              <RetryAlert
                message={t("billing.compare.catalogUnavailable")}
                retry={catalog.kind === "error" ? catalog.retry : () => onOpenChange(false)}
                t={t}
              />
            ) : (
              <div {...applyStyles(styles.grid)}>
                {orderedPlans.map((item) => {
                  const isCurrent = item.key === plan.plan.key;
                  const isPendingTarget = pending?.planKey === item.key;
                  const requestableKey: RequestablePlanKey | null =
                    !pending && Boolean(request?.canRequest) && isRequestable(item.key, options)
                      ? item.key
                      : null;
                  const { limits, features } = item.entitlements;

                  return (
                    <section
                      aria-label={t(planNameKey(item.key))}
                      key={item.key}
                      {...applyStyles(styles.planColumn, isCurrent && styles.currentColumn)}
                    >
                      <div {...applyStyles(styles.columnHeader)}>
                        <div {...applyStyles(styles.titleRow)}>
                          <Heading as="h3" className={typography.title}>
                            {t(planNameKey(item.key))}
                          </Heading>
                          {isCurrent ? (
                            <Badge variant="primary">{t("billing.compare.currentBadge")}</Badge>
                          ) : isPendingTarget ? (
                            <Badge variant="info">{t("billing.compare.pendingBadge")}</Badge>
                          ) : null}
                        </div>
                        <div {...applyStyles(styles.priceRow)}>
                          <span {...applyStyles(styles.priceAmount)}>{planPrice(item)}</span>
                          <Caption as="span">{t("billing.compare.perMonth")}</Caption>
                        </div>
                      </div>

                      <Separator />

                      <MetaList columns={1}>
                        <MetaItem>
                          <MetaTerm>{t("billing.compare.quota.competitions")}</MetaTerm>
                          <MetaValue>
                            {formatQuotaLimit(limits.activeCompetitions, numberFormat, t)}
                          </MetaValue>
                        </MetaItem>
                        <MetaItem>
                          <MetaTerm>{t("billing.compare.quota.teams")}</MetaTerm>
                          <MetaValue>
                            {formatQuotaLimit(limits.teamsPerCompetition, numberFormat, t)}
                          </MetaValue>
                        </MetaItem>
                        <MetaItem>
                          <MetaTerm>{t("billing.compare.quota.staff")}</MetaTerm>
                          <MetaValue>
                            {formatQuotaLimit(limits.staffMembers, numberFormat, t)}
                          </MetaValue>
                        </MetaItem>
                        <MetaItem>
                          <MetaTerm>{t("billing.compare.quota.syncs")}</MetaTerm>
                          <MetaValue>{formatSyncQuota(item, numberFormat, t)}</MetaValue>
                        </MetaItem>
                      </MetaList>

                      <ul {...applyStyles(styles.highlights)}>
                        {features.automaticProviderSync ? (
                          <li {...applyStyles(styles.highlightItem)}>
                            <CheckCircleIcon
                              aria-hidden="true"
                              weight="regular"
                              {...applyStyles(styles.highlightIcon)}
                            />
                            <Caption as="span" tone="default">
                              {t("billing.features.automaticProviderSync")}
                            </Caption>
                          </li>
                        ) : null}
                        {features.performanceRanking ? (
                          <li {...applyStyles(styles.highlightItem)}>
                            <CheckCircleIcon
                              aria-hidden="true"
                              weight="regular"
                              {...applyStyles(styles.highlightIcon)}
                            />
                            <Caption as="span" tone="default">
                              {t("billing.features.performanceRanking")}
                            </Caption>
                          </li>
                        ) : null}
                      </ul>

                      {requestableKey ? (
                        <div {...applyStyles(styles.columnFooter)}>
                          <Button
                            className={styles.fullWidthAction}
                            disabled={request?.busy}
                            onClick={() =>
                              request?.onRequest(requestableKey, {
                                onSuccess: () => onOpenChange(false),
                              })
                            }
                            type="button"
                            variant={requestableKey === options[0] ? "default" : "outline"}
                          >
                            {t("billing.request.action", { plan: t(planNameKey(requestableKey)) })}
                          </Button>
                        </div>
                      ) : null}
                    </section>
                  );
                })}
              </div>
            )}

            <Caption>{t("billing.compare.referenceNote")}</Caption>
          </div>
        </AdaptiveDialogBody>

        <AdaptiveDialogFooter>
          <div {...applyStyles(styles.footer)}>
            <div {...applyStyles(styles.footerLinks)}>
              <TextLink render={<Link to="/pricing" />} text="caption">
                {t("billing.compare.fullPricing")}
              </TextLink>
              {pending && request?.canRequest ? (
                <Button
                  disabled={request.busy}
                  onClick={() => request.onCancel({ onSuccess: () => onOpenChange(false) })}
                  type="button"
                  variant="outline"
                >
                  {t("billing.request.cancel")}
                </Button>
              ) : null}
            </div>
            <AdaptiveDialogClose render={<Button type="button" variant="outline" />}>
              {t("billing.compare.close")}
            </AdaptiveDialogClose>
          </div>
        </AdaptiveDialogFooter>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}
