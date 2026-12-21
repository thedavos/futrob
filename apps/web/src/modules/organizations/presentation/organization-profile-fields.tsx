"use client";

import type { Ref } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  CaretUpIcon,
  CheckCircleIcon,
  GlobeHemisphereWestIcon,
  LinkSimpleIcon,
  PencilSimpleIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  InputWithIcon,
  typography,
  vis,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { portalOrganizationPath } from "@/modules/public-portal/presentation/public-portal-model.ts";
import { timeZoneLabel } from "@/shared/presentation/time-zone-options.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { TimeZoneSelect } from "@/shared/presentation/time-zone-select.tsx";
import type { LogoChoice } from "./organization-logo-picker.tsx";

export const ORGANIZATION_NAME_MAX_LENGTH = 120;
export const ORGANIZATION_SLUG_MAX_LENGTH = 48;

export interface OrganizationProfileValue {
  readonly name: string;
  readonly slug: string;
  readonly timeZone: string;
  readonly logo: LogoChoice;
}

export interface OrganizationProfileErrors {
  readonly name?: string | null;
  readonly slug?: string | null;
}

export type ProfileEditor = "slug" | "timeZone" | null;

const styles = stylex.create({
  fields: { display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: "0.875rem" },
  settings: { borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: colors.border },
  item: { borderBottomWidth: 1, borderBottomStyle: "solid", borderBottomColor: colors.border },
  toggle: {
    width: "100%",
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    paddingInline: 0,
    paddingBlock: "0.75rem",
    minHeight: "3.5rem",
    backgroundColor: "transparent",
    color: {
      default: colors.mutedForeground,
      ":hover": colors.primary,
      ":is([aria-expanded=true])": colors.primary,
    },
    textAlign: "start",
    cursor: { default: "pointer", ":disabled": "default" },
    borderWidth: 0,
    outlineOffset: 2,
    outlineColor: colors.ring,
  },
  details: {
    display: "flex",
    alignItems: "flex-start",
    flexDirection: "column",
    justifyContent: "space-between",
    flexWrap: "wrap",
    flex: "1 1 auto",
    minWidth: 0,
    rowGap: "0.125rem",
    columnGap: "0.75rem",
  },
  label: { color: colors.mutedForeground },
  summary: { color: colors.foreground, overflowWrap: "anywhere" },
  icon: { flexShrink: 0 },
  editor: { minWidth: 0, paddingBottom: "1rem" },
  error: { color: colors.danger },
  success: { display: "flex", alignItems: "center", gap: "0.375rem", color: colors.success },
  suggestion: {
    alignSelf: "start",
    maxWidth: "100%",
    whiteSpace: "normal",
    height: "auto",
    minHeight: "var(--control-height-touch)",
    overflowWrap: "anywhere",
  },
});

