import type { ComponentProps } from "react";

import { applyProps, type HostClassName } from "#styles/apply";
import { textTone } from "#styles/text-tone";
import { typography } from "#styles/typography";

export type EyebrowElement = "p" | "span";

export type EyebrowProps = Omit<ComponentProps<"p">, "className"> & {
  as?: EyebrowElement;
  className?: HostClassName;
};

function Eyebrow({ as: Tag = "p", className, style, children, ...props }: EyebrowProps) {
  return (
    <Tag
      data-slot="eyebrow"
      {...applyProps(className, style, typography.host, typography.label, textTone.muted)}
      {...props}
    >
      {children}
    </Tag>
  );
}

export { Eyebrow };
