import type { Preview } from "@storybook/react-vite";

import { createElement } from "react";
import { configure, expect, waitFor } from "storybook/test";
import "../packages/ui/src/storybook.css";
import { ToastProvider } from "../packages/ui/src/components/toast/index.ts";
import { loadCatalog } from "../apps/web/src/shared/presentation/i18n/catalogs.ts";
import { futrobTheme, palette } from "./futrob-theme.ts";

// Same limit as the jsdom suites: 1 s, the default, is not enough on a busy CI runner.
configure({ asyncUtilTimeout: 5_000 });

const preview: Preview = {
  // Runs before the accessibility check. A popup that a story just closed stays in the page while
  // it animates out, already without its label, and axe reports it if it looks at that moment.
  // A popup that never finishes closing still reaches axe, which decides.
  afterEach: async ({ canvasElement }) => {
    const page = canvasElement.ownerDocument;
    await waitFor(() => expect(page.querySelector("[data-ending-style]")).toBeNull()).catch(
      () => undefined,
    );
  },
  decorators: [
    // Product stories show toasts like the app does; Toast stories mount their own provider.
    (Story, context) =>
      context.parameters.toast === false
        ? createElement(Story)
        : createElement(
            ToastProvider,
            { closeLabel: "Cerrar aviso", label: "Notificaciones" },
            createElement(Story),
          ),
  ],
  loaders: [
    async () => {
      await Promise.all([loadCatalog("es"), loadCatalog("en")]);
      return {};
    },
  ],
  parameters: {
    backgrounds: {
      default: "Grafito + Lima",
      values: [
        { name: "Grafito + Lima", value: palette.background },
        { name: "Surface", value: palette.surface },
      ],
    },
    controls: {
      expanded: true,
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    docs: { theme: futrobTheme },
    layout: "centered",
  },
};

export default preview;
