import { useState, type FormEvent } from "react";
import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  Caption,
  ChoiceGroup,
  ChoiceGroupItem,
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@futrob/ui";
import * as stylex from "@stylexjs/stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { sidebarLayoutSchema, type SidebarLayoutDto } from "@futrob/api-contracts";
import { emailChangeProblem, PASSWORD_MAX_LENGTH, passwordChangeProblem } from "@futrob/sdk";
import {
  DEFAULT_SIDEBAR_LAYOUT,
  useActorPreferencesQuery,
  useSaveActorPreferencesMutation,
} from "@/modules/identity/presentation/identity-queries.ts";
import {
  EMAIL_PREFERENCES_WRITE_KEY,
  useEmailPreferencesQuery,
  useSaveEmailPreferencesMutation,
} from "@/modules/notifications/presentation/email-queries.ts";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { changeIdentity } from "@/shared/presentation/query/identity-change.ts";
import type { AccountAuth } from "./account-auth.ts";
import { useAccountSessionsQuery } from "./account-queries.ts";
import { styles } from "./account.styles.ts";
import { SettingRow, SettingsGroup } from "./setting-row.tsx";

const sectionStyles = stylex.create({
  pills: { display: "flex", flexWrap: "wrap", gap: "0.5rem" },
  pill: { flexGrow: { default: 1, [media.md]: 0 } },
});

const SIDEBAR_LAYOUT_LABELS = {
  navigation: "settings.sidebarLayoutNavigation",
  "pending-queue": "settings.sidebarLayoutPendingQueue",
} as const satisfies Record<SidebarLayoutDto, string>;

/** Each choice applies on selection; a failure keeps the previous value and says so. */
export function PreferencesSection() {
  const { t, locale, setLocale } = useI18n();
  const emailPreferences = useEmailPreferencesQuery();
  const saveEmail = useSaveEmailPreferencesMutation();
  const language = useMutation({
    mutationKey: EMAIL_PREFERENCES_WRITE_KEY,
    mutationFn: (next: Locale) => setLocale(next),
    // Email goes out in the language chosen here, so a language change re-saves it too.
    onSuccess: (_, next) => {
      const current = emailPreferences.data;
      if (current && current.locale !== next) {
        saveEmail.mutate({ locale: next, nonCriticalEmail: current.nonCriticalEmail });
      }
    },
  });
  const preferences = useActorPreferencesQuery();
  const saveLayout = useSaveActorPreferencesMutation();
  const savedLayout = preferences.data?.sidebarLayout ?? DEFAULT_SIDEBAR_LAYOUT;
  const shownLanguage = language.isPending ? language.variables : locale;
  const shownLayout = saveLayout.isPending ? saveLayout.variables.sidebarLayout : savedLayout;
  const savedNotices = emailPreferences.data?.nonCriticalEmail ?? null;
  const shownNotices = saveEmail.isPending ? saveEmail.variables.nonCriticalEmail : savedNotices;
  // Language and notices both write the email preference; one at a time keeps the latest choice.
  // Counted in the mutation cache, so a `reset()` from another control cannot lift the block.
  const emailWritesInCache = useIsMutating({ mutationKey: EMAIL_PREFERENCES_WRITE_KEY });
  const emailWriteInFlight = emailWritesInCache > 0 || language.isPending || saveEmail.isPending;
  const noticesState =
    savedNotices !== null
      ? null
      : t(
          emailPreferences.isError
            ? "settings.emailNotificationsUnavailable"
            : "settings.emailNotificationsLoading",
        );
  return (
    <div {...applyStyles(styles.stack)}>
      <SettingsGroup title={t("settings.groupInterface")}>
        <SettingRow
          description={t("settings.languageHint")}
          descriptionId="settings-language-hint"
          htmlFor="settings-language"
          label={t("settings.language")}
        >
          <Select
            disabled={emailWriteInFlight}
            items={[
              { value: "es", label: "Español" },
              { value: "en", label: "English" },
            ]}
            onValueChange={(value) => {
              saveLayout.reset();
              saveEmail.reset();
              language.mutate(value === "en" ? "en" : "es");
            }}
            value={shownLanguage}
          >
            <SelectTrigger
              aria-describedby="settings-language-hint"
              aria-invalid={language.isError || undefined}
              id="settings-language"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="es">Español</SelectItem>
              <SelectItem value="en">English</SelectItem>
            </SelectContent>
          </Select>
        </SettingRow>
        <SettingRow
          control="wide"
          description={t("settings.sidebarLayoutHint")}
          descriptionId="settings-sidebar-layout-hint"
          label={t("settings.sidebarLayout")}
          labelId="settings-sidebar-layout"
        >
          <ChoiceGroup
            aria-describedby="settings-sidebar-layout-hint"
            aria-labelledby="settings-sidebar-layout"
            className={sectionStyles.pills}
            disabled={preferences.isPending}
            onValueChange={(value) => {
              const sidebarLayout = sidebarLayoutSchema.parse(value);
              language.reset();
              saveEmail.reset();
              if (sidebarLayout !== savedLayout) saveLayout.mutate({ sidebarLayout });
            }}
            // Read-only, not disabled, while saving: the chosen pill keeps keyboard focus.
            readOnly={saveLayout.isPending}
            value={shownLayout}
          >
            {sidebarLayoutSchema.options.map((value) => (
              <ChoiceGroupItem
                appearance="pill"
                className={sectionStyles.pill}
                dense
                key={value}
                value={value}
              >
                {t(SIDEBAR_LAYOUT_LABELS[value])}
              </ChoiceGroupItem>
            ))}
          </ChoiceGroup>
        </SettingRow>
      </SettingsGroup>
      <SettingsGroup title={t("settings.groupNotifications")}>
        <SettingRow
          control="fit"
          description={
            <>
              {t("settings.emailNotificationsHint")}
              {noticesState ? ` ${noticesState}` : null}
            </>
          }
          descriptionId="settings-email-notifications-hint"
          label={t("settings.emailNotifications")}
          labelId="settings-email-notifications"
        >
          <Switch
            aria-describedby="settings-email-notifications-hint"
            aria-invalid={saveEmail.isError || undefined}
            aria-labelledby="settings-email-notifications"
            checked={shownNotices ?? false}
            // Its own save only makes it read-only, so focus stays on the switch.
            disabled={savedNotices === null || (emailWriteInFlight && !saveEmail.isPending)}
            onCheckedChange={(nonCriticalEmail) => {
              language.reset();
              saveLayout.reset();
              if (nonCriticalEmail !== savedNotices) {
                saveEmail.mutate({ locale, nonCriticalEmail });
              }
            }}
            readOnly={saveEmail.isPending}
          />
        </SettingRow>
      </SettingsGroup>
      {language.isError || saveLayout.isError || saveEmail.isError ? (
        <Alert role="alert" variant="destructive">
          <AlertDescription>
            {t(
              language.isError
                ? "settings.languageError"
                : saveLayout.isError
                  ? "settings.sidebarLayoutError"
                  : "settings.emailNotificationsError",
            )}
          </AlertDescription>
        </Alert>
      ) : null}
      {language.isSuccess || saveLayout.isSuccess || saveEmail.isSuccess ? (
        <div role="status">
          <Caption>{t("settings.saved")}</Caption>
        </div>
      ) : null}
    </div>
  );
}

