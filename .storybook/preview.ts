import type { Preview } from "@storybook/react-vite";

import { createElement } from "react";
import { configure } from "storybook/test";
import "../packages/ui/src/storybook.css";
import { ToastProvider } from "../packages/ui/src/components/toast/index.ts";
import { loadCatalog } from "../apps/web/src/shared/presentation/i18n/catalogs.ts";
import { futrobTheme, palette } from "./futrob-theme.ts";

// Same limit as the jsdom suites: 1 s, the default, is not enough on a busy CI runner.
configure({ asyncUtilTimeout: 5_000 });

const preview: Preview = {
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
