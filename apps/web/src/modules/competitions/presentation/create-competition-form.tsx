"use client";

import { DEFAULT_GAME_EDITION } from "@futrob/api-contracts";
import { useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Button, Form, typography, useExternalSync } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { PlanUpsellAlert } from "@/modules/billing/presentation/plan-upsell-alert.tsx";
import { useNavigate } from "@tanstack/react-router";
import { resolveCompetitionTimeZone } from "@/modules/competitions/presentation/competition-time-zone.ts";
import { CompetitionDraftFields } from "@/modules/competitions/presentation/competition-draft-fields.tsx";
import { useOrganizationProfileQuery } from "@/modules/organizations/presentation/organization-queries.ts";
import { getBrowserTimeZone } from "@/shared/presentation/time-zone-options.ts";
import { CompetitionsClientError } from "@/modules/competitions/presentation/competitions-browser-client.ts";
import { useCreateCompetitionDraftMutation } from "@/modules/competitions/presentation/competition-queries.ts";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { useCan } from "@/shared/presentation/permissions/index.ts";
import {
  ArrowRightIcon,
  BuildingsIcon,
  CaretRightIcon,
  FileDashedIcon,
} from "@phosphor-icons/react";
import { ShellPitch } from "@/shared/presentation/shell/shell-pitch.tsx";
import { CompetitionDraftPreview } from "./competition-draft-preview.tsx";
import { CompetitionCoverPicker } from "./competition-cover-picker.tsx";
import { CompetitionProfileFields } from "@/modules/competitions/presentation/competition-profile-fields.tsx";
import {
  DEFAULT_PROFILE_FIELDS,
  toTeamsAndSchedule,
  validateCompetitionProfileFields,
  type CompetitionProfileFieldError,
  type CompetitionProfileFieldsValue,
} from "@/modules/competitions/presentation/competition-profile-fields-value.ts";
import {
  type CompetitionDraftFieldError,
  type CompetitionDraftFieldsValue,
  validateCompetitionDraftFields,
} from "@/modules/competitions/presentation/validate-competition-draft-input.ts";
import { CompetitionResultSourceFields } from "./competition-result-source-fields.tsx";
import {
  DEFAULT_RESULT_SOURCE,
  type CompetitionResultSourceValue,
} from "./competition-result-source.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";

const wide = "@container (min-width: 42rem)";
const styles = stylex.create({
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "1.125rem",
    containerType: "inline-size",
  },
  header: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    paddingBottom: "1rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  pitch: {
    position: "absolute",
    pointerEvents: "none",
    width: "16rem",
    height: "16rem",
    zIndex: -1,
    color: colors.primary,
    opacity: { default: 0.4, [wide]: 0.8 },
    transform: "translateY(-50%) rotate(-24deg)",
    right: { default: "-5rem", [wide]: 0 },
    top: "50%",
    maskImage: "linear-gradient(to right,transparent, black 50%,black 80%,transparent)",
  },
  heading: {
    margin: "0.375rem 0 0",
    fontSize: { default: "var(--text-xl)", [wide]: "var(--text-2xl)" },
  },
  meta: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    color: colors.mutedForeground,
    overflowWrap: "anywhere",
  },
  icon: { color: colors.primary, flexShrink: 0 },
  columns: {
    display: "grid",
    gridTemplateColumns: { default: "minmax(0,1fr)", [wide]: "minmax(0,1.57fr) minmax(0,1fr)" },
    gap: { default: "1rem", [wide]: "1.5rem" },
    alignItems: "start",
  },
  side: { display: { default: "contents", [wide]: "grid" }, gap: "1rem", minWidth: 0 },
  fields: {
    display: "grid",
    gap: "1rem",
    gridTemplateColumns: "minmax(0,1fr)",
    gridRow: { default: 2, [wide]: "auto" },
    minWidth: 0,
  },
  footer: {
    display: "flex",
    flexDirection: { default: "column", [wide]: "row" },
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    paddingTop: "1rem",
  },
  submit: { width: { default: "100%", [wide]: "auto" } },
  error: {
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "color-mix(in oklab, var(--destructive) 40%, transparent)",
    backgroundColor: "color-mix(in oklab, var(--destructive) 10%, transparent)",
    paddingInline: "0.75rem",
    paddingBlock: "0.625rem",
    fontSize: "0.875rem",
    lineHeight: "1.25rem",
    color: colors.destructive,
  },
  forbidden: {
    color: colors.mutedForeground,
  },
});

