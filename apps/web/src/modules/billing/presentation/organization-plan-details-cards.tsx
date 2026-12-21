import * as stylex from "@stylexjs/stylex";
import { useId } from "react";
import {
  CaretRightIcon,
  CaretDownIcon,
  CheckCircleIcon,
  ClockIcon,
  MinusCircleIcon,
} from "@phosphor-icons/react";
import type { GetOrganizationPlanResponse, PlanChange } from "@futrob/api-contracts";
import {
  applyStyles,
  Body,
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogContent,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  AdaptiveDialogTrigger,
  Caption,
  Heading,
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

function PlanFormats({
  formats,
  title,
}: {
  readonly formats: readonly string[];
  readonly title: string;
}) {
  const { t } = useI18n();
  return (
    <li {...applyStyles(styles.feature)}>
      <CheckCircleIcon aria-hidden {...applyStyles(styles.featureIcon, styles.included)} />
      <AdaptiveDialog>
        <AdaptiveDialogTrigger {...applyStyles(typography.body, styles.formatButton)}>
          {title}
          <CaretRightIcon aria-hidden size={14} />
        </AdaptiveDialogTrigger>
        <AdaptiveDialogContent closeLabel={t("billing.compare.close")}>
          <AdaptiveDialogHeader>
            <AdaptiveDialogTitle>{title}</AdaptiveDialogTitle>
          </AdaptiveDialogHeader>
          <AdaptiveDialogBody>
            <ul {...applyStyles(styles.formats)}>
              {formats.map((format) => {
                const key = PLAN_FORMAT_LABEL.get(format);
                return <Feature key={format} status="included" label={key ? t(key) : format} />;
              })}
            </ul>
          </AdaptiveDialogBody>
        </AdaptiveDialogContent>
      </AdaptiveDialog>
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
      label: t("billing.features.formatCount", { count: features.competitionFormats.length }),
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
    <section aria-labelledby={headingId} {...applyStyles(styles.panel)}>
      <Heading className={typography.title} id={headingId}>
        {t("billing.features.title")}
      </Heading>
      {groups.map((group) => {
        const list = (
          <ul {...applyStyles(styles.featureList)}>
            {group.items.map((item) =>
              item.id === "formats" ? (
                <PlanFormats
                  key={item.id}
                  title={item.label}
                  formats={features.competitionFormats}
                />
              ) : (
                <Feature key={item.id} label={item.label} status={item.status} />
              ),
            )}
          </ul>
        );
        return group.key === "included" ? (
          <div key={group.key}>
            <Heading as="h3" className={vis.srOnly}>
              {t(group.titleKey)}
            </Heading>
            {list}
          </div>
        ) : (
          <details key={group.key} {...applyStyles(styles.fold, stylex.defaultMarker())}>
            <summary {...applyStyles(styles.foldTrigger)}>
              <Heading as="h3" className={[typography.label, styles.foldLine]}>
                {group.key === "soon" ? (
                  <ClockIcon aria-hidden size={16} />
                ) : (
                  <MinusCircleIcon aria-hidden size={16} />
                )}
                {t(group.titleKey)}{" "}
                <CaretDownIcon size={16} aria-hidden {...applyStyles(styles.caret)} />
              </Heading>
            </summary>
            {list}
          </details>
        );
      })}
    </section>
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
    <section aria-labelledby={headingId} {...applyStyles(styles.panel)}>
      <Heading className={typography.title} id={headingId}>
        {t("billing.changes.title")}
      </Heading>

      {isEmpty ? (
        <Caption {...applyStyles(styles.muted)}>{t("billing.changes.empty")}</Caption>
      ) : (
        <Table containerLabelledBy={headingId} className={styles.history} dense>
          <TableHeader className={styles.historyHead}>
            <TableRow>
              <TableHead scope="col">{t("billing.changes.change")}</TableHead>
              <TableHead scope="col">{t("billing.changes.reason")}</TableHead>
              <TableHead align="end" scope="col">
                {t("billing.changes.date")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className={styles.history}>
            {changes.map((change) => (
              <TableRow key={change.id} className={styles.changeRow}>
                <TableCell className={styles.changeCell}>
                  {change.before
                    ? t("billing.changes.from", {
                        before: describe(change.before),
                        after: describe(change.after),
                      })
                    : describe(change.after)}
                </TableCell>
                <TableCell className={[styles.changeCell, styles.reason]}>
                  {change.reason}
                </TableCell>
                <TableCell align="end" className={[styles.changeCell, styles.date]}>
                  {formatPlanDate(change.occurredAt, locale)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
