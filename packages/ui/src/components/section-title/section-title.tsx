import type { ComponentProps } from "react";

import { applyProps, type HostClassName } from "#styles/apply";
import { textTone } from "#styles/text-tone";
import { typography, type TextTone } from "#styles/typography";

export type SectionTitleLevel = "h2" | "h3" | "h4";

export type SectionTitleProps = Omit<ComponentProps<"h2">, "className"> & {
  as?: SectionTitleLevel;
  className?: HostClassName;
  tone?: TextTone;
};

function SectionTitle({
  as: Tag = "h2",
  className,
  style,
  tone = "default",
  children,
  ...props
}: SectionTitleProps) {
  return (
    <Tag
      data-slot="section-title"
      data-tone={tone}
      {...applyProps(className, style, typography.host, typography.label, textTone[tone])}
      {...props}
    >
      {children}
    </Tag>
  );
}

export { SectionTitle };
