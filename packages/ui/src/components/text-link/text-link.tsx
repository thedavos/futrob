import { useRender } from "@base-ui/react/use-render";
import { ArrowRightIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";

import { applyProps, applyStyles, type HostClassName } from "#styles/apply";
import { media } from "#styles/media.stylex";
import { colors } from "#styles/tokens.stylex";
import { typography } from "#styles/typography";

const styles = stylex.create({
  base: {
    transitionProperty: "color",
    transitionDuration: "var(--duration-fast)",
    transitionTimingFunction: "var(--ease-emphasized)",
    color: {
      default: colors.primary,
      ":hover": colors.primaryHover,
      ":active": colors.primaryHover,
      ':is([aria-disabled="true"])': colors.textDisabled,
    },
    textDecorationLine: "underline",
    textDecorationThickness: { default: 1, ":hover": 2 },
    textUnderlinePosition: "from-font",
    textUnderlineOffset: "0.2em",
    textDecorationSkipInk: "auto",
    outlineOffset: {
      default: null,
      ":focus-visible": 2,
    },
    pointerEvents: {
      default: null,
      ':is([aria-disabled="true"])': "none",
    },
  },
  standalone: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.375rem",
    minHeight: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
    fontWeight: "var(--font-weight-semibold)",
    textDecorationLine: { default: "none", ":hover": "underline" },
  },
  arrow: { flexShrink: 0 },
});

const textStyles = {
  body: typography.body,
  caption: typography.caption,
  label: typography.label,
} as const;

export type TextLinkText = keyof typeof textStyles;

export type TextLinkProps = Omit<useRender.ComponentProps<"a">, "className"> & {
  className?: HostClassName;
  /** Type role. Do not confuse with the ARIA `role` attribute. */
  text?: TextLinkText;
  /** A separate navigation action, outside running text. */
  standalone?: boolean;
};

function TextLink({
  className,
  style,
  render,
  text = "body",
  standalone = false,
  ...props
}: TextLinkProps) {
  return useRender({
    defaultTagName: "a",
    props: {
      ...props,
      children: standalone ? (
        <>
          {props.children}
          <ArrowRightIcon size={16} aria-hidden {...applyStyles(styles.arrow)} />
        </>
      ) : (
        props.children
      ),
      ...applyProps(
        className,
        style,
        typography.host,
        textStyles[text],
        styles.base,
        standalone && styles.standalone,
      ),
      "data-slot": "text-link",
      "data-text": text,
    },
    render,
  });
}

export { TextLink };
