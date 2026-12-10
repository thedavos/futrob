import * as stylex from "@stylexjs/stylex";
import { Alert, AlertDescription, applyStyles, Badge, Button, Caption, Skeleton } from "@futrob/ui";
import type { AccountSession, SessionDevice } from "@futrob/sdk";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { AccountAuth } from "./account-auth.ts";
import { useAccountSessionsQuery, useRevokeSessionMutation } from "./account-queries.ts";
import { styles } from "./account.styles.ts";
import { SettingRow, SettingsGroup } from "./setting-row.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

const sectionStyles = stylex.create({
  sessionName: { display: "inline-flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" },
});

export function deviceLabel(device: SessionDevice, t: Translator): string {
  if (device.kind === "app") return t("settings.deviceApp");
  if (device.client && device.os)
    return t("settings.deviceOn", { client: device.client, os: device.os });
  return device.client ?? device.os ?? t("settings.deviceUnknown");
}

export function SessionsSection({
  auth,
  active,
}: {
  readonly auth: AccountAuth;
  readonly active: boolean;
}) {
  const { t, locale } = useI18n();
  const sessions = useAccountSessionsQuery(auth, active);
  const revoke = useRevokeSessionMutation(auth);
  const format = getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const others = sessions.data?.sessions.filter((session) => !session.current) ?? [];
  const ready = sessions.isSuccess;
  return (
    <SettingsGroup
      description={t("settings.sessionsHint")}
      footer={
        sessions.isPending ? (
          <div aria-busy="true" aria-label={t("settings.sessionsLoading")} role="status">
            <Skeleton {...applyStyles(styles.skeleton)} />
          </div>
        ) : sessions.isError ? (
          <Alert role="alert" variant="destructive">
            <AlertDescription>{t("settings.sessionsError")}</AlertDescription>
            <Button onClick={() => void sessions.refetch()} type="button" variant="outline">
              {t("account.retry")}
            </Button>
          </Alert>
        ) : (
          <>
            {others.length === 0 ? <Caption>{t("settings.sessionsOnlyThis")}</Caption> : null}
            {revoke.isError ? (
              <Alert role="alert" variant="destructive">
                <AlertDescription>{t("settings.sessionsRevokeError")}</AlertDescription>
              </Alert>
            ) : null}
            {others.length > 1 ? (
              <div {...applyStyles(styles.actions)}>
                <Button
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(null)}
                  type="button"
                  variant="outline"
                >
                  {t("settings.sessionsRevokeOthers")}
                </Button>
              </div>
            ) : null}
          </>
        )
      }
      list
      title={t("settings.groupSessions")}
    >
      {ready
        ? sessions.data.sessions.map((session: AccountSession) => {
            const name = deviceLabel(session.device, t);
            return (
              <SettingRow
                as="li"
                control="fit"
                description={t("settings.sessionActivity", {
                  signedIn: format.format(session.signedInAt),
                  lastActive: format.format(session.lastActiveAt),
                })}
                key={session.id}
                label={
                  <span {...applyStyles(sectionStyles.sessionName)}>
                    {name}
                    {session.current ? (
                      <Badge variant="neutral">{t("settings.sessionCurrent")}</Badge>
                    ) : null}
                  </span>
                }
              >
                {session.current ? undefined : (
                  <Button
                    aria-label={t("settings.sessionRevokeLabel", { device: name })}
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate(session.token)}
                    type="button"
                    variant="outline"
                  >
                    {t("settings.sessionRevoke")}
                  </Button>
                )}
              </SettingRow>
            );
          })
        : null}
    </SettingsGroup>
  );
}
