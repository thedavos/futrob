"use client";

import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { CheckCircleIcon, CircleIcon, InfoIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import { applyStyles, Button, Separator, typography, vis } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";

import type { CompetitionDraftDto, CompetitionEntryDto, TeamDto } from "@futrob/api-contracts";
import { timeZoneLabel } from "@/shared/presentation/time-zone-options.ts";
import { SetupCover } from "./competition-setup-cover.tsx";
import { competitionCoverSrc } from "./competition-cover-assets.ts";
import { competitionDraftFormatLabel, competitionPlatformLabel } from "./competition-draft-meta.ts";
import { competitionRegionLabel } from "./competition-labels.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  datesLabel,
  matchesSummary,
  pointsSummary,
  reviewTiebreaks,
  rulesArePublishable,
  teamCountLabel,
} from "./competition-review-model.ts";
import { resultSourceLabel } from "./competition-result-source.ts";
import { StepHeading } from "./competition-setup-fields.tsx";

import { styles as layout } from "./competition-setup-steps.styles.ts";
const styles = stylex.create({
  block: {
    display: "grid",
    gap: "0.75rem",
  },
  heading: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
  },
  title: {
    margin: 0,
    fontSize: "1rem",
    lineHeight: "1.5rem",
    fontWeight: 600,
  },
  facts: {
    display: "grid",
    gap: "0.5rem",
    margin: 0,
  },
  fact: {
    display: "grid",
    gap: "0.25rem 0.75rem",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      "@container (min-width: 18rem)": "minmax(5.5rem,0.5fr) minmax(0, 1fr)",
    },
  },
  factLabel: {
    margin: 0,
    color: colors.mutedForeground,
  },
  factValue: {
    margin: 0,
    fontWeight: 600,
    overflowWrap: "anywhere",
  },
  names: {
    display: "flex",
    flexWrap: "wrap",
    gap: "0.5rem",
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  name: {
    borderRadius: "var(--corner-lg)",
    backgroundColor: colors.muted,
    padding: "0.375rem 0.75rem",
    fontWeight: 600,
  },
  checks: {
    display: "grid",
    gap: "0.75rem",
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  check: {
    display: "flex",
    alignItems: "flex-start",
    gap: "0.75rem",
  },
  checkMet: { color: colors.success },
  checkOpen: { color: colors.mutedForeground },
  note: {
    display: "flex",
    alignItems: "flex-start",
    gap: "0.75rem",
    margin: 0,
    color: colors.mutedForeground,
  },
});

