"use client";

import * as stylex from "@stylexjs/stylex";
import { applyStyles } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type { ProviderMatchDetailModel } from "./provider-match-detail-model.ts";
import { TeamComparisonSection } from "./provider-match-detail-summary-comparison.tsx";
import { MatchHighlightsSection } from "./provider-match-detail-summary-highlights.tsx";
import {
  YourPerformanceSection,
  PerformanceBreakdown,
} from "./provider-match-detail-summary-performance.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";

const styles = stylex.create({
  stack: {
    display: "flex",
    flexDirection: "column",
    gap: "0.875rem",
    containerType: "inline-size",
  },
  side: { display: "flex", flexDirection: "column", minWidth: 0, gap: "0.75rem" },
  statsGroup: {
    display: "grid",
    minWidth: 0,
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      "@container (min-width: 48rem)": "minmax(0,1.18fr) minmax(0,1fr)",
    },
    alignItems: "stretch",
    gap: "0.875rem",
  },
});

export function MatchDetailSummary({
  model,
  numberFormat,
  t,
}: {
  readonly model: ProviderMatchDetailModel;
  readonly numberFormat: Intl.NumberFormat;
  readonly t: Translator;
}) {
  const percentFormat = getNumberFormat(numberFormat.resolvedOptions().locale, {
    style: "percent",
    maximumFractionDigits: 0,
  });

  const { appearance, comparison, highlights } = model;
  const formats = { numberFormat, percentFormat, t };
  return (
    <div {...applyStyles(styles.stack)}>
      {appearance ? (
        <YourPerformanceSection appearance={appearance} numberFormat={numberFormat} t={t} />
      ) : null}
      <div {...applyStyles(styles.statsGroup)}>
        <TeamComparisonSection comparison={comparison} {...formats} />
        <div {...applyStyles(styles.side)}>
          {appearance ? <PerformanceBreakdown appearance={appearance} {...formats} /> : null}
          <MatchHighlightsSection highlights={highlights.items} {...formats} />
        </div>
      </div>
    </div>
  );
}
