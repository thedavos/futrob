"use client";

import { useId, useRef, useState } from "react";
import { CircleNotchIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  ChoiceGroup,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldError,
  FieldLabel,
  Input,
  typography,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import {
  DEFAULT_GAME_EDITION,
  type GamePlatformDto,
  type PlayerGameAccountDto,
} from "@futrob/api-contracts";
import { GAME_PLATFORM } from "@futrob/shared-kernel";
import { FutrobApiError } from "@futrob/sdk";
import { FieldsetError } from "@/shared/presentation/forms/fieldset-error.tsx";
import { PlatformChoice } from "@/shared/presentation/forms/platform-choice.tsx";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useAddMyGameAccountMutation, useUpdateMyGameAccountMutation } from "./player-queries.ts";

type InvalidField = "identifier" | "platform";

type EditDraft = {
  readonly identifier: string;
  readonly platform: GamePlatformDto | "";
};

const spin = stylex.keyframes({
  to: { transform: "rotate(360deg)" },
});

const styles = stylex.create({
  content: {
    maxWidth: "42rem",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "1.25rem",
  },
  fieldset: {
    margin: 0,
    borderWidth: 0,
    padding: 0,
  },
  legend: {
    marginBottom: "0.75rem",
  },
  platformGrid: {
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.sm]: "repeat(3, minmax(0, 1fr))",
      [media.lg]: "repeat(5, minmax(0, 1fr))",
    },
  },
  fieldGap: {
    gap: "0.75rem",
  },
  error: {
    marginTop: "1rem",
    fontSize: "0.875rem",
    lineHeight: "1.25rem",
    color: colors.destructive,
  },

  spinner: {
    animationName: spin,
    animationDuration: "0.8s",
    animationTimingFunction: "linear",
    animationIterationCount: "infinite",
  },
});

const platformGrid = applyStyles(styles.platformGrid);
const fieldGap = applyStyles(styles.fieldGap);

