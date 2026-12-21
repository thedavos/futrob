import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, type StyleXStyles } from "@futrob/ui";
import backgroundMatchUrl from "@/assets/background-match.webp";
import { CrestWatermark } from "@/shared/presentation/crest-watermark.tsx";

const styles = stylex.create({
  root: {
    position: "relative",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    alignSelf: "stretch",
    width: "100%",
    minHeight: "min-content",
  },
  backdrop: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    pointerEvents: "none",
    zIndex: 0,
  },
});

type Club = { readonly imageUrl: string | null; readonly name: string };
type PitchArt = { readonly home: Club; readonly away: Club } | { readonly watermarks: ReactNode };

export function MatchPitchSurface({
  children,
  className,
  ...art
}: PitchArt & {
  readonly children: ReactNode;
  readonly className?: StyleXStyles;
}) {
  return (
    <div {...applyStyles(styles.root, className)}>
      <img
        alt=""
        aria-hidden="true"
        data-match-backdrop=""
        data-outline="none"
        src={backgroundMatchUrl}
        {...applyStyles(styles.backdrop)}
      />
      {"watermarks" in art ? (
        art.watermarks
      ) : (
        <>
          <CrestWatermark imageUrl={art.home.imageUrl} name={art.home.name} side="home" />
          <CrestWatermark imageUrl={art.away.imageUrl} name={art.away.name} side="away" />
        </>
      )}
      {children}
    </div>
  );
}
