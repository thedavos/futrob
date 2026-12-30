import { Pressable, View } from "react-native";
import { Input, Text, type InputProps } from "@/ui";
import { theme } from "@/theme/theme";
import { AUTH_PASSWORD_HINT } from "./auth-validation";
import { localizeAuthMessage, useMobileCopy } from "./mobile-copy";

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View
      accessibilityRole="alert"
      style={{
        borderRadius: theme.corner.md,
        borderWidth: 1,
        borderColor: theme.colors.danger,
        backgroundColor: `${theme.colors.danger}1a`,
        paddingHorizontal: theme.spacing[3],
        paddingVertical: theme.spacing[2],
      }}
    >
      <Text role="caption" color="danger">
        {message}
      </Text>
    </View>
  );
}

type FieldProps = Pick<InputProps, "editable" | "error" | "value" | "onChangeText">;

export function EmailField(props: FieldProps) {
  const { t } = useMobileCopy();
  return (
    <Input
      icon="mail"
      label={t("email")}
      placeholder={t("emailPlaceholder")}
      autoCapitalize="none"
      autoComplete="email"
      keyboardType="email-address"
      textContentType="emailAddress"
      {...props}
    />
  );
}

export function PasswordField({ create = false, ...props }: FieldProps & { create?: boolean }) {
  const { t, language } = useMobileCopy();
  return (
    <Input
      icon="lock"
      label={t("password")}
      placeholder={t(create ? "newPasswordPlaceholder" : "passwordPlaceholder")}
      visibilityLabels={
        language === "es"
          ? { show: "Mostrar contraseña", hide: "Ocultar contraseña" }
          : { show: "Show password", hide: "Hide password" }
      }
      secureTextEntry
      autoComplete={create ? "new-password" : "password"}
      textContentType={create ? "newPassword" : "password"}
      hint={create ? (localizeAuthMessage(AUTH_PASSWORD_HINT, language) ?? undefined) : undefined}
      {...props}
    />
  );
}

export function AccountLink({
  prompt,
  label,
  onPress,
}: {
  prompt: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        minHeight: theme.controlHeight,
        gap: 6,
        flexWrap: "wrap",
      }}
    >
      <Text role="strong">{prompt}</Text>
      <Text color="primary" style={{ fontFamily: theme.fontFamily.bold }}>
        {label}
      </Text>
    </Pressable>
  );
}
