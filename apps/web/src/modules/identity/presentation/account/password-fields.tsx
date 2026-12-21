import { useState } from "react";
import {
  CheckCircleIcon,
  CircleIcon,
  EyeIcon,
  EyeSlashIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import { applyStyles, Button, Caption, Field, FieldLabel, InputWithIcon } from "@futrob/ui";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@futrob/sdk";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./security.styles.ts";

const labels = {
  current: ["settings.currentPassword", "settings.showCurrent", "settings.hideCurrent"],
  next: ["settings.newPassword", "settings.showNew", "settings.hideNew"],
  confirm: [
    "settings.confirmPassword",
    "auth.password.showConfirmation",
    "auth.password.hideConfirmation",
  ],
} as const;
type FieldName = keyof typeof labels;

function Requirement({
  met,
  invalid = false,
  label,
}: {
  readonly met: boolean;
  readonly invalid?: boolean;
  readonly label: string;
}) {
  const Icon = met ? CheckCircleIcon : invalid ? XCircleIcon : CircleIcon;
  return (
    <Caption as="span" className={[styles.line, met && styles.met, invalid && styles.invalid]}>
      <Icon aria-hidden weight={met ? "fill" : "regular"} size={16} {...applyStyles(styles.icon)} />
      {label}
    </Caption>
  );
}

export function PasswordFields({
  passwords,
  pending,
  failed,
  onChange,
}: {
  readonly passwords: Readonly<Record<FieldName, string>>;
  readonly pending: boolean;
  readonly failed: boolean;
  readonly onChange: (key: FieldName, value: string) => void;
}) {
  const { t } = useI18n();
  const [visible, setVisible] = useState({ current: false, next: false, confirm: false });
  const { next, confirm } = passwords;
  const lengthOk = next.length >= PASSWORD_MIN_LENGTH && next.length <= PASSWORD_MAX_LENGTH;
  const matches = next.length > 0 && next === confirm;
  const mismatch = confirm.length > 0 && !matches;
  return (
    <>
      <div {...applyStyles(styles.fields)}>
        {(["current", "next", "confirm"] as const).map((key) => {
          const [label, show, hide] = labels[key];
          const invalid = key === "confirm" ? mismatch : key === "current" && failed;
          const shown = visible[key];
          const Icon = shown ? EyeSlashIcon : EyeIcon;
          const id = `settings-${key}`;
          return (
            <Field
              key={key}
              className={[styles.field, key === "current" && styles.full]}
              invalid={invalid}
            >
              <FieldLabel className={styles.label} htmlFor={id}>
                {t(label)}
              </FieldLabel>
              <InputWithIcon
                aria-describedby={
                  key !== "current"
                    ? "settings-password-rules"
                    : failed
                      ? "settings-password-error"
                      : "settings-password-hint"
                }
                aria-invalid={invalid}
                autoComplete={key === "current" ? "current-password" : "new-password"}
                className={styles.input}
                disabled={pending}
                id={id}
                maxLength={PASSWORD_MAX_LENGTH}
                onChange={(event) => onChange(key, event.target.value)}
                type={shown ? "text" : "password"}
                value={passwords[key]}
                endAction={
                  <Button
                    aria-label={t(shown ? hide : show)}
                    className={styles.toggle}
                    disabled={pending}
                    onClick={() => setVisible({ ...visible, [key]: !shown })}
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <Icon aria-hidden size={18} />
                  </Button>
                }
              />
            </Field>
          );
        })}
      </div>
      <div id="settings-password-rules" role="status" {...applyStyles(styles.requirements)}>
        <Requirement
          met={lengthOk}
          label={
            lengthOk
              ? t("settings.lengthMet")
              : t("settings.lengthRule", { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH })
          }
        />
        <Requirement
          met={matches}
          invalid={mismatch}
          label={
            matches
              ? t("settings.passwordMatch")
              : mismatch
                ? t("auth.validation.passwordMismatch")
                : t("settings.matchRule")
          }
        />
      </div>
    </>
  );
}
