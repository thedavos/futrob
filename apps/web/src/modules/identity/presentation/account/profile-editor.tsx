import { useId, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  Caption,
  Input,
} from "@futrob/ui";
import { DirtyFormGuard } from "@/shared/presentation/forms/dirty-form-guard.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { initialsFromName } from "@/shared/presentation/initials-from-name.ts";
import { styles } from "./account.styles.ts";
import { SettingRow, SettingsGroup } from "./setting-row.tsx";

export type ProfileIdentity = {
  readonly name: string;
  readonly email: string;
  readonly image?: string | null;
};

export function ProfileEditor({
  identity,
  save,
  headingLevel = "h2",
}: {
  readonly identity: ProfileIdentity;
  readonly save: (name: string) => Promise<void>;
  readonly headingLevel?: "h2" | "h3";
}) {
  const { t } = useI18n();
  // Page and overlay can both be mounted (Account opened from the menu on /player/profile).
  const id = useId();
  const nameId = `${id}-name`;
  const emailId = `${id}-email`;
  const emailHintId = `${id}-email-hint`;
  // Both editors follow the session unless this one has its own unsaved edit.
  const [draft, setDraft] = useState<string | null>(null);
  // Keep spaces while typing, but only carry actual edits across session changes.
  const [previousName, setPreviousName] = useState(identity.name);
  if (previousName !== identity.name) {
    setPreviousName(identity.name);
    if (draft?.trim() === previousName || draft?.trim() === identity.name) setDraft(null);
  }
  const name = draft ?? identity.name;
  const mutation = useMutation({ mutationFn: save, onSuccess: () => setDraft(null) });
  // A failed save keeps the typed name, and with it the guard.
  const dirty = name.trim() !== identity.name;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) mutation.mutate(name.trim());
      }}
    >
      <DirtyFormGuard
        dirty={dirty}
        onDiscard={() => {
          setDraft(null);
          mutation.reset();
        }}
      />
      <SettingsGroup
        footer={
          <>
            {mutation.isError ? (
              <Alert role="alert" variant="destructive">
                <AlertDescription>{t("profile.error")}</AlertDescription>
              </Alert>
            ) : null}
            {mutation.isSuccess ? (
              <div role="status">
                <Caption>{t("profile.saved")}</Caption>
              </div>
            ) : null}
            <div {...applyStyles(styles.actions)}>
              <Button
                aria-busy={mutation.isPending}
                disabled={mutation.isPending || !name.trim() || !dirty}
                type="submit"
              >
                {t(mutation.isPending ? "account.saving" : "profile.save")}
              </Button>
            </div>
          </>
        }
        headingLevel={headingLevel}
        title={t("profile.groupIdentity")}
      >
        <SettingRow
          description={t("profile.initialsHint")}
          label={t("profile.avatar")}
          leading={
            <Avatar {...applyStyles(styles.avatar)}>
              {identity.image ? <AvatarImage alt="" src={identity.image} /> : null}
              <AvatarFallback>{initialsFromName(name)}</AvatarFallback>
            </Avatar>
          }
        />
        <SettingRow htmlFor={nameId} label={t("profile.name")}>
          <Input
            autoComplete="nickname"
            disabled={mutation.isPending}
            id={nameId}
            maxLength={100}
            onChange={(event) => {
              const value = event.target.value;
              setDraft(value === identity.name ? null : value);
              mutation.reset();
            }}
            required
            value={name}
          />
        </SettingRow>
        <SettingRow
          description={t("profile.identityHint")}
          descriptionId={emailHintId}
          htmlFor={emailId}
          label={t("profile.email")}
        >
          <Input
            aria-describedby={emailHintId}
            id={emailId}
            readOnly
            type="email"
            value={identity.email}
          />
        </SettingRow>
      </SettingsGroup>
    </form>
  );
}
