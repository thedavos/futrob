"use client";

import * as stylex from "@stylexjs/stylex";
import type { CompetitionFormatDto, CompetitionMatchRulesDto } from "@futrob/api-contracts";
import {
  applyStyles,
  ChoiceGroup,
  ChoiceGroupItem,
  Field,
  FieldLabel,
  FieldError,
  Input,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";

import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { parseExpectedTeams } from "./competition-format-estimate.ts";
import { SelectField } from "./competition-setup-fields.tsx";
import {
  matchesPerEncounterLabel,
  roundRobinNotice,
  seriesNotice,
  swissNotice,
  type Legs,
} from "./competition-format-copy.ts";

const styles = stylex.create({
  phaseTitle: { margin: 0, fontSize: "1rem", lineHeight: "1.5rem", fontWeight: 600 },
  phases: { display: "grid", gap: "0.75rem" },
  phase: { display: "grid", gap: "0.75rem" },
  controls: {
    alignItems: "end",
    display: "grid",
    gap: "0.75rem",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.md]: "repeat(3, minmax(0, 1fr))",
    },
  },
  controlsWithoutLegs: {
    alignItems: "end",
    display: "grid",
    gap: "0.75rem",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      "@container (min-width: 16.5rem)": "repeat(2, minmax(0, 1fr))",
    },
  },
  legs: {
    display: "inline-flex",
    width: "100%",
    gap: 0,
    overflow: "hidden",
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
  },
  segment: {
    minHeight: { default: "2.75rem", [media.md]: "2.25rem" },
    flexGrow: 1,
    flexBasis: "0%",
    borderWidth: 0,
    borderRadius: 0,
    backgroundColor: {
      default: "transparent",
      ":hover": "color-mix(in oklab, var(--foreground) 6%, transparent)",
      ":is([data-checked])": colors.primary,
      ":is([data-checked]):hover": colors.primary,
    },
    color: {
      default: colors.foreground,
      ":is([data-checked])": colors.primaryForeground,
    },
    boxShadow: "none",
  },
  note: { color: colors.mutedForeground, margin: 0 },
  band: { display: "grid", gap: "0.5rem" },
});

export function FormatStructure({
  format,
  regular,
  knockout,
  legs,
  expectedTeams,
  disabled,
  onLegs,
  onExpectedTeams,
  onRegularMatches,
  onKnockoutMatches,
}: {
  readonly format: CompetitionFormatDto;
  readonly regular: CompetitionMatchRulesDto | null;
  readonly knockout: CompetitionMatchRulesDto | null;
  readonly legs: Legs;
  readonly expectedTeams: string;
  readonly disabled: boolean;
  readonly onLegs: (legs: Legs) => void;
  readonly onExpectedTeams: (value: string) => void;
  readonly onRegularMatches: (count: 1 | 2) => void;
  readonly onKnockoutMatches: (count: 1 | 2) => void;
}) {
  const { t } = useI18n();
  if (format === "knockout" && knockout) {
    return (
      <StructureBand
        disabled={disabled}
        expectedTeams={expectedTeams}
        matches={knockout.officialMatchesPerEncounter}
        notice={seriesNotice(t, knockout.officialMatchesPerEncounter)}
        onExpectedTeams={onExpectedTeams}
        onMatches={onKnockoutMatches}
        showLegs={false}
      />
    );
  }

  if (format === "swiss" && regular) {
    return (
      <StructureBand
        disabled={disabled}
        expectedTeams={expectedTeams}
        matches={regular.officialMatchesPerEncounter}
        notice={swissNotice(t, regular.officialMatchesPerEncounter)}
        onExpectedTeams={onExpectedTeams}
        onMatches={onRegularMatches}
        showLegs={false}
      />
    );
  }

  return (
    <div {...applyStyles(styles.phases)}>
      {regular ? (
        <div {...applyStyles(styles.phase)}>
          {format !== "league" ? (
            <p {...applyStyles(styles.phaseTitle)}>
              {t(
                format === "groups-knockout"
                  ? "competitions.setup.format.phase.groups"
                  : "competitions.setup.format.phase.league",
              )}
            </p>
          ) : null}
          <StructureBand
            disabled={disabled}
            expectedTeams={expectedTeams}
            legs={legs}
            matches={regular.officialMatchesPerEncounter}
            notice={roundRobinNotice(t, legs, regular.officialMatchesPerEncounter)}
            onExpectedTeams={onExpectedTeams}
            onLegs={onLegs}
            onMatches={onRegularMatches}
            showLegs
          />
        </div>
      ) : null}
      {knockout && format !== "knockout" ? (
        <div {...applyStyles(styles.phase)}>
          <p {...applyStyles(styles.phaseTitle)}>
            {t(
              format === "league-playoffs"
                ? "competitionRules.stage.playoffs"
                : "competitionRules.stage.knockout",
            )}
          </p>
          <StructureBand
            disabled={disabled}
            matches={knockout.officialMatchesPerEncounter}
            notice={seriesNotice(t, knockout.officialMatchesPerEncounter)}
            onMatches={onKnockoutMatches}
            showExpectedTeams={false}
            showLegs={false}
          />
        </div>
      ) : null}
    </div>
  );
}

