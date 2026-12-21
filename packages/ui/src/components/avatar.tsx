import { Avatar as AvatarPrimitive } from "@base-ui/react/avatar";
import * as stylex from "@stylexjs/stylex";

import { applyProps, type HostClassName } from "#styles/apply";
import { colors } from "#styles/tokens.stylex";
import { typography } from "#styles/typography";

const styles = stylex.create({
  root: {
    position: "relative",
    containerType: "inline-size",
    display: "flex",
    width: "2.5rem",
    height: "2.5rem",
    flexShrink: 0,
    overflow: "hidden",
    borderRadius: "var(--corner-full)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "color-mix(in oklab, var(--muted-foreground) 45%, var(--muted))",
    backgroundColor: "color-mix(in oklab, var(--muted), var(--foreground) 5%)",
    color: colors.foreground,
  },
  image: {
    aspectRatio: 1,
    width: "100%",
    height: "100%",
    objectFit: "cover",
  },
  fallback: {
    display: "flex",
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "inherit",
    fontSize: "clamp(0.625rem, 35cqi, 1.5rem)",
    lineHeight: 1,
    fontWeight: 600,
  },
});

type AvatarProps = Omit<AvatarPrimitive.Root.Props, "className"> & {
  className?: HostClassName | AvatarPrimitive.Root.Props["className"];
};

function Avatar({ className, style, ...props }: AvatarProps) {
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      {...applyProps(className, style, styles.root)}
      {...props}
    />
  );
}

function AvatarImage({
  className,
  style,
  ...props
}: Omit<AvatarPrimitive.Image.Props, "className"> & {
  className?: HostClassName | AvatarPrimitive.Image.Props["className"];
}) {
  return (
    <AvatarPrimitive.Image
      data-outline="none"
      data-slot="avatar-image"
      {...applyProps(className, style, styles.image)}
      {...props}
    />
  );
}

function AvatarFallback({
  className,
  style,
  ...props
}: Omit<AvatarPrimitive.Fallback.Props, "className"> & {
  className?: HostClassName | AvatarPrimitive.Fallback.Props["className"];
}) {
  return (
    <AvatarPrimitive.Fallback
      data-slot="avatar-fallback"
      {...applyProps(className, style, typography.caption, styles.fallback)}
      {...props}
    />
  );
}

export { Avatar, AvatarFallback, AvatarImage };
