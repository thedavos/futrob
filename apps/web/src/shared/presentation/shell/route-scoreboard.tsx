import { useId, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import frame from "@/assets/scoreboard-frame.svg";
import { StadiumPage } from "../stadium-page.tsx";

const short = "@media (max-height: 28rem)";
const styles = stylex.create({
  board: {
    width: { default: "min(100%, 18.625rem)", [media.maxSm]: "min(100%, 15rem)" },
    maxWidth: { default: "100%", [short]: "13rem" },
    position: "relative",
    color: colors.primary,
  },
  frame: { display: "block", width: "100%", height: "auto" },
  leds: { position: "absolute", inset: 0, width: "100%", height: "100%" },
});

type Signal = "notFound" | "pause";

// The paths select whole 8 × 8 cells in the LED grid of the frame.
const four = "M32 0H48V48H56V64H48V88H32V64H0V32H8V24H16V16H24V8H32ZM16 48H32V24H24V32H16Z";
const zero = "M8 0H48V8H56V80H48V88H8V80H0V8H8ZM16 16V72H40V16Z";

function Scoreboard({ signal }: { readonly signal: Signal }) {
  const id = useId();
  return (
    <div {...applyStyles(styles.board)}>
      <img
        src={frame}
        width={360}
        height={166}
        alt=""
        data-outline="none"
        {...applyStyles(styles.frame)}
      />
      <svg {...applyStyles(styles.leds)} viewBox="0 0 360 166" focusable="false">
        <defs>
          <pattern id={id} patternUnits="userSpaceOnUse" width="8" height="8">
            <circle cx="4" cy="4" r="3.1" fill="currentColor" />
          </pattern>
        </defs>
        <g fill={`url(#${id})`} fillRule="evenodd">
          {signal === "notFound" ? (
            <>
              <path transform="translate(72 38)" d={four} />
              <path transform="translate(152 38)" d={zero} />
              <path transform="translate(232 38)" d={four} />
            </>
          ) : (
            <>
              <path transform="translate(144 38)" d="M0 0h24v88H0ZM48 0h24v88H48Z" />
              <path d="M72 78h48v8H72ZM240 78h48v8h-48Z" opacity=".4" />
            </>
          )}
        </g>
      </svg>
    </div>
  );
}

export function RouteScoreboard({
  signal,
  title,
  description,
  children,
}: Readonly<{ signal: Signal; title: string; description: string; children: ReactNode }>) {
  return (
    <StadiumPage
      illustration={<Scoreboard signal={signal} />}
      title={title}
      description={description}
      messageRole={signal === "pause" ? "alert" : undefined}
    >
      {children}
    </StadiumPage>
  );
}
