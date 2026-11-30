"use client";

import * as stylex from "@stylexjs/stylex";
import type { CompetitionFormatDto } from "@futrob/api-contracts";
import { InfoIcon } from "@phosphor-icons/react";
import { applyStyles, Separator, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { StepHeading } from "./competition-setup-fields.tsx";

const TIEBREAKS = ["points", "goalDifference", "goalsFor"] as const;
const SWISS_TIEBREAKS = ["points", "buchholz", "goalDifference", "goalsFor"] as const;

const styles = stylex.create({
  subsection: {
    display: "grid",
    gap: "1.5rem",
  },
  tiebreaks: {
    display: "grid",
    gap: "0.75rem",
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  tiebreak: {
    display: "grid",
    gridTemplateColumns: "1.5rem minmax(0, 1fr)",
    alignItems: "baseline",
    gap: "0.75rem",
  },
  tiebreakIndex: {
    color: colors.mutedForeground,
    fontWeight: 600,
  },
  facts: {
    display: "grid",
    gap: "0.75rem",
    margin: 0,
  },
  fact: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: "1rem",
  },
  factLabel: {
    margin: 0,
    color: colors.mutedForeground,
  },
  factValue: {
    margin: 0,
    fontWeight: 600,
    textAlign: "end",
  },
  note: {
    display: "flex",
    alignItems: "flex-start",
    gap: "0.75rem",
    margin: 0,
    borderRadius: "var(--corner-lg)",
    backgroundColor: colors.muted,
    padding: "0.75rem 1rem",
  },
});

/** Fixed tiebreak order and result validation, shown beside the editable rules. */
export function RulesSummary({ format }: { readonly format: CompetitionFormatDto }) {
  const { t } = useI18n();
  return (
    <>
      <div {...applyStyles(styles.subsection)}>
        <StepHeading
          copy={t("competitions.setup.rules.tiebreaksCopy")}
          title={t("competitionRules.tiebreaks.title")}
        />
        <ol {...applyStyles(styles.tiebreaks)}>
          {(format === "swiss" ? SWISS_TIEBREAKS : TIEBREAKS).map((criterion, index) => (
            <li key={criterion} {...applyStyles(styles.tiebreak)}>
              <span {...applyStyles(styles.tiebreakIndex)}>{index + 1}</span>
              <span>{t(`competitionRules.tiebreaks.${criterion}`)}</span>
            </li>
          ))}
        </ol>
      </div>
      <Separator />
      <div {...applyStyles(styles.subsection)}>
        <StepHeading
          copy={t("competitions.setup.rules.validationCopy")}
          title={t("competitions.setup.rules.validationTitle")}
        />
        <dl {...applyStyles(styles.facts)}>
          <div {...applyStyles(styles.fact)}>
            <dt {...applyStyles(typography.caption, styles.factLabel)}>
              {t("competitions.setup.rules.confirmation")}
            </dt>
            <dd {...applyStyles(styles.factValue)}>{t("competitions.setup.rules.confirmedBy")}</dd>
          </div>
          <div {...applyStyles(styles.fact)}>
            <dt {...applyStyles(typography.caption, styles.factLabel)}>
              {t("competitions.setup.rules.responseWindow")}
            </dt>
            <dd {...applyStyles(styles.factValue)}>
              {t("competitions.setup.rules.responseWindowValue")}
            </dd>
          </div>
        </dl>
        <p {...applyStyles(typography.caption, styles.factLabel)}>
          {t("competitions.setup.rules.noResponse")}
        </p>
        <p {...applyStyles(styles.note)}>
          <InfoIcon
            aria-hidden
            size={20}
            style={{ color: "var(--muted-foreground)", flexShrink: 0 }}
          />
          {t("competitions.setup.rules.officialOnly")}
        </p>
      </div>
    </>
  );
}
