import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { StartClient } from "@tanstack/react-start/client";
import { loadBrowserSentry } from "@/observability/sentry-browser-loader.ts";
import { loadCatalog } from "@/shared/presentation/i18n/catalogs.ts";
import { resolveLocale } from "@/shared/presentation/i18n/locale.ts";
import { bootstrapClient } from "./client-bootstrap.ts";

void loadBrowserSentry();

const initialLocale = resolveLocale(document.documentElement.lang);

void bootstrapClient({
  doc: document,
  locale: initialLocale,
  loadCatalog,
  hydrate: () => {
    startTransition(() => {
      hydrateRoot(
        document,
        <StrictMode>
          <StartClient />
        </StrictMode>,
      );
    });
  },
});
