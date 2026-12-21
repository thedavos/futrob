import * as stylex from "@stylexjs/stylex";
import { applyStyles, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import stadium from "@/assets/landing-stadium-small.webp";

const styles = stylex.create({
  preview: {
    position: "relative",
    display: "grid",
    isolation: "isolate",
    justifyItems: "center",
    gap: "0.375rem",
    borderRadius: "var(--corner-xl)",
    overflow: "hidden",
    padding: "1rem",
    textAlign: "center",
    backgroundColor: colors.background,
  },
  image: {
    position: "absolute",
    zIndex: -2,
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    opacity: 0.55,
  },
  shade: {
    position: "absolute",
    zIndex: -1,
    inset: 0,
    backgroundImage: "linear-gradient(0deg,#101214f7 0%,#101214d9 30%,#10121429 100%)",
  },
  artwork: { width: "6rem", height: "6rem", objectFit: "contain" },
  name: { margin: 0, fontWeight: 600, overflowWrap: "anywhere", minWidth: 0 },
  meta: { color: colors.mutedForeground },
});
export function SetupCover({
  src,
  name,
  meta,
}: {
  readonly src: string;
  readonly name: string;
  readonly meta: string;
}) {
  return (
    <div {...applyStyles(styles.preview)}>
      <img src={stadium} alt="" data-outline="none" {...applyStyles(styles.image)} />
      <span aria-hidden {...applyStyles(styles.shade)} />
      <img src={src} alt="" data-outline="none" {...applyStyles(styles.artwork)} />
      <p {...applyStyles(typography.title, styles.name)}>{name}</p>
      <span {...applyStyles(typography.caption, styles.meta)}>{meta}</span>
    </div>
  );
}
