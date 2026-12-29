import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme } from "@/theme/theme";

export type ScreenEdge = "top" | "bottom" | "left" | "right";

const ALL_EDGES: readonly ScreenEdge[] = ["top", "bottom", "left", "right"];

/**
 * Screen container: token background + safe-area padding on `edges` (all by default). Inside a
 * context shell the header and tab bar already pad the top and bottom, so tab screens pass
 * `edges={["left", "right"]}`.
 * A `bottomBar` spans the full width and handles its own safe area. A `footer` shares
 * the content gutters for inline actions.
 * `scroll` renders children inside a ScrollView with keyboard avoidance
 * (padding on iOS, height on Android) and keyboardShouldPersistTaps so form
 * buttons stay tappable while the keyboard is open. `centered` (default) centers short
 * content vertically, as auth and onboarding do; tab screens start at the top.
 */
export function Screen({
  children,
  footer,
  bottomBar,
  centered = true,
  background,
  gutter = centered ? theme.spacing[6] : theme.spacing[4],
  scroll = false,
  contentPadding,
  edges = ALL_EDGES,
}: {
  children: React.ReactNode;
  background?: React.ReactNode;
  gutter?: number;
  footer?: React.ReactNode;
  bottomBar?: React.ReactNode;
  scroll?: boolean;
  contentPadding?: number;
  edges?: readonly ScreenEdge[];
  centered?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const inset = (edge: ScreenEdge) => (edges.includes(edge) ? insets[edge] : 0);
  const style = {
    flex: 1,
    backgroundColor: theme.colors.background,
    paddingTop: inset("top"),
    paddingBottom: bottomBar ? 0 : inset("bottom"),
  };
  const horizontalPadding = {
    paddingLeft: Math.max(inset("left"), gutter),
    paddingRight: Math.max(inset("right"), gutter),
  };

  return (
    <View style={style}>
      {background}
      {scroll ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1 }}
        >
          <ScrollView
            contentContainerStyle={{
              ...horizontalPadding,
              flexGrow: 1,
              justifyContent: centered ? "center" : "flex-start",
              paddingVertical: contentPadding ?? (centered ? theme.spacing[8] : theme.spacing[1]),
            }}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
          {footer ? <View style={horizontalPadding}>{footer}</View> : null}
        </KeyboardAvoidingView>
      ) : (
        <View style={[{ flex: 1 }, horizontalPadding]}>{children}</View>
      )}
      {bottomBar}
    </View>
  );
}
