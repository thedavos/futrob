import { Field as FieldPrimitive } from "@base-ui/react/field";
import { WarningCircleIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";

import { applyProps, type HostClassName } from "#styles/apply";
import { colors } from "#styles/tokens.stylex";
import { typography } from "#styles/typography";
import { formFieldValueSchema, type FormFieldValue } from "#lib/read-form-string";

type FieldActions = FieldPrimitive.Root.Actions;

type FieldFormValues = Parameters<NonNullable<FieldPrimitive.Root.Props["validate"]>>[1];

type FieldValidate = (
  value: FormFieldValue,
  formValues: FieldFormValues,
) => ReturnType<NonNullable<FieldPrimitive.Root.Props["validate"]>>;

type FieldProps = Omit<FieldPrimitive.Root.Props, "className" | "validate"> & {
  className?: HostClassName | FieldPrimitive.Root.Props["className"];
  validate?: FieldValidate;
};

const styles = stylex.create({
  root: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    overflowWrap: "anywhere",
    flexDirection: "column",
    gap: "0.375rem",
  },
  label: {
    display: "flex",
    cursor: "pointer",
    alignItems: "center",
    gap: "0.375rem",
    color: colors.foreground,
    userSelect: "none",
  },
  description: {
    fontSize: "var(--text-xs)",
    lineHeight: 1.55,
    color: colors.mutedForeground,
  },
  error: {
    display: "flex",
    alignItems: "flex-start",
    gap: "0.375rem",
    fontSize: "var(--text-xs)",
    lineHeight: 1.55,
    color: colors.danger,
  },
  errorIcon: {
    marginTop: "0.125rem",
    width: "0.875rem",
    height: "0.875rem",
    flexShrink: 0,
  },
});

function Field({ className, style, validate, ...props }: FieldProps) {
  const wrappedValidate: FieldPrimitive.Root.Props["validate"] = validate
    ? (value, formValues) => validate(formFieldValueSchema.parse(value), formValues)
    : undefined;

  return (
    <FieldPrimitive.Root
      data-slot="field"
      {...applyProps(className, style, styles.root)}
      validate={wrappedValidate}
      {...props}
    />
  );
}

function FieldLabel({
  className,
  style,
  ...props
}: Omit<FieldPrimitive.Label.Props, "className"> & {
  className?: HostClassName | FieldPrimitive.Label.Props["className"];
}) {
  return (
    <FieldPrimitive.Label
      data-slot="field-label"
      {...applyProps(className, style, typography.label, styles.label)}
      {...props}
    />
  );
}

function FieldDescription({
  className,
  style,
  ...props
}: Omit<FieldPrimitive.Description.Props, "className"> & {
  className?: HostClassName | FieldPrimitive.Description.Props["className"];
}) {
  return (
    <FieldPrimitive.Description
      data-slot="field-description"
      {...applyProps(className, style, styles.description)}
      {...props}
    />
  );
}

function FieldError({
  className,
  style,
  ...props
}: Omit<FieldPrimitive.Error.Props, "className" | "render"> & {
  className?: HostClassName | FieldPrimitive.Error.Props["className"];
}) {
  return (
    <FieldPrimitive.Error
      data-slot="field-error"
      {...applyProps(className, style, styles.error)}
      render={(elementProps) => (
        <div {...elementProps}>
          <WarningCircleIcon
            aria-hidden="true"
            {...applyProps(undefined, undefined, styles.errorIcon)}
          />
          <span>{elementProps.children}</span>
        </div>
      )}
      {...props}
    />
  );
}

const FieldValidity = FieldPrimitive.Validity;

export { Field, FieldDescription, FieldError, FieldLabel, FieldValidity };
export type { FieldActions };
