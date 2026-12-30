import { OptionSelect } from "@/shared/presentation/option-select.tsx";

import { timeZoneOptions } from "./time-zone-options.ts";

export function TimeZoneSelect({
  id,
  value,
  onChange,
  dense,
  disabled,
  placeholder,
}: Readonly<{
  id: string;
  value: string;
  onChange: (timeZone: string) => void;
  dense?: boolean;
  disabled?: boolean;
  placeholder: string;
}>) {
  return (
    <OptionSelect
      items={timeZoneOptions}
      onValueChange={(next) => {
        if (next) onChange(next);
      }}
      value={value}
      dense={dense}
      disabled={disabled}
      id={id}
      placeholder={placeholder}
    />
  );
}
