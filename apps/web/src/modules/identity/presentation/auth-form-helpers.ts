import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD_LENGTH = 8;

export interface AuthClientError {
  code?: string;
  status: number;
}

export function isNetworkError(error: Error): boolean {
  if (error instanceof TypeError) {
    return true;
  }

  return /fetch|network|load failed/i.test(error.message);
}

export const AUTH_ERROR_NETWORK: ParameterlessMessageKey = "auth.error.network";
export const AUTH_ERROR_GENERIC: ParameterlessMessageKey = "auth.error.generic";
export const AUTH_VALIDATION_REQUIRED: ParameterlessMessageKey = "auth.validation.required";
export const AUTH_VALIDATION_EMAIL: ParameterlessMessageKey = "auth.validation.email";
export const AUTH_PASSWORD_HINT: ParameterlessMessageKey = "auth.password.hint";
export const AUTH_VALIDATION_PASSWORD_LENGTH: ParameterlessMessageKey =
  "auth.validation.passwordLength";
export const AUTH_VALIDATION_PASSWORD_LETTER: ParameterlessMessageKey =
  "auth.validation.passwordLetter";
export const AUTH_VALIDATION_PASSWORD_NUMBER: ParameterlessMessageKey =
  "auth.validation.passwordNumber";

export const PASSWORD_HAS_LETTER = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/;
export const PASSWORD_HAS_NUMBER = /\d/;

export function getPasswordPolicyError(password: string): ParameterlessMessageKey | undefined {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return AUTH_VALIDATION_PASSWORD_LENGTH;
  }

  if (!PASSWORD_HAS_LETTER.test(password)) {
    return AUTH_VALIDATION_PASSWORD_LETTER;
  }

  if (!PASSWORD_HAS_NUMBER.test(password)) {
    return AUTH_VALIDATION_PASSWORD_NUMBER;
  }

  return undefined;
}

export function isPasswordPolicyValid(password: string): boolean {
  return getPasswordPolicyError(password) === undefined;
}
