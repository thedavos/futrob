import type { ActivityOutcome } from "./activity-entry.ts";

export const EMAIL_LOCALES = ["es", "en"] as const;
export type EmailLocale = (typeof EMAIL_LOCALES)[number];
export const DEFAULT_EMAIL_LOCALE: EmailLocale = "es";

/**
 * Critical email asks the recipient to act on competitive work or tells them about a
 * decision against them. It ignores the opt-out and carries no unsubscribe link.
 */
export const CRITICAL_EMAIL_TEMPLATES: ReadonlySet<EmailTemplate> = new Set([
  "reschedule",
  "proposed_selection",
  "result_or_dispute",
  "organizer_decision",
  "sanction",
]);

export function isCriticalEmail(template: EmailTemplate): boolean {
  return CRITICAL_EMAIL_TEMPLATES.has(template);
}

/** Display names snapshotted when the fact happened; never free-text reasons. */
export interface EmailNames {
  readonly competitionName: string | null;
  readonly encounterLabel: string | null;
  readonly teamName: string | null;
}

interface EmailIntentBase extends EmailNames {
  /** Web path the call to action opens, relative to the web origin. */
  readonly path: string;
}

/** What an email says, by template (FTR-NTF-001). Copy and layout come from the template catalog. */
export type EmailIntent = EmailIntentBase &
  (
    | { readonly template: "registration"; readonly requiresAction: boolean }
    | { readonly template: "upcoming_match"; readonly startsAt: string }
    | {
        readonly template: "reschedule";
        readonly requiresAction: boolean;
        /** The proposal expired unanswered: the organizer resolves the request instead. */
        readonly escalated: boolean;
      }
    | { readonly template: "ea_candidates"; readonly candidateCount: number }
    | { readonly template: "proposed_selection"; readonly requiresAction: boolean }
    | {
        readonly template: "result_or_dispute";
        /** `review`: nobody settled the selection, so an operator must decide it. */
        readonly result: "official" | "disputed" | "review";
      }
    | { readonly template: "organizer_decision"; readonly outcome: ActivityOutcome | null }
    | {
        readonly template: "sanction";
        /** `player`: the recipient is the sanctioned player. Absent in emails queued before. */
        readonly target?: "team" | "player";
      }
  );

export type EmailTemplate = EmailIntent["template"];
