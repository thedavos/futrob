"use client";

import { useId, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  OrganizationProfileDto,
  UpdateOrganizationProfileRequest,
} from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Caption,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Heading,
  Input,
  typography,
  useToast,
} from "@futrob/ui";
import { FutrobApiError } from "@futrob/sdk";
import { portalOrganizationPath } from "@/modules/public-portal/presentation/public-portal-model.ts";
import { DirtyFormGuard } from "@/shared/presentation/forms/dirty-form-guard.tsx";
import { useFocusWhenIdle } from "@/shared/presentation/forms/use-focus-when-idle.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  SupportErrorAlert,
  type SupportError,
} from "@/shared/presentation/support-error-alert.tsx";
import { TimeZoneSelect } from "@/shared/presentation/time-zone-select.tsx";
import { OrganizationLogoPicker } from "./organization-logo-picker.tsx";
import {
  ORGANIZATION_NAME_MAX_LENGTH,
  ORGANIZATION_SLUG_MAX_LENGTH,
  type OrganizationProfileErrors,
  type OrganizationProfileValue,
} from "./organization-profile-fields.tsx";
import {
  useChangeOrganizationLogoMutation,
  useCheckOrganizationSlugMutation,
  useUpdateOrganizationProfileMutation,
} from "./organization-queries.ts";
import { styles } from "./organization-settings-form.styles.ts";
import { OrganizationSettingsReadOnly } from "./organization-settings-readonly.tsx";

const suggestionStyle = applyStyles(styles.suggestion);

function initialValue(profile: OrganizationProfileDto): OrganizationProfileValue {
  return {
    name: profile.name,
    slug: profile.slug,
    timeZone: profile.timeZone,
    logo: { kind: "keep" },
  };
}

export interface OrganizationSettingsDraftSnapshot {
  readonly name: string;
  readonly slug: string;
}

/**
 * Edits an existing organization across two flat cards (Identity + Public portal & time zone),
 * or displays a readable `MetaList` when the actor lacks `organizations.update`.
 */
