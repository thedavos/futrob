"use client";

import { useId } from "react";
import * as stylex from "@stylexjs/stylex";
import { GameControllerIcon, PencilSimpleLineIcon } from "@phosphor-icons/react";
import { applyStyles, Checkbox, ChoiceGroup, ChoiceGroupItem, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  withResultSource,
  type CompetitionResultSource,
  type CompetitionResultSourceValue,
} from "./competition-result-source.ts";

const styles = stylex.create({
  fieldset: { margin: 0, borderWidth: 0, padding: 0, minWidth: 0 },
  legend: { marginBottom: "0.4375rem" },
  options: {
    gridTemplateColumns: {
      default: "repeat(2,minmax(0,1fr))",
      "@container (max-width: 26rem)": "minmax(0,1fr)",
    },
    gap: "0.5rem",
  },
  option: {
    minWidth: 0,
    minHeight: "3.875rem",
    borderRadius: "var(--corner-lg)",
    justifyContent: "flex-start",
    gap: "0.75rem",
    paddingInline: "0.875rem",
    paddingBlock: "0.625rem",
    textAlign: "start",
  },
  icon: { flexShrink: 0 },
  copy: { display: "grid", gap: "0.125rem", minWidth: 0, overflowWrap: "anywhere" },
  hint: { color: colors.mutedForeground },
  toggle: {
    display: "flex",
    alignItems: "flex-start",
    gap: "0.75rem",
    minHeight: "2.75rem",
    marginTop: "0.75rem",
  },
});

const OPTIONS = [
  {
    value: "ea-clubs",
    icon: GameControllerIcon,
    label: "competitions.resultSource.eaClubs",
    hint: "competitions.resultSource.eaClubs.help",
  },
  {
    value: "manual",
    icon: PencilSimpleLineIcon,
    label: "competitions.resultSource.manual",
    hint: "competitions.resultSource.manual.help",
  },
] as const;

/** «Fuente de resultados», shared by the create form and the draft's information step. */
export function CompetitionResultSourceFields({
  value,
  onChange,
  disabled = false,
  idPrefix = "competition",
}: {
  readonly value: CompetitionResultSourceValue;
  readonly onChange: (value: CompetitionResultSourceValue) => void;
  readonly disabled?: boolean;
  readonly idPrefix?: string;
}) {
  const { t } = useI18n();
  const labelId = useId();
  const statsHintId = useId();
  const statsId = `${idPrefix}-manual-player-stats`;

  return (
    <fieldset {...applyStyles(styles.fieldset)}>
      <legend {...applyStyles(typography.label, styles.legend)} id={labelId}>
        {t("competitions.resultSource.label")}
      </legend>
      <ChoiceGroup<CompetitionResultSource>
        aria-labelledby={labelId}
        className={styles.options}
        disabled={disabled}
        onValueChange={(next) => onChange(withResultSource(value, next))}
        value={value.resultSource}
      >
        {OPTIONS.map(({ value: source, icon: Icon, label, hint }) => (
          <ChoiceGroupItem
            aria-label={t(label)}
            aria-describedby={`${idPrefix}-source-${source}`}
            className={styles.option}
            key={source}
            value={source}
          >
            <Icon aria-hidden size={20} {...applyStyles(styles.icon)} />
            <span {...applyStyles(styles.copy)}>
              <span {...applyStyles(typography.label)}>{t(label)}</span>
              <span
                id={`${idPrefix}-source-${source}`}
                {...applyStyles(typography.caption, styles.hint)}
              >
                {t(hint)}
              </span>
            </span>
          </ChoiceGroupItem>
        ))}
      </ChoiceGroup>
      {value.resultSource === "manual" ? (
        <div {...applyStyles(styles.toggle)}>
          <Checkbox
            aria-describedby={statsHintId}
            checked={value.manualPlayerStatsEnabled}
            disabled={disabled}
            id={statsId}
            onCheckedChange={(checked) => onChange({ ...value, manualPlayerStatsEnabled: checked })}
          />
          <div {...applyStyles(styles.copy)}>
            <label htmlFor={statsId} {...applyStyles(typography.label)}>
              {t("competitions.resultSource.playerStats")}
            </label>
            <span id={statsHintId} {...applyStyles(typography.caption, styles.hint)}>
              {t("competitions.resultSource.playerStats.help")}
            </span>
          </div>
        </div>
      ) : null}
    </fieldset>
  );
}
