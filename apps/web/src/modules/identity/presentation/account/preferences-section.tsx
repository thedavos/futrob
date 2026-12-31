import { useIsMutating, useMutation } from "@tanstack/react-query";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Caption,
  SectionTitle,
  ChoiceGroup,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@futrob/ui";
import { sidebarLayoutSchema, type SidebarLayoutDto } from "@futrob/api-contracts";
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
import {
  CheckCircleIcon,
  CloudCheckIcon,
  EnvelopeSimpleIcon,
  TranslateIcon,
} from "@phosphor-icons/react";
import { AccountChoice } from "./account-choice.tsx";
import { choiceStyles } from "./account-choice.styles.ts";
import { SettingRow } from "./setting-row.tsx";
import { SidebarMiniature, SidebarOrder } from "./sidebar-preview.tsx";
import { styles } from "./preferences.styles.ts";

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
    onSuccess: async (_, next) => {
      // The person may choose before the preference arrives: wait for it rather than skip it.
      const current = emailPreferences.data ?? (await emailPreferences.refetch()).data;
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
  const failed = language.isError || saveLayout.isError || saveEmail.isError;
  const saving = saveLayout.isPending || emailWriteInFlight;
  const saved =
    !failed && !saving && (language.isSuccess || saveLayout.isSuccess || saveEmail.isSuccess);
  const StatusIcon = saved ? CheckCircleIcon : CloudCheckIcon;
  return (
    <div {...applyStyles(choiceStyles.panel)}>
      <div {...applyStyles(styles.heading)}>
        <SectionTitle className={choiceStyles.sectionTitle} as="h3" id="settings-sidebar-layout">
          {t("settings.sidebarLayout")}
        </SectionTitle>
        <Caption role="status" className={[styles.status, saved && styles.saved]}>
          <StatusIcon aria-hidden size={16} />
          {t(saving ? "account.saving" : saved ? "settings.saved" : "settings.autosave")}
        </Caption>
      </div>
      <ChoiceGroup
        aria-labelledby="settings-sidebar-layout"
        className={choiceStyles.grid}
        disabled={preferences.isPending}
        onValueChange={(value) => {
          const sidebarLayout = sidebarLayoutSchema.parse(value);
          if (!language.isPending) language.reset();
          if (!saveEmail.isPending) saveEmail.reset();
          if (sidebarLayout !== savedLayout) saveLayout.mutate({ sidebarLayout });
        }}
        // Read-only, not disabled, while saving: the chosen tile keeps keyboard focus.
        readOnly={saveLayout.isPending}
        value={shownLayout}
      >
        {sidebarLayoutSchema.options.map((value) => (
          <AccountChoice
            key={value}
            value={value}
            selected={shownLayout === value}
            label={t(SIDEBAR_LAYOUT_LABELS[value])}
            hint={t(value === "navigation" ? "settings.navigationHint" : "settings.pendingHint")}
          >
            <SidebarMiniature layout={value} />
          </AccountChoice>
        ))}
      </ChoiceGroup>
      <SidebarOrder layout={shownLayout} />
      <div>
        <SettingRow
          control="fit"
          leading={<TranslateIcon aria-hidden size={20} {...applyStyles(styles.icon)} />}
          description={t("settings.languageHint")}
          descriptionId="settings-language-hint"
          htmlFor="settings-language"
          label={<span {...applyStyles(styles.rowLabel)}>{t("settings.language")}</span>}
        >
          <Select
            disabled={emailWriteInFlight}
            items={[
              { value: "es", label: "Español" },
              { value: "en", label: "English" },
            ]}
            onValueChange={(value) => {
              if (!saveLayout.isPending) saveLayout.reset();
              saveEmail.reset();
              language.mutate(value === "en" ? "en" : "es");
            }}
            value={shownLanguage}
          >
            <SelectTrigger
              className={styles.language}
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
          control="fit"
          leading={<EnvelopeSimpleIcon aria-hidden size={20} {...applyStyles(styles.icon)} />}
          description={
            <>
              {t(
                shownNotices === false
                  ? "settings.emailNotificationsOff"
                  : "settings.emailNotificationsHint",
              )}
              {noticesState ? ` ${noticesState}` : null}
            </>
          }
          descriptionId="settings-email-notifications-hint"
          label={<span {...applyStyles(styles.rowLabel)}>{t("settings.emailNotifications")}</span>}
          labelId="settings-email-notifications"
        >
          <Switch
            className={styles.notices}
            aria-describedby="settings-email-notifications-hint"
            aria-invalid={saveEmail.isError || undefined}
            aria-labelledby="settings-email-notifications"
            checked={shownNotices ?? false}
            // Its own save only makes it read-only, so focus stays on the switch.
            disabled={savedNotices === null || (emailWriteInFlight && !saveEmail.isPending)}
            onCheckedChange={(nonCriticalEmail) => {
              language.reset();
              if (!saveLayout.isPending) saveLayout.reset();
              if (nonCriticalEmail !== savedNotices) {
                saveEmail.mutate({ locale, nonCriticalEmail });
              }
            }}
            readOnly={saveEmail.isPending}
          />
        </SettingRow>
      </div>
      {failed ? (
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
    </div>
  );
}
