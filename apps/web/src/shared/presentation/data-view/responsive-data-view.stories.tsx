import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  Caption,
  Card,
  CardContent,
  CardHeader,
  Heading,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Text,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { CaretRightIcon } from "@phosphor-icons/react";
import type { CompetitionStatusDto } from "@futrob/api-contracts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { ResponsiveDataView, type ResponsiveDataViewSurface } from "./responsive-data-view.tsx";

const styles = stylex.create({
  frame: {
    backgroundColor: colors.background,
    padding: "1.5rem",
    maxWidth: "60rem",
    width: "100%",
  },
  cardContent: {
    padding: 0,
  },
  mobileTop: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    minWidth: 0,
  },
  mobileMeta: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem 0.75rem",
    minWidth: 0,
  },
  title: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    minWidth: 0,
  },
});

type SampleRow = {
  readonly id: string;
  readonly name: string;
  readonly status: CompetitionStatusDto;
  readonly teams: string;
  readonly start: string;
};

const SAMPLE_ROWS: readonly SampleRow[] = [
  {
    id: "comp-1",
    name: "Liga Profesional Nocturna de Clubes",
    status: "published",
    teams: "16",
    start: "12 oct 2026",
  },
  {
    id: "comp-2",
    name: "Copa Relámpago Apertura",
    status: "registration",
    teams: "8",
    start: "25 oct 2026",
  },
  {
    id: "comp-3",
    name: "Torneo Invierno",
    status: "finished",
    teams: "12",
    start: "10 ago 2026",
  },
];

type StoryArgs = {
  readonly locale: Locale;
  readonly surface: ResponsiveDataViewSurface;
};

function SampleView({ locale, surface }: StoryArgs) {
  const isEn = locale === "en";
  const content = (
    <ResponsiveDataView
      getKey={(item) => item.id}
      items={SAMPLE_ROWS}
      listLabel={isEn ? "Competitions" : "Competiciones"}
      renderMobileItem={(item) => (
        <>
          <div {...applyStyles(styles.mobileTop)}>
            <Text className={styles.title} tone="default" weight="semibold">
              {item.name}
            </Text>
            <Button
              aria-label={isEn ? `Open ${item.name}` : `Abrir ${item.name}`}
              size="icon"
              type="button"
              variant="ghost"
            >
              <CaretRightIcon aria-hidden="true" size={16} />
            </Button>
          </div>
          <div {...applyStyles(styles.mobileMeta)}>
            <StatusBadge domain="competition" status={item.status} />
            <Caption as="span">{`${isEn ? "Teams" : "Equipos"}: ${item.teams}`}</Caption>
            <Caption as="span">{item.start}</Caption>
          </div>
        </>
      )}
      renderTable={(items) => (
        <Table aria-label={isEn ? "Competitions" : "Competiciones"}>
          <TableHeader>
            <TableRow>
              <TableHead>{isEn ? "Name" : "Nombre"}</TableHead>
              <TableHead>{isEn ? "Status" : "Estado"}</TableHead>
              <TableHead align="end">{isEn ? "Teams" : "Equipos"}</TableHead>
              <TableHead>{isEn ? "Start" : "Inicio"}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.id}>
                <TableCell>{item.name}</TableCell>
                <TableCell>
                  <StatusBadge domain="competition" status={item.status} />
                </TableCell>
                <TableCell align="end">{item.teams}</TableCell>
                <TableCell>{item.start}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      surface={surface}
    />
  );

  return (
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <div {...applyStyles(styles.frame)}>
        {surface === "card" ? (
          <Card>
            <CardHeader>
              <Heading as="h2" className={typography.title}>
                {isEn ? "Competitions" : "Competiciones"}
              </Heading>
            </CardHeader>
            <CardContent className={styles.cardContent}>{content}</CardContent>
          </Card>
        ) : (
          content
        )}
      </div>
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Shared/Responsive data view",
  parameters: { layout: "fullscreen" },
  args: {
    locale: "es",
    surface: "plain",
  },
  argTypes: {
    locale: {
      control: "inline-radio",
      options: ["es", "en"],
    },
    surface: {
      control: "inline-radio",
      options: ["plain", "card"],
    },
  },
  render: (args) => <SampleView {...args} />,
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

export const Playground: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText("Liga Profesional Nocturna de Clubes").length).toBeGreaterThan(
      0,
    );
  },
};

export const CardSurface: Story = {
  name: "Card surface",
  args: { surface: "card" },
};

export const Mobile360px: Story = {
  name: "Mobile 360px",
  args: { surface: "card" },
  parameters: {
    viewport: { defaultViewport: "mobile1" },
  },
  globals: {
    viewport: { value: "mobile1", isRotated: false },
  },
};

export const English: Story = {
  name: "English",
  args: { locale: "en", surface: "plain" },
};
