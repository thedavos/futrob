import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Logo, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

// Each scene holds for 4s and blends for 2s. Keep the player opaque underneath
// and hide the cup only once the team covers it, so the panel never fades to black.
const cupFade = stylex.keyframes({
  "0%, 22.222%": { opacity: 0 },
  "33.333%, 66.667%": { opacity: 1 },
  "77.778%, 100%": { opacity: 0 },
});

const teamFade = stylex.keyframes({
  "0%, 55.556%": { opacity: 0 },
  "66.667%, 88.889%": { opacity: 1 },
  "100%": { opacity: 0 },
});

// Browsers download eager images inside display: none, so below `media.lg`, where
// the panel is hidden, the hero resolves to an inline blank pixel. Keep in sync with `media.lg`.
const belowLg = "(max-width: 63.999rem)";
const blankImage = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

const styles = stylex.create({
  main: {
    display: "grid",
    minHeight: "100svh",
    backgroundColor: colors.background,
    color: colors.foreground,
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.lg]: "min(50%, max(700px, 100% - 100svh)) minmax(0, 1fr)",
    },
  },
  formPanel: {
    position: "relative",
    display: "flex",
    minHeight: "100svh",
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
    color: colors.foreground,
  },
  brand: {
    position: "absolute",
    insetInlineStart: {
      default: "1.25rem",
      [media.sm]: "2rem",
    },
    top: "max(1.5rem, env(safe-area-inset-top))",
  },
  logo: {
    height: "2.75rem",
    width: "auto",
  },
  form: {
    display: "flex",
    width: "100%",
    maxWidth: "28rem",
    flexDirection: "column",
    alignItems: "stretch",
    gap: "2rem",
    paddingInline: {
      default: "1rem",
      [media.sm]: "3rem",
    },
    paddingTop: "max(2.5rem, env(safe-area-inset-top))",
    paddingBottom: "max(2.5rem, env(safe-area-inset-bottom))",
  },
  visual: {
    position: "relative",
    display: {
      default: "none",
      [media.lg]: "flex",
    },
    overflow: "hidden",
    minHeight: {
      default: null,
      [media.lg]: "100svh",
    },
    flexDirection: {
      default: null,
      [media.lg]: "column",
    },
    justifyContent: {
      default: null,
      [media.lg]: "flex-end",
    },
    padding: {
      default: null,
      [media.lg]: "3rem",
      [media.xl]: "clamp(3rem, 20svh - 6.25rem, 5rem)",
    },
  },
  image: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    objectPosition: "center 30%",
  },
  slide: {
    display: { default: "block", [media.reduceMotion]: "none" },
    opacity: 0,
    animationDuration: "18s",
    animationIterationCount: "infinite",
    animationTimingFunction: "ease-in-out",
  },
  cup: {
    animationName: cupFade,
    objectPosition: "center top",
  },
  team: {
    animationName: teamFade,
  },
  wash: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundImage:
      "linear-gradient(to top, color-mix(in oklab, var(--background) 85%, transparent), color-mix(in oklab, var(--background) 40%, transparent), color-mix(in oklab, var(--background) 15%, transparent))",
  },
  copy: {
    containerType: "inline-size",
    position: "relative",
    zIndex: 10,
    display: "flex",
    maxWidth: "36rem",
    flexDirection: "column",
    gap: "1.5rem",
    color: colors.foreground,
  },
  headline: {
    fontSize: "min(12cqi, 6.75svh, var(--text-6xl))",
  },
  highlight: {
    color: colors.primary,
  },
  support: {
    fontSize: "1.125rem",
    lineHeight: "1.75rem",
    color: colors.mutedForeground,
  },
});

export function AuthTunnelShell({ children }: Readonly<{ children: ReactNode }>) {
  const { t } = useI18n();
  return (
    <main {...applyStyles(styles.main)}>
      <section {...applyStyles(styles.formPanel)}>
        <header {...applyStyles(styles.brand)}>
          <Logo className={styles.logo} title="Futrob" />
        </header>

        <div {...applyStyles(styles.form)}>{children}</div>
      </section>

      <section {...applyStyles(styles.visual)}>
        <picture>
          <source media={belowLg} srcSet={blankImage} />
          <img
            alt=""
            aria-hidden="true"
            src="/auth/tunnel-hero.webp"
            {...applyStyles(styles.image)}
          />
        </picture>
        <img
          alt=""
          aria-hidden="true"
          loading="lazy"
          src="/auth/tunnel-cup.webp"
          {...applyStyles(styles.image, styles.slide, styles.cup)}
        />
        <img
          alt=""
          aria-hidden="true"
          loading="lazy"
          src="/auth/tunnel-team.webp"
          {...applyStyles(styles.image, styles.slide, styles.team)}
        />
        <div aria-hidden="true" {...applyStyles(styles.wash)} />

        <div {...applyStyles(styles.copy)}>
          <p {...applyStyles(typography.display, styles.headline)}>
            {t("auth.tunnel.headlinePrefix")}{" "}
            <span {...applyStyles(styles.highlight)}>{t("auth.tunnel.headlineHighlight")}</span>
            {t("auth.tunnel.headlineSuffix")}
          </p>
          <p {...applyStyles(typography.body, styles.support)}>{t("auth.tunnel.support")}</p>
        </div>
      </section>
    </main>
  );
}
