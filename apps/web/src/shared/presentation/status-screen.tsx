import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import * as stylex from "@stylexjs/stylex";
import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { applyStyles, Body, Button, Logo, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import stadium from "@/assets/kickoff-stadium.svg";

/**
 * Where a status screen sits:
 * - `page` takes the whole viewport on its own (route or session not resolved yet).
 * - `overlay` covers content that is already mounted but must not be seen.
 * - `region` fills the content area inside the shell, which already shows the brand.
 */
export type StatusScreenPlacement = "page" | "overlay" | "region";

/** Waits this long before showing anything, so a fast check never flashes on screen. */
const REVEAL_DELAY = "400ms";

const reveal = stylex.keyframes({
  from: { opacity: 0 },
  to: { opacity: 1 },
});

const fadeOut = stylex.keyframes({
  from: { opacity: 1 },
  to: { opacity: 0 },
});

const float = stylex.keyframes({
  "0%, 100%": { translate: "0 3px" },
  "50%": { translate: "0 -4px" },
});

const ripple = stylex.keyframes({
  "0%": { scale: "0.12", opacity: 0 },
  "20%": { opacity: 0.8 },
  "100%": { scale: "1.72", opacity: 0 },
});

const pulse = stylex.keyframes({
  "0%, 100%": { opacity: 0.35, translate: "0 0" },
  "36%": { opacity: 1, translate: "0 -4px" },
});

const styles = stylex.create({
  frame: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
    color: colors.foreground,
  },
  page: {
    position: "relative",
    minHeight: "100svh",
  },
  overlay: {
    position: "fixed",
    inset: 0,
    zIndex: 100,
    overflowY: "auto",
    alignItems: "safe center",
  },
  region: {
    minHeight: "60svh",
    paddingInline: "1.25rem",
    backgroundColor: "transparent",
  },
  delayed: {
    animationName: reveal,
    animationDuration: "var(--duration-slow)",
    animationTimingFunction: "var(--ease-standard)",
    animationDelay: REVEAL_DELAY,
    animationFillMode: "both",
  },
  leaving: {
    pointerEvents: "none",
    animationName: fadeOut,
    animationDuration: "var(--duration-slow)",
    animationTimingFunction: "var(--ease-standard)",
    animationFillMode: "both",
  },
  pauseReveal: { animationPlayState: "paused" },
  scene: {
    position: "relative",
    width: "100%",
    height: "clamp(21rem, 130vw, 100svh)",
    overflow: "clip",
    textAlign: "center",
  },
  pitch: {
    position: "absolute",
    insetBlock: 0,
    insetInline: { default: 0, [media.maxSm]: "-13%" },
    pointerEvents: "none",
  },
  stadium: {
    width: "100%",
    height: "100%",
    display: "block",
  },
  // Align both waves with the center spot at (400, 264) in the 800 × 450 illustration.
  wave: {
    position: "absolute",
    left: "33%",
    top: "53.333%",
    width: "34%",
    height: "10.667%",
    borderRadius: "50%",
    borderStyle: "solid",
    borderWidth: "clamp(2px, 0.25vw, 4px)",
    borderColor: colors.primary,
    opacity: 0.25,
    animationName: { default: ripple, [media.reduceMotion]: "none" },
    animationDuration: "2.4s",
    animationTimingFunction: "ease-out",
    animationIterationCount: "infinite",
  },
  secondWave: {
    animationDelay: "-1.2s",
    display: { default: "block", [media.reduceMotion]: "none" },
  },
  crest: {
    position: "absolute",
    top: "37%",
    left: "50%",
    translate: "-50% -50%",
  },
  logo: {
    height: "clamp(4.5rem, min(15svh, 22vw), 9rem)",
    width: "auto",
    animationName: { default: float, [media.reduceMotion]: "none" },
    animationDuration: "2.4s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  message: {
    position: "absolute",
    top: "69%",
    insetInline: "1rem",
    display: "grid",
    justifyItems: "center",
    gap: "1rem",
  },
  heading: {
    fontSize: { default: "var(--text-xl)", [media.sm]: "var(--text-2xl)" },
  },
  marks: { display: "flex", gap: 5, transform: "skewX(-24deg)" },
  mark: {
    width: 8,
    height: 13,
    backgroundColor: colors.primary,
    animationName: { default: pulse, [media.reduceMotion]: "none" },
    animationDuration: "1.2s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  middle: { animationDelay: "140ms" },
  last: { animationDelay: "280ms" },
  dimmed: {
    position: "absolute",
    opacity: 0.2,
    pointerEvents: "none",
  },
  stack: {
    position: "relative",
    display: "flex",
    maxWidth: "24rem",
    flexDirection: "column",
    alignItems: "center",
    gap: "1rem",
    textAlign: "center",
  },
  fullError: { padding: "1.25rem", gap: "1.5rem" },
  errorLogo: { height: "3.5rem", width: "auto" },
  copy: {
    display: "flex",
    flexDirection: "column",
    gap: "0.25rem",
    textWrap: "balance",
  },
});

const placementStyles = {
  page: styles.page,
  overlay: styles.overlay,
  region: styles.region,
} as const;

function Pitch({ animated = false }: { readonly animated?: boolean }) {
  return (
    <div aria-hidden="true" {...applyStyles(styles.pitch)}>
      <img alt="" data-outline="none" src={stadium} {...applyStyles(styles.stadium)} />
      {animated && (
        <>
          <span {...applyStyles(styles.wave)} />
          <span {...applyStyles(styles.wave, styles.secondWave)} />
        </>
      )}
    </div>
  );
}

const PendingContext = createContext<((message: string | null) => void) | null>(null);

/**
 * The protected layout owns the scene. Successive checks replace their marker in the
 * same commit, so React updates just the message and leaves the animations running.
 * The first message is also rendered on the server, where refs don't attach.
 */
export function AccessPendingHost({
  initialMessage,
  children,
}: Readonly<{ initialMessage: string | null; children: ReactNode }>) {
  const sceneRef = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState(
    initialMessage ? { message: initialMessage, leaving: false } : null,
  );
  const show = useCallback((message: string | null) => {
    if (message !== null) {
      setScene({ message, leaving: false });
      return;
    }
    // The reveal can start on the server before hydration. Only fade an already visible
    // scene, preserving its current opacity if access arrived partway through the reveal.
    const visible = sceneRef.current?.getAnimations?.().some(({ effect }) => {
      const timing = effect?.getComputedTiming();
      return Number(timing?.activeDuration) > 0 && (timing?.progress ?? 0) > 0;
    });
    setScene((current) => (visible && current ? { ...current, leaving: true } : null));
  }, []);
  return (
    <PendingContext value={show}>
      {children}
      {scene && (
        <PendingScene
          message={scene.message}
          placement="overlay"
          sceneRef={sceneRef}
          leaving={scene.leaving}
          onExit={() => setScene((current) => (current?.leaving ? null : current))}
        />
      )}
    </PendingContext>
  );
}

export function PendingScreen({
  message,
  placement = "page",
}: Readonly<{ message: string; placement?: StatusScreenPlacement }>) {
  const show = useContext(PendingContext);
  const register = useCallback(() => {
    if (!show) return;
    show(message);
    return () => show(null);
  }, [show, message]);

  if (!show || placement === "region")
    return <PendingScene message={message} placement={placement} />;
  return <span hidden ref={register} />;
}

function PendingScene({
  message,
  placement,
  sceneRef,
  leaving = false,
  onExit,
}: Readonly<{
  message: string;
  placement: StatusScreenPlacement;
  sceneRef?: Ref<HTMLDivElement>;
  leaving?: boolean;
  onExit?: () => void;
}>) {
  return (
    <div
      aria-hidden={leaving || undefined}
      role={leaving ? undefined : "status"}
      onAnimationEnd={(event) => {
        if (leaving && event.target === event.currentTarget) onExit?.();
      }}
      {...applyStyles(styles.frame, placementStyles[placement], leaving && styles.leaving)}
    >
      {placement === "region" ? (
        <div {...applyStyles(styles.stack, styles.delayed)}>
          <Body tone="muted">{message}</Body>
        </div>
      ) : (
        <div
          ref={sceneRef}
          {...applyStyles(styles.scene, styles.delayed, leaving && styles.pauseReveal)}
        >
          <Pitch animated />
          <div {...applyStyles(styles.crest)}>
            <Logo {...applyStyles(styles.logo)} />
          </div>
          <div {...applyStyles(styles.message, typography.heading, styles.heading)}>
            {message}
            <div aria-hidden="true" {...applyStyles(styles.marks)}>
              <span {...applyStyles(styles.mark)} />
              <span {...applyStyles(styles.mark, styles.middle)} />
              <span {...applyStyles(styles.mark, styles.last)} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** A check that could not finish: what failed, how to fix it and a way to retry. */
export function FailedScreen({
  title,
  description,
  retryLabel,
  onRetry,
  placement = "page",
}: Readonly<{
  title: string;
  description: string;
  retryLabel: string;
  onRetry: () => void;
  placement?: StatusScreenPlacement;
}>) {
  const fullScreen = placement !== "region";
  return (
    <div {...applyStyles(styles.frame, placementStyles[placement])}>
      {fullScreen && (
        <div {...applyStyles(styles.scene, styles.dimmed)}>
          <Pitch />
        </div>
      )}
      <div {...applyStyles(styles.stack, fullScreen && styles.fullError)}>
        {fullScreen && <Logo {...applyStyles(styles.errorLogo)} />}
        <div role="alert" {...applyStyles(styles.copy)}>
          {fullScreen ? (
            <span {...applyStyles(typography.heading)}>{title}</span>
          ) : (
            <Body size="lg" weight="semibold">
              {title}
            </Body>
          )}
          <Body align={fullScreen ? "center" : "start"} tone="muted">
            {description}
          </Body>
        </div>
        <Button type="button" variant={fullScreen ? "default" : "outline"} onClick={onRetry}>
          <ArrowClockwiseIcon aria-hidden data-icon="inline-start" size={16} />
          {retryLabel}
        </Button>
      </div>
    </div>
  );
}
