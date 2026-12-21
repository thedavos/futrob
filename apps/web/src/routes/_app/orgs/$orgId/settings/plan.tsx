import { createFileRoute } from "@tanstack/react-router";
import { OrganizationPlanRoute } from "@/modules/billing/presentation/organization-plan-page.tsx";
import { useWorkspaceSelection } from "@/shared/presentation/shell/use-workspace-selection.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/settings/plan")({
  head: localizedHead("pages.organization.plan.title"),
  component: PlanPage,
});

function PlanPage() {
  const { orgId } = Route.useParams();
  const { selectorModel } = useWorkspaceSelection();
  const org = selectorModel.organizations.find((item) => item.organizationId === orgId);
  return <OrganizationPlanRoute key={orgId} name={org?.name} organizationId={orgId} />;
}
