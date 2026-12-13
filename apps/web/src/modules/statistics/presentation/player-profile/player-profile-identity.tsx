import type { PlayerGameProfileDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Caption, Heading } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { identityDescription } from "./player-profile-copy.ts";
import { primaryClubName } from "./player-profile-model.ts";

const styles = stylex.create({
  root: { display: "flex", minWidth: 0, alignItems: "center", gap: "0.875rem" },
  avatar: { width: "3.5rem", height: "3.5rem" },
  fallback: {
    borderRadius: "var(--corner-full)",
    backgroundColor: colors.muted,
    color: colors.foreground,
    fontSize: "1rem",
    fontWeight: 600,
  },
  copy: {
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    gap: "0.25rem",
    overflowWrap: "anywhere",
  },
});

export type PlayerStatsIdentity = {
  readonly clubName: string;
  readonly imageUrl: string | null;
  readonly identifier?: string;
};

export function PlayerProfileIdentity({
  profile,
  identity,
  t,
}: {
  readonly profile: PlayerGameProfileDto | null;
  readonly identity?: PlayerStatsIdentity;
  readonly t: Translator;
}) {
  const club = identity?.clubName ?? (profile && primaryClubName(profile));
  if (!club && !profile) return null;
  return (
    <section aria-label={t("player.statistics.identity")} {...applyStyles(styles.root)}>
      {club ? (
        <ClubCrestAvatar
          name={club}
          imageUrl={identity?.imageUrl ?? null}
          framed={false}
          className={styles.avatar}
          fallbackClassName={styles.fallback}
        />
      ) : null}
      <div {...applyStyles(styles.copy)}>
        <Heading>{profile?.identity.displayName ?? identity?.identifier ?? club}</Heading>
        {profile ? (
          <Caption>{identityDescription(profile, t, identity?.clubName)}</Caption>
        ) : identity?.identifier ? (
          <Caption>{club}</Caption>
        ) : null}
      </div>
    </section>
  );
}
