import type { StatisticsDataMetricDto } from "@futrob/api-contracts";
import { Alert, AlertDescription, Text } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { COLUMN_LABEL } from "./competition-team-stats/competition-team-stats-metric.tsx";

/**
 * Names what the competition does not measure, so a dash reads as "nobody recorded it" and
 * never as a zero. Renders nothing when every metric is measured.
 */
export function DataSourceNotice({
  consequence,
  manual = false,
  metrics,
}: {
  /** What the missing metrics cause on this page, already translated. */
  readonly consequence?: string;
  /** Results are typed in by hand, so the gap is by design. */
  readonly manual?: boolean;
  readonly metrics: readonly StatisticsDataMetricDto[] | undefined;
}) {
  const { t } = useI18n();
  if (!metrics?.length) return null;
  const list = new Intl.ListFormat(t.locale, { type: "conjunction" }).format(
    metrics.map((metric) => t(COLUMN_LABEL[metric]).toLocaleLowerCase(t.locale)),
  );
  return (
    <Alert variant="info">
      <AlertDescription>
        {manual ? (
          <Text as="p" tone="default" weight="medium">
            {t("statistics.dataSource.manual")}
          </Text>
        ) : null}
        <Text as="p">{t("statistics.dataSource.unavailable", { metrics: list })}</Text>
        {consequence ? <Text as="p">{consequence}</Text> : null}
      </AlertDescription>
    </Alert>
  );
}
