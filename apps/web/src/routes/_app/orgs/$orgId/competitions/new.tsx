import { createFileRoute } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, PageHeader, PageHeaderDescription, PageHeaderTitle } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CreateCompetitionForm } from "@/modules/competitions/presentation/create-competition-form.tsx";

const styles = stylex.create({
  main: {
    width: "100%",
    maxWidth: "48rem",
  },
});

export const Route = createFileRoute("/_app/orgs/$orgId/competitions/new")({
  component: NewCompetitionPage,
});

function NewCompetitionPage() {
  const { t } = useI18n();
  const { orgId } = Route.useParams();

  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader>
        <PageHeaderTitle>{t("org.competitions.new")}</PageHeaderTitle>
        <PageHeaderDescription>{t("competitions.create.description")}</PageHeaderDescription>
      </PageHeader>
      <CreateCompetitionForm organizationId={orgId} />
    </main>
  );
}
