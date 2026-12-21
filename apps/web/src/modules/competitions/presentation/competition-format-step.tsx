"use client";

import * as stylex from "@stylexjs/stylex";
import {
  competitionFormatSchema,
  type CompetitionFormatDto,
  type UpdateCompetitionDraftRequest,
} from "@futrob/api-contracts";
import {
  applyStyles,
  ChoiceGroup,
  ChoiceGroupItem,
  ChoiceGroupIndicator,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { FormatDiagram } from "./competition-format-picker.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { StepHeading } from "./competition-setup-fields.tsx";
import { FormatPlayEstimate } from "./competition-format-estimate-panel.tsx";
import { FormatStructure } from "./competition-format-structure.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { type Legs } from "./competition-format-copy.ts";

const FORMATS = [
  { id: "league" as const, copy: "league" },
  { id: "knockout" as const, copy: "knockout" },
  { id: "groups-knockout" as const, copy: "groupsKnockout" },
  { id: "league-playoffs" as const, copy: "leaguePlayoffs" },
  { id: "swiss" as const, copy: "swiss" },
] as const;

type FormatCopy = (typeof FORMATS)[number]["copy"];

function formatTitle(t: Translator, copy: FormatCopy): string {
  return t(`competitions.setup.format.${copy}.title`);
}

const wide = "@container (min-width: 36rem)";
const styles = stylex.create({
  section: {
    display: "grid",
    gap: "1rem",
    gridTemplateColumns: "minmax(0,1fr)",
    containerType: "inline-size",
  },
  formats: {
    display: "grid",
    gap: { default: "0.375rem", [wide]: "0.75rem" },
    gridTemplateColumns: { default: "repeat(6,minmax(0,1fr))", [wide]: "repeat(5,minmax(0,1fr))" },
  },
  tile: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    gap: "0.375rem",
    minHeight: { default: "5.25rem", [wide]: "6rem" },
    paddingTop: "0.625rem",
    paddingBottom: "0.625rem",
    paddingRight: "0.25rem",
    paddingLeft: "0.25rem",
    gridColumn: { default: "span 2", [wide]: "auto" },
    color: { default: colors.mutedForeground, ":is([data-checked])": colors.primary },
    borderRadius: "var(--corner-lg)",
  },
  last: { gridColumn: { default: "span 3", [wide]: "auto" } },
  label: {
    overflowWrap: "anywhere",
    maxWidth: "100%",
    fontSize: { default: "var(--text-xs)", [wide]: "var(--text-sm)" },
    lineHeight: 1.25,
  },
  indicator: {
    position: "absolute",
    width: "1rem",
    height: "1rem",
    borderRadius: "var(--corner-full)",
    backgroundColor: colors.primary,
    right: "0.5rem",
    top: "0.5rem",
  },
  hint: { color: colors.mutedForeground, margin: 0 },
});

export function FormatStep({
  form,
  expectedTeams,
  legs,
  onExpectedTeams,
  onLegs,
  onFormatChange,
  onRulesChange,
  disabled,
}: {
  readonly expectedTeams: string;
  readonly legs: Legs;
  readonly onExpectedTeams: (teams: string) => void;
  readonly onLegs: (legs: Legs) => void;
  readonly form: UpdateCompetitionDraftRequest;
  readonly onFormatChange: (format: CompetitionFormatDto) => void;
  readonly onRulesChange: (rules: UpdateCompetitionDraftRequest["rules"]) => void;
  readonly disabled: boolean;
}) {
  const { t } = useI18n();
  function setMatches(band: "regular" | "knockout", count: 1 | 2) {
    const key = band === "regular" ? "regularStage" : "knockoutStage";
    const stage = form.rules[key];
    if (!stage) return;
    onRulesChange({
      ...form.rules,
      [key]: {
        ...stage,
        officialMatchesPerEncounter: count,
        resolutionMode: count === 1 ? "independent_matches" : stage.resolutionMode,
      },
    });
  }

  return (
    <section {...applyStyles(styles.section)}>
      <StepHeading title={t("competitions.setup.format.title")} />
      <ChoiceGroup
        aria-label={t("competitions.setup.format.title")}
        className={styles.formats}
        disabled={disabled}
        onValueChange={(value) => {
          if (value) onFormatChange(competitionFormatSchema.parse(value));
        }}
        value={form.format}
      >
        {FORMATS.map((format, index) => (
          <ChoiceGroupItem
            disabled={disabled}
            aria-label={
              formatTitle(t, format.copy) +
              " · " +
              t(`competitions.setup.format.${format.copy}.detail`)
            }
            value={format.id}
            key={format.id}
            className={index >= 3 ? [styles.tile, styles.last] : styles.tile}
          >
            <FormatDiagram format={format.id} />
            <span {...applyStyles(typography.label, styles.label)}>
              {formatTitle(t, format.copy)}
            </span>
            <ChoiceGroupIndicator className={styles.indicator} />
          </ChoiceGroupItem>
        ))}
      </ChoiceGroup>
      <FormatStructure
        disabled={disabled}
        expectedTeams={expectedTeams}
        format={form.format}
        knockout={form.rules.knockoutStage}
        legs={legs}
        onExpectedTeams={onExpectedTeams}
        onKnockoutMatches={(count) => setMatches("knockout", count)}
        onLegs={onLegs}
        onRegularMatches={(count) => setMatches("regular", count)}
        regular={form.rules.regularStage}
      />

      <FormatPlayEstimate
        expectedTeams={expectedTeams}
        format={form.format}
        legs={legs}
        regularMatches={form.rules.regularStage?.officialMatchesPerEncounter ?? 1}
        knockoutMatches={form.rules.knockoutStage?.officialMatchesPerEncounter ?? 1}
      />
      <p {...applyStyles(typography.caption, styles.hint)}>
        {t(
          form.format === "swiss" || form.format === "knockout"
            ? "competitions.setup.format.expectedTeams.help"
            : "competitions.setup.estimate.hint",
        )}
      </p>
    </section>
  );
}
