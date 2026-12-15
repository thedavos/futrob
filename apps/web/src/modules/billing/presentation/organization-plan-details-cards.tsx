import { Fragment, useId } from "react";
import { CheckCircleIcon, ClockIcon, MinusCircleIcon } from "@phosphor-icons/react";
import type { GetOrganizationPlanResponse, PlanChange } from "@futrob/api-contracts";
import {
  applyStyles,
  Badge,
  Body,
  Caption,
  Card,
  CardContent,
  CardHeader,
  Heading,
  SectionTitle,
  Separator,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  typography,
  vis,
} from "@futrob/ui";
import type { ParameterlessMessageKey as MessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./organization-plan.styles.ts";
import {
  formatPlanDate,
  isOrganizationPlanKey,
  PLAN_FORMAT_LABEL,
  planNameKey,
} from "./plan-copy.ts";

type Plan = GetOrganizationPlanResponse;

const CHANNEL_LABEL: ReadonlyMap<string, MessageKey> = new Map(
  Object.entries({
    web: "billing.channel.web",
    email: "billing.channel.email",
    announcements: "billing.channel.announcements",
  } as const satisfies Record<string, MessageKey>),
);

type FeatureStatus = "included" | "excluded" | "soon";

interface FeatureItem {
  readonly id: string;
  readonly status: FeatureStatus;
  readonly label: string;
}

function Feature({ status, label }: { readonly status: FeatureStatus; readonly label: string }) {
  const { t } = useI18n();
  const isIncluded = status === "included";
  const Icon = isIncluded ? CheckCircleIcon : status === "soon" ? ClockIcon : MinusCircleIcon;
  return (
    <li {...applyStyles(styles.feature)}>
      <Icon
        aria-hidden="true"
        weight="regular"
        {...applyStyles(styles.featureIcon, isIncluded ? styles.included : styles.excluded)}
      />
      <Body as="span" {...applyStyles(isIncluded ? null : styles.excludedText)}>
        {label}
        <span {...applyStyles(vis.srOnly)}>
          {" "}
          (
          {isIncluded
            ? t("billing.features.included")
            : status === "soon"
              ? t("pricing.comingSoon")
              : t("billing.features.notIncluded")}
          )
        </span>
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

  const items: readonly FeatureItem[] = [
    {
      id: "formats",
      status: "included",
      label: t("billing.features.formats", {
        formats: list(features.competitionFormats, PLAN_FORMAT_LABEL),
      }),
    },
    {
      id: "teamsPerCompetition",
      status: "included",
      label:
        limits.teamsPerCompetition === null
          ? t("billing.features.teamsUnlimited")
          : t("billing.features.teamsPerCompetition", { count: limits.teamsPerCompetition }),
    },
    {
      id: "automaticProviderSync",
      status: deliveredStatus(features.automaticProviderSync),
      label: t("billing.features.automaticProviderSync"),
    },
    {
      id: "performanceRanking",
      status: deliveredStatus(features.performanceRanking),
      label: t("billing.features.performanceRanking"),
    },
    {
      id: "notifications",
      status: "included",
      label: t("billing.features.notifications", {
        channels: list(activeChannels, CHANNEL_LABEL),
      }),
    },
    {
      id: "portalBranding",
      status: features.portalBranding === "futrob" ? "included" : "soon",
      label: t(`billing.features.portalBranding.${features.portalBranding}`),
    },
    {
      id: "premiumAnalytics",
      status: upcomingStatus(features.premiumAnalytics),
      label: t("billing.features.premiumAnalytics"),
    },
    {
      id: "organizerAnalytics",
      status: upcomingStatus(features.organizerAnalytics !== "none"),
      label: t(`billing.features.organizerAnalytics.${features.organizerAnalytics}`),
    },
  ];

  const groups: readonly {
    readonly key: FeatureStatus;
    readonly titleKey: MessageKey;
    readonly items: readonly FeatureItem[];
  }[] = (
    [
      {
        key: "included",
        titleKey: "billing.features.group.included",
        items: items.filter((item) => item.status === "included"),
      },
      {
        key: "excluded",
        titleKey: "billing.features.group.higher",
        items: items.filter((item) => item.status === "excluded"),
      },
      {
        key: "soon",
        titleKey: "billing.features.group.soon",
        items: items.filter((item) => item.status === "soon"),
      },
    ] as const
  ).filter((group) => group.items.length > 0);

  return (
    <Card aria-labelledby={headingId} {...applyStyles(styles.panel)}>
      <CardHeader className={styles.header}>
        <Heading className={typography.title} id={headingId}>
          {t("billing.features.title")}
        </Heading>
      </CardHeader>
      <CardContent className={styles.content}>
        <div {...applyStyles(styles.featureGroups)}>
          {groups.map((group, index) => (
            <Fragment key={group.key}>
              {index > 0 ? <Separator /> : null}
              <div {...applyStyles(styles.featureGroup)}>
                <div {...applyStyles(styles.featureGroupHeader)}>
                  <SectionTitle as="h3">{t(group.titleKey)}</SectionTitle>
                  {group.key === "soon" ? (
                    <Badge variant="neutral">{t("pricing.comingSoon")}</Badge>
                  ) : null}
                </div>
                <ul {...applyStyles(styles.featureList)}>
                  {group.items.map((item) => (
                    <Feature key={item.id} label={item.label} status={item.status} />
                  ))}
                </ul>
              </div>
            </Fragment>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export function PlanChangesCard({ changes }: { readonly changes: readonly PlanChange[] }) {
  const { t, locale } = useI18n();
  const headingId = useId();
  const isEmpty = changes.length === 0;
  const describe = (snapshot: PlanChange["after"]) =>
    t("billing.changes.assigned", {
      plan: isOrganizationPlanKey(snapshot.planKey)
        ? t(planNameKey(snapshot.planKey))
        : snapshot.planKey,
      status: t(`billing.changes.status.${snapshot.state.status}`),
    });
  return (
    <Card aria-labelledby={headingId} {...applyStyles(styles.panel, !isEmpty && styles.wide)}>
      <CardHeader className={isEmpty ? styles.compactHeader : styles.header}>
        <Heading className={typography.title} id={headingId}>
          {t("billing.changes.title")}
        </Heading>
      </CardHeader>
      <CardContent className={isEmpty ? styles.compactContent : styles.content}>
        {isEmpty ? (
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
