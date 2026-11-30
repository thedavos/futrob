"use client";

import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { CheckCircleIcon, CircleIcon, InfoIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import { applyStyles, Button, Card, CardContent, Separator, typography, vis } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import type { CompetitionDraftDto, CompetitionEntryDto, TeamDto } from "@futrob/api-contracts";
import { timeZoneLabel } from "@/shared/presentation/time-zone-options.ts";
import backgroundStripesUrl from "@/assets/background-stripes.webp";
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
import { StepHeading } from "./competition-setup-fields.tsx";

const styles = stylex.create({
  columns: {
    display: "grid",
    alignItems: "start",
    gap: "1rem",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.lg]: "minmax(0, 1.5fr) minmax(18rem, 0.85fr)",
    },
  },
  cardBody: {
    display: "grid",
    gap: "1.5rem",
    padding: {
      default: "1.25rem",
      [media.sm]: "2rem",
    },
  },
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
    gap: "0.25rem 1rem",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.sm]: "8rem minmax(0, 1fr)",
    },
  },
  factLabel: {
    margin: 0,
    color: colors.mutedForeground,
  },
  factValue: {
    margin: 0,
    fontWeight: 600,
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
  preview: {
    display: "grid",
    justifyItems: "center",
    gap: "0.75rem",
    borderRadius: "var(--corner-lg)",
    padding: "1.5rem 1rem",
    textAlign: "center",
    backgroundColor: colors.background,
    backgroundRepeat: "no-repeat",
    backgroundPosition: "center",
    backgroundSize: "cover",
  },
  artwork: {
    width: "8rem",
    height: "8rem",
    objectFit: "contain",
  },
  previewName: {
    margin: 0,
    fontWeight: 600,
  },
  meta: {
    display: "grid",
    gap: "0.125rem",
    color: colors.mutedForeground,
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
  onEdit,
}: {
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
    competition.gameEdition,
    competition.platform,
    competition.region,
    competition.timeZone,
  ].every((value) => value.trim().length > 0);
  const rulesReady = rulesArePublishable(competition.format, draft.rules);
  const minimumMet = approved.length >= competition.teams.min;
  const preview = applyStyles(styles.preview);

  return (
    <div {...applyStyles(styles.columns)}>
      <Card>
        <CardContent className={styles.cardBody}>
          <StepHeading
            copy={t("competitions.setup.review.copy")}
            title={t("competitions.setup.review.title")}
          />
          <SummaryBlock
            title={t("competitions.setup.info.title")}
            onEdit={() => onEdit("information")}
          >
            <Fact label={t("competitions.setup.review.name")} value={competition.name} />
            <Fact label={t("competitions.setup.info.edition")} value={competition.gameEdition} />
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
        </CardContent>
      </Card>
      <Card>
        <CardContent className={styles.cardBody}>
          <div {...applyStyles(styles.block)}>
            <h2 {...applyStyles(styles.title)}>{t("competitions.setup.review.preview")}</h2>
            <div
              {...preview}
              style={{
                ...preview.style,
                backgroundImage: `url(${backgroundStripesUrl})`,
              }}
            >
              <img
                alt=""
                data-outline="none"
                src={competitionCoverSrc(competition.cover)}
                {...applyStyles(styles.artwork)}
              />
              <p {...applyStyles(styles.previewName)}>{competition.name}</p>
              <div {...applyStyles(typography.caption, styles.meta)}>
                <span>
                  {competition.gameEdition} · {competitionPlatformLabel(competition.platform)}
                </span>
                <span>
                  {competitionDraftFormatLabel(competition.format, t)} ·{" "}
                  {teamCountLabel(t, approved.length)}
                </span>
              </div>
            </div>
          </div>
          <Separator />
          <div {...applyStyles(styles.block)}>
            <h2 {...applyStyles(styles.title)}>{t("competitions.setup.review.readiness")}</h2>
            <ul {...applyStyles(styles.checks)}>
              <Check done={infoReady} label={t("competitions.setup.review.check.info")} />
              <Check done={rulesReady} label={t("competitions.setup.review.check.rules")} />
              <Check done={minimumMet} label={t("competitions.setup.review.check.minimum")} />
            </ul>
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
        </CardContent>
      </Card>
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
          variant="ghost"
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
