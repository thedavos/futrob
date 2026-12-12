import { createFileRoute } from "@tanstack/react-router";
import { playerActivitySearchSchema } from "@/modules/notifications/presentation/activity-filters.ts";
import { PlayerActivityPage } from "@/modules/notifications/presentation/organization-activity-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/player_/activity")({
  head: localizedHead("activity.page.title"),
  validateSearch: playerActivitySearchSchema,
  component: PlayerActivityRoute,
});

function PlayerActivityRoute() {
  const { filter = "all" } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <PlayerActivityPage
      filter={filter}
      onFilterChange={(next) => {
        void navigate({
          search: { filter: next === "all" ? undefined : next },
          replace: true,
          resetScroll: false,
        });
      }}
    />
  );
}
