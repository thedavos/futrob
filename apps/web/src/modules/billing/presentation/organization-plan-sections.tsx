import { useId, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircleIcon, ClockIcon, MinusCircleIcon } from "@phosphor-icons/react";
import type {
  GetOrganizationPlanResponse,
  PlanChange,
  RequestablePlanKey,
} from "@futrob/api-contracts";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TextLink,
  typography,
  vis,
} from "@futrob/ui";
import type { ParameterlessMessageKey as MessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  planStatus,
  requestablePlans,
  usageRows,
  type UsageRow,
} from "./organization-plan-model.ts";
import { styles } from "./organization-plan.styles.ts";
import {
  formatPlanDate,
  isOrganizationPlanKey,
  PLAN_FORMAT_LABEL,
  planNameKey,
} from "./plan-copy.ts";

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

const CHANNEL_LABEL: ReadonlyMap<string, MessageKey> = new Map(
  Object.entries({
    web: "billing.channel.web",
    email: "billing.channel.email",
    announcements: "billing.channel.announcements",
  } as const satisfies Record<string, MessageKey>),
);

/** What the plan card needs to start or withdraw a manual plan request. */
export interface PlanRequestControls {
  /** The organizer bundle carries the capability; staff only read. */
  readonly canRequest: boolean;
  readonly busy: boolean;
  /** The last write that failed, so the card says which one. */
  readonly failure: "request" | "cancel" | null;
  readonly onRequest: (planKey: RequestablePlanKey) => void;
  readonly onCancel: () => void;
}

