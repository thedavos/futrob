"use client";

import { useState, type CSSProperties } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyProps, applyStyles, type HostClassName } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { initialsFromName } from "@/shared/presentation/initials-from-name.ts";

const styles = stylex.create({
  root: {
    position: "relative",
    display: "flex",
    width: "1rem",
    height: "1rem",
    flexShrink: 0,
    color: colors.mutedForeground,
  },
  framed: {
    overflow: "hidden",
    borderRadius: "var(--corner-full)",
  },
  framedChip: {
    backgroundColor: colors.muted,
  },
  unframed: {
    backgroundColor: "transparent",
  },
  image: {
    width: "100%",
    height: "100%",
    objectFit: "contain",
    colorScheme: "light",
  },
  imageUnframed: {
    outlineWidth: 0,
    outlineStyle: "none",
  },
  fallback: {
    display: "flex",
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "0.625rem",
    lineHeight: 1,
    fontWeight: 500,
  },
});

/** Crests are square; CSS sets the rendered size, these attributes only give the aspect ratio. */
const CREST_INTRINSIC_PX = 64;

export function ClubCrestAvatar({
  name,
  imageUrl,
  className,
  style,
  fallbackClassName,
  framed = true,
}: {
  readonly name: string;
  readonly imageUrl: string | null;
  readonly className?: HostClassName;
  readonly style?: CSSProperties;
  readonly fallbackClassName?: HostClassName;
  readonly framed?: boolean;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = imageUrl !== null && failedUrl === imageUrl;
  const showImage = Boolean(imageUrl) && !failed;

  return (
    <span
      aria-hidden="true"
      data-slot="club-crest-avatar"
      {...applyProps(
        className,
        style,
        styles.root,
        framed ? styles.framed : styles.unframed,
        framed && !showImage && styles.framedChip,
      )}
    >
      {imageUrl && !failed ? (
        <img
          alt=""
          data-outline={framed ? undefined : "none"}
          data-slot="club-crest-image"
          decoding="async"
          // Crests repeat down long tables: reserve a square box and fetch them as they scroll in.
          height={CREST_INTRINSIC_PX}
          loading="lazy"
          onError={() => setFailedUrl(imageUrl)}
          referrerPolicy="no-referrer"
          src={imageUrl}
          width={CREST_INTRINSIC_PX}
          {...applyStyles(styles.image, !framed && styles.imageUnframed)}
        />
      ) : (
        <span {...applyProps(fallbackClassName, undefined, styles.fallback)}>
          {initialsFromName(name)}
        </span>
      )}
    </span>
  );
}
