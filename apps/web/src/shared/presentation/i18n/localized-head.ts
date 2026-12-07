import { z } from "zod";
import { SUPPORTED_LOCALES, type Locale, type ParameterlessMessageKey } from "./catalogs.ts";
import { DEFAULT_LOCALE } from "./locale.ts";
import { createTranslator } from "./translate.ts";

const rootLocaleSchema = z.enum(SUPPORTED_LOCALES).catch(DEFAULT_LOCALE);

interface HeadMatches {
  readonly matches: readonly { readonly loaderData?: unknown }[];
}

export function rootLocaleFromMatches(
  matches: readonly { readonly loaderData?: unknown }[],
): Locale {
  return rootLocaleSchema.parse(matches[0]?.loaderData);
}

type HeadMetaEntry = { readonly name: string; readonly content: string };

/** Route `head` that titles the page in the locale the root route already loaded. */
export function localizedHead(
  titleKey: ParameterlessMessageKey,
  options?: {
    readonly descriptionKey?: ParameterlessMessageKey;
    readonly noindex?: boolean;
  },
) {
  return ({ matches }: HeadMatches) => {
    const t = createTranslator(rootLocaleFromMatches(matches));
    const meta: [{ readonly title: string }, ...HeadMetaEntry[]] = [
      { title: `${t(titleKey)} | Futrob` },
    ];
    if (options?.descriptionKey) {
      meta.push({ name: "description", content: t(options.descriptionKey) });
    }
    if (options?.noindex) {
      meta.push({ name: "robots", content: "noindex" });
    }
    return { meta };
  };
}
