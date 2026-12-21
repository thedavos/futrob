"use client";

import { Link } from "@tanstack/react-router";
import type { GamePlatformDto, PublicEntryInvitationLinkDto } from "@futrob/api-contracts";
import { applyStyles, Button, typography } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { CompetitionsClientError } from "../competitions-browser-client.ts";
import { EntryInvitationCard, EntryInvitationLoading } from "./entry-invitation-card.tsx";
import { styles } from "./entry-invitation.styles.ts";
import { EntryInvitationLoadError } from "./entry-invitation-load-error.tsx";
import { EntryInvitationUnavailable } from "./entry-invitation-unavailable.tsx";

/** What a signed-out visitor's link resolves to; the caller owns the request. */
export type PublicEntryInvitationState =
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly error: CompetitionsClientError | null }
  | { readonly kind: "ready"; readonly link: PublicEntryInvitationLinkDto };

/**
 * The invitation link for someone who is not signed in: the competition and a way into an
 * account that returns here to accept. Pure view; `redirectTo` is this page's own path.
 */
export function EntryInvitationPublicView({
  state,
  redirectTo,
  platformLabel,
  onRetry,
}: {
  readonly state: PublicEntryInvitationState;
  readonly redirectTo: string;
  readonly platformLabel: (platform: GamePlatformDto) => string;
  readonly onRetry: () => void;
}) {
  const { t } = useI18n();
  switch (state.kind) {
    case "loading":
      return <EntryInvitationLoading />;
    case "error":
      return <EntryInvitationLoadError error={state.error} onRetry={onRetry} />;
    case "ready": {
      const { link } = state;
      if (link.state === "unavailable") {
        return (
          <EntryInvitationUnavailable
            action={
              <Button dense render={<Link to="/" />} role="link" variant="outline">
                {t("competitions.entryInvitation.discoverFutrob")}
              </Button>
            }
            reason={link.reason}
          />
        );
      }
      return (
        <EntryInvitationCard competition={link.competition} platformLabel={platformLabel}>
          <h2 {...applyStyles(typography.title)}>
            {t("competitions.entryInvitation.accept.title")}
          </h2>
          <p {...applyStyles(typography.body, styles.muted)}>
            {t("competitions.entryInvitation.public.description")}
          </p>
          <div {...applyStyles(styles.actions, styles.publicActions)}>
            <Button dense render={<Link search={{ redirectTo }} to="/signup" />} role="link">
              {t("competitions.entryInvitation.public.signUp")}
            </Button>
            <Button
              dense
              render={<Link search={{ redirectTo }} to="/login" />}
              role="link"
              variant="outline"
            >
              {t("competitions.entryInvitation.public.signIn")}
            </Button>
          </div>
          <p {...applyStyles(typography.caption, styles.muted)}>
            {t("competitions.entryInvitation.public.accountNeeded")}
          </p>
        </EntryInvitationCard>
      );
    }
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}
