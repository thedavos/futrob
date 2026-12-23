export const EMAIL_SUPPRESSION_REASON = {
  bounced: "bounced",
  complained: "complained",
} as const;

export type EmailSuppressionReason =
  (typeof EMAIL_SUPPRESSION_REASON)[keyof typeof EMAIL_SUPPRESSION_REASON];

export interface EmailSuppression {
  readonly email: string;
  readonly reason: EmailSuppressionReason;
  readonly sourceEventId: string;
  readonly providerMessageId: string | null;
  readonly suppressedAt: Date;
  readonly updatedAt: Date;
}

export function normalizeEmailAddress(email: string): string {
  return email.trim().toLowerCase();
}
