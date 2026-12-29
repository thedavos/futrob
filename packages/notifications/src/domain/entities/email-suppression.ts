export const EMAIL_SUPPRESSION_REASON = {
  bounced: "bounced",
  complained: "complained",
} as const;

export type EmailSuppressionReason =
  (typeof EMAIL_SUPPRESSION_REASON)[keyof typeof EMAIL_SUPPRESSION_REASON];

export function normalizeEmailAddress(email: string): string {
  return email.trim().toLowerCase();
}
