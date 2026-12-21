import { useRef, type RefObject } from "react";
import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { Button, InputWithIcon } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

/** Search is controlled by the list so that clearing uses the same URL and pagination rules. */
export function FilterSearch({
  label,
  placeholder = label,
  value,
  onValueChange,
  maxLength,
  inputRef,
}: {
  readonly label: string;
  readonly placeholder?: string;
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly maxLength?: number;
  readonly inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const { t } = useI18n();
  const local = useRef<HTMLInputElement>(null);
  const input = inputRef ?? local;
  return (
    <InputWithIcon
      ref={input}
      type="search"
      dense
      autoComplete="off"
      maxLength={maxLength}
      aria-label={label}
      placeholder={placeholder}
      startIcon={MagnifyingGlassIcon}
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
      endAction={
        value ? (
          <Button
            dense
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("filters.clearSearch")}
            onClick={() => {
              onValueChange("");
              input.current?.focus();
            }}
          >
            <XIcon size={16} aria-hidden />
          </Button>
        ) : undefined
      }
    />
  );
}
