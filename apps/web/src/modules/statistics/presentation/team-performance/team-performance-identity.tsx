import type { ComponentProps } from "react";
import {
  ArrowsClockwiseIcon,
  CheckCircleIcon,
  HourglassIcon,
  MinusCircleIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { applyStyles, Badge, Caption, Skeleton, type Icon } from "@futrob/ui";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { teamPerformanceCoverageLabel } from "./team-performance-evidence.tsx";
import type {
  TeamPerformanceCoverageReason,
  TeamPerformanceNames,
  TeamPerformanceRowView,
} from "./team-performance-model.ts";
import { styles } from "./team-performance-page.styles.ts";
import { tableStyles as s } from "./team-performance-table.styles.ts";
const REASON = {
  complete: { variant: "neutral", icon: CheckCircleIcon },
  no_data: { variant: "neutral", icon: MinusCircleIcon },
  insufficient_sample: { variant: "warning", icon: HourglassIcon },
  missing_components: { variant: "warning", icon: WarningIcon },
  projection_incomplete: { variant: "info", icon: ArrowsClockwiseIcon },
} as const satisfies Record<
  TeamPerformanceCoverageReason,
  { readonly variant: ComponentProps<typeof Badge>["variant"]; readonly icon: Icon }
>;

export function TeamIdentity({
  minimum,
  names,
  row,
  t,
}: {
  readonly minimum: number;
  readonly names: TeamPerformanceNames;
  readonly row: TeamPerformanceRowView;
  readonly t: Translator;
}) {
  const coverage =
    row.reason !== "complete" ? <Coverage minimum={minimum} row={row} t={t} /> : null;

  if (row.name) {
    return (
      <span {...applyStyles(styles.teamWrap)}>
        <WorkspaceClubCrest className={styles.crest} imageUrl={null} name={row.name} />
        <span {...applyStyles(styles.teamCopy)}>
          <span title={row.name} {...applyStyles(styles.teamName)}>
            {row.name}
          </span>
          {row.score !== null ? (
            <Caption as="span" className={s.mobileCount}>
              {row.encounters}{" "}
              {t("teamPerformance.table.encountersShort").toLocaleLowerCase(t.locale)}
            </Caption>
          ) : null}
          {coverage}
        </span>
      </span>
    );
  }
  if (names.kind === "loading") {
    return (
      <span {...applyStyles(styles.teamWrap)}>
        <span aria-hidden="true" {...applyStyles(styles.crest, styles.crestPlaceholder)} />
        <span {...applyStyles(styles.teamCopy)}>
          <Skeleton {...applyStyles(styles.teamSkeleton)} />
          {coverage}
        </span>
      </span>
    );
  }
  return (
    <span {...applyStyles(styles.teamWrap)}>
      <span aria-hidden="true" {...applyStyles(styles.crest, styles.crestPlaceholder)} />
      <span {...applyStyles(styles.teamCopy)}>
        <span {...applyStyles(styles.teamName, styles.teamUnknown)}>
          {t("teamPerformance.team.unknown")}
        </span>
        {coverage}
      </span>
    </span>
  );
}

function Coverage({
  minimum,
  row,
  t,
}: {
  readonly minimum: number;
  readonly row: TeamPerformanceRowView;
  readonly t: Translator;
}) {
  const { variant, icon: ReasonIcon } = REASON[row.reason];
  const label = teamPerformanceCoverageLabel(row, minimum, t);
  return (
    <span {...applyStyles(styles.coverageInline)}>
      <Badge className={styles.badge} variant={variant}>
        <ReasonIcon aria-hidden="true" />
        {label}
      </Badge>
      {row.reason === "missing_components" ? (
        <Caption as="span">
          {t("teamPerformance.missing", {
            metrics: row.missing.map((metric) => t(`teamPerformance.metric.${metric}`)).join(", "),
          })}
        </Caption>
      ) : null}
    </span>
  );
}
