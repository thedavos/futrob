import { createFileRoute } from "@tanstack/react-router";
import { OrganizationPlanRoute } from "@/modules/billing/presentation/organization-plan-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/settings/plan")({
  head: localizedHead("pages.organization.plan.title"),
  component: PlanPage,
});

function PlanPage() {
  const { orgId } = Route.useParams();
  return <OrganizationPlanRoute organizationId={orgId} />;
}
