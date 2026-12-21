"use client";

import { useRef, useState } from "react";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  ClipboardTextIcon,
  TicketIcon,
  TShirtIcon,
  XIcon,
} from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  Field,
  FieldError,
  FieldDescription,
  FieldLabel,
  Form,
  InputWithIcon,
  TextLink,
} from "@futrob/ui";
import { Link } from "@tanstack/react-router";
import { FutrobApiError } from "@futrob/sdk";
import { DirtyFormGuard } from "@/shared/presentation/forms/dirty-form-guard.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  SupportErrorAlert,
  type SupportError,
} from "@/shared/presentation/support-error-alert.tsx";
import { useRetryAfterCountdown } from "@/shared/presentation/use-retry-after-countdown.ts";
import { styles } from "./invitation.styles.ts";
import { parseInvitationInput, type InvitationKind } from "./invitation-input.ts";

type Props = {
  kind: InvitationKind;
  initialToken?: string;
  submitting: boolean;
  accepted: boolean;
  onAccept: (token: string) => Promise<void>;
  errorMessage: (error: FutrobApiError | null) => string;
};

export function InvitationCodeForm({
  kind,
  initialToken = "",
  submitting,
  accepted,
  onAccept,
  errorMessage,
}: Readonly<Props>) {
  const roster = kind === "roster";
  const prefix = roster ? "rosterInvitations.accept" : "invitations.accept";
  const { t } = useI18n();

  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initialToken);
  const [touched, setTouched] = useState(false);
  const [pasteFailed, setPasteFailed] = useState(false);
  const [error, setError] = useState<SupportError | null>(null);

  const retry = useRetryAfterCountdown();
  const invitation = parseInvitationInput(value, kind);
  const wrongKind = invitation.kind === "wrongKind";
  const invalid = invitation.kind === "invalid" && touched;
  const missing = invitation.kind === "empty" && touched;
  const filled = value.length > 0;

  function edit(next: string, validate = false) {
    setValue(next);
    setTouched(validate);
    setPasteFailed(false);
    if (!retry.blocked) setError(null);
  }

  async function paste() {
    const field = input.current;
    field?.focus();
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!field?.isConnected || field.value) return;
      if (text) edit(text, true);
      else setPasteFailed(true);
    } catch {
      if (field?.isConnected && !field.value) setPasteFailed(true);
    }
  }

  async function handleSubmit() {
    if (retry.blocked || submitting) return;
    if (!("token" in invitation)) {
      setTouched(true);
      setPasteFailed(false);
      input.current?.focus();
      return;
    }
    setError(null);
    try {
      await onAccept(invitation.token);
    } catch (caught) {
      const clientError = caught instanceof FutrobApiError ? caught : null;
      retry.start(clientError?.retryAfterSeconds);
      setError({
        message: clientError?.retryAfterSeconds
          ? t("invitations.accept.rateLimited")
          : errorMessage(clientError),
        requestId: clientError?.requestId,
        retryAfterSeconds: clientError?.retryAfterSeconds,
      });
    }
  }

  return (
    <Form aria-busy={submitting} className={styles.form} onFormSubmit={handleSubmit}>
      <DirtyFormGuard
        dirty={value.trim() !== initialToken.trim() && !accepted && !wrongKind}
        onDiscard={() => edit(initialToken)}
      />
      <Field
        disabled={submitting}
        name="token"
        invalid={wrongKind || invalid || missing || !!error}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget) && filled) setTouched(true);
        }}
      >
        <FieldLabel>{t(`${prefix}.inputLabel`)}</FieldLabel>
        <div {...applyStyles(styles.control)}>
          <InputWithIcon
            aria-required="true"
            ref={input}
            startIcon={roster ? TShirtIcon : TicketIcon}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder={t("invitations.accept.placeholder")}
            value={value}
            className={[styles.input, filled && styles.filled]}
            onChange={(event) => {
              const pasted =
                event.nativeEvent instanceof InputEvent &&
                event.nativeEvent.inputType === "insertFromPaste";
              edit(event.target.value, touched || pasted);
            }}
            disabled={submitting}
            id="invitation-token"
            name="token"
            aria-describedby={error ? "invitation-error" : undefined}
          />
          <Button
            dense
            variant="ghost"
            type="button"
            size={filled ? "icon" : "default"}
            className={styles.action}
            disabled={submitting}
            aria-label={filled ? t("invitations.accept.clear") : undefined}
            onClick={() => {
              if (filled) {
                edit("");
                input.current?.focus();
              } else void paste();
            }}
          >
            {filled ? (
              <XIcon aria-hidden size={16} />
            ) : (
              <>
                <ClipboardTextIcon aria-hidden size={16} {...applyStyles(styles.pasteIcon)} />
                {t("invitations.accept.paste")}
              </>
            )}
          </Button>
        </div>
        {wrongKind ? (
          <>
            <FieldError match>{t(`${prefix}.wrongKind`)}</FieldError>
            <TextLink
              className={styles.switchLink}
              render={<Link to={roster ? "/invitations/accept" : "/roster-invitations/accept"} />}
            >
              {t(
                roster
                  ? "rosterInvitations.accept.goToCompetition"
                  : "invitations.accept.goToRoster",
              )}
            </TextLink>
          </>
        ) : null}
        {missing || invalid ? (
          <FieldError match>
            {t(missing ? `${prefix}.tokenRequired` : `${prefix}.invalidInput`)}
          </FieldError>
        ) : null}
        {pasteFailed ? (
          <FieldDescription role="status">{t("invitations.accept.pasteFailed")}</FieldDescription>
        ) : null}
        {invitation.kind === "link" && !error && !submitting ? (
          <FieldDescription role="status" className={styles.recognized}>
            <CheckCircleIcon aria-hidden size={16} />
            {t(`${prefix}.recognized`)}
          </FieldDescription>
        ) : null}
        {error ? (
          <div id="invitation-error">
            <SupportErrorAlert
              error={{ ...error, retryAfterSeconds: retry.remainingSeconds || undefined }}
            />
          </div>
        ) : null}
      </Field>
      <Button dense disabled={submitting || retry.blocked || wrongKind} type="submit">
        {submitting ? (
          t("invitations.accept.submitting")
        ) : retry.blocked ? (
          t("invitations.accept.retryIn", { seconds: retry.remainingSeconds })
        ) : (
          <>
            {t(roster ? "rosterInvitations.accept.submit" : "invitations.accept.pageTitle")}
            <ArrowRightIcon aria-hidden size={16} />
          </>
        )}
      </Button>
    </Form>
  );
}
