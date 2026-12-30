import type { ComponentProps } from "react";

import { applyProps, type HostClassName } from "#styles/apply";
import { typography } from "#styles/typography";

export type DisplayLevel = "h1" | "h2" | "h3";

export type DisplayProps = Omit<ComponentProps<"h1">, "className"> & {
  as?: DisplayLevel;
  className?: HostClassName;
};

function Display({ as: Tag = "h1", className, style, children, ...props }: DisplayProps) {
  return (
    <Tag
      data-slot="display"
      {...applyProps(className, style, typography.host, typography.display)}
      {...props}
    >
      {children}
    </Tag>
  );
}

export { Display };
