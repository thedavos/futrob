import { useMemo, useRef, useState, type FormEvent } from "react";
import * as stylex from "@stylexjs/stylex";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRightIcon } from "@phosphor-icons/react";
import { slugifyOrganizationText } from "@futrob/organizations";
import { Alert, AlertDescription, applyStyles, Button } from "@futrob/ui";
import { FutrobApiError } from "@futrob/sdk";
import { useFocusWhenIdle } from "@/shared/presentation/forms/use-focus-when-idle.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CreateOrganizationPreview } from "./create-organization-preview.tsx";
import { logoFileProblem } from "./organization-logo.ts";
import { fieldError, supportError } from "./organization-settings-model.ts";
import {
  SupportErrorAlert,
  type SupportError,
} from "@/shared/presentation/support-error-alert.tsx";
import { getBrowserTimeZone } from "@/shared/presentation/time-zone-options.ts";
import { changeOrganizationLogo } from "./change-organization-logo.ts";
import {
  useCheckOrganizationNameMutation,
  useCheckOrganizationSlugMutation,
  useCreateOrganizationMutation,
} from "./organization-queries.ts";
import {
  ORGANIZATION_NAME_MAX_LENGTH,
  OrganizationProfileFields,
  type OrganizationProfileErrors,
  type ProfileEditor,
  type OrganizationProfileValue,
} from "./organization-profile-fields.tsx";

const styles = stylex.create({
  form: {
    display: "grid",
    gap: { default: "1.25rem", "@container (min-width: 39rem)": "clamp(1.5rem,4cqi,2.5rem)" },
    gridTemplateColumns: {
      default: "minmax(0,1fr)",
      "@container (min-width: 39rem)": "minmax(0,1.3fr) minmax(0,1fr)",
    },
    alignItems: "start",
  },
  editor: {
    minWidth: 0,
    gridColumnStart: 1,
    gridRowStart: { default: 2, "@container (min-width: 39rem)": 1 },
    display: "flex",
    flexDirection: "column",
    gap: "1.5rem",
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    gap: "0.5rem",
  },
});

const form = applyStyles(styles.form);
const actions = applyStyles(styles.actions);

/** The organization exists but its logo upload failed; the user retries or moves on. */
interface LogoFailure {
  readonly organizationId: string;
  readonly file: File;
}

