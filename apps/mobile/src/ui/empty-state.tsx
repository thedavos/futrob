import { Illustration } from "./player-art";
import { View, type ViewProps } from "react-native";
import { Text } from "@/ui/text";
import { theme } from "@/theme/theme";

/**
 * Mobile EmptyState — open composition on the page background (no dashed panel or elevation),
 * mirroring `@futrob/ui` EmptyState.
 */
export interface EmptyStateProps extends ViewProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export function EmptyState({ title, description, action, style, ...props }: EmptyStateProps) {
  return (
    <View
      style={[
        {
          paddingHorizontal: theme.spacing[6],
          paddingVertical: theme.spacing[8],
          alignItems: "center",
          gap: theme.spacing[3],
        },
        style,
      ]}
      {...props}
    >
      <Text role="title" style={{ textAlign: "center" }}>
        {title}
      </Text>
      {description ? (
        <Text
          role="subtitle"
          color="muted-foreground"
          style={{ textAlign: "center", maxWidth: 320 }}
        >
          {description}
        </Text>
      ) : null}
      {action ? <View style={{ marginTop: theme.spacing[3] }}>{action}</View> : null}
    </View>
  );
}

/** Player screens keep the illustration and both recovery actions together at any text size. */
export function PlayerEmptyState({
  illustration,
  title,
  description,
  children,
}: {
  illustration: React.ComponentProps<typeof Illustration>["name"];
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        flexGrow: 1,
        justifyContent: "center",
        paddingHorizontal: 16,
        paddingBottom: theme.spacing[12],
        gap: 10,
      }}
    >
      <Illustration name={illustration} size={150} />
      <Text
        role="heading"
        accessibilityRole="header"
        style={{ marginTop: theme.spacing[8], textAlign: "center" }}
      >
        {title}
      </Text>
      <Text
        color="muted-foreground"
        role="description"
        style={{ textAlign: "center", marginBottom: 18 }}
      >
        {description}
      </Text>
      {children}
    </View>
  );
}