export function SecuritySection({ auth }: { readonly auth: AccountAuth }) {
  const { t } = useI18n();
  return (
    <SettingsGroup title={t("settings.groupCredentials")}>
      <EmailRow auth={auth} />
      <PasswordRow auth={auth} />
    </SettingsGroup>
  );
}

type EmailFailure = "invalid" | "unchanged" | "unavailable" | "failed";

const EMAIL_FAILURE_COPY = {
  invalid: "settings.emailInvalid",
  unchanged: "settings.emailUnchanged",
  unavailable: "settings.emailUnavailable",
  failed: "settings.emailError",
} as const satisfies Record<EmailFailure, string>;

function EmailRow({ auth }: { readonly auth: AccountAuth }) {
  const { t } = useI18n();
  const sessions = useAccountSessionsQuery(auth);
  const currentEmail = sessions.data?.email ?? null;
  const [newEmail, setNewEmail] = useState("");
  const [failure, setFailure] = useState<EmailFailure | null>(null);
  const change = useMutation({
    mutationFn: async (email: string) => {
      const result = await auth.changeEmail({ newEmail: email, callbackURL: "/player/profile" });
      if (result.error) {
        throw new Error(result.error.code === "CHANGE_EMAIL_DISABLED" ? "unavailable" : "failed");
      }
      return email;
    },
    onError: (error) => setFailure(error.message === "unavailable" ? "unavailable" : "failed"),
    onSuccess: () => setNewEmail(""),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    change.reset();
    const problem = emailChangeProblem({ currentEmail: currentEmail ?? "", newEmail });
    setFailure(problem);
    if (!problem) change.mutate(newEmail.trim().toLowerCase());
  }
  const describedBy = failure ? "settings-email-error" : "settings-email-hint";
  return (
    <SettingRow
      control="wide"
      description={currentEmail ? t("settings.emailCurrent", { email: currentEmail }) : undefined}
      label={t("settings.email")}
      labelId="settings-email-title"
    >
      <form
        aria-labelledby="settings-email-title"
        noValidate
        onSubmit={submit}
        {...applyStyles(styles.section)}
      >
        <Field invalid={failure !== null}>
          <FieldLabel htmlFor="settings-new-email">{t("settings.emailNew")}</FieldLabel>
          <Input
            aria-describedby={describedBy}
            aria-invalid={failure !== null}
            autoComplete="email"
            disabled={change.isPending}
            id="settings-new-email"
            inputMode="email"
            onChange={(event) => {
              setNewEmail(event.target.value);
              setFailure(null);
            }}
            type="email"
            value={newEmail}
          />
          <Caption id="settings-email-hint">{t("settings.emailHint")}</Caption>
        </Field>
        {failure ? (
          <Alert id="settings-email-error" role="alert" variant="destructive">
            <AlertDescription>{t(EMAIL_FAILURE_COPY[failure])}</AlertDescription>
          </Alert>
        ) : null}
        {change.isSuccess ? (
          <div role="status">
            <Caption>{t("settings.emailSent", { email: change.data })}</Caption>
          </div>
        ) : null}
        <div {...applyStyles(styles.actions)}>
          <Button
            aria-busy={change.isPending}
            disabled={change.isPending || !newEmail.trim()}
            type="submit"
            variant="outline"
          >
            {t(change.isPending ? "settings.emailSending" : "settings.emailSubmit")}
          </Button>
        </div>
      </form>
    </SettingRow>
  );
}

const EMPTY_PASSWORDS = { current: "", next: "", confirm: "" };

function PasswordRow({ auth }: { readonly auth: AccountAuth }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [passwords, setPasswords] = useState(EMPTY_PASSWORDS);
  const [invalid, setInvalid] = useState(false);
  const change = useMutation({
    mutationFn: async () => {
      // Revoking the other sessions rotates this browser's cookie. No tab trusts its last
      // check while it moves, but the account stays the same, so nothing is purged.
      const result = await changeIdentity(
        queryClient,
        () =>
          auth.changePassword({
            currentPassword: passwords.current,
            newPassword: passwords.next,
            revokeOtherSessions: true,
          }),
        () => true,
      );
      if (result.error) throw new Error(result.error.code ?? "auth.change_password_failed");
    },
    onSuccess: () => setPasswords(EMPTY_PASSWORDS),
  });
  const failed = invalid || change.isError;
  function submit(event: FormEvent) {
    event.preventDefault();
    change.reset();
    const problem = passwordChangeProblem(passwords);
    setInvalid(problem !== null);
    if (!problem) change.mutate();
  }
  return (
    <SettingRow
      control="wide"
      description={t("settings.passwordHint")}
      descriptionId="settings-password-hint"
      label={t("settings.password")}
      labelId="settings-password-title"
    >
      <form
        aria-labelledby="settings-password-title"
        noValidate
        onSubmit={submit}
        {...applyStyles(styles.section)}
      >
        {(["current", "next", "confirm"] as const).map((key) => (
          <Field key={key} invalid={failed}>
            <FieldLabel htmlFor={`settings-${key}`}>
              {t(
                key === "current"
                  ? "settings.currentPassword"
                  : key === "next"
                    ? "settings.newPassword"
                    : "settings.confirmPassword",
              )}
            </FieldLabel>
            <Input
              aria-describedby={failed ? "settings-password-error" : "settings-password-hint"}
              aria-invalid={failed}
              autoComplete={key === "current" ? "current-password" : "new-password"}
              disabled={change.isPending}
              id={`settings-${key}`}
              maxLength={PASSWORD_MAX_LENGTH}
              onChange={(event) => {
                setPasswords({ ...passwords, [key]: event.target.value });
                setInvalid(false);
                change.reset();
              }}
              type="password"
              value={passwords[key]}
            />
          </Field>
        ))}
        {failed ? (
          <Alert id="settings-password-error" role="alert" variant="destructive">
            <AlertDescription>
              {t(invalid ? "settings.passwordInvalid" : "settings.passwordError")}
            </AlertDescription>
          </Alert>
        ) : null}
        {change.isSuccess ? (
          <div role="status">
            <Caption>{t("settings.passwordChanged")}</Caption>
          </div>
        ) : null}
        <div {...applyStyles(styles.actions)}>
          <Button
            aria-busy={change.isPending}
            disabled={change.isPending || !Object.values(passwords).some(Boolean)}
            type="submit"
            variant="outline"
          >
            {t(change.isPending ? "settings.passwordChanging" : "settings.passwordSubmit")}
          </Button>
        </div>
      </form>
    </SettingRow>
  );
}
