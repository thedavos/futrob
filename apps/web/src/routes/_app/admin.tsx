import { Outlet, createFileRoute } from "@tanstack/react-router";
import { SuperuserGate } from "@/shared/presentation/admin/superuser-gate.tsx";

/**
 * Every `/admin/*` screen is a child of this layout, so being a superuser is checked once,
 * here, after the session, account and onboarding gates of `_app`. Child loaders would run
 * before this gate (hover preloads included). Keep private reads in screens and mark
 * their queries with meta.requiresFreshAccess so a session switch cannot replay them.
 */
export const Route = createFileRoute("/_app/admin")({
  component: AdminLayout,
});

function AdminLayout() {
  return (
    <SuperuserGate>
      <Outlet />
    </SuperuserGate>
  );
}
