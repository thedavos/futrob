import { useId, useState } from "react";
import { z } from "zod";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  typography,
} from "@futrob/ui";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "./i18n-provider.tsx";
import { SUPPORTED_LOCALES } from "./catalogs.ts";

const localeSchema = z.enum(SUPPORTED_LOCALES);

const styles = stylex.create({
  root: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
    gap: space.s1,
  },
  trigger: {
    width: "max-content",
    minWidth: 0,
    justifyContent: "flex-start",
    whiteSpace: "nowrap",
    borderColor: {
      default: "transparent",
      ":focus-visible": colors.ring,
    },
    backgroundColor: {
      default: "transparent",
      ":hover": colors.muted,
      ':is([aria-expanded="true"])': colors.muted,
    },
  },
  error: {
    margin: 0,
    color: colors.destructive,
    textAlign: "right",
  },
});

export function LocaleSelect() {
  const { locale, setLocale, t } = useI18n();
  const [pending, setPending] = useState(false);
  const [hasError, setHasError] = useState(false);
  const errorId = useId();

  async function handleValueChange(value: string | null) {
    const parsed = localeSchema.safeParse(value);
    if (!parsed.success || parsed.data === locale) return;
    setHasError(false);
    setPending(true);
    try {
      await setLocale(parsed.data);
    } catch {
      setHasError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div {...applyStyles(styles.root)}>
      <Select
        disabled={pending}
        items={[
          { label: t("locale.es"), value: "es" },
          { label: t("locale.en"), value: "en" },
        ]}
        onValueChange={(value) => {
          void handleValueChange(value);
        }}
        value={locale}
      >
        <SelectTrigger
          aria-describedby={hasError ? errorId : undefined}
          aria-invalid={hasError || undefined}
          aria-label={t("locale.label")}
          className={styles.trigger}
          dense
        >
          {locale === "es" ? t("locale.es") : t("locale.en")}
        </SelectTrigger>
        <SelectContent align="end">
          <SelectItem value="es">{t("locale.es")}</SelectItem>
          <SelectItem value="en">{t("locale.en")}</SelectItem>
        </SelectContent>
      </Select>
      {hasError ? (
        <p id={errorId} role="alert" {...applyStyles(typography.caption, styles.error)}>
          {t("settings.languageError")}
        </p>
      ) : null}
    </div>
  );
}
