export const SUPPORTED_LOCALES = ["es", "en"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

export type TranslationParams = Readonly<Record<string, string | number>>;
export type Message = string | ((params: TranslationParams) => string);

export const count = (params: TranslationParams): number => Number(params.count ?? 0);
