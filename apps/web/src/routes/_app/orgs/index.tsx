import { createFileRoute } from "@tanstack/react-router";
import { OrgsIndexPage } from "@/modules/organizations/presentation/orgs-index-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/")({
  head: localizedHead("organizations.picker.title"),
  component: OrgsIndexPage,
});
