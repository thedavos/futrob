import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { AdaptiveDialog, AdaptiveDialogTrigger, Button } from "@futrob/ui";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider, useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CUP_CHAMPION, CUP_RUNNER_UP } from "@/shared/presentation/landing/cup-bracket.model.ts";
import { FictionalCrest } from "@/shared/presentation/landing/fictional-crest.tsx";
import { ResultShareDialog, type PreviewState, type ResultPreview } from "./result-share-demo.tsx";

const fixture: ResultPreview = {
  competition: "Copa Apertura",
  round: 7,
  home: { name: CUP_RUNNER_UP.name, crest: <FictionalCrest crest={CUP_RUNNER_UP.crest} /> },
  away: { name: CUP_CHAMPION.name, crest: <FictionalCrest crest={CUP_CHAMPION.crest} /> },
  scores: [{ homeGoals: 3, awayGoals: 1 }],
  destination: "futrob.com/liga-norte/apertura",
};

const scenarios = [
  "ready",
  "twoMatches",
  "longNames",
  "walkover",
  "loading",
  "error",
  "unavailable",
] as const;
interface StoryProps {
  readonly locale: Locale;
  readonly scenario: (typeof scenarios)[number];
  readonly format: "feed" | "story";
  readonly fileSharing: boolean;
  readonly defaultOpen: boolean;
}

function previewState(
  scenario: StoryProps["scenario"],
  fileSharing: boolean,
  retry: () => void,
): PreviewState {
  const ready = { status: "ready", result: fixture, fileSharing } as const;
  switch (scenario) {
    case "ready":
      return ready;
    case "twoMatches":
      return {
        ...ready,
        result: {
          ...fixture,
          scores: [
            { homeGoals: 1, awayGoals: 2 },
            { homeGoals: 3, awayGoals: 0 },
          ],
        },
      };
    case "longNames":
      return {
        ...ready,
        result: {
          ...fixture,
          home: { name: "Asociación Deportiva Atlético del Norte" },
          away: { name: "Club Deportivo Universitario de Lima" },
          scores: [{ homeGoals: 0, awayGoals: 0 }],
        },
      };
    case "walkover":
      return {
        ...ready,
        result: { ...fixture, origin: "walkover", scores: [{ homeGoals: 3, awayGoals: 0 }] },
      };
    case "loading":
    case "unavailable":
      return { status: scenario };
    case "error":
      return { status: "error", retry };
  }
}

function Example({ scenario, fileSharing, format, defaultOpen }: StoryProps) {
  const { t } = useI18n();
  const [retried, setRetried] = useState(false);
  return (
    <AdaptiveDialog defaultOpen={defaultOpen}>
      <AdaptiveDialogTrigger render={<Button variant="outline" />}>
        {t("portal.resultShare.title")}
      </AdaptiveDialogTrigger>
      <ResultShareDialog
        state={previewState(retried ? "ready" : scenario, fileSharing, () => setRetried(true))}
        initialFormat={format}
      />
    </AdaptiveDialog>
  );
}

function Preview(props: StoryProps) {
  return (
    <I18nProvider key={props.locale} initialLocale={props.locale}>
      <Example key={`${props.scenario}-${props.format}-${props.defaultOpen}`} {...props} />
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Public portal/Share result",
  component: Preview,
  parameters: { layout: "centered", a11y: { test: "error" } },
  args: { locale: "es", scenario: "ready", format: "feed", fileSharing: true, defaultOpen: true },
  argTypes: {
    locale: { control: "radio", options: ["es", "en"] },
    format: { control: "radio", options: ["feed", "story"] },
    scenario: { control: "select", options: scenarios },
  },
} satisfies Meta<typeof Preview>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};
export const StoryFormat: Story = { args: { format: "story" } };
export const LongNamesAndInitials: Story = { args: { scenario: "longNames" } };
export const Walkover: Story = { args: { scenario: "walkover" } };
export const Loading: Story = { args: { scenario: "loading" } };
export const Unavailable: Story = {
  args: { scenario: "unavailable" },
  play: async ({ canvasElement }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("dialog"));
    await expect(dialog.getByRole("alert")).toHaveTextContent(
      "Este resultado ya no está disponible.",
    );
    await expect(dialog.queryByRole("img")).not.toBeInTheDocument();
    await expect(dialog.queryByRole("button", { name: "Copiar enlace" })).not.toBeInTheDocument();
  },
};

export const TwoMatches: Story = {
  args: { scenario: "twoMatches", locale: "en" },
  play: async ({ canvasElement }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("dialog"));
    await expect(dialog.getByRole("img")).toHaveAccessibleName(
      /Match 1 Atlético Norte 1–2 Real Cuervos.*Match 2 Atlético Norte 3–0 Real Cuervos/,
    );
    await expect(dialog.getByRole("button", { name: "Copy caption" })).toBeVisible();
  },
};

export const DownloadFallback: Story = {
  args: { fileSharing: false, locale: "en" },
  play: async ({ canvasElement }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("dialog"));
    await expect(dialog.queryByRole("button", { name: "Share image" })).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Download PNG" }));
    await expect(dialog.getByText("Demo · The PNG would download.")).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Copy image" }));
    await expect(dialog.getByText("Demo · The image would be copied.")).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Copy caption" }));
    await expect(dialog.getByText("Demo · The caption would be copied.")).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Copy link" }));
    await expect(dialog.getByText("Demo · The result link would be copied.")).toBeVisible();
  },
};

export const PreviewError: Story = { args: { scenario: "error" } };

export const Retry: Story = {
  args: { scenario: "error" },
  play: async ({ canvasElement }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Reintentar" }));
    await expect(dialog.getByRole("img")).toHaveAccessibleName(/Atlético Norte 3–1 Real Cuervos/);
  },
};

export const Keyboard: Story = {
  args: { defaultOpen: false },
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole("button", { name: "Compartir resultado" });
    await userEvent.click(trigger);
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("dialog"));
    const feed = dialog.getByRole("tab", { name: /Publicación/ });
    await waitFor(() => expect(feed).toBeVisible());
    await userEvent.click(feed);
    await userEvent.keyboard("{ArrowRight}");
    await expect(dialog.getByRole("tab", { name: /Historia/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.click(dialog.getByRole("button", { name: "Compartir imagen" }));
    await expect(dialog.getByText("Demo · Se abriría el menú para compartir.")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};
