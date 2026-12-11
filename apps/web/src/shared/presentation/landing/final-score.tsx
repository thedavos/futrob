import * as stylex from "@stylexjs/stylex";
import { applyStyles, elevation, typography } from "@futrob/ui";
import { colors, corner, space } from "@futrob/ui/styles/tokens.stylex";
import { ArrowUpRightIcon, SealCheckIcon, TrophyIcon } from "@phosphor-icons/react";

import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CUP_CHAMPION, CUP_RUNNER_UP } from "./cup-bracket.model.ts";
import { FictionalCrest } from "./fictional-crest.tsx";

const styles = stylex.create({
  card: {
    display: "block",
    borderRadius: corner.xl,
    paddingInline: space.s5,
    backgroundColor: colors.surface,
    transitionDuration: "var(--duration-normal)",
    transitionProperty: "translate",
    translate: { default: "0 0", ":hover": "0 -0.25rem" },
    containerType: "inline-size",
  },
  top: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s2,
    paddingBlock: space.s3,
    borderBottomStyle: "solid",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  label: { display: "flex", alignItems: "center", gap: space.s2, color: colors.mutedForeground },
  trophy: { color: colors.emphasis },
  scoreline: {
    display: "grid",
    gridTemplateColumns: "1fr auto 1fr",
    alignItems: "center",
    textAlign: "center",
    paddingBlock: space.s4,
    gap: space.s2,
  },
  team: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: space.s1,
    fontWeight: 700,
    fontSize: "clamp(0.75rem, 4cqi, 0.875rem)",
  },
  crest: { width: "clamp(2rem, 11cqi, 3rem)" },
  score: {
    fontSize: "clamp(2rem, 11cqi, 3rem)",
    fontWeight: 700,
  },
  status: {
    marginTop: space.s2,
    display: "flex",
    alignItems: "center",
    gap: space.s1,
    justifyContent: "center",
    color: colors.primary,
    fontWeight: 700,
  },
});

export function FinalScore() {
  const { t } = useI18n();
  return (
    <a href="#portal" {...applyStyles(styles.card, elevation.md)}>
      <div {...applyStyles(styles.top, typography.caption)}>
        <span {...applyStyles(styles.label)}>
          <TrophyIcon aria-hidden="true" size={16} weight="fill" {...applyStyles(styles.trophy)} />
          {t("landing.hero.final")}
        </span>
        <span {...applyStyles(styles.label)}>
          {t("landing.hero.cta.secondary")}
          <ArrowUpRightIcon aria-hidden="true" />
        </span>
      </div>
      <div {...applyStyles(styles.scoreline)}>
        <span {...applyStyles(styles.team)}>
          <FictionalCrest crest={CUP_CHAMPION.crest} {...applyStyles(styles.crest)} />
          {CUP_CHAMPION.name}
        </span>
        <div>
          <div {...applyStyles(typography.score, styles.score)}>
            {CUP_CHAMPION.lastScore.replace("–", " – ")}
          </div>
          <span {...applyStyles(typography.label, styles.status)}>
            <SealCheckIcon weight="fill" aria-hidden="true" size={16} />
            {t("landing.hero.official")}
          </span>
        </div>
        <span {...applyStyles(styles.team)}>
          <FictionalCrest crest={CUP_RUNNER_UP.crest} {...applyStyles(styles.crest)} />
          {CUP_RUNNER_UP.name}
        </span>
      </div>
    </a>
  );
}
