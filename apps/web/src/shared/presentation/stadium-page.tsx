import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Logo, PageHeaderTitle, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import stadium from "@/assets/kickoff-stadium.svg";

const appear = stylex.keyframes({
  from: { opacity: 0, translate: "0 4px" },
  to: { opacity: 1, translate: "0 0" },
});

const short = "@media (max-height: 28rem)";

const styles = stylex.create({
  page: {
    minHeight: "100svh",
    position: "relative",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    isolation: "isolate",
    overflow: "clip",
    paddingInline: "1rem",
    paddingTop: { default: "4.5rem", [short]: "3.75rem" },
    paddingBottom: { default: "3rem", [short]: "1rem" },
    backgroundColor: colors.background,
    color: colors.foreground,
  },
  brand: {
    position: "absolute",
    top: { default: "1.25rem", [short]: "0.75rem" },
    zIndex: 1,
    left: { default: "1.5rem", [media.maxSm]: "1rem" },
    display: "flex",
    alignItems: "center",
    gap: "0.4375rem",
    fontWeight: 700,
  },
  logo: { width: "1.4375rem", height: "auto" },
  content: {
    width: "100%",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    textAlign: "center",
    isolation: "isolate",
    animationName: { default: appear, [media.reduceMotion]: "none" },
    animationDuration: "var(--duration-slow)",
    animationTimingFunction: "var(--ease-standard)",
  },
  // Anchor the pitch to the illustration so longer translations never push text into the stands.
  scene: {
    position: "relative",
    display: "grid",
    justifyItems: "center",
    width: "100%",
    marginBottom: { default: "2.25rem", [short]: "1rem" },
    pointerEvents: "none",
  },
  stadium: {
    position: "absolute",
    zIndex: -1,
    width: "calc(100% + 2rem)",
    maxWidth: "none",
    height: { default: "clamp(23rem, 55svh, 30rem)", [short]: "16rem" },
    top: "50%",
    left: "50%",
    translate: "-50% -34%",
    opacity: 0.8,
    maskImage: "linear-gradient(to bottom,transparent,black 10%,black 46%,transparent 62%)",
  },
  title: {
    textWrap: "balance",
    fontSize: { default: "var(--text-2xl)", [media.maxSm]: "var(--text-xl)" },
  },
  description: {
    marginTop: "0.625rem",
    marginInline: "auto",
    maxWidth: "21.5rem",
    textWrap: "pretty",
    color: colors.mutedForeground,
  },
  actions: {
    width: "100%",
    display: "grid",
    justifyItems: "center",
    marginTop: { default: "1.5rem", [short]: "1rem" },
  },
});

export function StadiumPage({
  illustration,
  title,
  description,
  messageRole,
  children,
}: Readonly<{
  illustration: ReactNode;
  title: string;
  description: string;
  messageRole?: "alert" | "status";
  children: ReactNode;
}>) {
  return (
    <main {...applyStyles(styles.page)}>
      <div {...applyStyles(typography.title, styles.brand)}>
        <Logo {...applyStyles(styles.logo)} />
        Futrob
      </div>
      <div {...applyStyles(styles.content)}>
        <div {...applyStyles(styles.scene)} aria-hidden="true">
          <img src={stadium} alt="" data-outline="none" {...applyStyles(styles.stadium)} />
          {illustration}
        </div>
        <div role={messageRole}>
          <PageHeaderTitle className={styles.title}>{title}</PageHeaderTitle>
          <p {...applyStyles(typography.body, styles.description)}>{description}</p>
        </div>
        <div {...applyStyles(styles.actions)}>{children}</div>
      </div>
    </main>
  );
}
