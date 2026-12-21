import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { useId, useRef, useState } from "react";
import {
  CaretDownIcon,
  CaretUpIcon,
  CheckCircleIcon,
  DeviceMobileIcon,
  DeviceTabletIcon,
  LaptopIcon,
  QuestionIcon,
  SignOutIcon,
  XIcon,
} from "@phosphor-icons/react";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  Caption,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  SectionTitle,
  Skeleton,
  Text,
  typography,
} from "@futrob/ui";
import type { AccountSession, SessionDevice } from "@futrob/sdk";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import type { AccountAuth } from "./account-auth.ts";
import { useAccountSessionsQuery, useRevokeSessionMutation } from "./account-queries.ts";
import { styles } from "./account-sessions.styles.ts";

export function deviceLabel(device: SessionDevice, t: Translator): string {
  if (device.kind === "app") return t("settings.deviceApp");
  if (device.client && device.os)
    return t("settings.deviceOn", { client: device.client, os: device.os });
  return device.client ?? device.os ?? t("settings.deviceUnknown");
}

const deviceIcons = {
  desktop: LaptopIcon,
  app: DeviceMobileIcon,
  phone: DeviceMobileIcon,
  tablet: DeviceTabletIcon,
  unknown: QuestionIcon,
} as const;

export function SessionsSection({
  auth,
  active,
}: {
  readonly auth: AccountAuth;
  readonly active: boolean;
}) {
  const { t } = useI18n();
  const query = useAccountSessionsQuery(auth, active);
  if (!active) return null;
  if (query.isSuccess && query.data.sessions.some((session) => session.current)) {
    return <SessionList auth={auth} sessions={query.data.sessions} />;
  }
  return (
    <div {...applyStyles(styles.panel)}>
      <SectionTitle as="h3" className={styles.title}>
        {t("settings.groupSessions")}
      </SectionTitle>
      {query.isPending ? (
        <div aria-busy="true" aria-label={t("settings.sessionsLoading")} role="status">
          <Skeleton {...applyStyles(styles.skeleton)} />
        </div>
      ) : (
        <RetryAlert
          t={t}
          message={t(query.isError ? "settings.sessionsError" : "settings.currentSessionMissing")}
          disabled={query.isFetching}
          retry={() => void query.refetch()}
          actionLabel={t("account.retry")}
        />
      )}
    </div>
  );
}

type Selection = { kind: "details" | "confirm"; id: string } | { kind: "all" } | null;
function focusControl(element: HTMLButtonElement | null) {
  element?.focus();
}

