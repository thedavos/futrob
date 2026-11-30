/**
 * Memoized `Intl` formatters. Building one is expensive (locale data, pattern parsing) and
 * many views did it per render or per table row. Formatters are immutable, so one instance
 * per locale + options can be shared across the app.
 */

type Locales = Intl.LocalesArgument;

type FormatterOptions =
  | Intl.DateTimeFormatOptions
  | Intl.NumberFormatOptions
  | Intl.RelativeTimeFormatOptions;

function cacheKey(locales: Locales, options: FormatterOptions | undefined): string {
  return JSON.stringify([locales ?? null, options ?? null]);
}

function memoize<Options extends FormatterOptions, Formatter>(
  create: (locales: Locales, options: Options | undefined) => Formatter,
) {
  const cache = new Map<string, Formatter>();
  return (locales?: Locales, options?: Options): Formatter => {
    const key = cacheKey(locales, options);
    let formatter = cache.get(key);
    if (formatter === undefined) {
      formatter = create(locales, options);
      cache.set(key, formatter);
    }
    return formatter;
  };
}

const cachedDateTimeFormat = memoize<Intl.DateTimeFormatOptions, Intl.DateTimeFormat>(
  (locales, options) => new Intl.DateTimeFormat(locales, options),
);

/**
 * A formatter without an explicit `timeZone` captures the environment's zone when it is
 * built, and that zone can change while the app stays open. Only zoned formatters are
 * shared; the rest are built fresh so they always use the current zone.
 */
export function getDateTimeFormat(
  locales?: Locales,
  options?: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  return options?.timeZone === undefined
    ? new Intl.DateTimeFormat(locales, options)
    : cachedDateTimeFormat(locales, options);
}

export const getNumberFormat = memoize<Intl.NumberFormatOptions, Intl.NumberFormat>(
  (locales, options) => new Intl.NumberFormat(locales, options),
);

export const getRelativeTimeFormat = memoize<
  Intl.RelativeTimeFormatOptions,
  Intl.RelativeTimeFormat
>((locales, options) => new Intl.RelativeTimeFormat(locales, options));
