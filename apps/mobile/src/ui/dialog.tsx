import { useRef, type ReactNode } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { useExternalSync } from "@futrob/ui/hooks/use-external-sync";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme } from "@/theme/theme";
import { Icon } from "./icon";
import { Text } from "./text";

/**
 * Mobile Dialog — a native modal sheet anchored to the bottom edge, mirroring the
 * `@futrob/ui` Dialog contract: a heading, optional description, scrollable body and a
 * footer for actions. Android back, the backdrop and the close button all call `onClose`.
 */
export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** Accessible name of the close button, in the active language. */
  closeLabel: string;
  children?: ReactNode;
  /** Buttons, primary first; stacked full width. */
  actions?: ReactNode;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  closeLabel,
  children,
  actions,
}: DialogProps) {
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollView>(null);
  const body = useRef<View>(null);
  // Wait for the keyboard animation to finish before measuring the space above the footer.
  useExternalSync(() => {
    if (!open || Platform.OS !== "ios") return;
    const subscription = Keyboard.addListener("keyboardDidShow", () => {
      const field = TextInput.State.currentlyFocusedInput();
      const content = body.current;
      if (!field || !content) return;
      scroll.current?.getNativeScrollRef()?.measure((_x, _y, _width, height) => {
        field.measureLayout(content, (_, top, _w, fieldHeight) => {
          const bottom = top + fieldHeight + theme.spacing[3];
          if (bottom > height) scroll.current?.scrollTo({ y: bottom - height });
        });
      });
    });
    return () => subscription.remove();
  }, [open]);
  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1, justifyContent: "flex-end" }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          onPress={onClose}
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: theme.colors.background,
            opacity: 0.65,
          }}
        />
        <View
          accessibilityViewIsModal
          aria-modal
          role="dialog"
          aria-label={title}
          style={{
            maxHeight: "85%",
            borderTopLeftRadius: theme.corner["2xl"],
            borderTopRightRadius: theme.corner["2xl"],
            borderWidth: 1,
            borderBottomWidth: 0,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors["surface-raised"],
            paddingTop: theme.spacing[4],
            paddingBottom: Math.max(insets.bottom, theme.spacing[4]),
            paddingLeft: Math.max(insets.left, theme.spacing[5]),
            paddingRight: Math.max(insets.right, theme.spacing[5]),
            gap: theme.spacing[4],
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[3] }}>
            <View style={{ flex: 1, gap: theme.spacing[1], paddingTop: theme.spacing[2] }}>
              <Text role="heading" accessibilityRole="header">
                {title}
              </Text>
              {description ? <Text color="muted-foreground">{description}</Text> : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={closeLabel}
              onPress={onClose}
              style={{
                width: theme.controlHeight,
                height: theme.controlHeight,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: theme.corner.lg,
              }}
            >
              <Icon name="close" size={20} color="foreground" />
            </Pressable>
          </View>
          {children ? (
            <ScrollView
              ref={scroll}
              style={{ flexGrow: 0 }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              <View ref={body} collapsable={false} style={{ gap: theme.spacing[4] }}>
                {children}
              </View>
            </ScrollView>
          ) : null}
          {actions ? <View style={{ gap: theme.spacing[2] }}>{actions}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
