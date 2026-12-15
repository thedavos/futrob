"use client";

import { Link } from "@tanstack/react-router";
import { CheckCircleIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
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
  TextLink,
  typography,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { requestablePlans } from "./organization-plan-model.ts";
import type { PlanRequestControls } from "./organization-plan-sections.tsx";
import { formatPlanDate, planNameKey } from "./plan-copy.ts";
import { planPrice } from "./pricing-model.ts";

const styles = stylex.create({
  dialog: {
    maxWidth: { default: "none", [media.md]: "54rem" },
  },
  body: {
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.md]: "repeat(3, minmax(0, 1fr))",
    },
    gap: "1rem",
    alignItems: "stretch",
  },
  planColumn: {
    display: "flex",
    flexDirection: "column",
    gap: "0.875rem",
    padding: "1rem",
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    backgroundColor: colors.surface,
    minWidth: 0,
  },
  currentColumn: {
    borderColor: colors.primary,
  },
  columnHeader: {
    display: "flex",
    flexDirection: "column",
    gap: "0.375rem",
  },
  titleRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
  },
  priceRow: {
    display: "flex",
    alignItems: "baseline",
    gap: "0.375rem",
    fontVariantNumeric: "tabular-nums",
  },
  priceAmount: {
    fontSize: "var(--text-2xl)",
    lineHeight: "var(--leading-tight)",
    fontWeight: 700,
    color: colors.foreground,
  },
  highlights: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    gap: "0.375rem",
  },
  highlightItem: {
    display: "flex",
    alignItems: "flex-start",
    gap: "0.375rem",
  },
  highlightIcon: {
    width: "1rem",
    height: "1rem",
    flexShrink: 0,
    marginTop: "0.125rem",
    color: colors.primary,
  },
  columnFooter: {
    marginTop: "auto",
    paddingTop: "0.25rem",
  },
  fullWidthAction: {
    width: "100%",
  },
  fallbackActions: {
    display: "flex",
    flexWrap: "wrap",
    gap: "0.75rem",
  },
  footer: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    width: "100%",
  },
  footerLinks: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.75rem",
  },
});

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
  catalog,
  request,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly plan: GetOrganizationPlanResponse;
  readonly catalog?: readonly OrganizationPlan[] | null;
  readonly request?: PlanRequestControls;
}) {
  const { locale, t } = useI18n();
  const numberFormat = getNumberFormat(locale);
  const options = requestablePlans(plan.plan.key);
  const pending = plan.pendingRequest;
  const orderedPlans = catalog
    ? PLAN_ORDER.map((key) => catalog.find((entry) => entry.key === key)).filter(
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

            {orderedPlans.length > 0 ? (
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
            ) : (
              <>
                <Body tone="muted">{t("billing.compare.catalogUnavailable")}</Body>
                {!pending && request?.canRequest && options.length > 0 ? (
                  <div {...applyStyles(styles.fallbackActions)}>
                    {options.map((planKey, index) => (
                      <Button
                        disabled={request.busy}
                        key={planKey}
                        onClick={() =>
                          request.onRequest(planKey, {
                            onSuccess: () => onOpenChange(false),
                          })
                        }
                        type="button"
                        variant={index === 0 ? "default" : "outline"}
                      >
                        {t("billing.request.action", { plan: t(planNameKey(planKey)) })}
                      </Button>
                    ))}
                  </div>
                ) : null}
              </>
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
