"use client";

import { CaretDownIcon, CaretUpIcon } from "@phosphor-icons/react";
import { useId, useState, type ReactNode } from "react";
import { z } from "zod";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Separator } from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import type {
  CompetitionMatchRulesDto,
  UpdateCompetitionDraftRequest,
} from "@futrob/api-contracts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { matchesPerEncounterLabel } from "./competition-format-copy.ts";
import { NumberField, RuleToggle, SelectField, StepHeading } from "./competition-setup-fields.tsx";
import { RulesSummary } from "./competition-rules-summary.tsx";

type StageKey = "regularStage" | "knockoutStage";

type Stage = {
  readonly key: StageKey;
  readonly label: string;
  readonly rules: CompetitionMatchRulesDto;
};

import { styles as layout } from "./competition-setup-steps.styles.ts";
const styles = stylex.create({
  subsection: {
    display: "grid",
    gap: "1rem",
  },
  stages: {
    display: "grid",
    gap: "1rem",
  },
  phaseTitle: {
    margin: 0,
    fontSize: "1rem",
    lineHeight: "1.5rem",
    fontWeight: 600,
  },
  pair: {
    display: "grid",
    gap: "0.875rem",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.sm]: "repeat(2, minmax(0, 1fr))",
    },
  },
  disclosure: {
    display: "flex",
    width: "100%",
    minHeight: "2.75rem",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    textAlign: "start",
    backgroundColor: "transparent",
    color: "inherit",
    padding: 0,
    borderWidth: 0,
    cursor: "pointer",
  },
  toggleLabel: { fontSize: "1.125rem", fontWeight: 600 },
  triple: {
    display: "grid",
    gap: "0.875rem",
    gridTemplateColumns: {
      default: "repeat(3,minmax(0,1fr))",
    },
  },
});

