import * as stylex from "@stylexjs/stylex";
import { applyStyles } from "@futrob/ui";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { CrestWatermark } from "@/shared/presentation/crest-watermark.tsx";

const compact = "@container (max-width: 24rem)";
const styles = stylex.create({
  watermark: {
    position: "absolute",
    pointerEvents: "none",
    opacity: 0.11,
    filter: "grayscale(1)",
    fontSize: { default: "16rem", [compact]: "10rem" },
    zIndex: 0,
  },
  left: { left: "-5rem", bottom: 0 },
  right: { right: "-5rem", top: 0 },
  shield: {
    width: "1em",
    height: "1em",
  },
});

export function TeamShield({ name }: { readonly name: string }) {
  return <ClubCrestAvatar name={name} imageUrl={null} className={styles.shield} />;
}

export function TeamWatermark({
  name,
  imageUrl,
  side,
}: {
  readonly name: string;
  readonly imageUrl?: string | null;
  readonly side: "home" | "away";
}) {
  if (imageUrl) return <CrestWatermark name={name} imageUrl={imageUrl} side={side} />;
  return (
    <span {...applyStyles(styles.watermark, side === "home" ? styles.left : styles.right)}>
      <TeamShield name={name} />
    </span>
  );
}
