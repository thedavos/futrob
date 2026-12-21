import { useId, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { EnvelopeSimpleIcon, PencilSimpleIcon, XIcon } from "@phosphor-icons/react";
import {
  useToast,
  Alert,
  AlertDescription,
  applyStyles,
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  Heading,
  Input,
  Label,
} from "@futrob/ui";
import stadium from "@/assets/landing-stadium-small.webp";
import { DirtyFormGuard } from "@/shared/presentation/forms/dirty-form-guard.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { initialsFromName } from "@/shared/presentation/initials-from-name.ts";
import { styles } from "./profile.styles.ts";

export type ProfileIdentity = {
  readonly name: string;
  readonly email: string;
  readonly image?: string | null;
};

function focusName(input: HTMLInputElement | null) {
  input?.focus();
}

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
  const toast = useToast();
  const nameId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  // The direct page and the dialog can both be mounted. Preserve an independent draft.
  const [previousName, setPreviousName] = useState(identity.name);
  if (previousName !== identity.name) {
    setPreviousName(identity.name);
    if (draft?.trim() === previousName || draft?.trim() === identity.name) setDraft(null);
  }
  const name = draft ?? identity.name;
  const dirty = name.trim() !== identity.name;
  function finishEditing() {
    setDraft(null);
    setEditing(false);
    trigger.current?.focus();
  }
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: () => {
      finishEditing();
      toast.show({ id: "profile-saved", variant: "success", title: t("profile.saved") });
    },
  });
  function cancel() {
    mutation.reset();
    finishEditing();
  }
  const EditIcon = editing ? XIcon : PencilSimpleIcon;
  return (
    <section aria-label={t("profile.groupIdentity")} {...applyStyles(styles.identity)}>
      <DirtyFormGuard dirty={dirty} onDiscard={cancel} />
      <div {...applyStyles(styles.cover, editing && styles.editing)}>
        <img
          alt=""
          data-outline="none"
          src={stadium}
          {...applyStyles(styles.stadium)}
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
        />
        <Avatar className={styles.avatar} aria-hidden="true">
          {identity.image ? <AvatarImage alt="" src={identity.image} /> : null}
          <AvatarFallback>{initialsFromName(name)}</AvatarFallback>
        </Avatar>
        <div {...applyStyles(styles.copy)}>
          <Heading as={headingLevel} className={styles.name}>
            {identity.name}
          </Heading>
          <span {...applyStyles(styles.email)}>
            <EnvelopeSimpleIcon aria-hidden="true" size={16} {...applyStyles(styles.mailIcon)} />
            {identity.email}
          </span>
        </div>
        <Button
          ref={trigger}
          type="button"
          variant="ghost"
          size="icon"
          className={styles.edit}
          aria-label={t(editing ? "profile.closeEditor" : "profile.editName")}
          aria-expanded={editing}
          aria-disabled={mutation.isPending}
          onClick={() => {
            if (mutation.isPending) return;
            if (editing) cancel();
            else {
              mutation.reset();
              setEditing(true);
            }
          }}
        >
          <EditIcon aria-hidden="true" size={18} />
        </Button>
      </div>
      {editing && (
        <form
          {...applyStyles(styles.form)}
          onSubmit={(event) => {
            event.preventDefault();
            if (dirty && name.trim() && !mutation.isPending) mutation.mutate(name.trim());
          }}
        >
          <div {...applyStyles(styles.field)}>
            <Label htmlFor={nameId}>{t("profile.name")}</Label>
            <Input
              ref={focusName}
              autoComplete="nickname"
              readOnly={mutation.isPending}
              id={nameId}
              maxLength={100}
              required
              value={name}
              onChange={(event) => {
                const value = event.target.value;
                setDraft(value === identity.name ? null : value);
                mutation.reset();
              }}
            />
          </div>
          {dirty && (
            <div {...applyStyles(styles.actions)}>
              <Button type="button" variant="ghost" onClick={cancel} disabled={mutation.isPending}>
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                aria-busy={mutation.isPending}
                disabled={mutation.isPending || !name.trim()}
              >
                {t(mutation.isPending ? "account.saving" : "profile.save")}
              </Button>
            </div>
          )}
        </form>
      )}
      {mutation.isError && (
        <Alert role="alert" variant="destructive">
          <AlertDescription>{t("profile.error")}</AlertDescription>
        </Alert>
      )}
    </section>
  );
}
