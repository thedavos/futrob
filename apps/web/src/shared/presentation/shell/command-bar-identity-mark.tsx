"use client";

import type { ReactNode } from "react";
import { BuildingsIcon, TrophyIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { EaLogo } from "@/shared/presentation/ea-logo.tsx";
import {
  commandBarIdentityLabel,
  commandBarWorkspaceLabel,
  type CommandBarIdentity,
  type CommandBarWorkspace,
} from "./command-bar-identity.ts";

const styles = stylex.create({
  root: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: { default: "0.5rem", [media.md]: "0.625rem" },
  },
  tile: {
    display: "grid",
    placeItems: "center",
    flexShrink: 0,
    width: { default: "2rem", [media.md]: "2.25rem" },
    height: { default: "2rem", [media.md]: "2.25rem" },
    borderRadius: "var(--corner-md)",
    backgroundColor: "color-mix(in oklab, var(--primary) 10%, var(--sidebar))",
    backgroundImage:
      "repeating-linear-gradient(-63deg, transparent 0 8px, color-mix(in oklab, var(--primary) 5%, transparent) 8px 17px)",
    color: colors.primary,
  },
  copy: { textAlign: "start", display: "flex", flexDirection: "column", minWidth: 0, gap: 1 },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  name: {
    color: colors.foreground,
    fontSize: "var(--text-sm)",
    fontWeight: 600,
    lineHeight: "1.125rem",
  },
  detail: { color: colors.mutedForeground, lineHeight: "1rem", fontWeight: 500 },
});

function IdentityMark({
  label,
  mark,
  name,
  detail,
}: {
  readonly label: string;
  readonly mark?: ReactNode;
  readonly name?: string | null;
  readonly detail?: string | null;
}) {
  if (!name) {
    return (
      <span title={label} {...applyStyles(typography.caption, styles.detail, styles.truncate)}>
        {label}
      </span>
    );
  }
  return (
    <span title={label} {...applyStyles(styles.root)}>
      {mark}
      <span {...applyStyles(styles.copy)}>
        <span {...applyStyles(styles.name, styles.truncate)}>{name}</span>
        {detail ? (
          <span {...applyStyles(typography.caption, styles.detail, styles.truncate)}>{detail}</span>
        ) : null}
      </span>
    </span>
  );
}

export function CommandBarIdentityMark({
  emptyLabel,
  identity,
  loadingLabel,
  ready = true,
  showClubCrest = false,
}: {
  readonly emptyLabel: string;
  readonly identity: CommandBarIdentity;
  readonly loadingLabel?: string;
  readonly ready?: boolean;
  readonly showClubCrest?: boolean;
}) {
  if (!ready) return <IdentityMark label={loadingLabel ?? emptyLabel} />;

  const { gamertag, clubName, imageUrl } = identity;
  return (
    <IdentityMark
      label={commandBarIdentityLabel(identity, emptyLabel)}
      name={gamertag ?? clubName}
      detail={gamertag ? clubName : null}
      mark={
        showClubCrest && clubName ? (
          <WorkspaceClubCrest name={clubName} imageUrl={imageUrl} />
        ) : (
          <span aria-hidden="true" {...applyStyles(styles.tile)}>
            <EaLogo width={22} height={22} />
          </span>
        )
      }
    />
  );
}

export function CommandBarWorkspaceMark({
  emptyLabel,
  roleLabel,
  workspace,
}: {
  readonly emptyLabel: string;
  readonly roleLabel: string | null;
  readonly workspace: CommandBarWorkspace;
}) {
  const Icon = workspace.kind === "competition" ? TrophyIcon : BuildingsIcon;
  return (
    <IdentityMark
      label={commandBarWorkspaceLabel(workspace, roleLabel, emptyLabel)}
      name={workspace.name ?? roleLabel}
      detail={workspace.name ? roleLabel : null}
      mark={
        <span aria-hidden="true" {...applyStyles(styles.tile)}>
          <Icon size={20} />
        </span>
      }
    />
  );
}
