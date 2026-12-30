export type SupportFields = Readonly<{
  requestId?: string;
  retryAfterSeconds?: number;
}>;

export function buildSupportFields(input: {
  readonly requestId?: string;
  readonly retryAfterSeconds?: number;
}): SupportFields {
  if (input.requestId !== undefined && input.retryAfterSeconds !== undefined) {
    return { requestId: input.requestId, retryAfterSeconds: input.retryAfterSeconds };
  }
  if (input.requestId !== undefined) {
    return { requestId: input.requestId };
  }
  if (input.retryAfterSeconds !== undefined) {
    return { retryAfterSeconds: input.retryAfterSeconds };
  }
  return {};
}
