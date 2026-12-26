import { applyStyles, vis } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";

/** A figure its source does not measure: a dash to look at and words for a screen reader. */
export function NotMeasured({ t }: { readonly t: Translator }) {
  return (
    <>
      <span aria-hidden>—</span>
      <span {...applyStyles(vis.srOnly)}>{t("statistics.dataSource.notMeasured")}</span>
    </>
  );
}
