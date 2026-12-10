import * as stylex from "@stylexjs/stylex";
import {
  applyProps,
  applyStyles,
  Avatar,
  AvatarFallback,
  AvatarImage,
  type HostClassName,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { initialsFromName } from "@/shared/presentation/initials-from-name.ts";
import type { ProfileStates } from "./profile-content.tsx";

const styles = stylex.create({
  chip: {
    display: "flex",
    alignItems: "center",
    gap: "0.625rem",
    minWidth: 0,
    padding: "0.75rem",
    margin: 0,
    backgroundColor: colors.sidebar,
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.sidebarBorder,
    borderInlineEndWidth: 1,
    borderInlineEndStyle: "solid",
    borderInlineEndColor: colors.sidebarBorder,
  },
  chipAvatar: { width: "2rem", height: "2rem", flexShrink: 0 },
  chipCopy: { display: "flex", flexDirection: "column", minWidth: 0 },
  chipName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: "0.875rem",
    lineHeight: "1.25rem",
    fontWeight: 500,
    color: colors.sidebarForeground,
  },
  chipContext: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: "0.75rem",
    lineHeight: "1rem",
    color: colors.mutedForeground,
  },
});

/** Who the account belongs to and where they are, at the foot of the rail. */
export function AccountChip({
  identity,
  contextLabel,
  className,
}: {
  readonly identity: ProfileStates["identity"];
  readonly contextLabel?: string;
  /** Placement from the dialog's grid. */
  readonly className?: HostClassName;
}) {
  const { t } = useI18n();
  const user = identity.status === "ready" ? identity.user : null;
  const name = user?.name.trim() || user?.email || t("shell.account.fallback");
  const secondary = contextLabel ?? user?.email;
  return (
    <div {...applyProps(className, undefined, styles.chip)}>
      <Avatar {...applyStyles(styles.chipAvatar)}>
        {user?.image ? <AvatarImage alt="" src={user.image} /> : null}
        <AvatarFallback>{initialsFromName(name)}</AvatarFallback>
      </Avatar>
      <span {...applyStyles(styles.chipCopy)}>
        <span title={name} {...applyStyles(styles.chipName)}>
          {name}
        </span>
        {secondary ? (
          <span title={secondary} {...applyStyles(styles.chipContext)}>
            {secondary}
          </span>
        ) : null}
      </span>
    </div>
  );
}