export function PlanSummaryCard({
  plan,
  request,
  payments,
}: {
  payments?: (manual: ReactNode) => ReactNode;
  readonly plan: Plan;
  readonly request?: PlanRequestControls;
}) {
  const { t, locale } = useI18n();
  const headingId = useId();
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
  const manual = (
    <>
      {pending || options.length > 0 ? (
        request?.canRequest ? (
          <div {...applyStyles(styles.actions)}>
            {pending ? (
              <Button
                disabled={request.busy}
                onClick={request.onCancel}
                type="button"
                variant="outline"
              >
                {t("billing.request.cancel")}
              </Button>
            ) : (
              options.map((planKey, index) => (
                <Button
                  disabled={request.busy}
                  key={planKey}
                  onClick={() => request.onRequest(planKey)}
                  type="button"
                  variant={index === 0 ? "default" : "outline"}
                >
                  {t("billing.request.action", { plan: t(planNameKey(planKey)) })}
                </Button>
              ))
            )}
          </div>
        ) : (
          <Caption>{t("billing.request.staffOnly")}</Caption>
        )
      ) : null}
      {options.length === 0 ? (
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
          <Badge variant={status.kind === "past_due" ? "warning" : "neutral"}>{statusText}</Badge>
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
        {payments ? payments(pending ? null : manual) : null}
        {!payments || pending ? manual : null}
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
          {rows.map((row) => (
            <li key={row.id} {...applyStyles(styles.usageItem)}>
              <div {...applyStyles(styles.usageLine)}>
                <Body as="span">{t(USAGE_LABEL[row.id])}</Body>
                <Body as="span" {...applyStyles(styles.usageValue)}>
                  {row.limit === null
                    ? t("billing.usage.unlimited", { used: row.used })
                    : t("billing.usage.value", { used: row.used, limit: row.limit })}
                </Body>
              </div>
              {row.percent === null ? null : (
                <Progress aria-label={t(USAGE_LABEL[row.id])} value={row.percent}>
                  <ProgressTrack>
                    <ProgressIndicator />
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
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

type FeatureStatus = "included" | "excluded" | "soon";

function Feature({ status, label }: { readonly status: FeatureStatus; readonly label: string }) {
  const { t } = useI18n();
  const isIncluded = status === "included";
  const Icon = isIncluded ? CheckCircleIcon : status === "soon" ? ClockIcon : MinusCircleIcon;
  return (
    <li {...applyStyles(styles.feature)}>
      <Icon
        aria-hidden
        weight={isIncluded ? "fill" : "regular"}
        {...applyStyles(styles.featureIcon, isIncluded ? styles.included : styles.excluded)}
      />
      <Body as="span" {...applyStyles(isIncluded ? null : styles.excludedText)}>
        {label}
        {status === "soon" ? (
          <>
            {" "}
            <Badge variant="neutral">{t("pricing.comingSoon")}</Badge>
          </>
        ) : (
          <span {...applyStyles(vis.srOnly)}>
            {" "}
            ({isIncluded ? t("billing.features.included") : t("billing.features.notIncluded")})
          </span>
        )}
      </Body>
    </li>
  );
}

function deliveredStatus(granted: boolean): FeatureStatus {
  return granted ? "included" : "excluded";
}

function upcomingStatus(granted: boolean): FeatureStatus {
  return granted ? "soon" : "excluded";
}

export function PlanFeaturesCard({ plan }: { readonly plan: Plan }) {
  const { t } = useI18n();
  const headingId = useId();
  const { features, limits } = plan.plan.entitlements;
  const list = (values: readonly string[], labels: ReadonlyMap<string, MessageKey>) =>
    values
      .map((value) => {
        const key = labels.get(value);
        return key ? t(key) : value;
      })
      .join(", ");
  // Announcements (`notificationChannels: "announcements"`) are deferred to v1.1.
  const activeChannels = features.notificationChannels.filter(
    (channel) => channel !== "announcements",
  );
  return (
    <Card aria-labelledby={headingId} {...applyStyles(styles.panel)}>
      <CardHeader className={styles.header}>
        <Heading className={typography.title} id={headingId}>
          {t("billing.features.title")}
        </Heading>
      </CardHeader>
      <CardContent className={styles.content}>
        <ul {...applyStyles(styles.featureList)}>
          <Feature
            status="included"
            label={t("billing.features.formats", {
              formats: list(features.competitionFormats, PLAN_FORMAT_LABEL),
            })}
          />
          <Feature
            status="included"
            label={
              limits.teamsPerCompetition === null
                ? t("billing.features.teamsUnlimited")
                : t("billing.features.teamsPerCompetition", { count: limits.teamsPerCompetition })
            }
          />
          <Feature
            status={deliveredStatus(features.automaticProviderSync)}
            label={t("billing.features.automaticProviderSync")}
          />
          <Feature
            status={deliveredStatus(features.performanceRanking)}
            label={t("billing.features.performanceRanking")}
          />
          <Feature
            status={upcomingStatus(features.premiumAnalytics)}
            label={t("billing.features.premiumAnalytics")}
          />
          <Feature
            status={upcomingStatus(features.organizerAnalytics !== "none")}
            label={t(`billing.features.organizerAnalytics.${features.organizerAnalytics}`)}
          />
          <Feature
            status={features.portalBranding === "futrob" ? "included" : "soon"}
            label={t(`billing.features.portalBranding.${features.portalBranding}`)}
          />
          <Feature
            status="included"
            label={t("billing.features.notifications", {
              channels: list(activeChannels, CHANNEL_LABEL),
            })}
          />
        </ul>
      </CardContent>
    </Card>
  );
}

export function PlanChangesCard({ changes }: { readonly changes: readonly PlanChange[] }) {
  const { t, locale } = useI18n();
  const headingId = useId();
  const describe = (snapshot: PlanChange["after"]) =>
    t("billing.changes.assigned", {
      plan: isOrganizationPlanKey(snapshot.planKey)
        ? t(planNameKey(snapshot.planKey))
        : snapshot.planKey,
      status: t(`billing.changes.status.${snapshot.state.status}`),
    });
  return (
    <Card aria-labelledby={headingId} {...applyStyles(styles.panel, styles.wide)}>
      <CardHeader className={styles.header}>
        <Heading className={typography.title} id={headingId}>
          {t("billing.changes.title")}
        </Heading>
      </CardHeader>
      <CardContent className={styles.content}>
        {changes.length === 0 ? (
          <Caption {...applyStyles(styles.muted)}>{t("billing.changes.empty")}</Caption>
        ) : (
          <Table containerLabelledBy={headingId} dense>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t("billing.changes.change")}</TableHead>
                <TableHead scope="col">{t("billing.changes.reason")}</TableHead>
                <TableHead scope="col">{t("billing.changes.date")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {changes.map((change) => (
                <TableRow key={change.id}>
                  <TableCell>
                    {change.before
                      ? t("billing.changes.from", {
                          before: describe(change.before),
                          after: describe(change.after),
                        })
                      : describe(change.after)}
                  </TableCell>
                  <TableCell>{change.reason}</TableCell>
                  <TableCell>{formatPlanDate(change.occurredAt, locale)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