function SessionList({
  auth,
  sessions,
}: {
  readonly auth: AccountAuth;
  readonly sessions: readonly AccountSession[];
}) {
  const { t, locale } = useI18n();
  const heading = useId();
  const format = getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const others = sessions.filter((session) => !session.current);
  const [selection, setSelection] = useState<Selection>(() =>
    others[0] ? { kind: "details", id: others[0].id } : null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const revoke = useRevokeSessionMutation(auth);
  const restoreFocus = useRef(false);
  const canCloseOthers = others.length > 1;
  const confirmAll = selection?.kind === "all" && canCloseOthers;
  function select(next: Selection) {
    if (revoke.isPending) return;
    revoke.reset();
    setNotice(null);
    setSelection(next);
  }
  function onCancel(session: AccountSession | null) {
    restoreFocus.current = true;
    select(session ? { kind: "details", id: session.id } : null);
  }
  function restore(button: HTMLButtonElement | null) {
    if (button && restoreFocus.current) {
      restoreFocus.current = false;
      button.focus();
    }
  }
  function confirm(session: AccountSession | null) {
    if (revoke.isPending || (session ? session.current || !session.token : !canCloseOthers)) return;
    revoke.mutate(session?.token ?? null, {
      onSuccess: () => {
        setSelection(null);
        setNotice(
          session
            ? t("settings.sessionClosed", { device: deviceLabel(session.device, t) })
            : t("settings.othersClosed"),
        );
      },
    });
  }
  function prompt(session: AccountSession | null) {
    return (
      <CloseConfirmation
        session={session}
        count={others.length}
        pending={revoke.isPending}
        failed={revoke.isError}
        cancel={() => onCancel(session)}
        confirm={() => confirm(session)}
      />
    );
  }
  return (
    <section aria-labelledby={heading} {...applyStyles(styles.panel)}>
      <div>
        <div {...applyStyles(styles.header)}>
          <SectionTitle as="h3" id={heading} className={styles.title}>
            {t("settings.groupSessions")}
          </SectionTitle>
          {canCloseOthers && !confirmAll ? (
            <Button
              dense
              className={styles.action}
              disabled={revoke.isPending}
              ref={selection === null ? restore : undefined}
              variant="outline"
              type="button"
              onClick={() => select({ kind: "all" })}
            >
              <SignOutIcon aria-hidden size={18} {...applyStyles(styles.bulkIcon)} />
              {t("settings.sessionsRevokeOthers")}
            </Button>
          ) : null}
        </div>
        <Caption className={styles.intro}>
          {t(others.length ? "settings.sessionsHint" : "settings.sessionsOnlyHint")}
        </Caption>
      </div>
      {confirmAll ? prompt(null) : null}
      {notice ? (
        <div {...applyStyles(styles.notice)}>
          <CheckCircleIcon aria-hidden size={18} />
          <span role="status" {...applyStyles(typography.body, styles.grow)}>
            {notice}
          </span>
          <Button
            dense
            type="button"
            variant="ghost"
            size="icon"
            ref={focusControl}
            aria-label={t("settings.dismiss")}
            onClick={() => setNotice(null)}
          >
            <XIcon aria-hidden />
          </Button>
        </div>
      ) : null}
      <ul {...applyStyles(styles.rows)}>
        {sessions.map((session) => {
          const name = deviceLabel(session.device, t);
          const Device = deviceIcons[session.device.kind];
          const expanded =
            selection !== null && selection.kind !== "all" && selection.id === session.id;
          const confirming = expanded && selection.kind === "confirm" && !session.current;
          const Caret = expanded ? CaretUpIcon : CaretDownIcon;
          return (
            <li key={session.id} {...applyStyles(styles.row, expanded && styles.expanded)}>
              <Collapsible
                open={expanded}
                onOpenChange={(open) => select(open ? { kind: "details", id: session.id } : null)}
              >
                <CollapsibleTrigger className={styles.trigger} disabled={revoke.isPending}>
                  <span
                    {...applyStyles(
                      styles.symbol,
                      expanded && styles.symbolOpen,
                      session.current && styles.current,
                    )}
                  >
                    <Device aria-hidden size={22} />
                  </span>
                  <span {...applyStyles(styles.grow)}>
                    <span {...applyStyles(styles.name)}>
                      <Text as="span" className={styles.label}>
                        {name}
                      </Text>
                      {session.current ? (
                        <span {...applyStyles(typography.caption, styles.badge)}>
                          <CheckCircleIcon aria-hidden size={15} weight="fill" />
                          {t("settings.sessionCurrent")}
                        </span>
                      ) : null}
                    </span>
                    <Caption as="span" className={styles.activity}>
                      {t("settings.lastActivity", {
                        lastActive: format.format(session.lastActiveAt),
                      })}
                    </Caption>
                  </span>
                  <Caret aria-hidden size={18} {...applyStyles(styles.caret)} />
                </CollapsibleTrigger>
                <CollapsibleContent inert={!expanded}>
                  {confirming ? (
                    <div {...applyStyles(styles.inline)}>{prompt(session)}</div>
                  ) : (
                    <div {...applyStyles(styles.details)}>
                      <div {...applyStyles(styles.grow)}>
                        <Caption>{t("settings.sessionStart")}</Caption>
                        <time
                          dateTime={session.signedInAt.toISOString()}
                          {...applyStyles(typography.body, styles.date)}
                        >
                          {format.format(session.signedInAt)}
                        </time>
                      </div>
                      {!session.current ? (
                        <Button
                          dense
                          aria-label={t("settings.sessionRevokeLabel", { device: name })}
                          className={styles.action}
                          ref={expanded ? restore : undefined}
                          type="button"
                          variant="outline"
                          onClick={() => select({ kind: "confirm", id: session.id })}
                        >
                          <SignOutIcon aria-hidden size={18} />
                          {t("settings.sessionRevoke")}
                        </Button>
                      ) : null}
                    </div>
                  )}
                </CollapsibleContent>
              </Collapsible>
            </li>
          );
        })}
      </ul>
      {!others.length ? <Caption>{t("settings.sessionsOnlyThis")}</Caption> : null}
    </section>
  );
}

function CloseConfirmation({
  session,
  count,
  pending,
  failed,
  cancel,
  confirm,
}: {
  readonly session: AccountSession | null;
  readonly count: number;
  readonly pending: boolean;
  readonly failed: boolean;
  readonly cancel: () => void;
  readonly confirm: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={id}
      {...applyStyles(styles.confirm)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !pending) {
          e.preventDefault();
          e.stopPropagation();
          cancel();
        }
      }}
    >
      <Text weight="medium" id={id}>
        {session
          ? t("settings.confirmSession", { device: deviceLabel(session.device, t) })
          : t("settings.confirmOtherSessions", { count })}
      </Text>
      <Caption>
        {t(session ? "settings.sessionConsequence" : "settings.sessionsConsequence")}
      </Caption>
      {failed ? (
        <Alert role="alert" variant="destructive">
          <AlertDescription>{t("settings.sessionsRevokeError")}</AlertDescription>
        </Alert>
      ) : null}
      <div {...applyStyles(styles.actions)}>
        <Button
          dense
          type="button"
          variant="ghost"
          disabled={pending}
          ref={focusControl}
          onClick={cancel}
        >
          {t("common.cancel")}
        </Button>
        <Button dense type="button" disabled={pending} aria-busy={pending} onClick={confirm}>
          {t(
            pending
              ? "settings.closingSession"
              : session
                ? "settings.sessionRevoke"
                : "settings.sessionsRevokeOthers",
          )}
        </Button>
      </div>
    </div>
  );
}
