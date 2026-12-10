import type { Preview } from "@storybook/react-vite";

import { createElement } from "react";
import "../packages/ui/src/storybook.css";
import { ToastProvider } from "../packages/ui/src/components/toast/index.ts";
import { loadCatalog } from "../apps/web/src/shared/presentation/i18n/catalogs.ts";
import { futrobTheme, palette } from "./futrob-theme.ts";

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
    options: {
      // Sidebar order: design system first, then product by actor and flow.
      // Unlisted entries keep their file order after the listed ones.
      storySort: {
        order: [
          "Foundations",
          ["Typography", "Icons", "Logo"],
          "Components",
          [
            "Typography",
            "Actions",
            "Forms",
            "Feedback",
            "Overlays",
            "Data display",
            "Navigation",
            "Layout",
          ],
          "Patterns",
          "Product",
          [
            "Shell",
            "Shared",
            "Auth",
            "Onboarding",
            [
              "Flow",
              "Shell",
              "Intention",
              "Game account",
              "Club",
              "Organization",
              "Competition",
              "Invitation",
              "Review",
              "Completion",
            ],
            "Organizer",
            [
              "Home",
              "Competitions",
              "Organization",
              ["Create", "Settings", "Members and roles"],
              "Teams",
              "Competition setup",
              [
                "Create",
                "Page",
                "Rules step",
                "Format estimate",
                "Participants",
                "Invite team",
                "Review step",
                "Action bar",
              ],
            ],
            "Competition",
            [
              "Overview",
              "Fixture",
              "Rules",
              "Teams console",
              "Entry invitation",
              "Captain",
              "Encounters",
              "Encounter",
              "Rescheduling",
              "Standings",
              "Player rankings",
              "Team statistics",
              "Team performance",
            ],
            "Player",
            [
              "Home",
              "Competitions",
              ["Mine", "Explore", "Detail"],
              "Invitations",
              "Game accounts",
              "EA Clubs",
              "Matches",
              ["List", "Detail", "Record"],
              "Statistics",
              ["Overview", "Attributes"],
            ],
            "Notifications",
          ],
        ],
      },
    },
  },
};

export default preview;
