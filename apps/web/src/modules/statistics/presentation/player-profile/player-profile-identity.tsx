import backgroundMatch from "@/assets/background-match.webp";
import { CrestWatermark } from "@/shared/presentation/crest-watermark.tsx";
import { RecordLoading } from "../player-match-record.tsx";
import { profileLayout } from "./player-profile-layout.ts";
import { PlayerProfileKpis } from "./player-profile-kpis.tsx";
import type { PlayerGameProfileDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Caption, Heading, Skeleton } from "@futrob/ui";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { identityDescription } from "./player-profile-copy.ts";
import { primaryClubName } from "./player-profile-model.ts";

const styles = stylex.create({
  summary: {
    display: "grid",
    alignItems: "center",
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    gridTemplateColumns: {
      default: "minmax(0,1fr)",
      "@container (min-width: 57rem)": "minmax(0,1.3fr) minmax(0,4fr)",
    },
    gap: "0.75rem",
    paddingBlock: "0.75rem",
    paddingInline: { default: "0.75rem", "@container (min-width: 44rem)": "0.875rem" },
  },
  pitch: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    opacity: 0.055,
    zIndex: -1,
  },
  crest: {
    display: { default: "none", "@container (min-width: 57rem)": "block" },
    position: "absolute",
    insetBlockStart: "50%",
    transform: "translateY(8rem)",
    zIndex: -1,
  },
  identitySkeleton: { height: "3.5rem", width: "min(16rem, 100%)" },

  root: { display: "flex", minWidth: 0, alignItems: "center", gap: "0.625rem" },
  avatar: { width: "2.375rem", height: "2.375rem" },
  details: { display: "flex", flexWrap: "wrap", columnGap: "0.625rem", alignItems: "center" },
  name: { fontSize: "var(--text-base)" },
  copy: {
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    gap: "0.125rem",
    overflowWrap: "anywhere",
  },
});

export type PlayerStatsIdentity = {
  readonly clubName: string;
  readonly imageUrl: string | null;
  readonly identifier?: string;
};

function PlayerProfileIdentity({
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
          className={styles.avatar}
        />
      ) : null}
      <div {...applyStyles(styles.copy)}>
        <Heading className={styles.name}>
          {profile?.identity.displayName ?? identity?.identifier ?? club}
        </Heading>
        {profile ? (
          <div {...applyStyles(styles.details)}>
            <Caption>{identityDescription(profile, t, identity?.clubName)}</Caption>
            <Caption>{t("player.statistics.matchesCount", { count: profile.sampleSize })}</Caption>
          </div>
        ) : identity?.identifier ? (
          <Caption>{club}</Caption>
        ) : null}
      </div>
    </section>
  );
}

export function PlayerProfileSummary({
  profile,
  identity,
  t,
  numberFormat,
  percentFormat,
  pending,
}: {
  readonly profile: PlayerGameProfileDto | null;
  readonly identity?: PlayerStatsIdentity;
  readonly t: Translator;
  readonly numberFormat: Intl.NumberFormat;
  readonly percentFormat: Intl.NumberFormat;
  readonly pending: boolean;
}) {
  if (!pending && !profile && !identity) return null;
  return (
    <div {...applyStyles(profileLayout.panel, styles.summary)}>
      <img src={backgroundMatch} alt="" data-outline="none" {...applyStyles(styles.pitch)} />
      {identity?.imageUrl ? (
        <div {...applyStyles(styles.crest)}>
          <CrestWatermark imageUrl={identity.imageUrl} name={identity.clubName} side="home" />
        </div>
      ) : null}
      {pending && !identity ? (
        <Skeleton className={styles.identitySkeleton} />
      ) : (
        <PlayerProfileIdentity profile={profile} identity={identity} t={t} />
      )}
      {profile ? (
        <PlayerProfileKpis
          numberFormat={numberFormat}
          percentFormat={percentFormat}
          profile={profile}
          t={t}
        />
      ) : pending ? (
        <RecordLoading integrated />
      ) : null}
    </div>
  );
}