function StructureBand({
  showLegs,
  showExpectedTeams = true,
  legs = "double",
  expectedTeams = "",
  matches,
  notice,
  disabled,
  onLegs,
  onExpectedTeams,
  onMatches,
}: {
  readonly showLegs: boolean;
  readonly showExpectedTeams?: boolean;
  readonly legs?: Legs;
  readonly expectedTeams?: string;
  readonly matches: 1 | 2;
  readonly notice: string;
  readonly disabled: boolean;
  readonly onLegs?: (legs: Legs) => void;
  readonly onExpectedTeams?: (value: string) => void;
  readonly onMatches: (count: 1 | 2) => void;
}) {
  const { t } = useI18n();
  const note = applyStyles(typography.caption, styles.note);
  const invalidEstimate = Boolean(expectedTeams && parseExpectedTeams(expectedTeams) === null);
  return (
    <div {...applyStyles(styles.band)}>
      <div {...applyStyles(showLegs ? styles.controls : styles.controlsWithoutLegs)}>
        {showExpectedTeams ? (
          <Field invalid={invalidEstimate}>
            <FieldLabel htmlFor="expected-teams">
              {t("competitions.setup.format.expectedTeams")}
            </FieldLabel>
            <Input
              dense
              max={256}
              disabled={disabled}
              id="expected-teams"
              inputMode="numeric"
              min={2}
              onChange={(event) => onExpectedTeams?.(event.target.value)}
              type="number"
              value={expectedTeams}
            />
            {invalidEstimate ? (
              <FieldError match>{t("competitions.setup.estimate.invalid")}</FieldError>
            ) : null}
          </Field>
        ) : null}
        {showLegs ? (
          <Field>
            <FieldLabel>{t("competitions.setup.format.legs")}</FieldLabel>
            <ChoiceGroup
              aria-label={t("competitions.setup.format.legs")}
              className={styles.legs}
              disabled={disabled}
              onValueChange={(value) => {
                if (value === "single" || value === "double") onLegs?.(value);
              }}
              value={legs}
            >
              <ChoiceGroupItem appearance="pill" className={styles.segment} value="single">
                {t("competitions.setup.format.legs.single")}
              </ChoiceGroupItem>
              <ChoiceGroupItem appearance="pill" className={styles.segment} value="double">
                {t("competitions.setup.format.legs.double")}
              </ChoiceGroupItem>
            </ChoiceGroup>
          </Field>
        ) : null}
        <SelectField
          disabled={disabled}
          id={`matches-${showLegs ? "regular" : "knockout"}-${showExpectedTeams}`}
          items={[
            { value: "1", label: matchesPerEncounterLabel(t, 1) },
            { value: "2", label: matchesPerEncounterLabel(t, 2) },
          ]}
          label={t("competitionRules.encounter.matches")}
          onChange={(value) => onMatches(value === "2" ? 2 : 1)}
          value={String(matches)}
        />
      </div>
      <p {...note}>{notice}</p>
    </div>
  );
}
