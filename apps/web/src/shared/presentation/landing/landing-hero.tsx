"use client";

import * as stylex from "@stylexjs/stylex";
import { applyStyles, Body, Button, ButtonIcon, Caption, typography } from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { ArrowRightIcon, CheckIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";

import stadium from "@/assets/landing-stadium.webp";
import stadiumSmall from "@/assets/landing-stadium-small.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LandingLabel } from "./landing-section.tsx";
import { FinalScore } from "./final-score.tsx";
import { ORGANIZER_SIGNUP_SEARCH } from "./organizer-signup.ts";

const riseIn = stylex.keyframes({
  from: { opacity: 0, translate: "0 0.75rem" },
  to: { opacity: 1, translate: "0 0" },
});

const styles = stylex.create({
  hero: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
  },
  art: {
    position: "absolute",
    zIndex: -1,
    right: { default: 0, [media.md]: "max(0px, 50% - 52rem)" },
    bottom: 0,
    width: { default: "100%", [media.md]: "min(75%, 72rem, max(63rem, 128svh))" },
    height: { default: "min(120vw, 35rem)", [media.md]: "100%" },
    outlineStyle: "none",
    objectFit: "cover",
    objectPosition: { default: "60% 72%", [media.md]: "50% 70%", [media.lg]: "60% 58%" },
    maskImage: {
      default: "linear-gradient(to bottom, transparent, black 18%, black 70%, transparent)",
      "@media (48rem <= width < 104rem)":
        "linear-gradient(to right, transparent, black 46%), linear-gradient(to bottom, transparent, black 14%, black 76%, transparent)",
      "@media (min-width: 104rem)":
        "linear-gradient(to right, transparent, black 42%, black 85%, transparent), linear-gradient(to bottom, transparent, black 14%, black 76%, transparent)",
    },
    maskComposite: "intersect",
  },
  inner: {
    marginInline: "auto",
    maxWidth: "80rem",
    paddingInline: { default: space.s5, [media.sm]: space.s8 },
    display: "grid",
    gridTemplateColumns: { default: "minmax(0, 1fr)", [media.md]: "repeat(2, minmax(0, 1fr))" },
    alignItems: "center",
    minHeight: { [media.md]: "clamp(36rem, 72svh, min(76vw, 46rem))", default: null },
    paddingBlock: { default: space.s6, [media.md]: space.s8 },
  },
  copy: {
    display: "flex",
    flexDirection: "column",
    gap: { default: space.s4, [media.md]: space.s6 },
    minWidth: 0,
    maxWidth: "38rem",
  },
  heading: { containerType: "inline-size", display: "grid", gap: space.s4 },
  headline: { fontSize: "min(17cqi, 6.5rem)" },
  line: {
    display: "block",
    animationName: riseIn,
    animationDuration: "var(--duration-slow)",
    animationTimingFunction: "var(--ease-emphasized)",
    animationFillMode: "both",
  },
  highlight: { color: colors.primary, animationDelay: "var(--duration-fast)" },
  subtitle: {
    maxWidth: "43ch",
    fontSize: { default: "var(--text-base)", [media.lg]: "var(--text-lg)" },
    color: "color-mix(in oklab, var(--foreground) 74%, var(--background))",
  },
  actions: { display: "flex", flexWrap: "wrap", gap: space.s2 },
  actionIcon: { display: { default: "none", "@media (min-width: 25rem)": "inline-flex" } },
  action: { flexGrow: { default: 1, [media.sm]: 0 } },
  facts: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexWrap: "wrap",
    columnGap: space.s4,
    rowGap: space.s1,
  },
  fact: { display: "flex", alignItems: "center", gap: space.s1 },
  check: { color: colors.primary },
  match: {
    justifySelf: "center",
    alignSelf: "end",
    width: "100%",
    maxWidth: "29rem",
    marginTop: { default: "min(66vw, 21rem)", [media.md]: 0 },
    animationName: riseIn,
    animationDelay: "calc(2 * var(--duration-fast))",
    animationDuration: "var(--duration-slow)",
    animationFillMode: "both",
    animationTimingFunction: "var(--ease-emphasized)",
  },
});

const FACT_KEYS = ["landing.hero.facts.free", "landing.hero.facts.noCard"] as const;

export function LandingHero() {
  const { t } = useI18n();
  return (
    <section {...applyStyles(styles.hero)}>
      <img
        alt=""
        fetchPriority="high"
        src={stadium}
        srcSet={`${stadiumSmall} 768w, ${stadium} 1536w`}
        sizes="(min-width: 64rem) min(75vw, 72rem), (min-width: 48rem) 100vw, 150vw"
        {...applyStyles(styles.art)}
      />
      <div {...applyStyles(styles.inner)}>
        <div {...applyStyles(styles.copy)}>
          <hgroup {...applyStyles(styles.heading)}>
            <LandingLabel>{t("landing.hero.kicker")}</LandingLabel>
            <h1 {...applyStyles(typography.host, typography.headline, styles.headline)}>
              <span {...applyStyles(styles.line)}>{t("landing.hero.title.line1")}</span>{" "}
              <span {...applyStyles(styles.line, styles.highlight)}>
                {t("landing.hero.title.line2")}
              </span>
            </h1>
          </hgroup>
          <Body size="lg" {...applyStyles(styles.subtitle)}>
            {t("landing.hero.subtitle")}
          </Body>
          <div {...applyStyles(styles.actions)}>
            <Button
              render={<Link search={ORGANIZER_SIGNUP_SEARCH} to="/signup" />}
              {...applyStyles(styles.action)}
            >
              {t("landing.hero.cta.primary")}{" "}
              <ButtonIcon {...applyStyles(styles.actionIcon)}>
                <ArrowRightIcon weight="bold" />
              </ButtonIcon>
            </Button>
            <Button render={<a href="#demo" />} variant="outline" {...applyStyles(styles.action)}>
              <MagnifyingGlassIcon aria-hidden="true" {...applyStyles(styles.actionIcon)} />
              {t("landing.hero.cta.search")}
            </Button>
          </div>
          <ul aria-label={t("landing.hero.facts.label")} {...applyStyles(styles.facts)}>
            {FACT_KEYS.map((key) => (
              <li key={key} {...applyStyles(styles.fact)}>
                <CheckIcon aria-hidden="true" weight="bold" {...applyStyles(styles.check)} />
                <Caption as="span">{t(key)}</Caption>
              </li>
            ))}
          </ul>
        </div>
        <div {...applyStyles(styles.match)}>
          <FinalScore />
        </div>
      </div>
    </section>
  );
}
