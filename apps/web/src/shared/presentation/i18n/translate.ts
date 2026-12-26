import {
  getLoadedCatalog,
  type Catalog,
  type Locale,
  type Message,
  type MessageKey,
  type MessageParamsByKey,
  type ParameterizedMessageKey,
  type ParameterlessMessageKey,
  type TranslationParams,
} from "./catalogs.ts";

export interface Translator {
  <K extends ParameterizedMessageKey>(key: K, params: MessageParamsByKey[K]): string;
  (key: ParameterlessMessageKey): string;
  readonly locale: Locale;
  error(code: string): string;
}

function renderMessage(message: Message, params: TranslationParams): string {
  if (message instanceof Function) {
    return message(params);
  }
  return interpolate(message, params);
}

/**
 * Copy that changes with how the competition gets its results: under `manual`, a key reads
 * its `manual.<key>` entry when the catalog has one, and its own entry otherwise.
 */
export type CopyVariant = "manual";

export function createTranslator(locale: Locale, variant: CopyVariant | null = null): Translator {
  // Resolve per call: translators created before `loadCatalog` settles (module scope,
  // error shells) pick up the catalog once it lands instead of pinning `undefined`.
  const translateMessage = (key: MessageKey, params: TranslationParams = {}): string => {
    const catalog = getLoadedCatalog(locale) ?? getLoadedCatalog("es");
    const varied = `${variant}.${key}`;
    const message =
      variant && catalog && hasMessageKey(catalog, varied)
        ? catalog[varied]
        : (catalog?.[key] ?? getLoadedCatalog("es")?.[key]);
    if (message === undefined) return key;
    return renderMessage(message, params);
  };
  const error = (code: string): string => {
    const key = `errors.${code}`;
    const catalog = getLoadedCatalog(locale) ?? getLoadedCatalog("es");
    return catalog && hasMessageKey(catalog, key)
      ? translateMessage(key)
      : translateMessage("errors.fallback");
  };
  return Object.assign(translateMessage, { locale, error }) satisfies Translator;
}

function hasMessageKey(catalog: Catalog, key: string): key is MessageKey {
  return Object.hasOwn(catalog, key);
}

function interpolate(message: string, params: TranslationParams): string {
  return message.replace(/\{([a-zA-Z][a-zA-Z0-9]*)\}/g, (placeholder, name: string) =>
    name in params ? String(params[name]) : placeholder,
  );
}