export function RulesStep({
  form,
  onChange,
  disabled,
}: {
  form: UpdateCompetitionDraftRequest;
  onChange: (rules: UpdateCompetitionDraftRequest["rules"]) => void;
  disabled: boolean;
}) {
  const { t } = useI18n();
  const knockoutLabel = t(
    form.format === "league-playoffs"
      ? "competitionRules.stage.playoffs"
      : "competitionRules.stage.knockout",
  );
  const stages: Stage[] = [];
  if (form.rules.regularStage) {
    stages.push({
      key: "regularStage",
      label: t(
        form.format === "swiss"
          ? "competitionRules.stage.swiss"
          : "competitions.setup.review.regularStage",
      ),
      rules: form.rules.regularStage,
    });
  }
  if (form.rules.knockoutStage) {
    stages.push({ key: "knockoutStage", label: knockoutLabel, rules: form.rules.knockoutStage });
  }

  const [expanded, setExpanded] = useState(false);
  const rescheduleId = useId();
  const expiryInvalid = (rules: CompetitionMatchRulesDto) =>
    !Number.isInteger(rules.rescheduleProposalExpiryHours) ||
    rules.rescheduleProposalExpiryHours < 1 ||
    rules.rescheduleProposalExpiryHours > 72;
  const hasError = stages.some((stage) => expiryInvalid(stage.rules));
  const showRescheduling = expanded || hasError;
  const Caret = showRescheduling ? CaretUpIcon : CaretDownIcon;
  function updateStage(key: StageKey, next: CompetitionMatchRulesDto) {
    onChange({ ...form.rules, [key]: next });
  }

  return (
    <div {...applyStyles(layout.columns)}>
      <div {...applyStyles(layout.content)}>
        <div {...applyStyles(styles.subsection)}>
          <StepHeading
            copy={t("competitions.setup.rules.scoringCopy")}
            title={t("competitionRules.scoring.title")}
          />
          <StageBands stages={stages}>
            {(stage) => (
              <div {...applyStyles(styles.triple)}>
                <NumberField
                  disabled={disabled}
                  id={`${stage.key}-win`}
                  label={t("competitionRules.scoring.win")}
                  min={0}
                  value={stage.rules.winPoints}
                  onChange={(winPoints) =>
                    updateStage(stage.key, { ...stage.rules, winPoints: winPoints ?? 0 })
                  }
                />
                <NumberField
                  disabled={disabled}
                  id={`${stage.key}-draw`}
                  label={t("competitionRules.scoring.draw")}
                  min={0}
                  value={stage.rules.drawPoints}
                  onChange={(drawPoints) =>
                    updateStage(stage.key, { ...stage.rules, drawPoints: drawPoints ?? 0 })
                  }
                />
                <NumberField
                  disabled={disabled}
                  id={`${stage.key}-loss`}
                  label={t("competitionRules.scoring.loss")}
                  min={0}
                  value={stage.rules.lossPoints}
                  onChange={(lossPoints) =>
                    updateStage(stage.key, { ...stage.rules, lossPoints: lossPoints ?? 0 })
                  }
                />
              </div>
            )}
          </StageBands>
        </div>
        <Separator />
        <div {...applyStyles(styles.subsection)}>
          <StepHeading
            copy={t("competitions.setup.rules.encounterCopy")}
            title={t("competitionRules.encounter.title")}
          />
          <StageBands stages={stages}>
            {(stage) => (
              <div {...applyStyles(styles.pair)}>
                <SelectField
                  disabled={disabled}
                  id={`${stage.key}-matches`}
                  items={[
                    { value: "1", label: matchesPerEncounterLabel(t, 1) },
                    { value: "2", label: matchesPerEncounterLabel(t, 2) },
                  ]}
                  label={t("competitionRules.encounter.matches")}
                  onChange={(value) => {
                    const count = z.union([z.literal(1), z.literal(2)]).parse(Number(value));
                    updateStage(stage.key, {
                      ...stage.rules,
                      officialMatchesPerEncounter: count,
                      resolutionMode:
                        count === 1 ? "independent_matches" : stage.rules.resolutionMode,
                    });
                  }}
                  value={String(stage.rules.officialMatchesPerEncounter)}
                />
                <SelectField
                  disabled={disabled || stage.rules.officialMatchesPerEncounter === 1}
                  id={`${stage.key}-resolution`}
                  items={[
                    {
                      value: "independent_matches",
                      label: t("competitions.setup.rules.independent"),
                    },
                    {
                      value: "aggregate_score",
                      label: t("competitionRules.encounter.aggregate"),
                    },
                  ]}
                  label={t("competitionRules.encounter.resolution")}
                  onChange={(value) =>
                    updateStage(stage.key, {
                      ...stage.rules,
                      resolutionMode: z
                        .enum(["independent_matches", "aggregate_score"])
                        .parse(value),
                    })
                  }
                  value={stage.rules.resolutionMode}
                />
              </div>
            )}
          </StageBands>
        </div>
        <Separator />
        <div {...applyStyles(styles.subsection)}>
          <button
            type="button"
            aria-expanded={showRescheduling}
            aria-controls={rescheduleId}
            disabled={hasError}
            onClick={() => setExpanded(!expanded)}
            {...applyStyles(styles.disclosure)}
          >
            <span {...applyStyles(styles.toggleLabel)}>
              {t("competitionRules.reschedule.title")}
            </span>
            <Caret aria-hidden size={18} />
          </button>
          <div id={rescheduleId} hidden={!showRescheduling}>
            <StageBands stages={stages}>
              {(stage) => (
                <>
                  <RuleToggle
                    checked={stage.rules.allowRescheduling}
                    disabled={disabled}
                    id={`${stage.key}-allow-reschedule`}
                    label={t("competitions.setup.rules.allowReschedule")}
                    onChange={(allowRescheduling) =>
                      updateStage(stage.key, { ...stage.rules, allowRescheduling })
                    }
                  />
                  <div {...applyStyles(styles.pair)}>
                    <NumberField
                      disabled={disabled || !stage.rules.allowRescheduling}
                      id={`${stage.key}-max-reschedules`}
                      label={t("competitions.setup.rules.maxReschedules")}
                      min={0}
                      value={stage.rules.maxReschedulesPerTeam}
                      onChange={(maxReschedulesPerTeam) =>
                        updateStage(stage.key, { ...stage.rules, maxReschedulesPerTeam })
                      }
                    />
                    <NumberField
                      disabled={disabled || !stage.rules.allowRescheduling}
                      id={`${stage.key}-notice`}
                      label={t("competitions.setup.rules.noticeHours")}
                      min={0}
                      value={stage.rules.minimumRescheduleNoticeHours}
                      onChange={(minimumRescheduleNoticeHours) =>
                        updateStage(stage.key, {
                          ...stage.rules,
                          minimumRescheduleNoticeHours: minimumRescheduleNoticeHours ?? 0,
                        })
                      }
                    />
                  </div>
                  <NumberField
                    disabled={disabled || !stage.rules.allowRescheduling}
                    id={`${stage.key}-proposal-expiry`}
                    label={t("competitions.reschedule.expiryLabel")}
                    description={t("competitions.reschedule.expiryHelp")}
                    min={1}
                    max={72}
                    value={stage.rules.rescheduleProposalExpiryHours}
                    error={
                      expiryInvalid(stage.rules)
                        ? t("competitions.reschedule.expiryInvalid")
                        : undefined
                    }
                    onChange={(rescheduleProposalExpiryHours) => {
                      setExpanded(true);
                      updateStage(stage.key, {
                        ...stage.rules,
                        rescheduleProposalExpiryHours: rescheduleProposalExpiryHours ?? 0,
                      });
                    }}
                  />
                  <RuleToggle
                    checked={stage.rules.rescheduleRequiresOpponentApproval}
                    disabled={disabled || !stage.rules.allowRescheduling}
                    id={`${stage.key}-opponent`}
                    label={t("competitions.setup.rules.opponentApproval")}
                    onChange={(rescheduleRequiresOpponentApproval) =>
                      updateStage(stage.key, { ...stage.rules, rescheduleRequiresOpponentApproval })
                    }
                  />
                  <RuleToggle
                    checked={stage.rules.rescheduleRequiresOrganizerApproval}
                    disabled={disabled || !stage.rules.allowRescheduling}
                    id={`${stage.key}-organizer`}
                    label={t("competitions.setup.rules.organizerApproval")}
                    onChange={(rescheduleRequiresOrganizerApproval) =>
                      updateStage(stage.key, {
                        ...stage.rules,
                        rescheduleRequiresOrganizerApproval,
                      })
                    }
                  />
                </>
              )}
            </StageBands>
          </div>
        </div>
        <Separator />
        <div {...applyStyles(styles.subsection)}>
          <StepHeading
            copy={t("competitions.setup.rules.rosterCopy")}
            title={t("competitionRules.roster.title")}
          />
          <div {...applyStyles(styles.pair)}>
            <NumberField
              disabled={disabled}
              label={t("competitionRules.roster.max")}
              min={1}
              value={form.rules.maxRosterSize}
              onChange={(maxRosterSize) => onChange({ ...form.rules, maxRosterSize })}
            />
          </div>
        </div>
      </div>
      <aside {...applyStyles(layout.side)}>
        <RulesSummary format={form.format} />
      </aside>
    </div>
  );
}

function StageBands({
  stages,
  children,
}: {
  readonly stages: readonly Stage[];
  readonly children: (stage: Stage) => ReactNode;
}) {
  return (
    <div {...applyStyles(styles.stages)}>
      {stages.map((stage, index) => (
        <div key={stage.key} {...applyStyles(styles.subsection)}>
          {index > 0 ? <Separator /> : null}
          {stages.length > 1 ? <p {...applyStyles(styles.phaseTitle)}>{stage.label}</p> : null}
          {children(stage)}
        </div>
      ))}
    </div>
  );
}
