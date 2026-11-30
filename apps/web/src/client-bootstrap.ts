import type { Catalog, Locale } from "@/shared/presentation/i18n/catalogs.ts";

interface CatalogRetryCopy {
  readonly message: string;
  readonly retryFailedMessage: string;
  readonly retry: string;
  readonly retrying: string;
  readonly reload: string;
}

const CATALOG_RETRY_COPY = {
  es: {
    message: "No pudimos activar las funciones interactivas de esta página.",
    retryFailedMessage:
      "El archivo de idioma ya no está disponible. Recarga la página para actualizarla.",
    retry: "Reintentar",
    retrying: "Reintentando…",
    reload: "Recargar página",
  },
  en: {
    message: "We could not activate interactive features on this page.",
    retryFailedMessage: "The language file is no longer available. Reload the page to refresh it.",
    retry: "Try again",
    retrying: "Retrying…",
    reload: "Reload page",
  },
} as const satisfies Readonly<Record<Locale, CatalogRetryCopy>>;

const RETRY_BANNER_ATTR = "data-futrob-catalog-retry";

export interface BootstrapClientOptions {
  readonly doc: Document;
  readonly locale: Locale;
  readonly loadCatalog: (locale: Locale) => Promise<Catalog>;
  readonly hydrate: () => void;
  readonly reload?: () => void;
}

/**
 * Hydrates only after the active locale catalog is loaded so a failed chunk download
 * preserves the localized SSR HTML instead of overwriting it with raw message keys.
 * On failure, shows a removable recovery banner in the active locale that retries
 * loading once (for transient errors) and falls back to an explicit page reload if the
 * retry also fails (for version skew / 404 after a deployment).
 */
export async function bootstrapClient({
  doc,
  locale,
  loadCatalog,
  hydrate,
  reload = () => doc.defaultView?.location.reload(),
}: BootstrapClientOptions): Promise<boolean> {
  try {
    await loadCatalog(locale);
    hydrate();
    return true;
  } catch {
    mountCatalogRetryBanner({ doc, locale, loadCatalog, hydrate, reload });
    return false;
  }
}

function mountCatalogRetryBanner({
  doc,
  locale,
  loadCatalog,
  hydrate,
  reload,
}: Required<BootstrapClientOptions>): void {
  const existing = doc.querySelector(`[${RETRY_BANNER_ATTR}]`);
  existing?.remove();

  const copy = CATALOG_RETRY_COPY[locale];
  const banner = doc.createElement("div");
  banner.setAttribute(RETRY_BANNER_ATTR, "true");
  banner.setAttribute("role", "alert");
  banner.style.cssText = [
    "position:fixed",
    "bottom:16px",
    "left:50%",
    "transform:translateX(-50%)",
    "z-index:9999",
    "display:flex",
    "align-items:center",
    "gap:12px",
    "max-width:calc(100vw - 32px)",
    "padding:12px 16px",
    "border-radius:12px",
    "border:1px solid var(--border, #2e3238)",
    "background:var(--surface-raised, #181a1e)",
    "color:var(--foreground, #f4f6f8)",
    "box-shadow:0 8px 24px rgba(0, 0, 0, 0.28)",
    "font:500 14px/1.4 system-ui, -apple-system, sans-serif",
  ].join(";");

  const text = doc.createElement("span");
  text.textContent = copy.message;

  const button = doc.createElement("button");
  button.type = "button";
  button.textContent = copy.retry;
  button.style.cssText = [
    "flex-shrink:0",
    "min-height:44px",
    "padding:0 16px",
    "border-radius:8px",
    "border:none",
    "background:var(--primary, #c4f000)",
    "color:var(--primary-foreground, #111315)",
    "font:600 14px/1 system-ui, -apple-system, sans-serif",
    "cursor:pointer",
  ].join(";");

  let needsReload = false;

  button.addEventListener("click", () => {
    if (button.disabled) return;
    if (needsReload) {
      reload();
      return;
    }
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.textContent = copy.retrying;
    void loadCatalog(locale)
      .then(() => {
        banner.remove();
        hydrate();
      })
      .catch(() => {
        needsReload = true;
        button.disabled = false;
        button.removeAttribute("aria-busy");
        text.textContent = copy.retryFailedMessage;
        button.textContent = copy.reload;
      });
  });

  banner.append(text, button);
  doc.body?.append(banner);
}
