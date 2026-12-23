"use client";

import { useState } from "react";
import { navigationLink } from "@/shared/presentation/navigation-link.styles.ts";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  Field,
  FieldError,
  FieldLabel,
  Form,
  InputWithIcon,
  readFormString,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { Link, useHydrated } from "@tanstack/react-router";
import { EyeIcon, EyeSlashIcon, LockIcon, EnvelopeSimpleIcon } from "@phosphor-icons/react";
import { authClient } from "@/modules/identity/auth-client.ts";
import { useAuthResume } from "@/modules/identity/presentation/auth-resume.tsx";
import {
  AUTH_ERROR_GENERIC,
  AUTH_ERROR_NETWORK,
  isNetworkError,
  type AuthClientError,
} from "@/modules/identity/presentation/auth-form-helpers.ts";
import type { AuthFormState } from "@/modules/identity/presentation/auth-form-state.ts";
import {
  validateLoginField,
  type LoginField,
  type LoginValues,
} from "@/modules/identity/presentation/login-form-validation.ts";
import { useFormValidation } from "@/shared/presentation/forms/use-form-validation.ts";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

const styles = stylex.create({
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "2rem",
  },
  fields: {
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
  },
  error: {
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "color-mix(in oklab, var(--destructive) 40%, transparent)",
    backgroundColor: "color-mix(in oklab, var(--destructive) 10%, transparent)",
    paddingInline: "0.75rem",
    paddingBlock: "0.625rem",
    fontSize: "0.875rem",
    lineHeight: "1.25rem",
    color: colors.destructive,
  },
  toggle: {
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
    color: {
      default: colors.mutedForeground,
      ":hover": colors.foreground,
    },
  },
  iconSwap: {
    position: "relative",
    width: "1rem",
    height: "1rem",
  },
  swapIcon: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: "1rem",
    height: "1rem",
    transitionProperty: "opacity, filter, scale",
    transitionDuration: "var(--duration-slow)",
    transitionTimingFunction: "var(--ease-standard)",
  },
  swapHidden: {
    scale: "0.25",
    opacity: 0,
    filter: "blur(4px)",
  },
  swapVisible: {
    scale: 1,
    opacity: 1,
    filter: "blur(0)",
  },
  recoveryLink: {
    alignSelf: "flex-end",
    fontSize: "0.875rem",
    lineHeight: "1.25rem",
  },
  actions: {
    display: "flex",
    flexDirection: "column",
    gap: "1.5rem",
  },
  submit: {
    width: "100%",
  },
  footer: {
    textAlign: "center",
    fontSize: "0.875rem",
    lineHeight: "1.25rem",
    color: colors.mutedForeground,
  },
  link: {
    fontWeight: 500,
    color: colors.foreground,
    textUnderlineOffset: "4px",
    textDecorationLine: {
      default: "none",
      ":hover": "underline",
    },
  },
});

function loginErrorKey(error: AuthClientError): ParameterlessMessageKey {
  if (error.status === 0) {
    return AUTH_ERROR_NETWORK;
  }

  switch (error.code) {
    case undefined:
      return AUTH_ERROR_GENERIC;
    case "CREDENTIAL_ACCOUNT_NOT_FOUND":
    case "INVALID_EMAIL":
    case "INVALID_EMAIL_OR_PASSWORD":
    case "INVALID_PASSWORD":
    case "USER_NOT_FOUND":
      return "auth.error.invalidCredentials";
    default:
      return AUTH_ERROR_GENERIC;
  }
}

