import type {
  CompetitionFormatDto,
  CompetitionRegionDto,
  GamePlatformDto,
} from "@futrob/api-contracts";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

export type CompetitionDraftField =
  | "name"
  | "edition"
  | "platform"
  | "region"
  | "time-zone"
  | "format";

export type CompetitionDraftFieldError = {
  readonly field: CompetitionDraftField;
  /** Rendered with the active locale where the error shows. */
  readonly messageKey: ParameterlessMessageKey;
};

export type CompetitionDraftFieldsValue = {
  readonly name: string;
  readonly gameEdition: string;
  readonly customEdition: boolean;
  readonly platform: GamePlatformDto | null;
  readonly region: CompetitionRegionDto | null;
  readonly timeZone: string;
  readonly format: CompetitionFormatDto | null;
};

export function isIanaTimeZone(value: string): boolean {
  if (!value.trim()) return false;
  try {
    getDateTimeFormat("es", { timeZone: value.trim() }).format();
    return true;
  } catch {
    return false;
  }
}

export function validateCompetitionDraftFields(
  value: CompetitionDraftFieldsValue,
): CompetitionDraftFieldError | null {
  const name = value.name.trim();
  const gameEdition = value.gameEdition.trim();
  const timeZone = value.timeZone.trim();

  if (!name || name.length > 120) {
    return {
      field: "name",
      messageKey: name
        ? "competitions.form.error.nameTooLong"
        : "competitions.form.error.nameRequired",
    };
  }
  if (!gameEdition || gameEdition.length > 40) {
    return {
      field: "edition",
      messageKey: gameEdition
        ? "competitions.form.error.editionTooLong"
        : "competitions.form.error.editionRequired",
    };
  }
  if (!value.platform) {
    return { field: "platform", messageKey: "competitions.form.error.platformRequired" };
  }
  if (!value.region) {
    return { field: "region", messageKey: "competitions.form.error.regionRequired" };
  }
  if (!isIanaTimeZone(timeZone)) {
    return { field: "time-zone", messageKey: "competitions.form.error.timeZoneRequired" };
  }
  if (!value.format) {
    return { field: "format", messageKey: "competitions.form.error.formatRequired" };
  }
  return null;
}
