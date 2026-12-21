"use client";

import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import type { Ref } from "react";

import { timeZoneOptions } from "./time-zone-options.ts";

export function TimeZoneSelect({
  id,
  value,
  onChange,
  dense,
  disabled,
  invalid,
  describedBy,
  placeholder,
  triggerRef,
}: Readonly<{
  id: string;
  value: string;
  onChange: (timeZone: string) => void;
  dense?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  placeholder: string;
  triggerRef?: Ref<HTMLButtonElement>;
}>) {
  return (
    <OptionSelect
      items={timeZoneOptions}
      onValueChange={(next) => {
        if (next) onChange(next);
      }}
      value={value}

      aria-describedby={describedBy}
      aria-invalid={invalid}
      dense={dense}
      disabled={disabled}
      id={id}
      ref={triggerRef}
      placeholder={placeholder}
    />
  );
}
