"use client";

import { useClubFeedback } from "./club-association-feedback.tsx";

import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { CheckCircleIcon, InfoIcon, PlusIcon, ShieldPlusIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogContent,
  AdaptiveDialogDescription,
  AdaptiveDialogFooter,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import {
  EaClubLinkForm,
  type EaClubLinkSelection,
} from "@/modules/game-data/presentation/ea-club-link-form.tsx";
import { eaPlatformLabel } from "@/modules/game-data/presentation/ea-club-search-meta.ts";
import { searchExternalClubs } from "@/modules/game-data/presentation/search-external-clubs.ts";
import { useAssociateMyExternalClubMutation } from "@/modules/teams/presentation/player-queries.ts";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { ShellPitch } from "@/shared/presentation/shell/shell-pitch.tsx";

const styles = stylex.create({
  content: {
    maxWidth: { default: "none", [media.md]: "35.5rem" },
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  header: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    gap: "0.75rem",
    paddingBlock: { default: "0.875rem", [media.md]: "1.125rem" },
    paddingInlineStart: { default: "1rem", [media.md]: "1.25rem" },
    paddingInlineEnd: "3.5rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
    backgroundImage:
      "linear-gradient(105deg, transparent 32%, color-mix(in oklab, var(--primary) 5%, transparent))",
  },
  pitch: {
    position: "absolute",
    pointerEvents: "none",
    color: colors.primary,
    width: "16rem",
    height: "16rem",
    top: "50%",
    right: "-1rem",
    transform: "translateY(-50%) rotate(-24deg)",
    zIndex: -1,
    opacity: { default: 0.45, [media.md]: 0.8 },
    maskImage: "linear-gradient(to right, transparent, black 46%, black 60%, transparent 90%)",
  },
  icon: {
    display: "grid",
    placeItems: "center",
    flexShrink: 0,
    width: "2.5rem",
    height: "2.5rem",
    borderRadius: "var(--corner-md)",
    color: colors.primary,
    backgroundColor: "color-mix(in oklab, var(--primary) 10%, var(--surface))",
  },
  crest: { width: "2.75rem", height: "2.75rem" },
  identity: { display: "grid", gap: "0.25rem", minWidth: 0, overflowWrap: "anywhere" },
  label: {
    display: "flex",
    alignItems: "center",
    gap: "0.375rem",
    fontSize: "var(--text-xs)",
    fontWeight: 600,
    color: colors.primary,
  },
  description: { lineHeight: "1.25rem" },
  meta: { fontSize: "var(--text-xs)", lineHeight: "1rem" },
  body: { paddingBlock: "1rem", paddingInline: { default: "1rem", [media.md]: "1.25rem" } },
  error: {
    marginTop: "1rem",
    fontSize: "var(--text-sm)",
    lineHeight: "1.25rem",
    color: colors.destructive,
  },
  footer: {
    paddingBlock: "0.75rem",
    paddingInline: { default: "1rem", [media.md]: "1.25rem" },
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "color-mix(in oklab, var(--background) 28%, var(--surface))",
  },
  hint: {
    display: { default: "none", [media.md]: "flex" },
    gap: "0.375rem",
    alignItems: "center",
    fontSize: "var(--text-xs)",
    color: colors.mutedForeground,
  },
  info: { color: colors.primary },
  confirm: { width: { default: "100%", [media.md]: "auto" } },
});

export function AddClubDialog({
  open,
  onOpenChange,
  onAssociated,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onAssociated?: () => void;
}) {
  const { t } = useI18n();
  const feedback = useClubFeedback();
  const associate = useAssociateMyExternalClubMutation();
  const [selected, setSelected] = useState<EaClubLinkSelection | null>(null);

  function choose(club: EaClubLinkSelection | null) {
    if (associate.isError) associate.reset();
    setSelected(club);
  }

  function confirm() {
    if (!selected || associate.isPending) return;
    associate.mutate(selected, {
      onSuccess: ({ externalClub }, _input, previous) => {
        feedback?.linked(externalClub, previous?.alreadyLinked);
        onOpenChange(false);
        setSelected(null);
        onAssociated?.();
      },
    });
  }

  return (
    <AdaptiveDialog
      onOpenChange={(next) => {
        if (associate.isPending) return;
        if (!next) choose(null);
        onOpenChange(next);
      }}
      open={open}
    >
      <AdaptiveDialogContent
        className={styles.content}
        aria-busy={associate.isPending}
        hideClose={associate.isPending}
        showNestedBackdrop
        closeLabel={t("common.close")}
      >
        <AdaptiveDialogHeader className={styles.header}>
          <ShellPitch {...applyStyles(styles.pitch)} />
          {selected ? (
            <WorkspaceClubCrest
              className={styles.crest}
              name={selected.name}
              imageUrl={selected.imageUrl}
            />
          ) : (
            <span {...applyStyles(styles.icon)}>
              <ShieldPlusIcon size={21} aria-hidden="true" />
            </span>
          )}
          <div aria-live="polite" {...applyStyles(styles.identity)}>
            {selected && (
              <span {...applyStyles(styles.label)}>
                <CheckCircleIcon size={14} aria-hidden="true" />
                {t("shell.workspace.addClub.selected")}
              </span>
            )}
            <AdaptiveDialogTitle>
              {selected?.name ?? t("shell.workspace.addClub.title")}
            </AdaptiveDialogTitle>
            <AdaptiveDialogDescription className={selected ? styles.meta : styles.description}>
              {selected ? (
                <>
                  {eaPlatformLabel(selected.platform)} · ID {selected.externalClubId}
                </>
              ) : (
                t("shell.workspace.addClub.description")
              )}
            </AdaptiveDialogDescription>
          </div>
        </AdaptiveDialogHeader>
        <AdaptiveDialogBody className={styles.body}>
          <EaClubLinkForm
            appearance="dialog"
            busy={associate.isPending}
            onClear={() => choose(null)}
            onSelect={choose}
            searchExternalClubs={searchExternalClubs}
            selected={selected}
          />
          {associate.isError && (
            <p role="alert" {...applyStyles(styles.error)}>
              {t("shell.workspace.addClub.failed")}
            </p>
          )}
        </AdaptiveDialogBody>
        {selected && (
          <AdaptiveDialogFooter className={styles.footer}>
            <span {...applyStyles(styles.hint)}>
              <InfoIcon aria-hidden="true" size={15} {...applyStyles(styles.info)} />
              {t("shell.workspace.addClub.checkId")}
            </span>
            <Button
              dense
              className={styles.confirm}
              disabled={associate.isPending}
              onClick={confirm}
              type="button"
            >
              <PlusIcon aria-hidden="true" />
              {t(
                associate.isPending
                  ? "shell.workspace.addClub.saving"
                  : "shell.workspace.addClub.confirm",
              )}
            </Button>
          </AdaptiveDialogFooter>
        )}
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}