const COVER_FILE_ERROR: CompetitionProfileFieldError = {
  field: "cover",
  messageKey: "competitions.form.error.coverFile",
};

function profileErrorFor(code: string): CompetitionProfileFieldError | null {
  switch (code) {
    case "competitions.invalid_team_range":
      return {
        field: "max-teams",
        messageKey: "competitions.form.error.teamRange",
      };
    case "competitions.invalid_schedule":
      return {
        field: "end-date",
        messageKey: "competitions.form.error.endBeforeStart",
      };
    case "competitions.invalid_cover":
      return {
        field: "cover",
        messageKey: "competitions.form.error.coverRejected",
      };
    case "media.unsupported_type":
    case "media.too_large":
      return COVER_FILE_ERROR;
    default:
      return null;
  }
}

const form = applyStyles(styles.form);

function emptyDraftFields(): CompetitionDraftFieldsValue {
  return {
    name: "",
    platform: null,
    region: null,
    timeZone: getBrowserTimeZone(),
    format: null,
  };
}

export function CreateCompetitionForm({ organizationId }: { readonly organizationId: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const createDraft = useCreateCompetitionDraftMutation(organizationId);
  const create = useCan({ organizationId }, COMPETITION_PERMISSION.update);
  const [error, setError] = useState<ParameterlessMessageKey | null>(null);
  const [planGate, setPlanGate] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<CompetitionDraftFieldError | null>(null);
  const [fields, setFields] = useState<CompetitionDraftFieldsValue>(emptyDraftFields);
  const [profile, setProfile] = useState<CompetitionProfileFieldsValue>(DEFAULT_PROFILE_FIELDS);
  const [source, setSource] = useState<CompetitionResultSourceValue>(DEFAULT_RESULT_SOURCE);
  const [profileError, setProfileError] = useState<CompetitionProfileFieldError | null>(null);
  const [creationKey] = useState(() => crypto.randomUUID());
  // The organization's zone is the starting point until the organizer picks another one.
  const organizationProfile = useOrganizationProfileQuery(organizationId);
  const [timeZoneEdited, setTimeZoneEdited] = useState(false);
  const organizationZone = resolveCompetitionTimeZone({
    edited: timeZoneEdited,
    editedTimeZone: fields.timeZone,
    organization: organizationProfile.data
      ? { status: "ready", timeZone: organizationProfile.data.timeZone }
      : organizationProfile.isError
        ? { status: "error" }
        : { status: "loading" },
  });
  const draft: CompetitionDraftFieldsValue = { ...fields, timeZone: organizationZone.timeZone };
  const submitting = createDraft.isPending;
  const canCreate = create.allowed;
  const formRef = useRef<HTMLFormElement>(null);
  useExternalSync(() => {
    if (submitting || !(fieldError || profileError || error || planGate)) return;
    const target = formRef.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"], [role="alert"]',
    );
    if (!target) return;
    const control = target.querySelector<HTMLElement>('[role="radio"]') ?? target;
    control.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  }, [fieldError, profileError, error, planGate, submitting]);

  const organization = organizationProfile.data?.name ?? t("shell.workspace.organizationFallback");
  async function handleSubmit() {
    if (!canCreate || submitting) return;
    setError(null);
    setPlanGate(null);
    if (organizationZone.blocked !== null) return;
    const validation = validateCompetitionDraftFields(draft);
    if (validation) {
      setFieldError(validation);
      return;
    }
    const profileValidation = validateCompetitionProfileFields(profile);
    if (profileValidation) {
      setProfileError(profileValidation);
      return;
    }

    try {
      const created = await createDraft.mutateAsync({
        request: {
          name: draft.name.trim(),
          gameEdition: DEFAULT_GAME_EDITION,
          platform: draft.platform!,
          region: draft.region!,
          timeZone: draft.timeZone.trim(),
          format: draft.format!,
          ...source,
          ...toTeamsAndSchedule(profile),
          creationKey,
        },
        cover: profile.cover,
      });
      await navigate({
        to: "/orgs/$orgId/competitions/$competitionId/setup",
        params: {
          orgId: organizationId,
          competitionId: created.competition.id,
        },
      });
    } catch (caught) {
      if (caught instanceof CompetitionsClientError) {
        if (caught.status === 402) {
          setPlanGate(caught.code);
          return;
        }
        if (caught.code.includes("invalid_name")) {
          setFieldError({ field: "name", messageKey: "competitions.form.error.nameInvalid" });
          return;
        }
        if (caught.code.includes("invalid_time_zone")) {
          setFieldError({
            field: "time-zone",
            messageKey: "competitions.form.error.timeZoneInvalid",
          });
          return;
        }
        const profileFailure = profileErrorFor(caught.code);
        if (profileFailure) {
          setProfileError(profileFailure);
          return;
        }
        if (caught.code === "competitions.forbidden") {
          setError("competitions.create.forbidden");
          return;
        }
      }
      setError("competitions.create.failed");
    }
  }

  return (
    <Form
      ref={formRef}
      aria-busy={submitting}
      className={form.className}
      onFormSubmit={handleSubmit}
      style={form.style}
    >
      <header {...applyStyles(styles.header)}>
        <ShellPitch {...applyStyles(styles.pitch)} />
        <div {...applyStyles(typography.caption, styles.meta)}>
          <BuildingsIcon aria-hidden size={16} {...applyStyles(styles.icon)} />
          {organization}
          <CaretRightIcon aria-hidden size={14} />
          {t("org.competitions.title")}
        </div>
        <h1 {...applyStyles(typography.heading, styles.heading)}>
          {t("org.home.createCompetition")}
        </h1>
      </header>
      {error ? (
        <div role="alert" {...applyStyles(styles.error)}>
          {t(error)}
        </div>
      ) : null}
      {planGate ? <PlanUpsellAlert code={planGate} organizationId={organizationId} /> : null}
      {organizationZone.blocked === "error" ? (
        <RetryAlert
          message={t("competitions.create.timeZoneUnavailable")}
          retry={() => void organizationProfile.refetch()}
          t={t}
        />
      ) : null}

      <div {...applyStyles(styles.columns)}>
        <div {...applyStyles(styles.fields)}>
          <CompetitionDraftFields
            disabled={submitting || !canCreate}
            fieldError={fieldError}
            onChange={(patch) => {
              if (patch.timeZone !== undefined) setTimeZoneEdited(true);
              setFields((current) => ({ ...current, ...patch }));
            }}
            onClearFieldError={() => setFieldError(null)}
            value={draft}
          />

          <CompetitionResultSourceFields
            disabled={submitting || !canCreate}
            onChange={setSource}
            value={source}
          />

          <CompetitionProfileFields
            disabled={submitting || !canCreate}
            fieldError={profileError}
            onChange={(patch) => setProfile((current) => ({ ...current, ...patch }))}
            onClearFieldError={() => setProfileError(null)}
            value={profile}
          />
        </div>
        <div {...applyStyles(styles.side)}>
          <CompetitionDraftPreview draft={draft} profile={profile} organization={organization} />
          <CompetitionCoverPicker
            value={profile.cover}
            disabled={!canCreate || submitting}
            onChange={(cover) => {
              setProfile((current) => ({ ...current, cover }));
              if (profileError?.field === "cover") setProfileError(null);
            }}
            error={
              profileError?.field === "cover" ? (
                <div role="alert" {...applyStyles(styles.error)}>
                  {t(profileError.messageKey)}
                </div>
              ) : null
            }
          />
        </div>
      </div>

      {canCreate ? (
        <footer {...applyStyles(styles.footer)}>
          <span {...applyStyles(typography.caption, styles.meta)}>
            <FileDashedIcon size={16} aria-hidden {...applyStyles(styles.icon)} />
            {t("competitions.create.note")}
          </span>
          <Button
            dense
            className={styles.submit}
            disabled={submitting || organizationZone.blocked !== null}
            type="submit"
          >
            {submitting ? t("competitions.create.submitting") : t("competitions.create.submit")}
            <ArrowRightIcon aria-hidden />
          </Button>
        </footer>
      ) : create.loading ? null : (
        <p {...applyStyles(typography.caption, styles.forbidden)}>
          {t("competitions.create.forbidden")}
        </p>
      )}
    </Form>
  );
}
