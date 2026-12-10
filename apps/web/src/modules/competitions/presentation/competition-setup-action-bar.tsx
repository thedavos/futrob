"use client";

import * as stylex from "@stylexjs/stylex";
import { applyStyles, Button, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { ShellActionBarPortal } from "@/shared/presentation/shell/shell-action-bar.tsx";

const styles = stylex.create({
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
  const label = applyStyles(typography.label, styles.step);
  const separator = applyStyles(styles.separator);
  return (
    <>
      <span {...label}>{t("competitions.setup.step", { step, total })}</span>
      <span aria-hidden="true" {...separator}>
        |
      </span>
      <Button dense disabled={!canGoBack || busy} onClick={onBack} type="button" variant="outline">
        {t("competitions.setup.back")}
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
  return (
    <>
      <Button dense disabled={!canSave || busy} onClick={onSave} type="button" variant="outline">
        {saving === "draft" ? t("competitions.setup.saving") : t("competitions.setup.saveDraft")}
      </Button>
      {registration ? (
        <Button
          dense
          disabled={busy}
          onClick={registration.onRegistration}
          type="button"
          variant="outline"
        >
          {registration.label}
        </Button>
      ) : null}
      {canContinue ? (
        <Button dense disabled={busy} onClick={onContinue} type="button">
          {saving === "continue"
            ? t("competitions.setup.saving")
            : t("competitions.setup.continue")}
        </Button>
      ) : null}
      {publish ? (
        <Button dense disabled={busy || publish.disabled} onClick={publish.onPublish} type="button">
          {publish.label}
        </Button>
      ) : null}
    </>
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
