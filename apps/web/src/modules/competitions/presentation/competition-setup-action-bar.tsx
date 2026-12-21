"use client";

import {
  ArrowLeftIcon,
  ArrowRightIcon,
  FloppyDiskIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import { media } from "@futrob/ui/styles/media.stylex";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  DropdownMenu,
  DropdownMenuActionsTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  ShellActionBarPortal,
  useCompactActionBar,
} from "@/shared/presentation/shell/shell-action-bar.tsx";

const styles = stylex.create({
  actions: {
    display: "flex",
    flexWrap: "wrap",
    maxWidth: "calc(100vw - 2rem)",
    justifyContent: "flex-end",
    gap: "0.5rem",
    alignItems: "center",
  },
  action: {
    paddingLeft: { default: "0.5rem", [media.md]: "0.75rem" },
    paddingRight: { default: "0.5rem", [media.md]: "0.75rem" },
  },

  compact: { display: { default: "inline-flex", [media.md]: "none" } },
  text: { display: { default: "none", [media.md]: "inline" } },
  back: {
    minWidth: { default: "2.75rem", [media.md]: null },
    paddingLeft: { default: "0.5rem", [media.md]: "1rem" },
    paddingRight: { default: "0.5rem", [media.md]: "1rem" },
  },
  shortBar: { display: { default: null, "@media (max-width: 22rem)": "none" } },
  step: {
    color: colors.mutedForeground,
    whiteSpace: "nowrap",
  },
  separator: {
    color: colors.border,
  },
  unsaved: {
    color: colors.mutedForeground,
    whiteSpace: "nowrap",
  },
});

export type CompetitionSetupRegistrationAction = {
  readonly label: string;
  readonly disabled?: boolean;
  readonly pending?: boolean;
  readonly onRegistration: () => void;
};

export type CompetitionSetupPublishAction = {
  readonly label: string;
  readonly onPublish: () => void;
  readonly disabled: boolean;
};

export type CompetitionSetupActionBarProps = {
  readonly step: number;
  readonly total: number;
  readonly canGoBack: boolean;
  readonly canContinue: boolean;
  readonly canSave: boolean;
  /** Edits not saved yet: a quiet note beside the step, next to «Guardar borrador». */
  readonly dirty?: boolean;
  /** Which control started the save in flight, so only that one reads "Guardando…". */
  readonly saving: "draft" | "continue" | null;
  readonly busy: boolean;
  readonly onBack: () => void;
  readonly onSave: () => void;
  readonly onContinue: () => void;
  readonly registration?: CompetitionSetupRegistrationAction;
  readonly publish?: CompetitionSetupPublishAction;
};

export function CompetitionSetupActionBarStart({
  step,
  total,
  canGoBack,
  busy,
  dirty = false,
  onBack,
}: Pick<
  CompetitionSetupActionBarProps,
  "step" | "total" | "canGoBack" | "busy" | "dirty" | "onBack"
>) {
  const { t } = useI18n();
  const hidePosition = step < total - 1 || dirty;
  const label = applyStyles(
    typography.label,
    styles.step,
    hidePosition ? styles.text : styles.shortBar,
  );
  const separator = applyStyles(styles.separator, hidePosition ? styles.text : styles.shortBar);
  return (
    <>
      <span {...label}>{t("competitions.setup.step", { step, total })}</span>
      <span aria-hidden="true" {...separator}>
        |
      </span>
      <Button
        dense
        aria-label={t("competitions.setup.back")}
        className={styles.back}
        disabled={!canGoBack || busy}
        onClick={onBack}
        type="button"
        variant="outline"
      >
        <ArrowLeftIcon size={16} aria-hidden />
        <span {...applyStyles(styles.text)}>{t("competitions.setup.back")}</span>
      </Button>
      {dirty ? (
        <span data-slot="setup-unsaved" {...applyStyles(typography.caption, styles.unsaved)}>
          {t("dirtyForm.unsaved")}
        </span>
      ) : null}
    </>
  );
}

