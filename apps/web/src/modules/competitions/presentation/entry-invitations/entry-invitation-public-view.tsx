"use client";

import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import type { GamePlatformDto, PublicEntryInvitationLinkDto } from "@futrob/api-contracts";
import { applyStyles, Button, Card, CardContent, Skeleton, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { CompetitionsClientError } from "../competitions-browser-client.ts";
import { InvitedCompetitionHeader } from "./invited-competition-header.tsx";
import { EntryInvitationLoadError } from "./entry-invitation-load-error.tsx";
import { EntryInvitationUnavailable } from "./entry-invitation-unavailable.tsx";

/** What a signed-out visitor's link resolves to; the caller owns the request. */
export type PublicEntryInvitationState =
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly error: CompetitionsClientError | null }
  | { readonly kind: "ready"; readonly link: PublicEntryInvitationLinkDto };

const styles = stylex.create({
  body: {
    display: "grid",
    gap: "1.5rem",
    padding: {
      default: "1.25rem",
      [media.sm]: "2rem",
    },
  },
  muted: {
    margin: 0,
    color: colors.mutedForeground,
  },
  // `media.sm` reads the viewport, not the card: wrap so the row never overflows a narrow host.
  actions: {
    display: "flex",
    flexDirection: {
      default: "column",
      [media.sm]: "row",
    },
    flexWrap: "wrap",
    gap: "0.5rem",
  },
  skeletonLine: {
    height: "1.5rem",
  },
  skeletonBlock: {
    height: "var(--control-height)",
  },
});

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
      return (
        <Card aria-busy="true" aria-label={t("competitions.entryInvitation.loading")}>
          <CardContent className={styles.body}>
            <Skeleton {...applyStyles(styles.skeletonLine)} />
            <Skeleton {...applyStyles(styles.skeletonLine)} />
            <Skeleton {...applyStyles(styles.skeletonBlock)} />
          </CardContent>
        </Card>
      );
    case "error":
      return <EntryInvitationLoadError error={state.error} onRetry={onRetry} />;
    case "ready": {
      const { link } = state;
      if (link.state === "unavailable") {
        return (
          <EntryInvitationUnavailable
            action={
              <Button render={<Link to="/" />} role="link" variant="outline">
                {t("competitions.entryInvitation.discoverFutrob")}
              </Button>
            }
            reason={link.reason}
          />
        );
      }
      return (
        <Card>
          <CardContent className={styles.body}>
            <InvitedCompetitionHeader
              competition={link.competition}
              platformLabel={platformLabel}
            />
            <p {...applyStyles(typography.body, styles.muted)}>
              {t("competitions.entryInvitation.public.description")}
            </p>
            <div {...applyStyles(styles.actions)}>
              <Button render={<Link search={{ redirectTo }} to="/signup" />} role="link">
                {t("competitions.entryInvitation.public.signUp")}
              </Button>
              <Button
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
          </CardContent>
        </Card>
      );
    }
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}