export function EditGameAccountDialog({
  account,
  open,
  onOpenChange,
}: {
  readonly account: PlayerGameAccountDto | undefined;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const addAccount = useAddMyGameAccountMutation();
  const updateAccount = useUpdateMyGameAccountMutation();
  const identifierRef = useRef<HTMLInputElement>(null);
  const identifierId = useId();
  const platformLabelId = useId();
  const validationErrorId = useId();
  const [draft, setDraft] = useState<EditDraft>(() => draftFromAccount(account));
  const [invalidField, setInvalidField] = useState<InvalidField | null>(null);
  const [validationErrorKey, setValidationErrorKey] = useState<ParameterlessMessageKey | null>(
    null,
  );
  const [formErrorKey, setFormErrorKey] = useState<ParameterlessMessageKey | null>(null);
  const [resetKey, setResetKey] = useState(`${account?.id}:${open}`);
  const nextResetKey = `${account?.id}:${open}`;
  if (nextResetKey !== resetKey) {
    setResetKey(nextResetKey);
    setDraft(draftFromAccount(account));
    setInvalidField(null);
    setValidationErrorKey(null);
    setFormErrorKey(null);
  }
  const pending = updateAccount.isPending || addAccount.isPending;
  const validationError = validationErrorKey ? t(validationErrorKey) : null;

  function patchDraft(patch: Partial<EditDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
    setInvalidField(null);
    setValidationErrorKey(null);
    setFormErrorKey(null);
  }

  async function save() {
    if (pending) return;
    const identifier = draft.identifier.trim();
    if (!draft.platform) {
      setInvalidField("platform");
      setValidationErrorKey("onboarding.account.platform.required");
      return;
    }
    if (!identifier) {
      setInvalidField("identifier");
      setValidationErrorKey("onboarding.account.identifier.required");
      identifierRef.current?.focus();
      return;
    }
    setFormErrorKey(null);
    try {
      const input = {
        identifier,
        platform: draft.platform,
        gameEdition: account?.gameEdition ?? DEFAULT_GAME_EDITION,
      };
      if (account) await updateAccount.mutateAsync({ ...input, accountId: account.id });
      else await addAccount.mutateAsync(input);
      onOpenChange(false);
    } catch (caught) {
      if (caught instanceof FutrobApiError) {
        if (caught.code === "teams.invalid_game_account_identifier") {
          setInvalidField("identifier");
          setValidationErrorKey("onboarding.account.identifier.required");
          identifierRef.current?.focus();
          return;
        }
        if (caught.code === "teams.game_account_conflict") {
          setFormErrorKey("player.gameData.identifier.conflict");
          return;
        }
        if (caught.code === "teams.game_account_not_found") {
          setFormErrorKey("player.gameData.identifier.missing");
          return;
        }
      }
      setFormErrorKey("player.gameData.identifier.saveFailed");
    }
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className={styles.content} closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>
            {t(
              account
                ? "player.gameData.identifier.editTitle"
                : "player.gameData.identifier.register",
            )}
          </DialogTitle>
          <DialogDescription>
            {t(
              account
                ? "player.gameData.identifier.editDescription"
                : "player.gameData.identifier.registerDescription",
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <fieldset disabled={pending} {...applyStyles(styles.form)}>
            <Field
              className={fieldGap.className}
              invalid={invalidField === "identifier"}
              style={fieldGap.style}
            >
              <FieldLabel htmlFor={identifierId}>
                {t("onboarding.account.identifier.label")}
              </FieldLabel>
              <Input
                aria-describedby={invalidField === "identifier" ? validationErrorId : undefined}
                aria-invalid={invalidField === "identifier"}
                autoComplete="off"
                id={identifierId}
                maxLength={80}
                onChange={(event) => patchDraft({ identifier: event.target.value })}
                placeholder={t("onboarding.account.identifier.placeholder")}
                ref={identifierRef}
                value={draft.identifier}
              />
              {invalidField === "identifier" ? (
                <FieldError id={validationErrorId} match>
                  {validationError}
                </FieldError>
              ) : null}
            </Field>
            <fieldset data-platform-group="" {...applyStyles(styles.fieldset)}>
              <legend {...applyStyles(typography.label, styles.legend)} id={platformLabelId}>
                {t("onboarding.account.platform.label")}
              </legend>
              <ChoiceGroup<GamePlatformDto | "">
                aria-describedby={invalidField === "platform" ? validationErrorId : undefined}
                aria-invalid={invalidField === "platform"}
                aria-labelledby={platformLabelId}
                className={platformGrid.className}
                onValueChange={(value) => {
                  if (value) patchDraft({ platform: value });
                }}
                style={platformGrid.style}
                value={draft.platform}
              >
                <PlatformChoice label="PlayStation" value={GAME_PLATFORM.PLAYSTATION} />
                <PlatformChoice label="Xbox" value={GAME_PLATFORM.XBOX} />
                <PlatformChoice label="PC" value={GAME_PLATFORM.PC} />
                <PlatformChoice label="Nintendo Switch 1" value={GAME_PLATFORM.NINTENDO_SWITCH_1} />
                <PlatformChoice label="Nintendo Switch 2" value={GAME_PLATFORM.NINTENDO_SWITCH_2} />
              </ChoiceGroup>
              {invalidField === "platform" ? (
                <FieldsetError id={validationErrorId}>{validationError}</FieldsetError>
              ) : null}
            </fieldset>
          </fieldset>
          {formErrorKey ? (
            <p role="alert" {...applyStyles(styles.error)}>
              {t(formErrorKey)}
            </p>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button
            dense
            aria-busy={pending}
            disabled={pending}
            onClick={() => void save()}
            type="button"
          >
            {pending ? (
              <CircleNotchIcon
                aria-hidden
                data-icon="inline-start"
                size={16}
                {...applyStyles(styles.spinner)}
              />
            ) : null}
            {t(account ? "player.gameData.identifier.save" : "player.gameData.identifier.register")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function draftFromAccount(account: PlayerGameAccountDto | undefined): EditDraft {
  if (!account) return { identifier: "", platform: "" };
  return {
    identifier: account.identifier,
    platform: account.platform,
  };
}