/** Page form: name, slug, time zone and logo. The selector dialog keeps the compact form. */
export function CreateOrganizationProfileForm() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // A retry of identical data reuses its key; edited data is a new request and gets a new one.
  const attempt = useRef<{ readonly fingerprint: string; readonly key: string } | null>(null);
  const [value, setValue] = useState<OrganizationProfileValue>(() => ({
    name: "",
    slug: "",
    timeZone: getBrowserTimeZone(),
    logo: { kind: "monogram" },
  }));
  const [expanded, setExpanded] = useState<ProfileEditor>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [slugEdited, setSlugEdited] = useState(false);
  const [errors, setErrors] = useState<OrganizationProfileErrors>({});
  const [slugSuggestion, setSlugSuggestion] = useState<string | null>(null);
  const [alert, setAlert] = useState<SupportError | null>(null);
  const [logoFailure, setLogoFailure] = useState<LogoFailure | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const slugRef = useRef<HTMLInputElement>(null);
  const checkName = useCheckOrganizationNameMutation();
  // Blur is advisory. A submit always validates its own snapshot, even while a blur is pending.
  const blurCheck = useCheckOrganizationSlugMutation();
  const checkSlug = useCheckOrganizationSlugMutation();
  const createOrganization = useCreateOrganizationMutation();
  const busy =
    checkName.isPending || checkSlug.isPending || createOrganization.isPending || uploadingLogo;

  const fieldRefs = useMemo(() => ({ name: nameRef, slug: slugRef }), []);
  const focusWhenIdle = useFocusWhenIdle(busy, fieldRefs);

  const slug = slugEdited ? value.slug : suggestedSlug(value.name);
  const shown: OrganizationProfileValue = { ...value, slug };

  const availability = blurCheck.variables?.slug === slug ? blurCheck.data : undefined;
  const conflict = availability && !availability.available ? availability : null;
  const disabled = busy || logoFailure !== null;

  function pickLogo(file: File | null) {
    const issue = file && logoFileProblem(file);
    if (issue) {
      setLogoError(
        issue === "invalidType"
          ? t("organizations.profile.logo.invalidType")
          : t("organizations.profile.logo.tooLarge"),
      );
      return;
    }
    setLogoError(null);
    change({ logo: file ? { kind: "file", file } : { kind: "monogram" } });
  }

  function change(patch: Partial<OrganizationProfileValue>) {
    setAlert(null);
    const addressChanged = patch.slug !== undefined || (patch.name !== undefined && !slugEdited);
    setValue((current) => ({ ...current, ...patch }));
    if (patch.slug !== undefined) setSlugEdited(true);
    setErrors((current) => ({
      name: patch.name === undefined ? current.name : null,
      slug: addressChanged ? null : current.slug,
    }));
    if (addressChanged) {
      blurCheck.reset();
      setSlugSuggestion(null);
    }
  }

  function addressError(reason?: string) {
    return reason === "invalid"
      ? t("organizations.profile.slug.invalid")
      : t("organizations.settings.taken");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    blurCheck.reset();
    setAlert(null);
    setErrors({});
    setSlugSuggestion(null);

    const name = value.name.trim();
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

    const fingerprint = JSON.stringify([name, slug, value.timeZone]);
    // This same request was already sent: the checks would find what it may have created, and
    // the creation key returns it (ADR-0022).
    if (attempt.current?.fingerprint === fingerprint) {
      await create(name, attempt.current.key);
      return;
    }

    try {
      const { available } = await checkName.mutateAsync({ name });
      if (!available) {
        setErrors({ name: t("organizations.create.name.conflict") });
        focusWhenIdle("name");
        return;
      }
    } catch (caught) {
      const clientError = caught instanceof FutrobApiError ? caught : null;
      setAlert(supportError(clientError, t("organizations.create.checkFailed")));
      return;
    }

    if (!slug.trim()) {
      setExpanded("slug");
      setErrors({ slug: t("organizations.profile.slug.invalid") });
      focusWhenIdle("slug");
      return;
    }
    try {
      const result = await checkSlug.mutateAsync({ slug });
      if (!result.available) {
        setExpanded("slug");
        setErrors({ slug: addressError(result.reason) });
        setSlugSuggestion(result.suggestion ?? null);
        focusWhenIdle("slug");
        return;
      }
    } catch (caught) {
      const clientError = caught instanceof FutrobApiError ? caught : null;
      setAlert(supportError(clientError, t("organizations.settings.checkFailed")));
      return;
    }

    const key = crypto.randomUUID();
    attempt.current = { fingerprint, key };
    await create(name, key);
  }

  async function create(name: string, creationKey: string) {
    try {
      const created = await createOrganization.mutateAsync({
        name,
        slug,
        timeZone: value.timeZone,
        creationKey,
      });
      if (value.logo.kind === "file") {
        await uploadLogo({ organizationId: created.organizationId, file: value.logo.file });
        return;
      }
      await openCompetitions(created.organizationId);
    } catch (caught) {
      const clientError = caught instanceof FutrobApiError ? caught : null;
      const field = fieldError(clientError, t);
      if (field) {
        // Refused, so nothing was created: the next submit checks again.
        attempt.current = null;
        if (field.focus === "slug") setExpanded("slug");
        setErrors(field.errors);
        focusWhenIdle(field.focus);
        return;
      }
      setAlert(supportError(clientError, t("organizations.create.failed")));
    }
  }

  async function uploadLogo(pending: LogoFailure) {
    setUploadingLogo(true);
    setAlert(null);
    try {
      await changeOrganizationLogo(pending.organizationId, pending.file);
      await queryClient.invalidateQueries({ queryKey: queryKeys.organizations.mine() });
      await openCompetitions(pending.organizationId);
    } catch {
      setLogoFailure(pending);
    } finally {
      setUploadingLogo(false);
    }
  }

  async function openCompetitions(organizationId: string) {
    await navigate({ to: "/orgs/$orgId/competitions", params: { orgId: organizationId } });
  }

  return (
    <form {...form} aria-busy={busy} noValidate onSubmit={(event) => void submit(event)}>
      <div {...applyStyles(styles.editor)}>
        {alert ? <SupportErrorAlert error={alert} /> : null}
        <OrganizationProfileFields
          disabled={disabled}
          errors={{
            name: errors.name,
            slug: errors.slug ?? (conflict ? addressError(conflict.reason) : null),
          }}
          expanded={expanded}
          onExpand={setExpanded}
          nameRef={nameRef}
          onChange={change}
          onSlugBlur={() => {
            if (slug.trim() && !disabled && !errors.slug) blurCheck.mutate({ slug });
          }}
          available={availability?.available === true}
          slugRef={slugRef}
          slugSuggestion={slugSuggestion ?? conflict?.suggestion ?? null}
          value={shown}
        />

        {logoFailure ? (
          <>
            <Alert variant="warning">
              <AlertDescription>{t("organizations.create.logoFailed")}</AlertDescription>
            </Alert>
            <div {...actions}>
              <Button
                dense
                disabled={uploadingLogo}
                onClick={() => void uploadLogo(logoFailure)}
                type="button"
              >
                {t("organizations.create.logoRetry")}
              </Button>
              <Button
                dense
                disabled={uploadingLogo}
                onClick={() => void openCompetitions(logoFailure.organizationId)}
                type="button"
                variant="outline"
              >
                {t("organizations.create.continue")}
              </Button>
            </div>
          </>
        ) : (
          <Button dense disabled={busy || !value.name.trim()} type="submit">
            {busy ? t("organizations.create.submitting") : t("organizations.create.submit")}
            {!busy ? <ArrowRightIcon aria-hidden /> : null}
          </Button>
        )}
      </div>
      <CreateOrganizationPreview
        value={shown}
        disabled={disabled}
        onLogoChange={pickLogo}
        logoError={logoError}
      />
    </form>
  );
}

function suggestedSlug(name: string): string {
  return name.trim().length === 0 ? "" : slugifyOrganizationText(name);
}
