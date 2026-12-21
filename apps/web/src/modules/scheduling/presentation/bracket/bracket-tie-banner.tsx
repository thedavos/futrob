import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { ScalesIcon } from "@phosphor-icons/react";
import { applyStyles, Caption, Heading, Text, vis } from "@futrob/ui";
import { colors, corner, space } from "@futrob/ui/styles/tokens.stylex";
import stadium from "@/assets/landing-stadium-small.webp";
import trophy from "@/assets/trophy-cup.webp";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type { FixtureEncounterView } from "../competition-fixture-view.ts";
import { fixtureTieTeamsLabel } from "../competition-fixture-labels.ts";
import type { FixtureTie } from "../fixture-ties.ts";
import { tiePlaceLabel, tieSummary } from "../fixture-tie-panel.tsx";

const small = "@container (max-width: 32rem)";
const styles = stylex.create({
  banner: {
    isolation: "isolate",
    position: "relative",
    backgroundColor: colors.surface,
    borderRadius: corner.xl,
    overflow: "hidden",
    padding: space.s4,
  },
  stadium: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    objectPosition: "50% 45%",
    zIndex: -3,
  },
  shade: {
    position: "absolute",
    inset: 0,
    backgroundImage:
      "linear-gradient(114deg, transparent 66%, color-mix(in srgb, var(--primary) 28%, transparent) 66% 66.5%, transparent 66.5%), linear-gradient(90deg, var(--surface), color-mix(in srgb, var(--surface) 92%, transparent) 36%, color-mix(in srgb, var(--background) 35%, transparent) 82%)",
    zIndex: -2,
  },
  trophy: {
    position: "absolute",
    top: "4%",
    right: { default: "3%", [small]: 0 },
    width: { default: "22%", [small]: "28%" },
    height: "92%",
    objectFit: "contain",
    transform: "rotate(9deg)",
    zIndex: -1,
  },
  copy: {
    maxWidth: { default: "65%", [small]: "76%" },
    overflowWrap: "anywhere",
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: space.s1,
  },
  kicker: { display: "inline-flex", alignItems: "center", gap: space.s2, color: colors.primary },
  title: { textWrap: "balance", fontSize: "var(--typo-title-size)" },
  action: { marginTop: space.s2 },
});

export function BracketTieBanner({
  tie,
  encounter,
  t,
  children,
}: {
  readonly tie: FixtureTie;
  readonly encounter?: FixtureEncounterView;
  readonly t: Translator;
  readonly children: ReactNode;
}) {
  const rival = encounter?.[tie.side === "home" ? "away" : "home"];
  const team = rival?.kind === "team" ? rival.name : null;
  return (
    <section aria-label={t("fixture.tie.title")} {...applyStyles(styles.banner)}>
      <img src={stadium} data-outline="none" alt="" {...applyStyles(styles.stadium)} />
      <div {...applyStyles(styles.shade)} />
      <img src={trophy} data-outline="none" alt="" {...applyStyles(styles.trophy)} />
      <div {...applyStyles(styles.copy)}>
        <Caption as="span" className={styles.kicker}>
          <ScalesIcon aria-hidden size={16} />
          {t("bracket.status.tie")}
        </Caption>
        <Heading as="h2" className={styles.title}>
          {team ? t("bracket.tie.rival", { team }) : tiePlaceLabel(tie, t)}
        </Heading>
        <Text as="p">
          {t("bracket.tie.teams", { teams: fixtureTieTeamsLabel(tie.candidates, t) })}
        </Text>
        <span {...applyStyles(vis.srOnly)}>{tieSummary(tie, t)}</span>
        {children ? (
          <div {...applyStyles(styles.action)}>{children}</div>
        ) : (
          <Caption as="p">{t("fixture.tie.waiting")}</Caption>
        )}
      </div>
    </section>
  );
}
