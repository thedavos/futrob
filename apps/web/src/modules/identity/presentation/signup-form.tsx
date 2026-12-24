"use client";

import { useState } from "react";
import { navigationLink } from "@/shared/presentation/navigation-link.styles.ts";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldValidity,
  Form,
  InputWithIcon,
  readFormString,
  TextLink,
  type FormErrors,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { Link, useHydrated } from "@tanstack/react-router";
import {
  EyeIcon,
  EyeSlashIcon,
  LockIcon,
  EnvelopeSimpleIcon,
  UserIcon,
} from "@phosphor-icons/react";
import { authClient } from "@/modules/identity/auth-client.ts";
import { useAuthResume } from "@/modules/identity/presentation/auth-resume.tsx";
import {
  AUTH_ERROR_GENERIC,
  AUTH_ERROR_NETWORK,
  AUTH_PASSWORD_HINT,
  AUTH_VALIDATION_EMAIL,
  AUTH_VALIDATION_PASSWORD_LENGTH,
  isNetworkError,
  type AuthClientError,
} from "@/modules/identity/presentation/auth-form-helpers.ts";
import type {
  AuthFormField,
  AuthFormState,
} from "@/modules/identity/presentation/auth-form-state.ts";
import {
  validateSignupField,
  validatePasswordConfirmation,
  type SignupFormField,
  type SignupValues,
} from "@/modules/identity/presentation/signup-form-validation.ts";
import { useFormValidation } from "@/shared/presentation/forms/use-form-validation.ts";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { LEGAL_HREFS } from "@/shared/presentation/legal/legal-hrefs.ts";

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
  actions: {
    display: "flex",
    flexDirection: "column",
    gap: "1.5rem",
  },
  submit: {
    width: "100%",
  },
  consent: {
    margin: 0,
    fontSize: "0.75rem",
    lineHeight: "1.25rem",
    color: colors.mutedForeground,
  },
  footer: {
    textAlign: "center",
    fontSize: "0.75rem",
    lineHeight: "1rem",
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

interface SignupFailure {
  fieldErrors?: FormErrors<AuthFormField>;
  messageKey?: ParameterlessMessageKey;
}

function signupFailure(error: AuthClientError, t: Translator): SignupFailure {
  if (error.status === 0) return { messageKey: AUTH_ERROR_NETWORK };

  switch (error.code) {
    case undefined:
      return { messageKey: AUTH_ERROR_GENERIC };
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return { fieldErrors: { email: t("auth.error.emailAlreadyExists") } };
    case "INVALID_EMAIL":
      return { fieldErrors: { email: t(AUTH_VALIDATION_EMAIL) } };
    case "PASSWORD_TOO_SHORT":
      return { fieldErrors: { password: t(AUTH_VALIDATION_PASSWORD_LENGTH) } };
    default:
      return { messageKey: AUTH_ERROR_GENERIC };
  }
}

export function SignupForm() {
  const { t } = useI18n();
  const { redirectTo, authenticate, afterAuthenticated } = useAuthResume();
  const [state, setState] = useState<AuthFormState>({ status: "idle" });
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const validation = useFormValidation<SignupFormField>();
  const [isConfirmationVisible, setIsConfirmationVisible] = useState(false);
  const confirmationValidation = validation.getFieldValidationProps("confirmPassword");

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

  async function handleSubmit(formValues: SignupValues) {
    const values = {
      name: formValues.name.trim(),
      email: formValues.email.trim(),
      password: formValues.password,
    };

    validation.clearServerErrors();
    setState({ status: "submitting" });

    try {
      const result = await authenticate(() => authClient.signUp.email(values));

      if (result.error !== null) {
        const failure = signupFailure(result.error, t);
        if (failure.fieldErrors !== undefined) {
          validation.applyServerErrors(failure.fieldErrors);
        }
        setState(
          failure.messageKey === undefined
            ? { status: "error" }
            : { status: "error", messageKey: failure.messageKey },
        );
        return;
      }

      setState({ status: "success" });
      await afterAuthenticated("signup");
    } catch (error) {
      setState({
        status: "error",
        messageKey:
          error instanceof Error && isNetworkError(error) ? AUTH_ERROR_NETWORK : AUTH_ERROR_GENERIC,
      });
    }
  }

  const translateKey = (key: ParameterlessMessageKey | null) => (key ? t(key) : null);

  return (
    <Form<SignupValues>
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
          {...validation.getFieldValidationProps("name")}
          disabled={isSubmitting}
          name="name"
          validate={(value) => translateKey(validateSignupField("name", readFormString(value)))}
        >
          <FieldLabel>{t("auth.field.name.label")}</FieldLabel>
          <InputWithIcon
            aria-required="true"
            autoComplete="name"
            disabled={isSubmitting}
            id="name"
            name="name"
            placeholder={t("auth.field.name.placeholder")}
            startIcon={UserIcon}
          />
          <FieldError />
        </Field>

        <Field
          {...validation.getFieldValidationProps("email")}
          disabled={isSubmitting}
          name="email"
          validate={(value) => translateKey(validateSignupField("email", readFormString(value)))}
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
          validate={(value) => translateKey(validateSignupField("password", readFormString(value)))}
        >
          <FieldLabel>{t("auth.field.password.label")}</FieldLabel>
          <InputWithIcon
            aria-required="true"
            autoComplete="new-password"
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
            onChange={() => {
              setTimeout(() => confirmationValidation.actionsRef.current?.validate(), 0);
            }}
            placeholder={t("auth.field.password.createPlaceholder")}
            startIcon={LockIcon}
            type={isPasswordVisible ? "text" : "password"}
          />
          <FieldValidity>
            {({ validity }) =>
              validity.valid === false ? null : (
                <FieldDescription>{t(AUTH_PASSWORD_HINT)}</FieldDescription>
              )
            }
          </FieldValidity>
          <FieldError />
        </Field>

        <Field
          {...confirmationValidation}
          disabled={isSubmitting}
          name="confirmPassword"
          validate={(value, values) =>
            translateKey(
              validatePasswordConfirmation(readFormString(value), readFormString(values.password)),
            )
          }
        >
          <FieldLabel>{t("auth.field.confirmPassword.label")}</FieldLabel>
          <InputWithIcon
            aria-required="true"
            autoComplete="new-password"
            disabled={isSubmitting}
            endAction={
              <Button
                aria-label={t(
                  isConfirmationVisible
                    ? "auth.password.hideConfirmation"
                    : "auth.password.showConfirmation",
                )}
                aria-pressed={isConfirmationVisible}
                className={toggle.className}
                disabled={isSubmitting}
                onClick={() => setIsConfirmationVisible((isVisible) => !isVisible)}
                size="icon"
                static
                style={toggle.style}
                type="button"
                variant="ghost"
              >
                {isConfirmationVisible ? <EyeSlashIcon /> : <EyeIcon />}
              </Button>
            }
            id="confirmPassword"
            name="confirmPassword"
            placeholder={t("auth.field.confirmPassword.placeholder")}
            startIcon={LockIcon}
            type={isConfirmationVisible ? "text" : "password"}
          />
          <FieldError />
        </Field>
      </div>

      <div {...applyStyles(styles.actions)}>
        <p {...applyStyles(styles.consent)}>
          {t("legal.signup.lead")}{" "}
          <TextLink render={<Link to={LEGAL_HREFS.terms} />} text="caption">
            {t("legal.nav.terms")}
          </TextLink>
          {t("legal.signup.joiner")}
          <TextLink render={<Link to={LEGAL_HREFS.privacy} />} text="caption">
            {t("legal.nav.privacy")}
          </TextLink>
          {t("legal.signup.end")}
        </p>
        <Button
          className={submit.className}
          disabled={!hydrated || isSubmitting}
          style={submit.style}
          type="submit"
          variant="default"
        >
          {t("auth.signup.submit")}
        </Button>

        <p {...applyStyles(styles.footer)}>
          {t("auth.signup.hasAccount")}{" "}
          <Link className={link.className} search={{ redirectTo }} style={link.style} to="/login">
            {t("auth.signup.signIn")}
          </Link>
        </p>
      </div>
    </Form>
  );
}
