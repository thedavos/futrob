"use client";

import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import { Field, FieldError, FieldLabel } from "@futrob/ui";

export type SanctionSelectItem = { readonly value: string; readonly label: string };

/** A labelled single-choice field of the impose form, with its own error line. */
export function SanctionSelectField({
  disabled,
  error,
  id,
  items,
  label,
  onChange,
  placeholder,
  value,
}: {
  readonly disabled: boolean;
  /** Shown, and the trigger marked invalid, when the field fails validation. */
  readonly error?: string | null;
  readonly id: string;
  readonly items: readonly SanctionSelectItem[];
  readonly label: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  readonly value: string;
}) {
  const invalid = Boolean(error);
  return (
    <Field disabled={disabled} invalid={invalid}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <OptionSelect
        disabled={disabled}
        items={items}
        onValueChange={(next) => {
          if (next !== null) onChange(next);
        }}
        value={value || null}
        aria-invalid={invalid}
        id={id}
        placeholder={placeholder}
      />
      {error ? <FieldError match>{error}</FieldError> : null}
    </Field>
  );
}