export function CompetitionSetupActionBarEnd({
  canContinue,
  canSave,
  saving,
  busy,
  onSave,
  onContinue,
  registration,
  publish,
}: Pick<
  CompetitionSetupActionBarProps,
  | "canContinue"
  | "canSave"
  | "saving"
  | "busy"
  | "onSave"
  | "onContinue"
  | "registration"
  | "publish"
>) {
  const { t } = useI18n();
  const compact = useCompactActionBar();
  const saveLabel =
    saving === "draft" ? t("competitions.setup.saving") : t("competitions.setup.saveDraft");
  const savingDraft = saving === "draft";
  const menuStatus = registration?.pending
    ? registration.label
    : savingDraft
      ? saveLabel
      : undefined;
  return (
    <div {...applyStyles(styles.actions)}>
      {compact && registration ? (
        <DropdownMenu>
          <DropdownMenuActionsTrigger label={t("shell.actions.more")} pendingLabel={menuStatus} />
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={!canSave || busy || savingDraft} onClick={onSave}>
              <FloppyDiskIcon aria-hidden size={16} />
              {saveLabel}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={busy || registration.disabled}
              onClick={registration.onRegistration}
            >
              <UsersThreeIcon aria-hidden size={16} />
              {registration.label}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <>
          <Button
            dense
            aria-label={saveLabel}
            title={saveLabel}
            className={styles.action}
            disabled={!canSave || busy || savingDraft}
            onClick={onSave}
            type="button"
            variant="secondary"
            aria-busy={savingDraft}
          >
            <FloppyDiskIcon aria-hidden size={16} {...applyStyles(styles.text)} />
            <span {...applyStyles(styles.text)}>{saveLabel}</span>
            <span {...applyStyles(styles.compact)}>
              {saving === "draft" ? saveLabel : t("competitions.setup.saveShort")}
            </span>
          </Button>
          {registration ? (
            <Button
              dense
              disabled={busy || registration.disabled}
              aria-busy={registration.pending}
              className={styles.action}
              onClick={registration.onRegistration}
              type="button"
              variant="outline"
            >
              {registration.label}
            </Button>
          ) : null}
        </>
      )}
      {canContinue ? (
        <Button
          dense
          className={styles.action}
          aria-busy={saving === "continue"}
          disabled={busy}
          onClick={onContinue}
          type="button"
        >
          {saving === "continue"
            ? t("competitions.setup.saving")
            : t("competitions.setup.continue")}
          <span {...applyStyles(registration && styles.text)}>
            <ArrowRightIcon size={16} aria-hidden />
          </span>
        </Button>
      ) : null}
      {publish ? (
        <Button
          dense
          className={styles.action}
          aria-label={publish.label}
          disabled={busy || publish.disabled}
          onClick={publish.onPublish}
          type="button"
        >
          <span {...applyStyles(styles.text)}>{publish.label}</span>
          <span {...applyStyles(styles.compact)}>
            {publish.label === t("competitions.setup.publish")
              ? t("competitions.setup.publishShort")
              : publish.label}
          </span>
        </Button>
      ) : null}
    </div>
  );
}

/** Renders the setup controls into the shell action bar while the setup page is mounted. */
export function CompetitionSetupActionBarRegistration(props: CompetitionSetupActionBarProps) {
  return (
    <ShellActionBarPortal
      end={
        <CompetitionSetupActionBarEnd
          busy={props.busy}
          canContinue={props.canContinue}
          canSave={props.canSave}
          onContinue={props.onContinue}
          onSave={props.onSave}
          publish={props.publish}
          registration={props.registration}
          saving={props.saving}
        />
      }
      start={
        <CompetitionSetupActionBarStart
          busy={props.busy}
          canGoBack={props.canGoBack}
          dirty={props.dirty}
          onBack={props.onBack}
          step={props.step}
          total={props.total}
        />
      }
    />
  );
}
