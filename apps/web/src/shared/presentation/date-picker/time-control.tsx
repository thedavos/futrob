import { useId } from "react";
import { Button, Caption, applyStyles } from "@futrob/ui";
import { CaretDownIcon, CaretUpIcon, GlobeHemisphereWestIcon } from "@phosphor-icons/react";
import { useI18n } from "../i18n/i18n-provider.tsx";
import { styles } from "./date-picker.styles.ts";

const suggested = ["18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30"];
const pad = (n: number) => String(n).padStart(2, "0");
export function validTime(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function TimeControl({
  value,
  zone,
  showSuggestions,
  onChange,
}: {
  value: string;
  zone: string;
  showSuggestions: boolean;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const errorId = useId();
  const [hour = "", minute = ""] = value.split(":");
  function part(isHour: boolean) {
    const max = isHour ? 24 : 60;
    const current = isHour ? hour : minute;
    const replace = (next: string) => onChange(isHour ? next + ":" + minute : hour + ":" + next);
    // Each column wraps independently so adjusting minutes never changes the match date.
    const step = (delta: number) => replace(pad(((Number(current) || 0) + delta + max) % max));
    return (
      <div {...applyStyles(styles.spinner)}>
        <Button
          type="button"
          dense
          variant="ghost"
          size="icon"
          className={styles.step}
          aria-label={t(isHour ? "picker.hourUp" : "picker.minuteUp")}
          onClick={() => step(1)}
        >
          <CaretUpIcon aria-hidden size={16} />
        </Button>
        <input
          {...applyStyles(styles.part)}
          aria-label={t(isHour ? "picker.hours" : "picker.minutes")}
          aria-invalid={Number(current) >= max}
          aria-describedby={Number(current) >= max ? errorId : undefined}
          inputMode="numeric"
          maxLength={2}
          placeholder={isHour ? "HH" : "mm"}
          value={current}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => replace(e.target.value.replace(/\D/g, ""))}
          onBlur={() => {
            if (current.length === 1) replace(pad(Number(current)));
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              step(event.key === "ArrowUp" ? 1 : -1);
            }
          }}
        />
        <Button
          type="button"
          dense
          variant="ghost"
          size="icon"
          className={styles.step}
          aria-label={t(isHour ? "picker.hourDown" : "picker.minuteDown")}
          onClick={() => step(-1)}
        >
          <CaretDownIcon aria-hidden size={16} />
        </Button>
      </div>
    );
  }
  return (
    <div {...applyStyles(styles.timePanel, showSuggestions && styles.matchPanel)}>
      {showSuggestions && (
        <div>
          <Caption>{t("picker.suggestions")}</Caption>
          <div {...applyStyles(styles.times)}>
            {suggested.map((time) => (
              <Button
                key={time}
                type="button"
                dense
                variant="secondary"
                aria-pressed={time === value}
                className={[styles.choice, time === value && styles.chosen]}
                onClick={() => onChange(time)}
              >
                {time}
              </Button>
            ))}
          </div>
        </div>
      )}
      <div {...applyStyles(styles.timeZoneRow)}>
        <div {...applyStyles(styles.adjust)}>
          {part(true)}
          <span aria-hidden>:</span>
          {part(false)}
        </div>
        <span {...applyStyles(styles.hint)}>
          <GlobeHemisphereWestIcon aria-hidden size={15} />
          {zone}
        </span>
        {(Number(hour) >= 24 || Number(minute) >= 60) && (
          <span id={errorId} role="alert" {...applyStyles(styles.error)}>
            {t("picker.invalid")}
          </span>
        )}
      </div>
    </div>
  );
}
