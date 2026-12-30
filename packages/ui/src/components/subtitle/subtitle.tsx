import type { ComponentProps } from "react";

import { applyProps, type HostClassName } from "#styles/apply";
import { textTone } from "#styles/text-tone";
import { typography, type TextTone } from "#styles/typography";

export type SubtitleElement = "p" | "span";

export type SubtitleProps = Omit<ComponentProps<"p">, "className"> & {
  as?: SubtitleElement;
  className?: HostClassName;
  tone?: TextTone;
};

function Subtitle({
  as: Tag = "p",
  className,
  style,
  tone = "muted",
  children,
  ...props
}: SubtitleProps) {
  return (
    <Tag
      data-slot="subtitle"
      data-tone={tone}
      {...applyProps(className, style, typography.host, typography.subtitle, textTone[tone])}
      {...props}
    >
      {children}
    </Tag>
  );
}

export { Subtitle };
