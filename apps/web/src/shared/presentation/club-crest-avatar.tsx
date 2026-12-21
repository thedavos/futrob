"use client";

import { useState, type CSSProperties } from "react";
import * as stylex from "@stylexjs/stylex";
import { isEaClubCrestUrl } from "@futrob/ea-clubs";
import { applyProps, applyStyles, hasBrowserWindow, motion, type HostClassName } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { getSiteOrigin } from "@/shared/infrastructure/seo/site-origin.ts";
import { crestCanvasUrl, crestNeedsBacking } from "./crest-contrast.ts";
import { teamInitials } from "./initials-from-name.ts";

const styles = stylex.create({
  crest: { width: "2rem", height: "2rem" },
  root: {
    position: "relative",
    display: "grid",
    alignItems: "center",
    justifyItems: "center",
    justifyContent: "center",
    gridTemplateColumns: "minmax(0, 1fr)",
    width: "1.5rem",
    height: "1.5rem",
    flexShrink: 0,
    containerType: "inline-size",
  },
  image: {
    display: "block",
    width: "100%",
    height: "100%",
    objectFit: "contain",
    colorScheme: "light",
  },
  backing: {
    backgroundImage:
      "radial-gradient(circle closest-side, var(--foreground) 98%, transparent 100%)",
    padding: "11%",
  },
  shield: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    color: "color-mix(in oklab, var(--muted-foreground) 68%, var(--muted))",
    fill: "color-mix(in oklab, var(--muted), var(--foreground) 5%)",
  },
  initials: {
    position: "relative",
    fontSize: "clamp(0.5rem, 31cqi, 1.5rem)",
    lineHeight: 1,
    fontWeight: 700,
    letterSpacing: "-0.02em",
    color: colors.foreground,
    paddingBottom: "5cqi",
  },
});

function Shield({ loading = false }: { readonly loading?: boolean }) {
  return (
    <svg
      width="100%"
      height="100%"
      viewBox="0 0 40 40"
      {...applyStyles(styles.shield, loading && motion.pulse)}
    >
      <path
        d="M20 1 37 6l-1.5 14Q34 31 20 39 6 31 4.5 20L3 6Z"
        stroke="currentColor"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

type CrestProps = {
  readonly name: string;
  readonly imageUrl: string | null;
  readonly className?: HostClassName;
  readonly style?: CSSProperties;
  readonly watermark?: boolean;
};

function CrestContent({ name, imageUrl, watermark }: CrestProps) {
  const [status, setStatus] = useState<"loading" | "plain" | "backed" | "failed">("loading");
  const [displayOnly, setDisplayOnly] = useState(false);
  if (!imageUrl || status === "failed") {
    return (
      <>
        <Shield />
        <span {...applyStyles(styles.initials)}>{teamInitials(name)}</span>
      </>
    );
  }

  const anonymous = !displayOnly && isEaClubCrestUrl(imageUrl);
  function loaded(image: HTMLImageElement) {
    setStatus(!watermark && !displayOnly && crestNeedsBacking(image) ? "backed" : "plain");
  }
  function failed() {
    // A CDN that denies anonymous CORS may still allow the original image.
    if (anonymous) setDisplayOnly(true);
    else setStatus("failed");
  }

  return (
    <>
      {!watermark && status === "loading" && <Shield loading />}
      <img
        key={String(anonymous)}
        alt=""
        data-outline="none"
        data-slot="club-crest-image"
        crossOrigin={anonymous ? "anonymous" : undefined}
        decoding="async"
        height={64}
        width={64}
        loading="lazy"
        referrerPolicy="no-referrer"
        ref={(image) => {
          // Server-rendered images can finish before hydration.
          if (status === "loading" && image?.complete) {
            if (image.naturalWidth) loaded(image);
            else failed();
          }
        }}
        onLoad={(event) => loaded(event.currentTarget)}
        onError={failed}
        src={
          anonymous
            ? crestCanvasUrl(
                imageUrl,
                hasBrowserWindow() ? window.location.origin : getSiteOrigin(),
              )
            : imageUrl
        }
        {...applyStyles(styles.image, status === "backed" && styles.backing)}
      />
    </>
  );
}

export function ClubCrestAvatar({ className, style, ...props }: CrestProps) {
  return (
    <span
      aria-hidden="true"
      data-slot="club-crest-avatar"
      {...applyProps(className, style, styles.root)}
    >
      <CrestContent key={props.imageUrl} {...props} />
    </span>
  );
}

export function WorkspaceClubCrest({
  className = styles.crest,
  ...props
}: Omit<CrestProps, "watermark" | "style">) {
  return <ClubCrestAvatar {...props} className={className} />;
}
