import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Caption, Heading, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { StatusBadge } from "./status-badge.tsx";
import {
  COMPETITION_STATUS_BADGE,
  DISPUTE_STATUS_BADGE,
  ENCOUNTER_STATUS_BADGE,
  PLAN_STATUS_BADGE,
  INVITATION_STATUS_BADGE,
  SANCTION_STATUS_BADGE,
  type CompetitionDisputeStatus,
  type PlanStatusKind,
  type SanctionStatus,
} from "./status-badge-maps.ts";
import type { CompetitionEncounterStatusDto, CompetitionStatusDto } from "@futrob/api-contracts";

const styles = stylex.create({
  frame: {
    display: "grid",
    gap: "1.5rem",
    maxWidth: "48rem",
    padding: "1.5rem",
    backgroundColor: colors.background,
  },
  section: {
    display: "grid",
    gap: "0.75rem",
  },
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem",
  },
});

const COMPETITION_STATUSES = Object.keys(
  COMPETITION_STATUS_BADGE,
) as readonly CompetitionStatusDto[];
const ENCOUNTER_STATUSES = Object.keys(
  ENCOUNTER_STATUS_BADGE,
) as readonly CompetitionEncounterStatusDto[];
const DISPUTE_STATUSES = Object.keys(DISPUTE_STATUS_BADGE) as readonly CompetitionDisputeStatus[];
const SANCTION_STATUSES = Object.keys(SANCTION_STATUS_BADGE) as readonly SanctionStatus[];
const PLAN_STATUSES = Object.keys(PLAN_STATUS_BADGE) as readonly PlanStatusKind[];

type StoryArgs = {
  readonly locale: Locale;
  readonly appearance: "soft" | "inline";
};

function StatusCatalog({ locale, appearance }: StoryArgs) {
  return (
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <div {...applyStyles(styles.frame)}>
        <section {...applyStyles(styles.section)}>
          <Heading as="h2" className={typography.title}>
            {locale === "en" ? "Competitions" : "Competiciones"}
          </Heading>
          <div {...applyStyles(styles.row)}>
            {COMPETITION_STATUSES.map((status) => (
              <StatusBadge
                domain="competition"
                appearance={appearance}
                key={status}
                status={status}
              />
            ))}
          </div>
        </section>

        <section {...applyStyles(styles.section)}>
          <Heading as="h2" className={typography.title}>
            {locale === "en" ? "Invitations" : "Invitaciones"}
          </Heading>
          <div {...applyStyles(styles.row)}>
            {(Object.keys(INVITATION_STATUS_BADGE) as (keyof typeof INVITATION_STATUS_BADGE)[]).map(
              (status) => (
                <StatusBadge
                  domain="invitation"
                  appearance={appearance}
                  key={status}
                  status={status}
                />
              ),
            )}
          </div>
        </section>
        <section {...applyStyles(styles.section)}>
          <Heading as="h2" className={typography.title}>
            {locale === "en" ? "Encounters" : "Enfrentamientos"}
          </Heading>
          <Caption as="p">
            {locale === "en"
              ? "Only official results use the approved variant."
              : "Solo los resultados oficiales usan la variante approved."}
          </Caption>
          <div {...applyStyles(styles.row)}>
            {ENCOUNTER_STATUSES.map((status) => (
              <StatusBadge
                domain="encounter"
                appearance={appearance}
                key={status}
                status={status}
              />
            ))}
          </div>
        </section>

        <section {...applyStyles(styles.section)}>
          <Heading as="h2" className={typography.title}>
            {locale === "en" ? "Disputes" : "Disputas"}
          </Heading>
          <div {...applyStyles(styles.row)}>
            {DISPUTE_STATUSES.map((status) => (
              <StatusBadge domain="dispute" appearance={appearance} key={status} status={status} />
            ))}
          </div>
        </section>

        <section {...applyStyles(styles.section)}>
          <Heading as="h2" className={typography.title}>
            {locale === "en" ? "Sanctions" : "Sanciones"}
          </Heading>
          <div {...applyStyles(styles.row)}>
            {SANCTION_STATUSES.map((status) => (
              <StatusBadge domain="sanction" appearance={appearance} key={status} status={status} />
            ))}
          </div>
        </section>

        <section {...applyStyles(styles.section)}>
          <Heading as="h2" className={typography.title}>
            {locale === "en" ? "Billing plans" : "Planes"}
          </Heading>
          <div {...applyStyles(styles.row)}>
            {PLAN_STATUSES.map((status) => (
              <StatusBadge domain="plan" appearance={appearance} key={status} status={status} />
            ))}
          </div>
        </section>
      </div>
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Shared/Status badge",
  parameters: { layout: "padded" },
  args: {
    locale: "es",
    appearance: "soft",
  },
  argTypes: {
    locale: {
      control: "inline-radio",
      options: ["es", "en"],
    },
    appearance: {
      control: "inline-radio",
      options: ["soft", "inline"],
    },
  },
  render: (args) => <StatusCatalog {...args} />,
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

export const Playground: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Publicada")).toBeVisible();
    await expect(canvas.getByText("Resultado oficial")).toBeVisible();
    await expect(canvas.getByText("En disputa")).toBeVisible();
    await expect(canvas.getByText("Vigente")).toBeVisible();
    await expect(canvas.getByText("Pago pendiente")).toBeVisible();
  },
};

export const EnglishCatalog: Story = {
  name: "English catalog",
  args: { locale: "en" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Published")).toBeVisible();
    await expect(canvas.getByText("Official result")).toBeVisible();
    await expect(canvas.getByText("In dispute")).toBeVisible();
    await expect(canvas.getAllByText("Active")).toHaveLength(2);
    await expect(canvas.getByText("Payment due")).toBeVisible();
  },
};

export const Inline: Story = {
  name: "Inline · dense rows and counters",
  args: { appearance: "inline" },
};