export function OrganizationProfileFields({
  value,
  onChange,
  errors,
  slugSuggestion,
  onSlugBlur,
  disabled,
  nameRef,
  slugRef,
  expanded,
  onExpand,
  available,
}: Readonly<{
  value: OrganizationProfileValue;
  onChange: (patch: Partial<OrganizationProfileValue>) => void;
  errors: OrganizationProfileErrors;
  slugSuggestion: string | null;
  onSlugBlur: () => void;
  disabled: boolean;
  nameRef: Ref<HTMLInputElement>;
  slugRef: Ref<HTMLInputElement>;
  expanded: ProfileEditor;
  onExpand: (editor: ProfileEditor) => void;
  available: boolean;
}>) {
  const { t } = useI18n();
  const nameId = "new-organization-name";
  const slugId = "new-organization-slug";
  const timeZoneId = "new-organization-zone";
  const address = t("organizations.settings.address");
  const zone = t("organizations.profile.timeZone.label");
  function toggle(field: NonNullable<ProfileEditor>, label: string, summary: string) {
    const open = expanded === field;
    const Icon = field === "slug" ? LinkSimpleIcon : GlobeHemisphereWestIcon;
    const ActionIcon = open ? CaretUpIcon : PencilSimpleIcon;
    return (
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        onClick={() => onExpand(open ? null : field)}
        {...applyStyles(styles.toggle)}
      >
        <Icon aria-hidden size={16} {...applyStyles(styles.icon)} />
        <span {...applyStyles(styles.details)}>
          <span {...applyStyles(typography.label, styles.label)}>{label}</span>
          <span
            {...applyStyles(
              typography.body,
              styles.summary,
              field === "slug" && !!errors.slug && styles.error,
            )}
          >
            {summary}
          </span>
        </span>
        <ActionIcon aria-hidden size={16} {...applyStyles(styles.icon)} />
      </button>
    );
  }
  return (
    <div {...applyStyles(styles.fields)}>
      <Field invalid={Boolean(errors.name)}>
        <FieldLabel htmlFor={nameId}>{t("organizations.create.name.label")}</FieldLabel>
        <InputWithIcon
          startIcon={TrophyIcon}
          aria-describedby={errors.name ? `${nameId}-error` : undefined}
          aria-invalid={Boolean(errors.name)}
          autoComplete="organization"
          disabled={disabled}
          id={nameId}
          maxLength={ORGANIZATION_NAME_MAX_LENGTH}
          onChange={(event) => onChange({ name: event.target.value })}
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

      <div {...applyStyles(styles.settings)}>
        <div {...applyStyles(styles.item)}>
          {toggle(
            "slug",
            address,
            value.slug
              ? portalOrganizationPath(value.slug)
              : t("organizations.create.addressExample"),
          )}
          {expanded === "slug" ? (
            <Field className={styles.editor} invalid={Boolean(errors.slug)}>
              <FieldLabel className={vis.srOnly} htmlFor={slugId}>
                {address}
              </FieldLabel>
              <InputWithIcon
                startIcon={LinkSimpleIcon}
                aria-invalid={Boolean(errors.slug)}
                aria-describedby={errors.slug ? `${slugId}-error` : undefined}
                autoCapitalize="none"
                autoComplete="off"
                disabled={disabled}
                id={slugId}
                maxLength={ORGANIZATION_SLUG_MAX_LENGTH}
                onBlur={onSlugBlur}
                onChange={(event) => onChange({ slug: event.target.value.toLowerCase() })}
                ref={slugRef}
                spellCheck={false}
                value={value.slug}
              />
              {errors.slug ? (
                <FieldError id={`${slugId}-error`} match>
                  {errors.slug}
                </FieldError>
              ) : available ? (
                <FieldDescription className={styles.success}>
                  <CheckCircleIcon aria-hidden size={15} />
                  {t("organizations.create.available")}
                </FieldDescription>
              ) : (
                <FieldDescription>{t("organizations.settings.addressHint")}</FieldDescription>
              )}
              {slugSuggestion ? (
                <Button
                  type="button"
                  dense
                  disabled={disabled}
                  className={styles.suggestion}
                  variant="outline"
                  onClick={() => onChange({ slug: slugSuggestion })}
                >
                  {t("organizations.profile.slug.useSuggestion", { slug: slugSuggestion })}
                </Button>
              ) : null}
            </Field>
          ) : null}
          {expanded !== "slug" && errors.slug ? (
            <div {...applyStyles(typography.caption, styles.error, styles.editor)}>
              {errors.slug}
            </div>
          ) : null}
        </div>
        <div {...applyStyles(styles.item)}>
          {toggle("timeZone", zone, timeZoneLabel(value.timeZone))}
          {expanded === "timeZone" ? (
            <Field className={styles.editor}>
              <FieldLabel htmlFor={timeZoneId} className={vis.srOnly}>
                {zone}
              </FieldLabel>
              <TimeZoneSelect
                dense
                disabled={disabled}
                id={timeZoneId}
                onChange={(timeZone) => onChange({ timeZone })}
                placeholder={t("organizations.profile.timeZone.placeholder")}
                value={value.timeZone}
              />
              <FieldDescription>{t("organizations.settings.zoneHint")}</FieldDescription>
            </Field>
          ) : null}
        </div>
      </div>
    </div>
  );
}
