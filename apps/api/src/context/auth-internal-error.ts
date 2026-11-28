import { TaggedError } from "@futrob/shared-kernel";

export class AuthInternalServiceError extends TaggedError("AuthInternalServiceError")<{
  readonly code: "auth.internal_unconfigured" | "auth.internal_unavailable";
  readonly message: string;
}> {}
