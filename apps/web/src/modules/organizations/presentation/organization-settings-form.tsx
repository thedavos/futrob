"use client";

import { useId, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowRightIcon, ClockIcon, LinkSimpleIcon } from "@phosphor-icons/react";
import type { OrganizationProfileDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Caption,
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
import { DirtyFormGuard } from "@/shared/presentation/forms/dirty-form-guard.tsx";
import { useFocusWhenIdle } from "@/shared/presentation/forms/use-focus-when-idle.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  SupportErrorAlert,
  type SupportError,
} from "@/shared/presentation/support-error-alert.tsx";
import { TimeZoneSelect } from "@/shared/presentation/time-zone-select.tsx";
import { logoFileProblem } from "./organization-logo.ts";
import {
  OrganizationIdentity,
  type PublicPortalAvailability,
} from "./organization-settings-identity.tsx";
import { OrganizationSettingsReview } from "./organization-settings-review.tsx";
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
import {
  changedFields,
  fieldError,
  initialValue,
  logoNeedsSaving,
  supportError,
  type SettingsReview,
} from "./organization-settings-model.ts";

const suggestionStyle = applyStyles(styles.suggestion);

export function OrganizationSettingsForm({
  profile,
  canEdit,
  portalAvailability = "unknown",
}: Readonly<{
  profile: OrganizationProfileDto;
  canEdit: boolean;
  portalAvailability?: PublicPortalAvailability;
}>) {
  const { t } = useI18n();
  const toast = useToast();
  const identityHeadingId = useId();
  const [draft, setDraft] = useState<Partial<OrganizationProfileValue>>({});
  const [review, setReview] = useState<SettingsReview | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const focusAfterReview = useRef<HTMLElement | null>(null);
  // Only local edits override the profile refreshed by the query cache.
  const value = { ...initialValue(profile), ...draft };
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
    return (
      <div {...applyStyles(styles.form)}>
        <OrganizationIdentity
          profile={profile}
          value={initialValue(profile)}
          portalAvailability={portalAvailability}
          preview={false}
        />
        <OrganizationSettingsReadOnly profile={profile} />
      </div>
    );
  }

  const name = value.name.trim();
  const patch = changedFields(profile, { ...value, name });
  const logoChanged = logoNeedsSaving(profile, value);
  const preview = patch.name !== undefined || patch.slug !== undefined || logoChanged;
  const dirty = preview || patch.timeZone !== undefined;

  function pickLogo(file: File | null) {
    const problem = file ? logoFileProblem(file) : null;
    if (problem) {
      setLogoError(
        problem === "invalidType"
          ? t("organizations.profile.logo.invalidType")
          : t("organizations.profile.logo.tooLarge"),
      );
      return;
    }
    setLogoError(null);
    change({
      logo: file
        ? { kind: "file", file }
        : { kind: profile.logo.kind === "upload" ? "monogram" : "keep" },
    });
  }

  function change(next: Partial<OrganizationProfileValue>) {
    setDraft((current) => ({ ...current, ...next }));
    setAlert(null);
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
          : t("organizations.settings.taken"),
    });
    setSlugSuggestion(result.suggestion ?? null);
    return false;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || review || !dirty) return;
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
      if (!patch.slug) {
        setErrors({ slug: t("organizations.profile.slug.invalid") });
        slugRef.current?.focus();
        return;
      }
      try {
        if (!(await verifySlug(patch.slug))) {
          focusWhenIdle("slug");
          return;
        }
      } catch (caught) {
        const clientError = caught instanceof FutrobApiError ? caught : null;
        setAlert(supportError(clientError, t("organizations.settings.checkFailed")));
        return;
      }
    }

    focusAfterReview.current = reviewButton.current;
    setReview({ profile, patch, logo: logoChanged ? value.logo : { kind: "keep" } });
  }

  async function save() {
    if (busy || !review) return;
    const profileChanged = Object.values(review.patch).some((field) => field !== undefined);
    if (profileChanged) {
      try {
        await updateProfile.mutateAsync(review.patch);
      } catch (caught) {
        const clientError = caught instanceof FutrobApiError ? caught : null;
        const field = fieldError(clientError, t);
        if (field) {
          setErrors(field.errors);
          focusAfterReview.current = fieldRefs[field.focus].current;
        } else {
          setAlert(supportError(clientError, t("organizations.settings.saveFailed")));
        }
        setReview(null);
        return;
      }
    }

    if (review.logo.kind !== "keep") {
      try {
        await changeLogo.mutateAsync(review.logo.kind === "file" ? review.logo.file : null);
      } catch (caught) {
        const clientError = caught instanceof FutrobApiError ? caught : null;
        setDraft({ logo: review.logo });
        setReview(null);
        setAlert(
          supportError(
            clientError,
            profileChanged
              ? t("organizations.settings.logoFailed")
              : t("organizations.settings.logoOnlyFailed"),
          ),
        );
        return;
      }
    }

    focusAfterReview.current = nameRef.current;
    setReview(null);
    discard();
    toast.show({
      id: "organization-settings-saved",
      title: t("organizations.settings.saved"),
      variant: "success",
    });
  }

  function discard() {
    setDraft({});
    setLogoError(null);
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

      <OrganizationIdentity
        profile={profile}
        value={value}
        portalAvailability={portalAvailability}
        preview={preview}
        disabled={busy}
        onLogoChange={pickLogo}
      />
      {logoError ? (
        <Caption role="alert" className={styles.logoError}>
          {logoError}
        </Caption>
      ) : null}
      <section aria-labelledby={identityHeadingId} {...applyStyles(styles.section)}>
        <Heading className={typography.title} id={identityHeadingId}>
          {t("organizations.settings.section.identity.title")}
        </Heading>
        <div {...applyStyles(styles.columns)}>
          <Field invalid={Boolean(errors.name)}>
            <FieldLabel>{t("organizations.create.name.label")}</FieldLabel>
            <Input
              aria-required="true"
              dense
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
            <FieldDescription>{t("organizations.settings.nameHint")}</FieldDescription>
            {errors.name ? (
              <FieldError id={`${nameId}-error`} match>
                {errors.name}
              </FieldError>
            ) : null}
          </Field>

          <Field invalid={Boolean(errors.slug)}>
            <FieldLabel>{t("organizations.settings.address")}</FieldLabel>
            <div {...applyStyles(styles.address)}>
              <span aria-hidden {...applyStyles(typography.body, styles.prefix)}>
                <LinkSimpleIcon size={16} />/
              </span>
              <Input
                dense
                className={styles.input}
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
            </div>
            <FieldDescription>{t("organizations.settings.addressHint")}</FieldDescription>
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
        </div>
        <Field {...applyStyles(styles.columns, styles.zone)}>
          <div {...applyStyles(styles.label)}>
            <FieldLabel htmlFor={timeZoneId}>
              {t("organizations.profile.timeZone.label")}
            </FieldLabel>
            <FieldDescription>{t("organizations.settings.zoneHint")}</FieldDescription>
          </div>
          <TimeZoneSelect
            dense
            disabled={busy}
            id={timeZoneId}
            onChange={(timeZone) => change({ timeZone })}
            placeholder={t("organizations.profile.timeZone.placeholder")}
            value={value.timeZone}
          />
        </Field>
      </section>
      <div {...applyStyles(styles.actions)}>
        {dirty ? (
          <>
            <Caption className={styles.unsaved}>
              <ClockIcon aria-hidden size={14} />
              {t("dirtyForm.unsaved")}
            </Caption>
            <Button type="button" dense variant="ghost" disabled={busy} onClick={discard}>
              {t("organizations.settings.discard")}
            </Button>
          </>
        ) : null}
        <Button
          dense
          ref={reviewButton}
          className={dirty ? styles.dirtyReview : styles.review}
          disabled={busy || !dirty}
          type="submit"
        >
          {checkSlug.isPending
            ? t("organizations.settings.checking")
            : t("organizations.settings.review")}
          {dirty ? <ArrowRightIcon aria-hidden /> : null}
        </Button>
      </div>
      <OrganizationSettingsReview
        review={review}
        busy={busy}
        onClose={() => setReview(null)}
        onConfirm={() => void save()}
        finalFocus={() => focusAfterReview.current}
      />
    </form>
  );
}
