import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  Caption,
  Field,
  FieldLabel,
  Input,
  SectionTitle,
  ChoiceGroup,
  typography,
} from "@futrob/ui";
import { emailChangeProblem, passwordChangeProblem } from "@futrob/sdk";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { changeIdentity } from "@/shared/presentation/query/identity-change.ts";
import type { AccountAuth } from "./account-auth.ts";
import { useAccountSessionsQuery } from "./account-queries.ts";
import { CheckCircleIcon, EnvelopeSimpleIcon, SignOutIcon, XIcon } from "@phosphor-icons/react";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { AccountChoice } from "./account-choice.tsx";
import { choiceStyles } from "./account-choice.styles.ts";
import { SecurityMiniature } from "./security-miniature.tsx";
import { PasswordFields } from "./password-fields.tsx";
import { styles } from "./security.styles.ts";

type FormProps = { readonly active: boolean; readonly auth: AccountAuth };

export function SecuritySection({ auth, active }: FormProps) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<"email" | "password">("password");
  return (
    <div {...applyStyles(choiceStyles.panel)}>
      <SectionTitle as="h3" id="credentials-heading" className={choiceStyles.sectionTitle}>
        {t("settings.groupCredentials")}
      </SectionTitle>
      <ChoiceGroup<"email" | "password">
        aria-labelledby="credentials-heading"
        className={[choiceStyles.grid, styles.choices]}
        value={selected}
        onValueChange={setSelected}
      >
        {(["email", "password"] as const).map((option) => (
          <AccountChoice
            key={option}
            value={option}
            selected={selected === option}
            label={t(option === "email" ? "settings.email" : "settings.password")}
          >
            <SecurityMiniature password={option === "password"} />
          </AccountChoice>
        ))}
      </ChoiceGroup>
      <EmailForm auth={auth} active={active && selected === "email"} />
      <PasswordForm auth={auth} active={active && selected === "password"} />
    </div>
  );
}

function Confirmation({
  message,
  onDismiss,
}: {
  readonly message: string;
  readonly onDismiss: () => void;
}) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.success)}>
      <CheckCircleIcon aria-hidden size={20} {...applyStyles(styles.icon)} />
      <span role="status" {...applyStyles(typography.body, styles.message)}>
        {message}
      </span>
      <Button
        variant="ghost"
        type="button"
        size="icon"
        aria-label={t("settings.dismiss")}
        onClick={onDismiss}
      >
        <XIcon aria-hidden />
      </Button>
    </div>
  );
}
type EmailFailure = "invalid" | "unchanged" | "unavailable" | "failed";

const EMAIL_FAILURE_COPY = {
  invalid: "settings.emailInvalid",
  unchanged: "settings.emailUnchanged",
  unavailable: "settings.emailUnavailable",
  failed: "settings.emailError",
} as const satisfies Record<EmailFailure, string>;

function EmailForm({ auth, active }: FormProps) {
  const { t } = useI18n();
  const sessions = useAccountSessionsQuery(auth, active);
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
    if (change.isPending) return;
    const problem = emailChangeProblem({ currentEmail: currentEmail ?? "", newEmail });
    setFailure(problem);
    if (!problem) change.mutate(newEmail.trim().toLowerCase());
  }
  if (!active) return null;
  if (change.isSuccess)
    return (
      <Confirmation
        message={t("settings.emailSent", { email: change.data })}
        onDismiss={change.reset}
      />
    );
  return (
    <form
      aria-labelledby="settings-email-title"
      noValidate
      onSubmit={submit}
      {...applyStyles(styles.form)}
    >
      <div {...applyStyles(styles.heading)}>
        <SectionTitle as="h4" className={styles.title} id="settings-email-title">
          {t("settings.emailTitle")}
        </SectionTitle>
        {currentEmail ? (
          <Caption className={styles.email}>
            {t("settings.emailCurrent", { email: currentEmail })}
          </Caption>
        ) : null}
      </div>
      <Field invalid={failure !== null} className={styles.field}>
        <FieldLabel className={styles.label} htmlFor="settings-new-email">
          {t("settings.emailNew")}
        </FieldLabel>
        <Input
          className={styles.input}
          aria-describedby={failure ? "settings-email-error" : "settings-email-hint"}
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
      </Field>
      <Caption className={styles.line} id="settings-email-hint">
        <EnvelopeSimpleIcon aria-hidden size={16} {...applyStyles(styles.icon)} />
        {t("settings.emailHint")}
      </Caption>
      {failure ? (
        <Alert id="settings-email-error" role="alert" variant="destructive">
          <AlertDescription>{t(EMAIL_FAILURE_COPY[failure])}</AlertDescription>
        </Alert>
      ) : null}
      <Button
        className={styles.submit}
        aria-busy={change.isPending}
        disabled={change.isPending || !newEmail.trim()}
        type="submit"
      >
        {t(change.isPending ? "settings.emailSending" : "settings.emailSubmit")}
      </Button>
    </form>
  );
}
const EMPTY_PASSWORDS = { current: "", next: "", confirm: "" };

function PasswordForm({ auth, active }: FormProps) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [passwords, setPasswords] = useState(EMPTY_PASSWORDS);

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
    onSuccess: () => {
      setPasswords(EMPTY_PASSWORDS);
      void queryClient.invalidateQueries({ queryKey: queryKeys.identity.sessions() });
    },
  });
  if (!active) return null;
  if (change.isSuccess)
    return <Confirmation message={t("settings.passwordChanged")} onDismiss={change.reset} />;
  const canSubmit = !change.isPending && passwordChangeProblem(passwords) === null;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (canSubmit) change.mutate();
  }
  return (
    <form
      aria-labelledby="settings-password-title"
      noValidate
      onSubmit={submit}
      {...applyStyles(styles.form)}
    >
      <SectionTitle as="h4" className={styles.title} id="settings-password-title">
        {t("settings.passwordSubmit")}
      </SectionTitle>
      <PasswordFields
        passwords={passwords}
        pending={change.isPending}
        failed={change.isError}
        onChange={(key, value) => {
          setPasswords({ ...passwords, [key]: value });
          if (change.isError) change.reset();
        }}
      />
      <Caption id="settings-password-hint" className={styles.line}>
        <SignOutIcon aria-hidden size={16} {...applyStyles(styles.icon)} />
        {t("settings.passwordHint")}
      </Caption>
      {change.isError ? (
        <Alert id="settings-password-error" role="alert" variant="destructive">
          <AlertDescription>{t("settings.passwordError")}</AlertDescription>
        </Alert>
      ) : null}
      <Button
        className={styles.submit}
        aria-busy={change.isPending}
        disabled={!canSubmit}
        type="submit"
      >
        {t(change.isPending ? "settings.passwordChanging" : "settings.passwordSubmit")}
      </Button>
    </form>
  );
}