export function ReviewStep({
  draft,
  participants,
  teams,
  dirty = false,
  onEdit,
}: {
  readonly dirty?: boolean;
  readonly draft: CompetitionDraftDto;
  readonly participants: readonly CompetitionEntryDto[];
  readonly teams: readonly TeamDto[];
  readonly onEdit: (step: "information" | "format" | "rules" | "participants") => void;
}) {
  const { t } = useI18n();
  const competition = draft.competition;
  const approved = participants.filter((entry) => entry.status === "approved");
  const names = new Map(teams.map((team) => [team.id, team.name]));
  const infoReady = [
    competition.name,
    competition.platform,
    competition.region,
    competition.timeZone,
  ].every((value) => value.trim().length > 0);
  const rulesReady = rulesArePublishable(competition.format, draft.rules);
  const minimumMet = approved.length >= competition.teams.min;

  return (
    <div {...applyStyles(layout.columns)}>
      <div {...applyStyles(layout.content)}>
        <StepHeading
          copy={t(dirty ? "competitions.setup.review.unsaved" : "competitions.setup.review.copy")}
          title={t("competitions.setup.review.title")}
        />
        <SummaryBlock
          title={t("competitions.setup.info.title")}
          onEdit={() => onEdit("information")}
        >
          <Fact label={t("competitions.setup.review.name")} value={competition.name} />
          <Fact
            label={t("competitions.setup.info.platform")}
            value={competitionPlatformLabel(competition.platform)}
          />
          <Fact
            label={t("competitions.setup.info.region")}
            value={competitionRegionLabel(competition.region, t)}
          />
          <Fact
            label={t("competitions.form.timeZone")}
            value={timeZoneLabel(competition.timeZone)}
          />
          <Fact
            label={t("competitions.resultSource.label")}
            value={resultSourceLabel(competition, t)}
          />
          <Fact
            label={t("competitions.setup.info.dates")}
            value={datesLabel(t, competition.schedule)}
          />
        </SummaryBlock>
        <Separator />
        <SummaryBlock
          title={t("competitions.setup.estimate.format")}
          onEdit={() => onEdit("format")}
        >
          <Fact
            label={t("competitions.setup.review.type")}
            value={competitionDraftFormatLabel(competition.format, t)}
          />
          <Fact
            label={t("competitions.setup.estimate.encounters")}
            value={matchesSummary(t, competition.format, draft.rules)}
          />
        </SummaryBlock>
        <Separator />
        <SummaryBlock title={t("competitions.setup.review.rules")} onEdit={() => onEdit("rules")}>
          <Fact
            label={t("competitionRules.scoring.title")}
            value={pointsSummary(t, competition.format, draft.rules)}
          />
          <Fact
            label={t("competitions.setup.review.tiebreak")}
            value={reviewTiebreaks(t, competition.format)}
          />
          <Fact
            label={t("competitions.setup.review.validation")}
            value={t("competitions.setup.review.validationValue")}
          />
        </SummaryBlock>
        <Separator />
        <SummaryBlock
          title={t("competitions.setup.info.participants")}
          onEdit={() => onEdit("participants")}
        >
          <Fact
            label={t("competitions.setup.review.confirmed")}
            value={teamCountLabel(t, approved.length)}
          />
          {approved.length > 0 ? (
            <ul {...applyStyles(styles.names)}>
              {approved.map((entry) => (
                <li key={entry.id} {...applyStyles(styles.name)}>
                  {names.get(entry.teamId) ?? t("competitions.setup.review.teamFallback")}
                </li>
              ))}
            </ul>
          ) : (
            <p {...applyStyles(typography.caption, styles.factLabel)}>
              {t("competitions.setup.review.noTeams")}
            </p>
          )}
        </SummaryBlock>
      </div>
      <aside {...applyStyles(layout.side)}>
        <div {...applyStyles(styles.block)}>
          <h2 {...applyStyles(styles.title)}>{t("competitions.setup.review.preview")}</h2>
          <SetupCover
            src={competitionCoverSrc(competition.cover)}
            name={competition.name}
            meta={[
              competitionPlatformLabel(competition.platform),
              competitionDraftFormatLabel(competition.format, t),
              teamCountLabel(t, approved.length),
            ].join(" · ")}
          />
        </div>
        <Separator />
        <div {...applyStyles(styles.block)}>
          <h2 {...applyStyles(styles.title)}>{t("competitions.setup.review.readiness")}</h2>
          <ul {...applyStyles(styles.checks)}>
            <Check done={infoReady} label={t("competitions.setup.review.check.info")} />
            <Check done={rulesReady} label={t("competitions.setup.review.check.rules")} />
            <Check done={minimumMet} label={t("competitions.setup.review.check.minimum")} />
          </ul>
          {!minimumMet && (
            <p {...applyStyles(typography.caption, styles.factLabel)}>
              {t("competitions.setup.participants.missing", {
                count: competition.teams.min - approved.length,
              })}
            </p>
          )}
          <p {...applyStyles(typography.caption, styles.note)}>
            <InfoIcon
              aria-hidden
              size={20}
              style={{ color: "var(--muted-foreground)", flexShrink: 0 }}
            />
            {t("competitions.setup.review.datesLater")}
          </p>
          <p {...applyStyles(typography.caption, styles.note)}>
            <InfoIcon
              aria-hidden
              size={20}
              style={{ color: "var(--muted-foreground)", flexShrink: 0 }}
            />
            {t("competitions.setup.review.structureLocks")}
          </p>
        </div>
      </aside>
    </div>
  );
}

function SummaryBlock({
  title,
  onEdit,
  children,
}: {
  readonly title: string;
  readonly onEdit: () => void;
  readonly children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <section {...applyStyles(styles.block)}>
      <div {...applyStyles(styles.heading)}>
        <h3 {...applyStyles(styles.title)}>{title}</h3>
        <Button
          aria-label={t("competitions.setup.review.editSection", { section: title })}
          onClick={onEdit}
          type="button"
          dense
          variant="link"
        >
          <PencilSimpleIcon aria-hidden size={16} />
          {t("competitions.setup.review.edit")}
        </Button>
      </div>
      <div {...applyStyles(styles.facts)}>{children}</div>
    </section>
  );
}

function Fact({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div {...applyStyles(styles.fact)}>
      <span {...applyStyles(typography.caption, styles.factLabel)}>{label}</span>
      <span {...applyStyles(styles.factValue)}>{value}</span>
    </div>
  );
}

function Check({ done, label }: { readonly done: boolean; readonly label: string }) {
  const { t } = useI18n();
  const Icon = done ? CheckCircleIcon : CircleIcon;
  return (
    <li {...applyStyles(styles.check)}>
      <Icon aria-hidden size={20} {...applyStyles(done ? styles.checkMet : styles.checkOpen)} />
      <span>{label}</span>
      <span {...applyStyles(vis.srOnly)}>
        {t(
          done ? "competitions.setup.review.check.done" : "competitions.setup.review.check.pending",
        )}
      </span>
    </li>
  );
}
