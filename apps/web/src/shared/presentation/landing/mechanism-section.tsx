"use client";

import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Badge, Body, Button, Caption, Card, typography } from "@futrob/ui";
import { colors, corner, space } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import {
  ArrowClockwiseIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  TrophyIcon,
} from "@phosphor-icons/react";

import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CUP_CHAMPION, CUP_RUNNER_UP } from "./cup-bracket.model.ts";
import { FictionalCrest } from "./fictional-crest.tsx";
import { LandingSection } from "./landing-section.tsx";

const STAGES = {
  sync: { next: "selection", badge: "info" },
  selection: { next: "approval", badge: "warning" },
  approval: { next: "publication", badge: "warning" },
  publication: { next: "sync", badge: "approved" },
} as const;

const MATCHES = [
  { time: "20:30", score: "0–0", final: false },
  { time: "21:00", score: CUP_CHAMPION.lastScore, final: true },
  { time: "21:30", score: "1–3", final: false },
] as const;

const styles = stylex.create({
  example: {
    display: "flex",
    flexDirection: "column",
    gap: space.s5,
    padding: { default: space.s4, [media.sm]: space.s8 },
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s3,
    flexWrap: "wrap",
  },
  title: { display: "flex", alignItems: "center", gap: space.s2 },
  trophy: { color: colors.emphasis },
  matches: { display: "grid", gap: space.s2, listStyle: "none", padding: 0, margin: 0 },
  match: {
    display: "grid",
    gridTemplateColumns: "1fr auto 1fr",
    alignItems: "center",
    gap: space.s3,
    paddingBlock: space.s3,
    paddingInline: space.s4,
    backgroundColor: colors.background,
    borderRadius: corner.lg,
    fontVariantNumeric: "tabular-nums",
  },
  selected: { outlineStyle: "solid", outlineWidth: 1, outlineColor: colors.primary },
  time: { color: colors.mutedForeground },
  score: { display: "flex", gap: space.s4, alignItems: "center" },
  crest: { width: "1.75rem" },
  check: { justifySelf: "end", color: colors.primary },
  footer: {
    display: "flex",
    justifyContent: "space-between",
    gap: space.s3,
    alignItems: "center",
    flexWrap: "wrap",
  },
  note: { minHeight: "4.65em", marginTop: space.s2 },
  participants: { textAlign: "center", fontWeight: 600 },
  progress: { display: "flex", gap: space.s1 },
  segment: {
    height: "0.25rem",
    width: "1.25rem",
    backgroundColor: colors.border,
    borderRadius: corner.full,
  },
  passed: { backgroundColor: colors.primary },
});

/** A guided example. Scores and actions are local to this fictional final. */
export function MechanismSection() {
  const { t } = useI18n();
  const [stage, setStage] = useState<keyof typeof STAGES>("sync");
  const current = STAGES[stage];
  const stages = Object.keys(STAGES);
  const step = stages.indexOf(stage);
  const published = stage === "publication";
  return (
    <LandingSection
      id="mecanismo"
      label={t("landing.nav.howItWorks")}
      subtitle={t("landing.mechanism.subtitle")}
      title={t("landing.mechanism.title")}
    >
      <Card {...applyStyles(styles.example)}>
        <div {...applyStyles(styles.header)}>
          <span {...applyStyles(typography.label, styles.title)}>
            <TrophyIcon
              aria-hidden="true"
              weight="fill"
              size={20}
              {...applyStyles(styles.trophy)}
            />
            {t("landing.hero.final")}
          </span>
          <Caption as="span">{t("landing.mechanism.example")}</Caption>
        </div>
        <div {...applyStyles(typography.body, styles.participants)}>
          {t("encounter.title", { home: CUP_CHAMPION.name, away: CUP_RUNNER_UP.name })}
        </div>
        <ul {...applyStyles(styles.matches)}>
          {MATCHES.map((match) => {
            const selected = match.final && stage !== "sync";
            return (
              <li key={match.time} {...applyStyles(styles.match, selected && styles.selected)}>
                <span {...applyStyles(typography.body, styles.time)}>{match.time}</span>
                <span {...applyStyles(typography.title, styles.score)}>
                  <FictionalCrest crest={CUP_CHAMPION.crest} {...applyStyles(styles.crest)} />
                  {match.score}
                  <FictionalCrest crest={CUP_RUNNER_UP.crest} {...applyStyles(styles.crest)} />
                </span>
                {selected ? (
                  <CheckCircleIcon
                    aria-hidden="true"
                    size={22}
                    weight="fill"
                    {...applyStyles(styles.check)}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
        <div aria-live="polite" aria-atomic="true">
          <Badge variant={current.badge}>{t(`landing.mechanism.${stage}.title`)}</Badge>
          <Body {...applyStyles(styles.note)}>{t(`landing.mechanism.${stage}.description`)}</Body>
        </div>
        <div {...applyStyles(styles.footer)}>
          <div aria-hidden="true" {...applyStyles(styles.progress)}>
            {stages.map((key, index) => (
              <span key={key} {...applyStyles(styles.segment, index <= step && styles.passed)} />
            ))}
          </div>
          <Button
            onClick={() => setStage(current.next)}
            variant={published ? "outline" : "default"}
          >
            {t(`landing.mechanism.${stage}.action`)}
            {published ? (
              <ArrowClockwiseIcon aria-hidden="true" />
            ) : (
              <ArrowRightIcon aria-hidden="true" />
            )}
          </Button>
        </div>
      </Card>
    </LandingSection>
  );
}
