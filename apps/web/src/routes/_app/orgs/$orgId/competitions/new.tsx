import { createFileRoute } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { applyStyles } from "@futrob/ui";

import { CreateCompetitionForm } from "@/modules/competitions/presentation/create-competition-form.tsx";

const styles = stylex.create({
  main: {
    width: "100%",
    maxWidth: "62rem",
  },
});

export const Route = createFileRoute("/_app/orgs/$orgId/competitions/new")({
  component: NewCompetitionPage,
});

function NewCompetitionPage() {
  const { orgId } = Route.useParams();

  return (
    <main {...applyStyles(styles.main)}>
      <CreateCompetitionForm organizationId={orgId} />
    </main>
  );
}
