import { describe, expect, it } from "vite-plus/test";

import {
  AUTH_VALIDATION_PASSWORD_LENGTH,
  AUTH_VALIDATION_PASSWORD_LETTER,
  AUTH_VALIDATION_PASSWORD_NUMBER,
  getPasswordPolicyError,
} from "./auth-form-helpers.ts";

describe("getPasswordPolicyError", () => {
  it("prioritizes the minimum length requirement", () => {
    expect(getPasswordPolicyError("abc123")).toBe(AUTH_VALIDATION_PASSWORD_LENGTH);
  });

  it("identifies a missing letter", () => {
    expect(getPasswordPolicyError("12345678")).toBe(AUTH_VALIDATION_PASSWORD_LETTER);
  });

  it("identifies a missing number", () => {
    expect(getPasswordPolicyError("abcdefgh")).toBe(AUTH_VALIDATION_PASSWORD_NUMBER);
  });

  it("accepts a password that satisfies the policy", () => {
    expect(getPasswordPolicyError("contraseña8")).toBeUndefined();
  });
});
