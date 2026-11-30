"use client";

import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Checkbox,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

const styles = stylex.create({
  toggle: {
    display: "flex",
    minHeight: "2.75rem",
    alignItems: "center",
    gap: "0.75rem",
  },
  heading: {
    display: "grid",
    gap: "0.5rem",
  },
  titleRow: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
  },
  title: {
    fontSize: "1.25rem",
    lineHeight: "1.75rem",
    fontWeight: 600,
  },
  copy: {
    color: colors.mutedForeground,
  },
  alert: {
    marginBottom: "1.25rem",
  },
});

const alert = applyStyles(styles.alert);

export function SelectField({
  id,
  label,
  value,
  items,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  items: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const { t } = useI18n();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        items={items}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
        value={value}
      >
        <SelectTrigger disabled={disabled} id={id}>
          <SelectValue placeholder={t("competitions.form.select")} />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
export function NumberField({
  id,
  label,
  value,
  onChange,
  min,
  max,
  description,
  error,
  disabled,
}: {
  id?: string;
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min: number;
  max?: number;
  description?: string;
  error?: string;
  disabled: boolean;
}) {
  const fieldId = id ?? `rule-${label.toLowerCase().replaceAll(" ", "-")}`;
  return (
    <Field invalid={Boolean(error)}>
      <FieldLabel htmlFor={fieldId}>{label}</FieldLabel>
      <Input
        disabled={disabled}
        id={fieldId}
        min={min}
        max={max}
        step={1}
        aria-invalid={Boolean(error)}
        onChange={(event) =>
          onChange(event.target.value === "" ? null : Number(event.target.value))
        }
        type="number"
        value={value ?? ""}
      />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      {error ? <FieldError match>{error}</FieldError> : null}
    </Field>
  );
}
export function RuleToggle({
  id,
  label,
  checked,
  onChange,
  disabled,
}: {
  id?: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
}) {
  const fieldId = id ?? `rule-${label.toLowerCase().replaceAll(" ", "-")}`;
  return (
    <div {...applyStyles(styles.toggle)}>
      <Checkbox checked={checked} disabled={disabled} id={fieldId} onCheckedChange={onChange} />
      <label {...applyStyles(typography.label)} htmlFor={fieldId}>
        {label}
      </label>
    </div>
  );
}
export function StepHeading({
  title,
  copy,
  badge,
}: {
  title: string;
  copy?: string;
  badge?: ReactNode;
}) {
  return (
    <header {...applyStyles(styles.heading)}>
      <div {...applyStyles(styles.titleRow)}>
        <h2 {...applyStyles(styles.title)}>{title}</h2>
        {badge}
      </div>
      {copy ? <p {...applyStyles(typography.caption, styles.copy)}>{copy}</p> : null}
    </header>
  );
}
export function PageAlert({ children }: { children: ReactNode }) {
  return (
    <Alert className={alert.className} style={alert.style} variant="destructive">
      <WarningCircleIcon aria-hidden="true" />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}