export function OrganizationSettingsForm({
  profile,
  canEdit,
  onDraftChange,
  onSaved,
}: Readonly<{
  profile: OrganizationProfileDto;
  canEdit: boolean;
  onDraftChange?: (draft: OrganizationSettingsDraftSnapshot) => void;
  onSaved?: (saved: OrganizationProfileDto) => void;
}>) {
  const { t } = useI18n();
  const toast = useToast();
  const identityHeadingId = useId();
  const portalHeadingId = useId();

  // The last saved profile; edits are compared against it, whatever the parent re-renders with.
  const [stored, setStored] = useState(profile);
  const [value, setValue] = useState(() => initialValue(profile));
  const [errors, setErrors] = useState<OrganizationProfileErrors>({});
  const [slugSuggestion, setSlugSuggestion] = useState<string | null>(null);
  const [alert, setAlert] = useState<SupportError | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const slugRef = useRef<HTMLInputElement>(null);
  const checkSlug = useCheckOrganizationSlugMutation();
  const updateProfile = useUpdateOrganizationProfileMutation(profile.organizationId);
  const changeLogo = useChangeOrganizationLogoMutation(profile.organizationId);
  const busy = checkSlug.isPending || updateProfile.isPending || changeLogo.isPending;
  const fieldRefs = useMemo(() => ({ name: nameRef, slug: slugRef }), []);
  const focusWhenIdle = useFocusWhenIdle(busy, fieldRefs);

  if (!canEdit) {
    return <OrganizationSettingsReadOnly profile={stored} />;
  }

  const name = value.name.trim();
  const patch = changedFields(stored, { ...value, name });
  const logoChanged = logoNeedsSaving(stored, value);
  const profileChanged = Object.values(patch).some((field) => field !== undefined);
  const dirty = profileChanged || logoChanged;
  const previewSlug = value.slug.trim() || stored.slug;
  const previewPath = portalOrganizationPath(previewSlug);

  function change(next: Partial<OrganizationProfileValue>) {
    const updated = { ...value, ...next };
    setValue(updated);
    onDraftChange?.({ name: updated.name, slug: updated.slug });
    setErrors((current) => ({
      name: next.name === undefined ? current.name : null,
      slug: next.slug === undefined ? current.slug : null,
    }));
    if (next.slug !== undefined) setSlugSuggestion(null);
  }

  async function verifySlug(slug: string): Promise<boolean> {
    const result = await checkSlug.mutateAsync({ slug, organizationId: profile.organizationId });
    if (result.available) return true;
    setErrors({
      slug:
        result.reason === "invalid"
          ? t("organizations.profile.slug.invalid")
          : t("organizations.profile.slug.taken"),
    });
    setSlugSuggestion(result.suggestion ?? null);
    return false;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !dirty) return;
    setAlert(null);
    setErrors({});
    setSlugSuggestion(null);

    if (name.length === 0 || name.length > ORGANIZATION_NAME_MAX_LENGTH) {
      setErrors({
        name:
          name.length === 0
            ? t("organizations.create.name.required")
            : t("organizations.create.name.max"),
      });
      nameRef.current?.focus();
      return;
    }

    if (patch.slug !== undefined) {
      try {
        if (!(await verifySlug(patch.slug))) {
          focusWhenIdle("slug");
          return;
        }
      } catch (caught) {
        const clientError = caught instanceof FutrobApiError ? caught : null;
        setAlert(supportError(clientError, t("organizations.profile.slug.checkFailed")));
        return;
      }
    }

    let current = stored;
    if (profileChanged) {
      try {
        current = await updateProfile.mutateAsync(patch);
      } catch (caught) {
        const clientError = caught instanceof FutrobApiError ? caught : null;
        const field = fieldError(clientError, t);
        if (field) {
          setErrors(field.errors);
          focusWhenIdle(field.focus);
          return;
        }
        setAlert(supportError(clientError, t("organizations.settings.saveFailed")));
        return;
      }
    }

    if (logoChanged) {
      try {
        current = await changeLogo.mutateAsync(value.logo.kind === "file" ? value.logo.file : null);
      } catch (caught) {
        const clientError = caught instanceof FutrobApiError ? caught : null;
        setStored(current);
        setValue({ ...initialValue(current), logo: value.logo });
        onSaved?.(current);
        onDraftChange?.({ name: current.name, slug: current.slug });
        setAlert(supportError(clientError, t("organizations.settings.logoFailed")));
        return;
      }
    }

    setStored(current);
    setValue(initialValue(current));
    onSaved?.(current);
    onDraftChange?.({ name: current.name, slug: current.slug });
    toast.show({
      id: "organization-settings-saved",
      title: t("organizations.settings.saved"),
      variant: "success",
    });
  }

  function discard() {
    setValue(initialValue(stored));
    onDraftChange?.({ name: stored.name, slug: stored.slug });
    setErrors({});
    setSlugSuggestion(null);
    setAlert(null);
  }

  const nameId = "organization-settings-name";
  const slugId = "organization-settings-slug";
  const timeZoneId = "organization-settings-time-zone";

  return (
    <form
      aria-busy={busy}
      noValidate
      onSubmit={(event) => void submit(event)}
      {...applyStyles(styles.form)}
    >
      <DirtyFormGuard dirty={dirty} onDiscard={discard} />
      {alert ? <SupportErrorAlert error={alert} /> : null}

      <Card aria-labelledby={identityHeadingId} className={styles.card}>
        <CardHeader className={styles.cardHeader}>
          <Heading className={typography.title} id={identityHeadingId}>
            {t("organizations.settings.section.identity.title")}
          </Heading>
          <CardDescription>
            {t("organizations.settings.section.identity.description")}
          </CardDescription>
        </CardHeader>
        <CardContent className={styles.cardContent}>
          <Field invalid={Boolean(errors.name)}>
            <FieldLabel htmlFor={nameId}>{t("organizations.create.name.label")}</FieldLabel>
            <Input
              aria-describedby={errors.name ? `${nameId}-error` : undefined}
              aria-invalid={Boolean(errors.name)}
              autoComplete="organization"
              disabled={busy}
              id={nameId}
              maxLength={ORGANIZATION_NAME_MAX_LENGTH}
              onChange={(event) => change({ name: event.target.value })}
              placeholder={t("organizations.create.name.placeholder")}
              ref={nameRef}
              value={value.name}
            />
            <FieldDescription>{t("organizations.create.name.description")}</FieldDescription>
            {errors.name ? (
              <FieldError id={`${nameId}-error`} match>
                {errors.name}
              </FieldError>
            ) : null}
          </Field>

          <Field>
            <OrganizationLogoPicker
              choice={value.logo}
              currentLogo={stored.logo}
              disabled={busy}
              idPrefix="organization-settings"
              onChange={(logo) => change({ logo })}
              organizationName={value.name}
            />
          </Field>
        </CardContent>
      </Card>

      <Card aria-labelledby={portalHeadingId} className={styles.card}>
        <CardHeader className={styles.cardHeader}>
          <Heading className={typography.title} id={portalHeadingId}>
            {t("organizations.settings.section.portal.title")}
          </Heading>
          <CardDescription>
            {t("organizations.settings.section.portal.description")}
          </CardDescription>
        </CardHeader>
        <CardContent className={styles.cardContent}>
          <Field invalid={Boolean(errors.slug)}>
            <FieldLabel htmlFor={slugId}>{t("organizations.profile.slug.label")}</FieldLabel>
            <Input
              aria-describedby={errors.slug ? `${slugId}-error` : undefined}
              aria-invalid={Boolean(errors.slug)}
              autoCapitalize="none"
              autoComplete="off"
              disabled={busy}
              id={slugId}
              maxLength={ORGANIZATION_SLUG_MAX_LENGTH}
              onChange={(event) => change({ slug: event.target.value.toLowerCase() })}
              ref={slugRef}
              spellCheck={false}
              value={value.slug}
            />
            <FieldDescription>{t("organizations.profile.slug.description")}</FieldDescription>
            {errors.slug ? (
              <FieldError id={`${slugId}-error`} match>
                {errors.slug}
              </FieldError>
            ) : null}
            {slugSuggestion ? (
              <Button
                className={suggestionStyle.className}
                disabled={busy}
                onClick={() => change({ slug: slugSuggestion })}
                style={suggestionStyle.style}
                type="button"
                variant="outline"
              >
                {t("organizations.profile.slug.useSuggestion", { slug: slugSuggestion })}
              </Button>
            ) : null}
          </Field>

          <div data-slot="organization-slug-preview" {...applyStyles(styles.slugPreview)}>
            <Caption>{t("organizations.settings.slugPreview.label")}</Caption>
            <span {...applyStyles(styles.slugPreviewUrl)}>{previewPath}</span>
          </div>

          <Field>
            <FieldLabel htmlFor={timeZoneId}>
              {t("organizations.profile.timeZone.label")}
            </FieldLabel>
            <TimeZoneSelect
              disabled={busy}
              id={timeZoneId}
              onChange={(timeZone) => change({ timeZone })}
              placeholder={t("organizations.profile.timeZone.placeholder")}
              value={value.timeZone}
            />
            <FieldDescription>{t("organizations.profile.timeZone.description")}</FieldDescription>
          </Field>
        </CardContent>
      </Card>

      <div {...applyStyles(styles.actions)}>
        <Button disabled={busy || !dirty} type="submit">
          {busy ? t("organizations.settings.saving") : t("organizations.settings.save")}
        </Button>
        {dirty ? <Caption>{t("dirtyForm.unsaved")}</Caption> : null}
      </div>
    </form>
  );
}

