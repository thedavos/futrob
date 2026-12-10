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
  Field,
  FieldLabel,
  Input,
} from "@futrob/ui";
import { DirtyFormGuard } from "@/shared/presentation/forms/dirty-form-guard.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { initialsFromName } from "@/shared/presentation/initials-from-name.ts";
import { styles } from "./account.styles.ts";

export type ProfileIdentity = {
  readonly name: string;
  readonly email: string;
  readonly image?: string | null;
};

export function ProfileEditor({
  identity,
  save,
}: {
  readonly identity: ProfileIdentity;
  readonly save: (name: string) => Promise<void>;
}) {
  const { t } = useI18n();
  // Page and overlay can both be mounted (Profile opened from the menu on /player/profile).
  const id = useId();
  const nameId = `${id}-name`;
  const emailId = `${id}-email`;
  const emailHintId = `${id}-email-hint`;
  const [name, setName] = useState(identity.name);
  const [savedName, setSavedName] = useState(identity.name);
  const mutation = useMutation({ mutationFn: save, onSuccess: (_, value) => setSavedName(value) });
  // A failed save keeps the typed name, and with it the guard.
  const dirty = name.trim() !== savedName;
  return (
    <form
      {...applyStyles(styles.stack)}
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) mutation.mutate(name.trim());
      }}
    >
      <DirtyFormGuard
        dirty={dirty}
        onDiscard={() => {
          setName(savedName);
          mutation.reset();
        }}
      />
      <div {...applyStyles(styles.row)}>
        <Avatar {...applyStyles(styles.avatar)}>
          {identity.image ? <AvatarImage alt="" src={identity.image} /> : null}
          <AvatarFallback>{initialsFromName(name)}</AvatarFallback>
        </Avatar>
        <Caption>{t("profile.initialsHint")}</Caption>
      </div>
      <Field>
        <FieldLabel htmlFor={nameId}>{t("profile.name")}</FieldLabel>
        <Input
          autoComplete="nickname"
          disabled={mutation.isPending}
          id={nameId}
          maxLength={100}
          onChange={(event) => {
            setName(event.target.value);
            mutation.reset();
          }}
          required
          value={name}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={emailId}>{t("profile.email")}</FieldLabel>
        <Input
          aria-describedby={emailHintId}
          id={emailId}
          readOnly
          type="email"
          value={identity.email}
        />
        <Caption id={emailHintId}>{t("profile.identityHint")}</Caption>
      </Field>
      {mutation.isError ? (
        <Alert role="alert" variant="destructive">
          <AlertDescription>{t("profile.error")}</AlertDescription>
        </Alert>
      ) : null}
      {mutation.isSuccess ? (
        <p role="status">
          <Caption>{t("profile.saved")}</Caption>
        </p>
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
    </form>
  );
}
