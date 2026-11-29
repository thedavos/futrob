import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { StartClient } from "@tanstack/react-start/client";
import { loadBrowserSentry } from "@/observability/sentry-browser-loader.ts";
import { loadCatalog } from "@/shared/presentation/i18n/catalogs.ts";
import { resolveLocale } from "@/shared/presentation/i18n/locale.ts";

void loadBrowserSentry();

const initialLocale = resolveLocale(document.documentElement.lang);

void loadCatalog(initialLocale)
  .catch(() => undefined)
  .then(() => {
    startTransition(() => {
      hydrateRoot(
        document,
        <StrictMode>
          <StartClient />
        </StrictMode>,
      );
    });
  });
