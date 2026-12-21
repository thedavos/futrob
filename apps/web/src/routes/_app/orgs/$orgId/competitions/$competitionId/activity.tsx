import { createFileRoute } from "@tanstack/react-router";
import { RESULT_PERMISSION } from "@futrob/results";
import { competitionActivitySearchSchema } from "@/modules/notifications/presentation/activity-filters.ts";
import { CompetitionActivityPage } from "@/modules/notifications/presentation/competition-activity-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";
import { useWorkspaceSelection } from "@/shared/presentation/shell/use-workspace-selection.tsx";

export const Route = createFileRoute("/_app/orgs/$orgId/competitions/$competitionId/activity")({
  head: localizedHead("activity.page.title"),
  validateSearch: competitionActivitySearchSchema,
  component: CompetitionActivityRoute,
});

function CompetitionActivityRoute() {
  const { orgId, competitionId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { selection, selectorModel, navPending, allowedPermissions } = useWorkspaceSelection();
  const active =
    selection.kind === "competition" &&
    selection.competitionId === competitionId &&
    selection.organizationId === orgId;
  const competition = selectorModel.competitions.find(
    (item) => item.competitionId === competitionId && item.organizationId === orgId,
  );
  return (
    <CompetitionActivityPage
      key={`${orgId}:${competitionId}`}
      organizationId={orgId}
      competitionId={competitionId}
      name={competition?.name}
      access={
        !active || navPending
          ? "pending"
          : allowedPermissions.has(RESULT_PERMISSION.resultApprove)
            ? "allowed"
            : "forbidden"
      }
      search={search}
      onChange={(next) => void navigate({ search: next, replace: true, resetScroll: false })}
    />
  );
}
