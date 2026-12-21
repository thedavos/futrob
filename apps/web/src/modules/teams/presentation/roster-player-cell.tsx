import type { ReactNode } from "react";
import { applyStyles, Avatar, AvatarFallback, AvatarImage } from "@futrob/ui";
import { initialsFromName } from "@/shared/presentation/initials-from-name.ts";
import { styles } from "./roster-player-cell.styles.ts";

/** Avatar and name of a roster member, shared by every roster table. */
export function RosterPlayerCell({
  displayName,
  avatarUrl,
  highlightLabel,
  secondary,
}: Readonly<{
  displayName: string;
  avatarUrl: string | null;
  highlightLabel?: string;
  secondary?: ReactNode;
}>) {
  return (
    <span {...applyStyles(styles.player)}>
      <Avatar
        aria-hidden="true"
        className={[styles.avatar, !!secondary && styles.responsiveAvatar]}
      >
        {avatarUrl ? <AvatarImage alt="" src={avatarUrl} /> : null}
        <AvatarFallback className={highlightLabel ? styles.highlightAvatar : undefined}>
          {initialsFromName(displayName)}
        </AvatarFallback>
      </Avatar>
      <span {...applyStyles(styles.copy)}>
        <span
          {...applyStyles(
            styles.nameRow,
            !!secondary && styles.multiline,
            !!highlightLabel && styles.highlight,
          )}
        >
          <span
            title={displayName}
            {...applyStyles(styles.playerName, !!secondary && styles.wrapName)}
          >
            {displayName}
          </span>
          {highlightLabel && <span {...applyStyles(styles.label)}> · {highlightLabel}</span>}
        </span>
        {secondary}
      </span>
    </span>
  );
}
