import * as stylex from "@stylexjs/stylex";

import { media } from "./media.stylex.ts";

const pulse = stylex.keyframes({
  "0%, 100%": { opacity: 1 },
  "50%": { opacity: 0.62 },
});

const reveal = stylex.keyframes({
  from: { opacity: 0.45 },
  to: { opacity: 1 },
});

const enterLeft = stylex.keyframes({
  from: { opacity: 0.5, translate: "-0.5rem 0" },
  to: { opacity: 1, translate: "0 0" },
});
const enterRight = stylex.keyframes({
  from: { opacity: 0.5, translate: "0.5rem 0" },
  to: { opacity: 1, translate: "0 0" },
});
const home = stylex.keyframes({
  from: { opacity: 0, translate: "-1.25rem 0" },
  to: { opacity: 1, translate: "0 0" },
});
const away = stylex.keyframes({
  from: { opacity: 0, translate: "1.25rem 0" },
  to: { opacity: 1, translate: "0 0" },
});
const score = stylex.keyframes({
  "0%, 20%": { opacity: 0, scale: 0.94 },
  "100%": { opacity: 1, scale: 1 },
});
const confirm = stylex.keyframes({
  from: { opacity: 0.5, scale: 0.85 },
  "55%": { opacity: 1, scale: 1.1 },
  to: { opacity: 1, scale: 1 },
});
const fill = stylex.keyframes({
  from: { scale: "0.75 1", opacity: 0.55 },
  to: { scale: "1 1", opacity: 1 },
});

// The shell persists across routes. Animate the existing scroll container without
// remounting its children, resetting focus or changing browser scroll restoration.
export function animatePageEntry(content: HTMLElement): Animation | undefined {
  if (!content.animate) return undefined;
  const style = getComputedStyle(content);
  const duration = Number.parseFloat(style.getPropertyValue("--duration-normal"));
  if (!(duration > 0)) return undefined;
  return content.animate(
    [
      { opacity: 0.65, translate: "0 0.375rem" },
      { opacity: 1, translate: "0 0" },
    ],
    { duration, easing: style.getPropertyValue("--ease-emphasized").trim() || "ease-out" },
  );
}

export const motion = stylex.create({
  // Base UI reports the activation direction on the incoming tab panel.
  panel: {
    animationName: {
      default: "none",
      ':is([data-activation-direction="up"],[data-activation-direction="down"]):not([data-ending-style],[data-hidden])':
        {
          default: reveal,
          [media.reduceMotion]: "none",
        },
      ':is([data-activation-direction="right"]):not([data-ending-style],[data-hidden])': {
        default: enterRight,
        [media.reduceMotion]: "none",
      },
      ':is([data-activation-direction="left"]):not([data-ending-style],[data-hidden])': {
        default: enterLeft,
        [media.reduceMotion]: "none",
      },
    },
    animationDuration: "var(--duration-normal)",
    animationTimingFunction: "var(--ease-emphasized)",
  },
  fill: {
    animationName: { default: fill, [media.reduceMotion]: "none" },
    animationDuration: "var(--duration-normal)",
    animationTimingFunction: "var(--ease-emphasized)",
  },
  home: {
    animationName: { default: home, [media.reduceMotion]: "none" },
    animationDuration: "var(--duration-slow)",
    animationTimingFunction: "var(--ease-emphasized)",
  },
  away: {
    animationName: { default: away, [media.reduceMotion]: "none" },
    animationDuration: "var(--duration-slow)",
    animationTimingFunction: "var(--ease-emphasized)",
  },
  score: {
    animationName: { default: score, [media.reduceMotion]: "none" },
    animationDuration: "var(--duration-slow)",
    animationTimingFunction: "var(--ease-emphasized)",
  },
  confirm: {
    animationName: { default: confirm, [media.reduceMotion]: "none" },
    animationDuration: "var(--duration-slow)",
    animationTimingFunction: "var(--ease-emphasized)",
    transformOrigin: "center",
    transformBox: "fill-box",
  },
  quickReveal: {
    animationName: { default: reveal, [media.reduceMotion]: "none" },
    animationDuration: "var(--duration-fast)",
    animationTimingFunction: "var(--ease-standard)",
  },
  reveal: {
    animationName: { default: reveal, [media.reduceMotion]: "none" },
    animationDuration: "var(--duration-normal)",
    animationTimingFunction: "var(--ease-standard)",
  },
  pulse: {
    animationName: {
      default: pulse,
      [media.reduceMotion]: "none",
    },
    animationDuration: {
      default: "2s",
      [media.reduceMotion]: "0ms",
    },
    animationTimingFunction: "cubic-bezier(0.4, 0, 0.6, 1)",
    animationIterationCount: "infinite",
  },
});