/** Only the fields that differ from the stored profile; the rest stay `undefined`. */
function changedFields(
  profile: OrganizationProfileDto,
  value: OrganizationProfileValue,
): UpdateOrganizationProfileRequest {
  return {
    name: value.name !== profile.name ? value.name : undefined,
    slug: value.slug.trim() !== profile.slug ? value.slug.trim() : undefined,
    timeZone: value.timeZone !== profile.timeZone ? value.timeZone : undefined,
  };
}

/** A picked file always saves; removing is only a change when a logo is stored. */
function logoNeedsSaving(
  profile: OrganizationProfileDto,
  value: OrganizationProfileValue,
): boolean {
  switch (value.logo.kind) {
    case "file":
      return true;
    case "monogram":
      return profile.logo.kind === "upload";
    case "keep":
      return false;
    default: {
      const _exhaustive: never = value.logo;
      return _exhaustive;
    }
  }
}

function fieldError(
  error: FutrobApiError | null,
  t: Translator,
): { errors: OrganizationProfileErrors; focus: "name" | "slug" } | null {
  if (!error) return null;
  switch (error.code) {
    case "organizations.name_conflict":
      return { errors: { name: t("organizations.create.name.conflict") }, focus: "name" };
    case "organizations.invalid_name":
      return { errors: { name: t("organizations.create.name.invalid") }, focus: "name" };
    case "organizations.slug_conflict":
      return { errors: { slug: t("organizations.profile.slug.taken") }, focus: "slug" };
    case "organizations.invalid_slug":
      return { errors: { slug: t("organizations.profile.slug.invalid") }, focus: "slug" };
    default:
      return null;
  }
}

function supportError(error: FutrobApiError | null, message: string): SupportError {
  return {
    message,
    requestId: error?.requestId,
    retryAfterSeconds: error?.retryAfterSeconds,
  };
}