export function LoginForm() {
  const { t } = useI18n();
  const { redirectTo, authenticate, afterAuthenticated } = useAuthResume();
  const [state, setState] = useState<AuthFormState>({ status: "idle" });
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const validation = useFormValidation<LoginField>();

  const hydrated = useHydrated();
  const isSubmitting = state.status === "submitting" || state.status === "success";
  const form = applyStyles(styles.form);
  const toggle = applyStyles(styles.toggle);
  const eye = applyStyles(
    styles.swapIcon,
    isPasswordVisible ? styles.swapHidden : styles.swapVisible,
  );
  const eyeSlash = applyStyles(
    styles.swapIcon,
    isPasswordVisible ? styles.swapVisible : styles.swapHidden,
  );
  const submit = applyStyles(styles.submit);
  const link = applyStyles(navigationLink.target, styles.link);
  const recoveryLink = applyStyles(navigationLink.target, styles.link, styles.recoveryLink);

  async function handleSubmit(formValues: LoginValues) {
    const values: LoginValues = {
      email: formValues.email.trim(),
      password: formValues.password,
    };

    validation.clearServerErrors();
    setState({ status: "submitting" });

    try {
      const result = await authenticate(() => authClient.signIn.email(values));

      if (result.error !== null) {
        setState({ status: "error", messageKey: loginErrorKey(result.error) });
        return;
      }

      setState({ status: "success" });
      await afterAuthenticated("login");
    } catch (error) {
      setState({
        status: "error",
        messageKey:
          error instanceof Error && isNetworkError(error) ? AUTH_ERROR_NETWORK : AUTH_ERROR_GENERIC,
      });
    }
  }

  return (
    <Form<LoginValues>
      aria-busy={isSubmitting}
      className={form.className}
      errors={validation.formErrors}
      method="post"
      onFormSubmit={handleSubmit}
      style={form.style}
    >
      <div {...applyStyles(styles.fields)}>
        {state.status === "error" && state.messageKey !== undefined ? (
          <div role="alert" {...applyStyles(styles.error)}>
            {t(state.messageKey)}
          </div>
        ) : null}

        <Field
          {...validation.getFieldValidationProps("email")}
          disabled={isSubmitting}
          name="email"
          validate={(value) => {
            const key = validateLoginField("email", readFormString(value));
            return key ? t(key) : null;
          }}
        >
          <FieldLabel>{t("auth.field.email.label")}</FieldLabel>
          <InputWithIcon
            aria-required="true"
            autoComplete="email"
            disabled={isSubmitting}
            id="email"
            name="email"
            placeholder={t("auth.field.email.placeholder")}
            startIcon={EnvelopeSimpleIcon}
            type="email"
          />
          <FieldError />
        </Field>

        <Field
          {...validation.getFieldValidationProps("password")}
          disabled={isSubmitting}
          name="password"
          validate={(value) => {
            const key = validateLoginField("password", readFormString(value));
            return key ? t(key) : null;
          }}
        >
          <FieldLabel>{t("auth.field.password.label")}</FieldLabel>
          <InputWithIcon
            aria-required="true"
            autoComplete="current-password"
            disabled={isSubmitting}
            endAction={
              <Button
                aria-label={t(isPasswordVisible ? "auth.password.hide" : "auth.password.show")}
                aria-pressed={isPasswordVisible}
                className={toggle.className}
                disabled={isSubmitting}
                onClick={() => setIsPasswordVisible((isVisible) => !isVisible)}
                size="icon"
                static
                style={toggle.style}
                type="button"
                variant="ghost"
              >
                <span aria-hidden="true" {...applyStyles(styles.iconSwap)}>
                  <EyeIcon className={eye.className} style={eye.style} />
                  <EyeSlashIcon className={eyeSlash.className} style={eyeSlash.style} />
                </span>
              </Button>
            }
            id="password"
            name="password"
            placeholder={t("auth.field.password.loginPlaceholder")}
            startIcon={LockIcon}
            type={isPasswordVisible ? "text" : "password"}
          />
          <FieldError />
          <Link className={recoveryLink.className} style={recoveryLink.style} to="/forgot-password">
            {t("auth.login.forgotPassword")}
          </Link>
        </Field>
      </div>

      <div {...applyStyles(styles.actions)}>
        <Button
          className={submit.className}
          disabled={!hydrated || isSubmitting}
          style={submit.style}
          type="submit"
        >
          {t("auth.login.submit")}
        </Button>

        <p {...applyStyles(styles.footer)}>
          {t("auth.login.noAccount")}{" "}
          <Link className={link.className} search={{ redirectTo }} style={link.style} to="/signup">
            {t("auth.login.createAccount")}
          </Link>
        </p>
      </div>
    </Form>
  );
}
